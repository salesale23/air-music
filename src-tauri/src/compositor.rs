//! Linux Wayland compositor bridge (port of air/electron/compositor/*).
//!
//! On Hyprland and Sway a Wayland client cannot position its own windows and cannot register
//! global hotkeys, so the old Electron app talked to the compositor directly. This module does
//! the same:
//!   - places the overlay window through the Hyprland control socket or `swaymsg`
//!   - binds the overlay / media shortcuts in the compositor; the binding runs a tiny shell
//!     command that echoes an action name into a FIFO the app reads (see `command_pipe`)
//!
//! `detect()` returns `None` on Windows, macOS, X11 sessions and Wayland compositors other
//! than Hyprland/Sway (GNOME/KDE Wayland offer no such control socket); everything here is a
//! no-op then and the normal Tauri window positioning / global-shortcut plugin is used.

use serde_json::Value;
use std::sync::{Mutex, OnceLock};

#[allow(dead_code)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    None,
    OtherWayland,
    Hyprland,
    Sway,
}

/// Which compositor (if any) can be driven directly.
pub fn detect() -> Kind {
    #[cfg(target_os = "linux")]
    {
        let env = |key: &str| std::env::var(key).unwrap_or_default();
        let wayland = !env("WAYLAND_DISPLAY").is_empty() || env("XDG_SESSION_TYPE").eq_ignore_ascii_case("wayland");
        if !wayland {
            return Kind::None;
        }
        // An explicit X11 backend (GDK_BACKEND=x11, the old ozone-platform=x11 switch) means the
        // app is an X11 client: X11 positioning and global-hotkey grabbing work normally.
        let gdk = env("GDK_BACKEND");
        let wants_x11 = gdk.split(',').any(|b| b.trim().eq_ignore_ascii_case("x11"));
        let wants_wayland = gdk.split(',').any(|b| b.trim().eq_ignore_ascii_case("wayland"));
        if wants_x11 && !wants_wayland {
            return Kind::None;
        }
        if !env("HYPRLAND_INSTANCE_SIGNATURE").is_empty() && !env("XDG_RUNTIME_DIR").is_empty() {
            return Kind::Hyprland;
        }
        if !env("SWAYSOCK").is_empty() {
            return Kind::Sway;
        }
        Kind::OtherWayland
    }
    #[cfg(not(target_os = "linux"))]
    {
        Kind::None
    }
}

/// The compositor bridge is in use (Hyprland or Sway on native Wayland).
pub fn active() -> Option<Kind> {
    match detect() {
        kind @ (Kind::Hyprland | Kind::Sway) => Some(kind),
        _ => None,
    }
}

/// True when the app runs natively on Hyprland (the UI disables minimize there).
pub fn is_hyprland() -> bool {
    detect() == Kind::Hyprland
}

// ---------------------------------------------------------------------------
// Overlay geometry (same formula as placement.ts)
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Anchor {
    TopLeft,
    TopCenter,
    TopRight,
}

impl Anchor {
    pub fn parse(value: &str) -> Anchor {
        match value {
            "top-left" => Anchor::TopLeft,
            "top-right" => Anchor::TopRight,
            _ => Anchor::TopCenter,
        }
    }
}

/// Top-left corner of the overlay inside a work area `(x, y, width, height)`.
pub fn overlay_origin(area: (f64, f64, f64, f64), anchor: Anchor, width: f64, margin: f64) -> (i32, i32) {
    let (ax, ay, aw, _ah) = area;
    let y = (ay + margin).round();
    let x = match anchor {
        Anchor::TopLeft => (ax + margin).round(),
        Anchor::TopRight => (ax + aw - width - margin).round(),
        Anchor::TopCenter => (ax + (aw - width) / 2.0).round(),
    };
    (x as i32, y as i32)
}

// ---------------------------------------------------------------------------
// Accelerators (port of keys.ts)
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Modifier {
    Ctrl,
    Alt,
    Shift,
    Super,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct KeyCombo {
    pub modifiers: Vec<Modifier>,
    pub key: String,
    pub code: Option<u16>,
}

fn modifier_word(word: &str) -> Option<Modifier> {
    match word {
        "command" | "cmd" | "super" | "meta" => Some(Modifier::Super),
        "commandorcontrol" | "cmdorctrl" | "control" | "ctrl" => Some(Modifier::Ctrl),
        "alt" | "option" | "altgr" => Some(Modifier::Alt),
        "shift" => Some(Modifier::Shift),
        _ => None,
    }
}

fn keysym_for(raw: &str) -> Option<String> {
    let word = raw.to_ascii_lowercase();
    let named = match word.as_str() {
        "space" => "space",
        "plus" => "plus",
        "up" => "Up",
        "down" => "Down",
        "left" => "Left",
        "right" => "Right",
        "enter" | "return" => "Return",
        "tab" => "Tab",
        "backspace" => "BackSpace",
        "delete" => "Delete",
        "insert" => "Insert",
        "home" => "Home",
        "end" => "End",
        "pageup" => "Prior",
        "pagedown" => "Next",
        "esc" | "escape" => "Escape",
        "mediaplaypause" => "XF86AudioPlay",
        "medianexttrack" => "XF86AudioNext",
        "mediaprevioustrack" => "XF86AudioPrev",
        "mediastop" => "XF86AudioStop",
        "volumeup" => "XF86AudioRaiseVolume",
        "volumedown" => "XF86AudioLowerVolume",
        "volumemute" => "XF86AudioMute",
        _ => "",
    };
    if !named.is_empty() {
        return Some(named.to_string());
    }
    if word.len() == 1 {
        let ch = word.chars().next()?;
        if ch.is_ascii_alphanumeric() {
            return Some(word);
        }
    }
    if word.starts_with('f') && (2..=3).contains(&word.len()) && word[1..].bytes().all(|b| b.is_ascii_digit()) {
        if let Ok(number) = word[1..].parse::<u32>() {
            if (1..=24).contains(&number) {
                return Some(word.to_ascii_uppercase());
            }
        }
    }
    None
}

fn evdev_code(keysym: &str) -> Option<u16> {
    for (letters, first) in [("qwertyuiop", 24u16), ("asdfghjkl", 38), ("zxcvbnm", 52)] {
        if let Some(offset) = letters.find(keysym) {
            return Some(first + offset as u16);
        }
    }
    match keysym {
        "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" => keysym.parse::<u16>().ok().map(|n| 9 + n),
        "0" => Some(19),
        "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7" | "F8" | "F9" | "F10" => keysym[1..].parse::<u16>().ok().map(|n| 66 + n),
        "F11" => Some(95),
        "F12" => Some(96),
        "space" => Some(65),
        "Up" => Some(111),
        "Down" => Some(116),
        "Left" => Some(113),
        "Right" => Some(114),
        _ => None,
    }
}

/// "Alt+Shift+O" -> modifiers + keysym + evdev keycode.
pub fn parse_accelerator(accelerator: &str) -> Option<KeyCombo> {
    let segments: Vec<&str> = accelerator.split('+').map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
    let key_segment = segments.last()?;
    let mut modifiers: Vec<Modifier> = Vec::new();
    for segment in &segments[..segments.len() - 1] {
        let modifier = modifier_word(&segment.to_ascii_lowercase())?;
        if !modifiers.contains(&modifier) {
            modifiers.push(modifier);
        }
    }
    let key = keysym_for(key_segment)?;
    let code = evdev_code(&key);
    Some(KeyCombo { modifiers, key, code })
}

impl KeyCombo {
    fn hypr_modifier(modifier: Modifier) -> &'static str {
        match modifier {
            Modifier::Ctrl => "CTRL",
            Modifier::Alt => "ALT",
            Modifier::Shift => "SHIFT",
            Modifier::Super => "SUPER",
        }
    }

    fn sway_modifier(modifier: Modifier) -> &'static str {
        match modifier {
            Modifier::Ctrl => "Ctrl",
            Modifier::Alt => "Mod1",
            Modifier::Shift => "Shift",
            Modifier::Super => "Mod4",
        }
    }

    fn hypr_name(&self) -> String {
        match self.code {
            Some(code) => format!("code:{}", code),
            None => {
                if self.key.len() == 1 {
                    self.key.to_ascii_uppercase()
                } else {
                    self.key.clone()
                }
            }
        }
    }

    /// Hyprland bind syntax: "ALT SHIFT,code:32".
    pub fn hypr_text(&self) -> String {
        let mods: Vec<&str> = self.modifiers.iter().map(|m| Self::hypr_modifier(*m)).collect();
        format!("{},{}", mods.join(" "), self.hypr_name())
    }

    /// swaymsg bind syntax: "Mod1+Shift+o".
    pub fn sway_text(&self) -> String {
        let mut parts: Vec<String> = self.modifiers.iter().map(|m| Self::sway_modifier(*m).to_string()).collect();
        parts.push(self.key.clone());
        parts.join("+")
    }
}

// ---------------------------------------------------------------------------
// Hyprland control socket (port of hyprlandIpc.ts)
// ---------------------------------------------------------------------------

#[cfg(unix)]
fn hypr_request(command: &str) -> Result<String, String> {
    use std::io::{Read, Write};
    use std::net::Shutdown;
    use std::os::unix::net::UnixStream;
    use std::time::Duration;
    let runtime = std::env::var("XDG_RUNTIME_DIR").map_err(|_| "hyprland: XDG_RUNTIME_DIR is not set".to_string())?;
    let instance = std::env::var("HYPRLAND_INSTANCE_SIGNATURE").map_err(|_| "hyprland: not a Hyprland session".to_string())?;
    let path = std::path::Path::new(&runtime).join("hypr").join(instance).join(".socket.sock");
    let mut stream = UnixStream::connect(&path).map_err(|e| format!("hyprland: connect failed: {}", e))?;
    let _ = stream.set_read_timeout(Some(Duration::from_millis(1500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(1500)));
    stream.write_all(command.as_bytes()).map_err(|e| e.to_string())?;
    let _ = stream.shutdown(Shutdown::Write);
    let mut reply = String::new();
    let _ = stream.read_to_string(&mut reply);
    Ok(reply)
}

#[cfg(not(unix))]
fn hypr_request(_command: &str) -> Result<String, String> {
    Err("hyprland: only available on Linux".to_string())
}

fn hypr_json(query: &str) -> Result<Value, String> {
    let reply = hypr_request(&format!("j/{}", query))?;
    serde_json::from_str(&reply).map_err(|e| format!("hyprland: bad json for {}: {}", query, e))
}

/// Hyprland ships two configuration dialects: classic keywords and a newer Lua API. A harmless
/// Lua dispatcher tells them apart (same probe as the old app).
fn hypr_is_lua_mode() -> bool {
    static PROBE: OnceLock<bool> = OnceLock::new();
    *PROBE.get_or_init(|| hypr_request("dispatch hl.dsp.no_op()").map(|reply| reply.trim() == "ok").unwrap_or(false))
}

fn hypr_dispatch(command: &str) -> bool {
    hypr_request(&format!("dispatch {}", command)).map(|reply| reply.trim() == "ok").unwrap_or(false)
}

fn lua_string(value: &str) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "\"\"".to_string())
}

// ---------------------------------------------------------------------------
// Command pipe: compositor key bindings write action names into a FIFO (port of commandPipe.ts)
// ---------------------------------------------------------------------------

/// Action names that may appear in a shell command / FIFO line: lowercase words joined by '-'.
fn action_shape_ok(action: &str) -> bool {
    !action.is_empty() && action.len() <= 32 && action.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
}

struct CommandPipe {
    location: std::path::PathBuf,
}

static PIPE: OnceLock<Mutex<Option<CommandPipe>>> = OnceLock::new();

fn pipe_slot() -> &'static Mutex<Option<CommandPipe>> {
    PIPE.get_or_init(|| Mutex::new(None))
}

fn shell_single_quoted(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(unix)]
fn pipe_location() -> std::path::PathBuf {
    let base = std::env::var_os("XDG_RUNTIME_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join(format!("air-{}.cmd", std::process::id()))
}

/// Shell snippet a compositor key binding runs to report `action`.
fn command_for(pipe: &CommandPipe, action: &str) -> String {
    let quoted = shell_single_quoted(&pipe.location.to_string_lossy());
    format!("test -p {} && printf '%s\\n' {} 1<>{}", quoted, action, quoted)
}

/// Creates the FIFO and starts the reader thread that forwards each action line to `on_action`.
#[cfg(unix)]
fn ensure_pipe(on_action: fn(&str)) -> bool {
    let mut slot = pipe_slot().lock().unwrap();
    if slot.is_some() {
        return true;
    }
    let location = pipe_location();
    let _ = std::fs::remove_file(&location);
    let made = std::process::Command::new("mkfifo")
        .arg("-m")
        .arg("600")
        .arg(&location)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false);
    if !made {
        return false;
    }
    // `cat` exits when a writer closes the FIFO, so it is restarted in a loop: every key press
    // is one short writer that opens the FIFO read-write (1<>), prints a line and closes it.
    let reader = std::process::Command::new("sh")
        .arg("-c")
        .arg("while true; do cat \"$1\" 2>/dev/null || exit 0; done")
        .arg("air-compositor-pipe")
        .arg(&location)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn();
    let Ok(mut child) = reader else {
        let _ = std::fs::remove_file(&location);
        return false;
    };
    let Some(stdout) = child.stdout.take() else {
        let _ = std::fs::remove_file(&location);
        return false;
    };
    let location_for_thread = location.clone();
    std::thread::spawn(move || {
        use std::io::BufRead;
        let reader = std::io::BufReader::new(stdout);
        for line in reader.lines() {
            match line {
                Ok(line) => {
                    let action = line.trim();
                    if action_shape_ok(action) {
                        on_action(action);
                    }
                }
                Err(_) => break,
            }
        }
        let _ = std::fs::remove_file(&location_for_thread);
    });
    *slot = Some(CommandPipe { location });
    true
}

#[cfg(not(unix))]
fn ensure_pipe(_on_action: fn(&str)) -> bool {
    false
}

// ---------------------------------------------------------------------------
// Shortcut binding
// ---------------------------------------------------------------------------

struct BoundCombo {
    id: String,
    combo: KeyCombo,
}

static BOUND: OnceLock<Mutex<Vec<BoundCombo>>> = OnceLock::new();

fn bound_slot() -> &'static Mutex<Vec<BoundCombo>> {
    BOUND.get_or_init(|| Mutex::new(Vec::new()))
}

fn remember_bound(id: &str, combo: KeyCombo) {
    let mut list = bound_slot().lock().unwrap();
    list.retain(|entry| entry.id != id);
    list.push(BoundCombo { id: id.to_string(), combo });
}

fn take_bound(id: &str) -> Option<KeyCombo> {
    let mut list = bound_slot().lock().unwrap();
    let position = list.iter().position(|entry| entry.id == id)?;
    Some(list.remove(position).combo)
}

#[cfg(unix)]
fn sway_run(args: &[&str]) -> Option<String> {
    let output = std::process::Command::new("swaymsg")
        .args(args)
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(unix)]
fn sway_says(command: &str) -> bool {
    let Some(output) = sway_run(&["-r", command]) else { return false; };
    let Ok(replies) = serde_json::from_str::<Value>(&output) else { return false; };
    let Some(items) = replies.as_array() else { return false; };
    !items.is_empty() && items.iter().all(|reply| reply.get("success").and_then(Value::as_bool).unwrap_or(false))
}

#[cfg(unix)]
fn sway_unbind(keys: &str) {
    let _ = sway_says(&format!("unbindsym --to-code {}", keys));
}

#[cfg(not(unix))]
fn sway_says(_command: &str) -> bool {
    false
}

#[cfg(not(unix))]
fn sway_unbind(_keys: &str) {}

fn hypr_unbind(combo: &KeyCombo) {
    let _ = hypr_request(&format!("keyword unbind {}", combo.hypr_text()));
}

/// Binds `accelerator` in the compositor so it runs `command`; returns false if the compositor
/// refused (the caller then falls back to the normal global-shortcut plugin).
pub fn bind_shortcut(id: &str, accelerator: &str, command: &str) -> bool {
    let Some(kind) = active() else { return false; };
    let Some(combo) = parse_accelerator(accelerator) else { return false; };
    match kind {
        Kind::Hyprland => {
            if hypr_is_lua_mode() {
                return false;
            }
            unbind_shortcut(id);
            let keys = combo.hypr_text();
            let _ = hypr_request(&format!("keyword unbind {}", keys));
            let reply = hypr_request(&format!("keyword bind {},exec,{}", keys, command)).unwrap_or_default();
            let bound = reply.trim() == "ok";
            if bound {
                remember_bound(id, combo);
            }
            bound
        }
        Kind::Sway => {
            let keys = combo.sway_text();
            sway_unbind(&keys);
            let bound = sway_says(&format!("bindsym --no-repeat --to-code {} exec {}", keys, command));
            if bound {
                remember_bound(id, combo);
            }
            bound
        }
        _ => false,
    }
}

/// Removes a compositor binding made by `bind_shortcut`.
pub fn unbind_shortcut(id: &str) {
    let Some(combo) = take_bound(id) else { return; };
    match active() {
        Some(Kind::Hyprland) => hypr_unbind(&combo),
        Some(Kind::Sway) => sway_unbind(&combo.sway_text()),
        _ => {}
    }
}

/// Removes every compositor binding made by this process (called before re-registering).
pub fn unbind_all() {
    let entries: Vec<BoundCombo> = {
        let mut list = bound_slot().lock().unwrap();
        std::mem::take(&mut *list)
    };
    let Some(kind) = active() else { return; };
    for entry in entries {
        match kind {
            Kind::Hyprland => hypr_unbind(&entry.combo),
            Kind::Sway => sway_unbind(&entry.combo.sway_text()),
            _ => {}
        }
    }
}

// ---------------------------------------------------------------------------
// Overlay placement
// ---------------------------------------------------------------------------

static PREVIOUS_FOCUS: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn focus_slot() -> &'static Mutex<Option<String>> {
    PREVIOUS_FOCUS.get_or_init(|| Mutex::new(None))
}

/// Remembers which window had focus before the overlay is shown, so focus can be handed back.
pub fn capture_focus() {
    let Some(kind) = active() else { return; };
    let focus = match kind {
        Kind::Hyprland => hypr_json("activewindow")
            .ok()
            .and_then(|value| value.get("address").and_then(Value::as_str).map(|s| s.to_string())),
        Kind::Sway => sway_focused_node().map(|id| id.to_string()),
        _ => None,
    };
    *focus_slot().lock().unwrap() = focus;
}

fn take_focus() -> Option<String> {
    focus_slot().lock().unwrap().take()
}

fn hypr_find_own_client(title: &str) -> Option<Value> {
    let pid = std::process::id() as i64;
    for attempt in 0..25 {
        if let Ok(clients) = hypr_json("clients") {
            if let Some(list) = clients.as_array() {
                if let Some(client) = list.iter().find(|client| {
                    client.get("mapped").and_then(Value::as_bool).unwrap_or(false)
                        && client.get("title").and_then(Value::as_str) == Some(title)
                        && client.get("pid").and_then(Value::as_i64) == Some(pid)
                }) {
                    return Some(client.clone());
                }
            }
        }
        if attempt < 24 {
            std::thread::sleep(std::time::Duration::from_millis(40));
        }
    }
    None
}

fn hypr_focused_usable_area() -> Option<(f64, f64, f64, f64)> {
    let monitors = hypr_json("monitors").ok()?;
    let list = monitors.as_array()?;
    let monitor = list
        .iter()
        .find(|m| m.get("focused").and_then(Value::as_bool).unwrap_or(false))
        .or_else(|| list.first())?;
    let num = |key: &str| monitor.get(key).and_then(Value::as_f64).unwrap_or(0.0);
    let transform = monitor.get("transform").and_then(Value::as_i64).unwrap_or(0);
    let scale = num("scale").max(0.01);
    let sideways = transform % 2 == 1;
    let logical_width = if sideways { num("height") } else { num("width") } / scale;
    let logical_height = if sideways { num("width") } else { num("height") } / scale;
    let reserved = monitor.get("reserved").and_then(Value::as_array);
    let res = |index: usize| reserved.and_then(|r| r.get(index)).and_then(Value::as_f64).unwrap_or(0.0);
    let (left, top, right, bottom) = (res(0), res(1), res(2), res(3));
    Some((
        num("x") + left,
        num("y") + top,
        logical_width - left - right,
        logical_height - top - bottom,
    ))
}

fn place_hyprland(title: &str, anchor: Anchor, pinned: bool, width: f64, margin: f64, previous_focus: Option<String>) -> bool {
    let Some(client) = hypr_find_own_client(title) else { return false; };
    let Some(area) = hypr_focused_usable_area() else { return false; };
    let Some(address) = client.get("address").and_then(Value::as_str) else { return false; };
    let (x, y) = overlay_origin(area, anchor, width, margin);
    let target = format!("address:{}", address);
    if hypr_is_lua_mode() {
        let selector = format!("window = {}", lua_string(&target));
        let mut calls: Vec<String> = vec![
            format!("hl.dsp.window.float({{ action = \"enable\", {} }})", selector),
            format!("hl.dsp.window.move({{ x = {}, y = {}, \"exact\", {} }})", x, y, selector),
            format!("hl.dsp.window.pin({{ action = \"{}\", {} }})", if pinned { "enable" } else { "disable" }, selector),
        ];
        for (property, value) in [("border_size", 0), ("rounding", 0), ("no_shadow", 1), ("no_blur", 1)] {
            calls.push(format!("hl.dsp.window.set_prop({{ prop = \"{}\", value = {}, {} }})", property, value, selector));
        }
        if let Some(previous) = previous_focus.as_deref() {
            if previous != address {
                calls.push(format!("hl.dsp.focus({{ window = {} }})", lua_string(&format!("address:{}", previous))));
            }
        }
        let body: Vec<String> = calls.iter().map(|call| format!("hl.dispatch({})", call)).collect();
        return hypr_dispatch(&format!("function() {} end", body.join("; ")));
    }
    let already_pinned = client.get("pinned").and_then(Value::as_bool).unwrap_or(false);
    let mut commands: Vec<String> = vec![
        format!("dispatch setfloating {}", target),
        format!("dispatch movewindowpixel exact {} {},{}", x, y, target),
    ];
    if already_pinned != pinned {
        commands.push(format!("dispatch pin {}", target));
    }
    commands.push(format!("dispatch setprop {} noborder 1", target));
    commands.push(format!("dispatch setprop {} noshadow 1", target));
    commands.push(format!("dispatch setprop {} rounding 0", target));
    commands.push(format!("dispatch setprop {} noblur 1", target));
    if let Some(previous) = previous_focus.as_deref() {
        if previous != address {
            commands.push(format!("dispatch focuswindow address:{}", previous));
        }
    }
    let _ = hypr_request(&format!("[[BATCH]]{}", commands.join(";")));
    true
}

#[cfg(unix)]
fn sway_focused_node() -> Option<i64> {
    fn deepest(node: &Value) -> Option<i64> {
        if node.get("focused").and_then(Value::as_bool).unwrap_or(false) {
            return node.get("id").and_then(Value::as_i64);
        }
        for key in ["nodes", "floating_nodes"] {
            if let Some(children) = node.get(key).and_then(Value::as_array) {
                for child in children {
                    if let Some(found) = deepest(child) {
                        return Some(found);
                    }
                }
            }
        }
        None
    }
    let raw = sway_run(&["-r", "-t", "get_tree"])?;
    let tree: Value = serde_json::from_str(&raw).ok()?;
    deepest(&tree)
}

#[cfg(not(unix))]
fn sway_focused_node() -> Option<i64> {
    None
}

#[cfg(unix)]
fn place_sway(title: &str, anchor: Anchor, pinned: bool, width: f64, margin: f64, previous_focus: Option<String>) -> bool {
    let Some(raw) = sway_run(&["-r", "-t", "get_workspaces"]) else { return false; };
    let Ok(workspaces) = serde_json::from_str::<Value>(&raw) else { return false; };
    let Some(list) = workspaces.as_array() else { return false; };
    let Some(workspace) = list.iter().find(|w| w.get("focused").and_then(Value::as_bool).unwrap_or(false)) else { return false; };
    let rect = workspace.get("rect").cloned().unwrap_or(Value::Null);
    let num = |key: &str| rect.get(key).and_then(Value::as_f64).unwrap_or(0.0);
    let area = (num("x"), num("y"), num("width"), num("height"));
    let (x, y) = overlay_origin(area, anchor, width, margin);
    let pid = std::process::id();
    let criteria = format!("[pid={} title=\"^{}$\"]", pid, title);
    let command = format!(
        "{} floating enable, sticky {}, border none, move absolute position {} {}",
        criteria,
        if pinned { "enable" } else { "disable" },
        x,
        y
    );
    let mut placed = false;
    for attempt in 0..25 {
        if sway_says(&command) {
            placed = true;
            break;
        }
        if attempt < 24 {
            std::thread::sleep(std::time::Duration::from_millis(40));
        }
    }
    if placed {
        if let Some(previous) = previous_focus {
            let _ = sway_says(&format!("[con_id={}] focus", previous));
        }
    }
    placed
}

#[cfg(not(unix))]
fn place_sway(_title: &str, _anchor: Anchor, _pinned: bool, _width: f64, _margin: f64, _previous_focus: Option<String>) -> bool {
    false
}

/// Places the overlay window through the compositor. Returns false when there is no compositor
/// bridge or it refused (the caller then keeps the normal Tauri placement).
pub fn place_overlay(title: &str, anchor: Anchor, pinned: bool, width: f64, margin: f64) -> bool {
    let Some(kind) = active() else { return false; };
    let previous = take_focus();
    match kind {
        Kind::Hyprland => place_hyprland(title, anchor, pinned, width, margin, previous),
        Kind::Sway => place_sway(title, anchor, pinned, width, margin, previous),
        _ => false,
    }
}

/// Creates the action pipe (needed before any compositor shortcut can be bound).
pub fn prepare(on_action: fn(&str)) -> bool {
    if active().is_none() {
        return false;
    }
    ensure_pipe(on_action)
}

/// The shell snippet a compositor binding runs for `action`.
pub fn action_command(action: &str) -> Option<String> {
    if active().is_none() || !action_shape_ok(action) {
        return None;
    }
    let slot = pipe_slot().lock().unwrap();
    slot.as_ref().map(|pipe| command_for(pipe, action))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_matches_placement_ts() {
        let area = (100.0, 50.0, 1920.0, 1040.0);
        assert_eq!(overlay_origin(area, Anchor::TopLeft, 320.0, 20.0), (120, 70));
        assert_eq!(overlay_origin(area, Anchor::TopCenter, 320.0, 20.0), (900, 70));
        assert_eq!(overlay_origin(area, Anchor::TopRight, 320.0, 20.0), (1680, 70));
    }

    #[test]
    fn parses_accelerators_like_keys_ts() {
        let combo = parse_accelerator("Alt+Shift+O").unwrap();
        assert_eq!(combo.modifiers, vec![Modifier::Alt, Modifier::Shift]);
        assert_eq!(combo.key, "o");
        assert_eq!(combo.code, Some(24 + 8));
        assert_eq!(combo.hypr_text(), "ALT SHIFT,code:32");
        assert_eq!(combo.sway_text(), "Mod1+Shift+o");

        let media = parse_accelerator("CommandOrControl+Shift+Space").unwrap();
        assert_eq!(media.modifiers, vec![Modifier::Ctrl, Modifier::Shift]);
        assert_eq!(media.key, "space");
        assert_eq!(media.code, Some(65));
        assert_eq!(media.sway_text(), "Ctrl+Shift+space");

        let fkey = parse_accelerator("Super+F5").unwrap();
        assert_eq!(fkey.key, "F5");
        assert_eq!(fkey.code, Some(71));
        assert_eq!(fkey.hypr_text(), "SUPER,code:71");

        assert!(parse_accelerator("Alt+Shift+NotAKey").is_none());
        assert!(parse_accelerator("Hyper+A").is_none());
        assert!(parse_accelerator("").is_none());
    }

    #[test]
    fn action_names_are_restricted() {
        assert!(action_shape_ok("toggle-overlay"));
        assert!(action_shape_ok("play-pause"));
        assert!(!action_shape_ok("Toggle Overlay"));
        assert!(!action_shape_ok("a;rm -rf"));
        assert!(!action_shape_ok(""));
    }
}
