mod account_data;
mod auth;
mod compositor;
mod discord;
mod export;
mod local_tracks;
mod net;
mod overlay;
mod protocols;
mod saved_tracks;
mod shared_air;
mod shared_air_protocol;
mod shared_air_rt;
mod storage;
mod updater;
mod util;
mod window;
mod youtube_worker;

use auth::{OAuthState, SessionState};
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_opener::OpenerExt;

pub struct AppState {
    pub http: reqwest::Client,
    pub data_dir: PathBuf,
    /// Where the webview profile (EBWebView) and saved-tracks live; movable via storage:apply-location.
    pub storage_root: PathBuf,
    pub storage_approved: Mutex<Option<String>>,
    pub last_saved_export: Mutex<Option<PathBuf>>,
    pub sessions: Mutex<SessionState>,
    pub oauth: Mutex<OAuthState>,
    pub window: Mutex<window::WindowPrefs>,
    pub overlay: Mutex<overlay::OverlayState>,
    pub pending_deeplink: Mutex<Option<Value>>,
    pub discord: discord::DiscordManager,
    /// Shared Air host/guest sessions (one at a time, events go to the window that started it)
    pub shared_air: std::sync::Arc<shared_air::Hub>,
    /// Hidden youtube.com worker window for PO tokens, TV sessions, n signatures and player eval
    pub youtube: youtube_worker::YouTubeWorker,
}

const KUROMOJI_FILES: [&str; 12] = [
    "base.dat.gz",
    "check.dat.gz",
    "tid.dat.gz",
    "tid_pos.dat.gz",
    "tid_map.dat.gz",
    "cc.dat.gz",
    "unk.dat.gz",
    "unk_pos.dat.gz",
    "unk_map.dat.gz",
    "unk_char.dat.gz",
    "unk_compat.dat.gz",
    "unk_invoke.dat.gz",
];

fn is_id_char(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_' || c == b'-'
}

fn valid_artist(value: &str) -> bool {
    let bytes = value.as_bytes();
    let plain = (1..=22).contains(&bytes.len()) && bytes.iter().all(|c| is_id_char(*c));
    let channel = bytes.len() == 24 && value.starts_with("UC") && bytes.iter().all(|c| is_id_char(*c));
    if plain || channel {
        return true;
    }
    let count = value.chars().count();
    if !(1..=160).contains(&count) {
        return false;
    }
    let mut has_other = false;
    for ch in value.chars() {
        if ch.is_control() || ch == '/' || ch == '\\' {
            return false;
        }
        if !(ch.is_ascii_alphanumeric() || ch == '_' || ch == '-') {
            has_other = true;
        }
    }
    has_other
}

/// Parses air://profile?id=..., air://track?id=... links (same allowlist as the link server).
pub fn parse_deeplink(raw: &str) -> Option<Value> {
    let url = url::Url::parse(raw).ok()?;
    if url.scheme() != "air" {
        return None;
    }
    let kind = url.host_str()?.to_ascii_lowercase();
    let ids: Vec<String> = url
        .query_pairs()
        .filter(|(key, _)| key == "id")
        .map(|(_, value)| value.to_string())
        .collect();
    if ids.len() != 1 {
        return None;
    }
    let value = &ids[0];
    let bytes = value.as_bytes();
    let valid = match kind.as_str() {
        "profile" => (3..=30).contains(&bytes.len()) && bytes.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'_'),
        "track" => {
            if bytes.len() == 11 && bytes.iter().all(|c| is_id_char(*c)) {
                true
            } else if let Some(rest) = value.strip_prefix("sc:") {
                !rest.is_empty() && rest.len() <= 20 && !rest.starts_with('0') && rest.bytes().all(|c| c.is_ascii_digit())
            } else {
                false
            }
        }
        "album" => {
            value.starts_with("MPRE") && {
                let rest = &value[4..];
                (4..=64).contains(&rest.len()) && rest.bytes().all(is_id_char)
            }
        }
        "playlist" => (8..=64).contains(&bytes.len()) && bytes.iter().all(|c| is_id_char(*c)),
        "artist" => valid_artist(value),
        _ => false,
    };
    if valid {
        Some(json!({ "type": kind, "id": value }))
    } else {
        None
    }
}

fn take_deeplink(state: &AppState) -> Value {
    state.pending_deeplink.lock().unwrap().take().unwrap_or(Value::Null)
}

/// libappindicator-sys dlopens the AppIndicator library on first use and panics when none of
/// its names can be loaded (a desktop without the tray package installed). Probe the same
/// names first so a missing library only means "no tray icon" instead of a crash at startup.
fn tray_library_available() -> bool {
    if !cfg!(target_os = "linux") {
        return true;
    }
    const NAMES: [&str; 4] = [
        "libayatana-appindicator3.so.1",
        "libappindicator3.so.1",
        "libayatana-appindicator3.so",
        "libappindicator3.so",
    ];
    NAMES.iter().any(|name| unsafe { libloading::Library::new(*name) }.is_ok())
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Air", true, None::<&str>)?;
    let play_pause = MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>)?;
    let previous = MenuItem::with_id(app, "previous", "Previous track", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Next track", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "toggle_overlay", "Toggle mini player", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Air", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &play_pause, &previous, &next, &mini, &sep, &quit])?;
    let mut builder = TrayIconBuilder::with_id("air-tray")
        .menu(&menu)
        .tooltip("Air")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => window::show_main(app),
            "quit" => app.exit(0),
            "play_pause" => util::emit(app, "overlay:action", vec![json!({ "type": "togglePlay" })]),
            "previous" => util::emit(app, "overlay:action", vec![json!({ "type": "prev" })]),
            "next" => util::emit(app, "overlay:action", vec![json!({ "type": "next" })]),
            "toggle_overlay" => {
                let state = app.state::<AppState>();
                if let Ok(value) = overlay::overlay_route(app, &state, "main", "overlay:toggle", &[]) {
                    let _ = value;
                }
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } | TrayIconEvent::Click { button: MouseButton::Left, .. } = event {
                window::show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

async fn dispatch(app: &AppHandle, state: &AppState, sender: &str, route: &str, args: &[Value]) -> Result<Value, String> {
    if route.starts_with("window:") || route.starts_with("edge:") {
        return window::window_route(app, state, route, args);
    }
    if route.starts_with("supabase:") {
        return auth::supabase_route(app, state, route, args).await;
    }
    if route.starts_with("overlay:") || route.starts_with("shortcuts:") {
        return overlay::overlay_route(app, state, sender, route, args);
    }
    if route.starts_with("discord:") {
        if let Some(result) = discord::route(state, route, args) {
            return result;
        }
    }
    if route.starts_with("account-data:") {
        if let Some(result) = account_data::account_route(route, args) {
            return result;
        }
    }
    if route.starts_with("saved-tracks:") {
        if let Some(result) = saved_tracks::saved_route(app, state, route, args).await {
            return result;
        }
    }
    if route.starts_with("local-tracks:") {
        if let Some(result) = local_tracks::local_route(app, state, route, args).await {
            return result;
        }
    }
    if route.starts_with("playlist-export:") {
        if let Some(result) = export::export_route(app, state, route, args).await {
            return result;
        }
    }
    if route.starts_with("shared-air:") {
        return shared_air::shared_route(app, state, sender, route, args).await;
    }
    if matches!(
        route,
        "potoken:mint"
            | "potoken:ready"
            | "potoken:result"
            | "potoken:interpreter"
            | "potoken:http"
            | "potoken:log"
            | "youtube:tv-session"
            | "youtube:tv-http"
            | "youtube:solve-n"
            | "youtube:player-eval"
    ) {
        return state.youtube.route(state, sender, route, args).await;
    }
    match route {
        "covers:fetch-local" => Ok(net::fetch_cover(&state.http, args).await),
        "auth:get-session" => Ok(auth::auth_get_session(state)),
        "auth:set-session" => Ok(auth::auth_set_session(app, state, args)),
        "auth:refresh" => Ok(auth::auth_refresh(app, state, args).await),
        "youtube-auth:set-session" => Ok(auth::youtube_auth_set_session(state, args)),
        "local-cache:get" => Ok(auth::local_cache_get(state, args)),
        "local-cache:set" => Ok(auth::local_cache_set(state, args)),
        "net:probe" => Ok(net::probe_network(args).await),
        "net:diagnose" => Ok(net::diagnose_network(args).await),
        "app:get-version" => Ok(json!(util::APP_VERSION)),
        "app:open-external" => open_external_url(app, args),
        "app:get-launch-at-startup" => {
            // Linux: our own ~/.config/autostart/air.desktop entry (the plugin's auto-launch would
            // register the temporary AppImage mount from current_exe(), which is gone after reboot).
            #[cfg(target_os = "linux")]
            {
                Ok(json!(util::linux_autostart_enabled()))
            }
            #[cfg(not(target_os = "linux"))]
            {
                use tauri_plugin_autostart::ManagerExt;
                Ok(json!(app.autolaunch().is_enabled().unwrap_or(false)))
            }
        }
        "app:set-launch-at-startup" => {
            let on = args.first().and_then(Value::as_bool).unwrap_or(false);
            #[cfg(target_os = "linux")]
            {
                Ok(json!(util::linux_set_autostart(on)))
            }
            #[cfg(not(target_os = "linux"))]
            {
                use tauri_plugin_autostart::ManagerExt;
                let manager = app.autolaunch();
                let _ = if on { manager.enable() } else { manager.disable() };
                Ok(json!(manager.is_enabled().unwrap_or(false)))
            }
        }
        "app:set-icon" => Ok(set_app_icon(app, args)),
        "updater:check-for-updates" => Ok(updater::check_for_updates(app).await),
        "updater:download-update" => Ok(updater::download_update(app).await),
        "updater:quit-and-install" => Ok(updater::quit_and_install(app)),
        "touchbar:get-initial-state" => Ok(Value::Null),
        "touchbar:update-state" | "touchbar:send-action" => Ok(Value::Null),
        "deeplink:take" => Ok(take_deeplink(state)),
        "kuromoji:dict-file" => {
            let name = util::arg_str(args, 0);
            if KUROMOJI_FILES.contains(&name.as_str()) {
                Ok(json!(name))
            } else {
                Ok(Value::Null)
            }
        }
        _ => {
            if let Some(result) = storage::storage_route(app, state, route, args).await {
                return result;
            }
            Err(format!("unknown route {}", route))
        }
    }
}

/// Opens an http(s) or mailto link in the system browser. The WebView ignores window.open
/// for external targets, so every external link in the UI goes through this route.
fn open_external_url(app: &AppHandle, args: &[Value]) -> Result<Value, String> {
    let target = util::arg_str(args, 0);
    let target = target.trim();
    let lower = target.to_ascii_lowercase();
    let allowed = lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:");
    if !allowed || target.chars().any(|c| c.is_control()) {
        return Err("app:open-external only opens http, https or mailto links".into());
    }
    app.opener()
        .open_url(target, None::<&str>)
        .map(|_| json!(true))
        .map_err(|err| format!("Could not open the link: {}", err))
}

fn query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let (k, v) = match pair.split_once('=') {
            Some((k, v)) => (k, v),
            None => (pair, ""),
        };
        if k == key {
            let bytes = v.as_bytes();
            let mut out = Vec::with_capacity(bytes.len());
            let mut i = 0;
            while i < bytes.len() {
                if bytes[i] == b'%' && i + 2 < bytes.len() {
                    let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
                    if let Some(ch) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                        out.push(ch);
                        i += 3;
                        continue;
                    }
                }
                out.push(bytes[i]);
                i += 1;
            }
            return Some(String::from_utf8_lossy(&out).to_string());
        }
    }
    None
}

fn json_response(value: &Value) -> tauri::http::Response<Vec<u8>> {
    let body = serde_json::to_vec(value).unwrap_or_else(|_| b"{\"ok\":false,\"error\":\"encode failed\"}".to_vec());
    tauri::http::Response::builder()
        .status(200)
        .header("Content-Type", "application/json")
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Headers", "*")
        .header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        .header("Access-Control-Allow-Private-Network", "true")
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

/// Large-payload upload for platforms whose custom-scheme handler cannot read POST bodies
/// (WebKit on Linux/macOS): the bridge splits the base64url payload into small query chunks
/// (POST <ipc>/blob?id=<id>&i=<index>&n=<count>&p=<chunk>) and then calls <ipc>/call?b=<id>.
/// Small requests stay on the single-request ?p= path. Windows sends the body directly.
const BLOB_CHUNK_LIMIT: usize = 16384;
const BLOB_TOTAL_LIMIT: usize = 64 * 1024 * 1024;
const BLOB_TTL: Duration = Duration::from_secs(180);

struct PendingBlob {
    parts: std::collections::BTreeMap<u32, String>,
    count: u32,
    size: usize,
    created: std::time::Instant,
}

fn blob_store() -> &'static Mutex<std::collections::HashMap<String, PendingBlob>> {
    static STORE: std::sync::OnceLock<Mutex<std::collections::HashMap<String, PendingBlob>>> = std::sync::OnceLock::new();
    STORE.get_or_init(|| Mutex::new(std::collections::HashMap::new()))
}

fn valid_blob_id(id: &str) -> bool {
    (8..=64).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

fn evict_blobs(store: &mut std::collections::HashMap<String, PendingBlob>) {
    let now = std::time::Instant::now();
    store.retain(|_, blob| now.duration_since(blob.created) < BLOB_TTL);
}

fn store_blob_chunk(query: &str) -> Result<Value, String> {
    let id = query_param(query, "id").unwrap_or_default();
    if !valid_blob_id(&id) {
        return Err("airipc: bad blob id".into());
    }
    let index: u32 = query_param(query, "i").and_then(|v| v.parse().ok()).ok_or("airipc: bad blob index")?;
    let count: u32 = query_param(query, "n").and_then(|v| v.parse().ok()).ok_or("airipc: bad blob count")?;
    let chunk = query_param(query, "p").unwrap_or_default();
    if count == 0 || count > 8192 || index >= count || chunk.len() > BLOB_CHUNK_LIMIT {
        return Err("airipc: bad blob chunk".into());
    }
    let mut store = blob_store().lock().unwrap();
    evict_blobs(&mut store);
    let total: usize = store.values().map(|b| b.size).sum();
    if total + chunk.len() > BLOB_TOTAL_LIMIT {
        return Err("airipc: too many pending uploads".into());
    }
    let blob = store.entry(id).or_insert_with(|| PendingBlob {
        parts: std::collections::BTreeMap::new(),
        count,
        size: 0,
        created: std::time::Instant::now(),
    });
    if blob.count != count {
        return Err("airipc: blob count mismatch".into());
    }
    if let Some(previous) = blob.parts.insert(index, chunk.clone()) {
        blob.size -= previous.len();
    }
    blob.size += chunk.len();
    Ok(json!({ "ok": true, "received": index }))
}

/// Joins the uploaded chunks and decodes the JSON payload. The blob is consumed either way.
fn take_blob_payload(id: &str) -> Option<Value> {
    use base64::Engine;
    if !valid_blob_id(id) {
        return None;
    }
    let blob = {
        let mut store = blob_store().lock().unwrap();
        evict_blobs(&mut store);
        store.remove(id)?
    };
    if blob.count == 0 || blob.count > 8192 || blob.parts.len() != blob.count as usize {
        return None;
    }
    let mut encoded = String::with_capacity(blob.size);
    for index in 0..blob.count {
        encoded.push_str(blob.parts.get(&index)?);
    }
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(encoded.as_bytes())
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
}

/// Bridge transport. The renderer cannot use Tauri's own IPC because the WebView runs with
/// --disable-web-security (its fetch has no Origin header and Tauri's IPC rejects that), so the
/// UI talks to the backend over this small JSON protocol instead:
///   POST /call   {route, args, window} -> {ok, value} | {ok, error}
///   GET  /poll?after=<seq>              -> {events: [{route, args}], last}   (long poll)
async fn handle_ipc_request(app: &AppHandle, label: &str, request: tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    use base64::Engine;
    let (parts, body) = request.into_parts();
    let method = parts.method.as_str().to_ascii_uppercase();
    if method == "OPTIONS" {
        return json_response(&Value::Null);
    }
    let path = parts.uri.path().trim_end_matches('/').to_string();
    let query = parts.uri.query().unwrap_or("").to_string();
    if path.ends_with("/blob") {
        return match store_blob_chunk(&query) {
            Ok(value) => json_response(&value),
            Err(error) => json_response(&json!({ "ok": false, "error": error })),
        };
    }
    if path.ends_with("/call") {
        let payload: Option<Value> = if !body.is_empty() {
            serde_json::from_slice(&body).ok()
        } else if let Some(encoded) = query_param(&query, "p") {
            base64::engine::general_purpose::URL_SAFE_NO_PAD
                .decode(encoded.as_bytes())
                .ok()
                .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        } else if let Some(id) = query_param(&query, "b") {
            take_blob_payload(&id)
        } else {
            None
        };
        let Some(payload) = payload else {
            return json_response(&json!({ "ok": false, "error": "airipc: malformed request" }));
        };
        let Some(route) = payload.get("route").and_then(Value::as_str) else {
            return json_response(&json!({ "ok": false, "error": "airipc: missing route" }));
        };
        let args: Vec<Value> = payload.get("args").and_then(Value::as_array).cloned().unwrap_or_default();
        let sender = if label.is_empty() {
            payload.get("window").and_then(Value::as_str).unwrap_or("main").to_string()
        } else {
            label.to_string()
        };
        let state = app.state::<AppState>();
        return match dispatch(app, state.inner(), &sender, route, &args).await {
            Ok(value) => json_response(&json!({ "ok": true, "value": value })),
            Err(error) => json_response(&json!({ "ok": false, "error": error })),
        };
    }
    if path.ends_with("/poll") {
        let after: u64 = query_param(&query, "after").and_then(|v| v.parse().ok()).unwrap_or(0);
        let timeout: u64 = query_param(&query, "timeout")
            .and_then(|v| v.parse().ok())
            .unwrap_or(15000)
            .min(25000);
        let (events, last) = util::poll_events(after, timeout).await;
        return json_response(&json!({ "events": events, "last": last }));
    }
    json_response(&json!({ "ok": false, "error": "airipc: unknown endpoint" }))
}

fn set_app_icon(app: &AppHandle, args: &[Value]) -> Value {
    use base64::Engine;
    let data = util::arg_str(args, 0);
    let Some(encoded) = data.strip_prefix("data:image/png;base64,") else { return Value::Null; };
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(encoded) else { return Value::Null; };
    let Ok(image) = tauri::image::Image::from_bytes(&bytes) else { return Value::Null; };
    let is_default = args.get(1).and_then(|o| o.get("isDefault")).and_then(Value::as_bool).unwrap_or(false);
    let _ = is_default;
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_icon(image.clone());
    }
    if let Some(tray) = app.tray_by_id("air-tray") {
        let _ = tray.set_icon(Some(image));
    }
    Value::Null
}

#[tauri::command]
async fn air_invoke(app: AppHandle, sender: tauri::WebviewWindow, state: State<'_, AppState>, route: String, args: Vec<Value>) -> Result<Value, String> {
    dispatch(&app, state.inner(), sender.label(), &route, &args).await
}

/// Registers the air:// protocol for the current user so share links open the app.
/// Skipped for cargo target builds so a dev run never steals the scheme from the
/// installed app.
#[cfg(target_os = "windows")]
fn register_url_protocol() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let exe = exe.to_string_lossy().to_string();
    let lower = exe.to_lowercase();
    if lower.contains("\\target\\debug\\") || lower.contains("\\target\\release\\") {
        return;
    }
    let command = format!("\"{}\" \"%1\"", exe);
    let entries: [(&str, &str, &str); 3] = [
        ("HKCU\\Software\\Classes\\air", "", "URL:Air"),
        ("HKCU\\Software\\Classes\\air", "URL Protocol", ""),
        ("HKCU\\Software\\Classes\\air\\shell\\open\\command", "", &command),
    ];
    for (key, name, value) in entries {
        let mut cmd = std::process::Command::new("reg");
        cmd.args(["add", key, "/f"]);
        if name.is_empty() {
            cmd.args(["/ve", "/t", "REG_SZ", "/d", value]);
        } else {
            cmd.args(["/v", name, "/t", "REG_SZ", "/d", value]);
        }
        let _ = cmd.creation_flags(CREATE_NO_WINDOW).output();
    }
}

/// Registers the air:// protocol for the current user so share and sign-in links open the app.
/// Linux: when running from an AppImage (APPIMAGE is set) the XDG desktop entry points at the
/// AppImage file itself, with %u, and becomes the default handler for x-scheme-handler/air;
/// a system-installed binary registers itself. Skipped for cargo target builds so a dev run
/// never steals the scheme from the installed app. Windows keeps its HKCU registration above.
#[cfg(target_os = "linux")]
fn register_url_protocol() {
    let target = match std::env::var_os("APPIMAGE")
        .map(std::path::PathBuf::from)
        .filter(|path| path.is_absolute())
    {
        Some(appimage) => appimage,
        None => match std::env::current_exe() {
            Ok(exe) => {
                let lower = exe.to_string_lossy().to_lowercase();
                if lower.contains("/target/debug/") || lower.contains("/target/release/") {
                    return;
                }
                exe
            }
            Err(_) => return,
        },
    };
    if let Err(error) = util::linux_register_url_scheme(&target) {
        eprintln!("Air: could not register air:// links: {error}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // WebKitGTK only hands GStreamer the URI schemes on its own allowlist plus the ones listed
    // in this variable. Without "air-local" an <audio src="air-local://..."> element (local
    // and saved tracks) is rejected before it ever reaches our protocol handler.
    #[cfg(target_os = "linux")]
    {
        let current = std::env::var("WEBKIT_GST_ALLOWED_URI_PROTOCOLS").unwrap_or_default();
        let has = current.split(',').any(|p| p.trim().eq_ignore_ascii_case("air-local"));
        if !has {
            let next = if current.trim().is_empty() { "air-local".to_string() } else { format!("{},air-local", current) };
            // SAFETY: runs before the Tauri runtime (and therefore WebKit) is created.
            unsafe { std::env::set_var("WEBKIT_GST_ALLOWED_URI_PROTOCOLS", next) };
        }
        // WebKitGTK's DMA-BUF renderer leaves the window blank on some drivers (NVIDIA proprietary,
        // some VMs and remote sessions). Software compositing is slower but renders everywhere;
        // anyone who wants the DMA-BUF path back can set the variable to 0 before launching.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            // SAFETY: same as above, before WebKit is initialised.
            unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
        }
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            window::show_main(app);
            if let Some(target) = args.iter().find_map(|arg| parse_deeplink(arg)) {
                let state = app.state::<AppState>();
                *state.pending_deeplink.lock().unwrap() = Some(target.clone());
                util::emit(app, "deeplink:open", vec![target]);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![air_invoke])
        .register_asynchronous_uri_scheme_protocol("airipc", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let label = ctx.webview_label().to_string();
            tauri::async_runtime::spawn(async move {
                let response = handle_ipc_request(&app, &label, request).await;
                responder.respond(response);
            });
        })
        .register_asynchronous_uri_scheme_protocol("air-local", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                let response = protocols::handle_air_local(&app, request).await;
                responder.respond(response);
            });
        })
        .register_asynchronous_uri_scheme_protocol("air-local-dict", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                let response = protocols::handle_air_dict(&app, request).await;
                responder.respond(response);
            });
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| util::home_dir().join(".air"));
            let _ = std::fs::create_dir_all(&data_dir);

            let http = reqwest::Client::builder()
                .timeout(Duration::from_secs(30))
                .connect_timeout(Duration::from_secs(12))
                .user_agent(format!("Air/{}", util::APP_VERSION))
                .build()?;
            let default_root = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| data_dir.clone());
            let storage_root = storage::apply_pending(&data_dir, &default_root);
            let sessions = auth::load_sessions(&data_dir);
            let prefs = window::WindowPrefs::load(&data_dir);
            let overlay_state = overlay::OverlayState::load(&data_dir);
            let pending = std::env::args().find_map(|arg| parse_deeplink(&arg));
            // The worker keeps its own webview profile so it does not inherit the main window's
            // --disable-web-security / autoplay browser flags.
            let worker_data = storage_root.join("EBWebViewWorker");

            app.manage(AppState {
                http,
                data_dir,
                storage_root,
                storage_approved: Mutex::new(None),
                last_saved_export: Mutex::new(None),
                sessions: Mutex::new(sessions),
                oauth: Mutex::new(OAuthState { generation: 0, pending: false, cancel: None, verifier: None, result: None }),
                window: Mutex::new(prefs),
                overlay: Mutex::new(overlay_state),
                pending_deeplink: Mutex::new(pending),
                discord: discord::DiscordManager::new(),
                shared_air: shared_air::Hub::new(handle.clone()),
                youtube: youtube_worker::YouTubeWorker::new(handle.clone(), worker_data),
            });

            // The sign-in callback listener stays up for the app's lifetime so OAuth and
            // email confirmation / recovery links are handled whenever they arrive.
            auth::start_loopback_server(handle.clone());
            #[cfg(any(target_os = "windows", target_os = "linux"))]
            std::thread::spawn(register_url_protocol);
            updater::spawn_startup_check(&handle);

            if tray_library_available() {
                if let Err(error) = build_tray(app) {
                    eprintln!("Air: tray icon unavailable: {error}");
                }
            } else {
                eprintln!("Air: tray icon skipped (libayatana-appindicator3-1 / libappindicator-gtk3 is not installed)");
            }

            let state = app.state::<AppState>();
            let main = window::create_main_window(&handle, &state)?;
            let h = handle.clone();
            main.on_window_event(move |event| match event {
                WindowEvent::Resized(_) => window::on_window_event(&h, &h.state::<AppState>(), "resized"),
                WindowEvent::Moved(_) => window::on_window_event(&h, &h.state::<AppState>(), "moved"),
                WindowEvent::Focused(focused) => {
                    if *focused {
                        window::on_window_event(&h, &h.state::<AppState>(), "focused");
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    window::request_close(&h, &h.state::<AppState>());
                }
                _ => {}
            });

            overlay::init(&handle);

            let restore_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                auth::restore_supabase_session(restore_handle).await;
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Air");
}

#[allow(dead_code)]
fn _keep_map_type(_m: Map<String, Value>) {}
