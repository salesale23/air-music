use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::Notify;

pub const APP_VERSION: &str = "1.3.4";
const EVENT_LOG_LIMIT: usize = 1000;

struct EventLog {
    seq: u64,
    items: VecDeque<(u64, Value)>,
}

fn event_log() -> &'static Mutex<EventLog> {
    static LOG: OnceLock<Mutex<EventLog>> = OnceLock::new();
    LOG.get_or_init(|| Mutex::new(EventLog { seq: 0, items: VecDeque::new() }))
}

fn event_notify() -> &'static Notify {
    static NOTIFY: OnceLock<Notify> = OnceLock::new();
    NOTIFY.get_or_init(Notify::new)
}

/// Pushes a main -> renderer event onto the log that the bridge drains by long-poll.
pub fn emit(_app: &AppHandle, route: &str, args: Vec<Value>) {
    {
        let mut log = event_log().lock().unwrap();
        log.seq += 1;
        let seq = log.seq;
        log.items.push_back((seq, json!({ "route": route, "args": args })));
        while log.items.len() > EVENT_LOG_LIMIT {
            log.items.pop_front();
        }
    }
    event_notify().notify_waiters();
}

/// Long-poll for the bridge: after == 0 primes the cursor and returns no events.
pub async fn poll_events(after: u64, timeout_ms: u64) -> (Vec<Value>, u64) {
    if after == 0 {
        let last = event_log().lock().unwrap().seq;
        return (Vec::new(), last);
    }
    let deadline = tokio::time::Instant::now() + Duration::from_millis(timeout_ms);
    loop {
        let notified = event_notify().notified();
        {
            let log = event_log().lock().unwrap();
            if log.seq > after {
                let events: Vec<Value> = log
                    .items
                    .iter()
                    .filter(|(seq, _)| *seq > after)
                    .map(|(_, value)| value.clone())
                    .collect();
                return (events, log.seq);
            }
        }
        if tokio::time::timeout_at(deadline, notified).await.is_err() {
            return (Vec::new(), after);
        }
    }
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn read_json(path: &Path) -> Option<Value> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4().simple()));
    fs::write(&tmp, bytes)?;
    #[cfg(windows)]
    {
        if path.exists() {
            let _ = fs::remove_file(path);
        }
    }
    match fs::rename(&tmp, path) {
        Ok(()) => Ok(()),
        Err(_) => {
            let _ = fs::remove_file(path);
            let result = fs::rename(&tmp, path);
            if result.is_err() {
                let _ = fs::remove_file(&tmp);
            }
            result
        }
    }
}

pub fn write_json(path: &Path, value: &Value) -> std::io::Result<()> {
    atomic_write(path, serde_json::to_string(value).unwrap_or_default().as_bytes())
}

pub fn arg_str(args: &[Value], index: usize) -> String {
    match args.get(index) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => String::new(),
        Some(other) => other.to_string(),
    }
}

pub fn arg_value<'a>(args: &'a [Value], index: usize) -> Option<&'a Value> {
    args.get(index)
}

pub fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    let Ok(entries) = fs::read_dir(path) else { return 0 };
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            total += dir_size(&entry.path());
        } else if meta.is_file() {
            total += meta.len();
        }
    }
    total
}

pub fn clear_dir_contents(path: &Path) {
    let Ok(entries) = fs::read_dir(path) else { return };
    for entry in entries.flatten() {
        let full = entry.path();
        if full.is_dir() {
            let _ = fs::remove_dir_all(&full);
        } else {
            let _ = fs::remove_file(&full);
        }
    }
}

pub fn path_within(candidate: &Path, root: &Path) -> bool {
    candidate.starts_with(root)
}

pub fn home_dir() -> PathBuf {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Expands a leading $HOME or ${HOME} (the form user-dirs.dirs stores) against `home`.
fn expand_home(value: &str, home: &Path) -> PathBuf {
    if value == "$HOME" || value == "${HOME}" {
        return home.to_path_buf();
    }
    if let Some(rest) = value.strip_prefix("$HOME/").or_else(|| value.strip_prefix("${HOME}/")) {
        return home.join(rest);
    }
    PathBuf::from(value)
}

/// Linux desktops keep the download folder in ~/.config/user-dirs.dirs (for example
/// XDG_DOWNLOAD_DIR="$HOME/Downloads", or a localised name such as "Descargas"); the
/// XDG_DOWNLOAD_DIR variable is normally not exported to applications, and when it is it
/// still holds the literal $HOME form. Falls back to the variable, then None.
fn xdg_download_dir() -> Option<PathBuf> {
    let home = home_dir();
    if let Ok(raw) = std::env::var("XDG_DOWNLOAD_DIR") {
        let expanded = expand_home(&raw, &home);
        if expanded.is_absolute() && expanded.is_dir() {
            return Some(expanded);
        }
    }
    let config = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| home.join(".config"));
    let text = fs::read_to_string(config.join("user-dirs.dirs")).ok()?;
    for line in text.lines() {
        let line = line.trim();
        let Some(value) = line.strip_prefix("XDG_DOWNLOAD_DIR=") else { continue; };
        let expanded = expand_home(value.trim().trim_matches('"'), &home);
        if expanded.is_absolute() && expanded.is_dir() {
            return Some(expanded);
        }
    }
    None
}

pub fn downloads_dir() -> PathBuf {
    if let Some(profile) = std::env::var_os("USERPROFILE") {
        let p = PathBuf::from(profile).join("Downloads");
        if p.is_dir() {
            return p;
        }
    }
    if let Some(p) = xdg_download_dir() {
        return p;
    }
    let home = home_dir();
    let downloads = home.join("Downloads");
    if downloads.is_dir() {
        return downloads;
    }
    home
}

pub fn sanitize_file_label(label: &str, fallback: &str) -> String {
    let cleaned: String = label
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    let bounded: String = trimmed.chars().take(80).collect();
    if bounded.is_empty() { fallback.to_string() } else { bounded }
}

/// XDG autostart entry for the current user: $XDG_CONFIG_HOME/autostart/air.desktop,
/// falling back to ~/.config/autostart/air.desktop when XDG_CONFIG_HOME is unset or relative
/// (the XDG base directory spec says relative values must be ignored).
/// Base config directory: $XDG_CONFIG_HOME when absolute, else ~/.config.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn xdg_config_home() -> PathBuf {
    std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| home_dir().join(".config"))
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn linux_autostart_file() -> PathBuf {
    xdg_config_home().join("autostart").join("air.desktop")
}

/// Quotes one Exec argument per the Desktop Entry specification: wrap in double quotes and
/// backslash-escape ", `, $ and \; a literal % is written as %% so it is not read as a field
/// code. A quoted path keeps spaces and shell characters intact without involving a shell.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn desktop_exec_quote(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for ch in value.chars() {
        match ch {
            '"' | '`' | '$' | '\\' => {
                out.push('\\');
                out.push(ch);
            }
            '%' => out.push_str("%%"),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

/// What the login session should start: the AppImage file itself when running from one
/// (current_exe() points into the temporary mount under /tmp, which is gone after a reboot),
/// otherwise the executable, otherwise a placeholder.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn autostart_exec_target() -> PathBuf {
    std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::current_exe().ok())
        .unwrap_or_else(|| PathBuf::from("air"))
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn linux_autostart_enabled() -> bool {
    linux_autostart_file().is_file()
}

/// Creates or removes ~/.config/autostart/air.desktop (the standard freedesktop login autostart
/// entry honoured by GNOME, KDE, XFCE, Cinnamon, MATE, LXQt, ...) and reports the resulting state.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn linux_set_autostart(enabled: bool) -> bool {
    let path = linux_autostart_file();
    if enabled {
        let exec = desktop_exec_quote(&autostart_exec_target().to_string_lossy());
        let entry = format!(
            "[Desktop Entry]\nType=Application\nName=Air\nComment=Air music player\nExec={exec}\nIcon=air\nTerminal=false\nStartupNotify=false\nX-GNOME-Autostart-enabled=true\n"
        );
        let Some(parent) = path.parent() else { return false; };
        if fs::create_dir_all(parent).is_err() {
            return false;
        }
        if atomic_write(&path, entry.as_bytes()).is_err() {
            return false;
        }
    } else if path.exists() && fs::remove_file(&path).is_err() {
        return false;
    }
    linux_autostart_enabled()
}

/// Handler used for air:// links on Linux. The desktop entry id and the MIME type that
/// xdg-open and the desktop's default-app settings use for air:// links.
pub const LINUX_URL_SCHEME: &str = "x-scheme-handler/air";
pub const LINUX_URL_HANDLER_ID: &str = "air-url-handler.desktop";

/// $XDG_DATA_HOME/applications/air-url-handler.desktop (default ~/.local/share/applications).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn linux_url_handler_file() -> PathBuf {
    std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| home_dir().join(".local").join("share"))
        .join("applications")
        .join(LINUX_URL_HANDLER_ID)
}

/// Returns `text` with `key=desktop_id;` under [Default Applications]: an existing value for
/// `key` is replaced, otherwise the line is added to the section, otherwise the section is
/// appended. Other sections, keys and comments are kept as they were.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn set_mimeapps_default(text: &str, key: &str, desktop_id: &str) -> String {
    let wanted = format!("{key}={desktop_id};");
    let mut lines: Vec<String> = text.lines().map(str::to_string).collect();
    let mut section = String::new();
    let mut default_header: Option<usize> = None;
    let mut key_line: Option<usize> = None;
    let mut insert_at: Option<usize> = None;
    for (index, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            section = trimmed.to_string();
            if section == "[Default Applications]" && default_header.is_none() {
                default_header = Some(index);
                insert_at = Some(index + 1);
            }
            continue;
        }
        if section == "[Default Applications]" {
            if let Some((name, _)) = trimmed.split_once('=') {
                if name.trim() == key {
                    key_line = Some(index);
                }
                if !trimmed.is_empty() {
                    insert_at = Some(index + 1);
                }
            }
        }
    }
    match (key_line, default_header, insert_at) {
        (Some(index), _, _) => lines[index] = wanted,
        (None, Some(_), Some(index)) => lines.insert(index, wanted),
        _ => {
            if lines.last().map(|line| !line.trim().is_empty()).unwrap_or(false) {
                lines.push(String::new());
            }
            lines.push("[Default Applications]".to_string());
            lines.push(wanted);
        }
    }
    let mut out = lines.join("\n");
    out.push('\n');
    out
}

/// Registers air:// links for the current user from an AppImage: writes an XDG desktop entry
/// whose Exec points at the AppImage file itself (inside the AppImage current_exe() is the
/// temporary /tmp mount, which disappears on exit) with %u, and makes it the default handler
/// for x-scheme-handler/air in ~/.config/mimeapps.list. xdg-mime is asked first when it is
/// installed; the mimeapps.list edit afterwards makes the result independent of it.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn linux_register_url_scheme(target: &Path) -> std::io::Result<()> {
    let desktop_path = linux_url_handler_file();
    if let Some(parent) = desktop_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let exec = desktop_exec_quote(&target.to_string_lossy());
    let entry = format!(
        "[Desktop Entry]\nType=Application\nVersion=1.0\nName=Air\nGenericName=Music player\nComment=Open Air links\nExec={exec} %u\nIcon=audio-x-generic\nTerminal=false\nNoDisplay=true\nStartupNotify=false\nCategories=AudioVideo;Audio;Player;\nMimeType={LINUX_URL_SCHEME};\n"
    );
    atomic_write(&desktop_path, entry.as_bytes())?;

    let _ = std::process::Command::new("xdg-mime")
        .args(["default", LINUX_URL_HANDLER_ID, LINUX_URL_SCHEME])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status();

    let mimeapps = xdg_config_home().join("mimeapps.list");
    let existing = fs::read_to_string(&mimeapps).unwrap_or_default();
    let updated = set_mimeapps_default(&existing, LINUX_URL_SCHEME, LINUX_URL_HANDLER_ID);
    if updated != existing {
        if let Some(parent) = mimeapps.parent() {
            fs::create_dir_all(parent)?;
        }
        atomic_write(&mimeapps, updated.as_bytes())?;
    }
    Ok(())
}

#[cfg(test)]
mod url_handler_tests {
    use super::set_mimeapps_default;

    const KEY: &str = "x-scheme-handler/air";
    const ID: &str = "air-url-handler.desktop";

    #[test]
    fn appends_section_to_empty_or_unrelated_file() {
        assert_eq!(
            set_mimeapps_default("", KEY, ID),
            "[Default Applications]\nx-scheme-handler/air=air-url-handler.desktop;\n"
        );
        let existing = "[Added Associations]\ntext/plain=gedit.desktop;\n";
        let out = set_mimeapps_default(existing, KEY, ID);
        assert!(out.starts_with(existing));
        assert!(out.contains("[Default Applications]\nx-scheme-handler/air=air-url-handler.desktop;\n"));
    }

    #[test]
    fn replaces_old_handler_and_keeps_other_entries() {
        let existing = "[Default Applications]\ntext/html=firefox.desktop\nx-scheme-handler/air=old-air.desktop\nx-scheme-handler/mailto=thunderbird.desktop\n\n[Added Associations]\ntext/plain=gedit.desktop;\n";
        let out = set_mimeapps_default(existing, KEY, ID);
        assert!(out.contains("text/html=firefox.desktop\n"));
        assert!(out.contains("x-scheme-handler/air=air-url-handler.desktop;\n"));
        assert!(out.contains("x-scheme-handler/mailto=thunderbird.desktop\n"));
        assert!(out.contains("[Added Associations]\ntext/plain=gedit.desktop;\n"));
        assert!(!out.contains("old-air.desktop"));
        assert_eq!(out.matches("x-scheme-handler/air=").count(), 1);
    }

    #[test]
    fn inserts_into_existing_section_before_the_next_one() {
        let existing = "[Default Applications]\ntext/html=firefox.desktop\n\n[Removed Associations]\ntext/plain=gedit.desktop\n";
        let out = set_mimeapps_default(existing, KEY, ID);
        let expected = "[Default Applications]\ntext/html=firefox.desktop\nx-scheme-handler/air=air-url-handler.desktop;\n\n[Removed Associations]\ntext/plain=gedit.desktop\n";
        assert_eq!(out, expected);
    }

    #[test]
    fn adds_key_to_empty_default_section() {
        let existing = "[Default Applications]\n[Added Associations]\ntext/plain=gedit.desktop;\n";
        let out = set_mimeapps_default(existing, KEY, ID);
        assert_eq!(
            out,
            "[Default Applications]\nx-scheme-handler/air=air-url-handler.desktop;\n[Added Associations]\ntext/plain=gedit.desktop;\n"
        );
    }

    #[test]
    fn is_idempotent() {
        let once = set_mimeapps_default("", KEY, ID);
        assert_eq!(set_mimeapps_default(&once, KEY, ID), once);
    }
}
