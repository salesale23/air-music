use crate::util::{arg_str, arg_value, emit, read_json, write_json};
use crate::{compositor, window, AppState};
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const OVERLAY_TITLE: &str = "Air Overlay";
const DEFAULT_WIDTH: f64 = 320.0;
const CARD_BASE_HEIGHT: f64 = 56.0;
const LYRICS_TRAY_HEIGHT: f64 = 46.0;
const SCREEN_EDGE_GAP: f64 = 20.0;
const DEFAULT_SHORTCUT: &str = "Alt+Shift+O";
const DEFAULT_LIKE_SHORTCUT: &str = "Alt+Shift+L";
const MEDIA_ACTIONS: [&str; 9] = [
    "playPause",
    "nextTrack",
    "prevTrack",
    "seekForward",
    "seekBackward",
    "volumeUp",
    "volumeDown",
    "toggleMute",
    "showMainWindow",
];
const SETTING_KEYS: [&str; 12] = [
    "enabled",
    "position",
    "shortcut",
    "likeShortcut",
    "mediaShortcuts",
    "volumeHoldRepeats",
    "autoShowOnMinimize",
    "showOverlayOnMinimize",
    "alwaysOnTop",
    "autoShowOnBlur",
    "rememberPosition",
    "customPosition",
];

pub struct OverlayState {
    pub settings: Map<String, Value>,
    pub authenticated: bool,
    pub snapshot: Option<Value>,
    pub visible: bool,
    pub auto_opened: bool,
    pub lyrics_open: bool,
    pub shortcuts_halted: bool,
    pub shortcut_status: Map<String, Value>,
}

impl OverlayState {
    fn defaults() -> Map<String, Value> {
        let mut m = Map::new();
        m.insert("enabled".into(), json!(true));
        m.insert("position".into(), json!("top-center"));
        m.insert("shortcut".into(), json!(DEFAULT_SHORTCUT));
        m.insert("likeShortcut".into(), json!(DEFAULT_LIKE_SHORTCUT));
        m.insert("autoShowOnMinimize".into(), json!(true));
        m.insert("showOverlayOnMinimize".into(), json!(true));
        m.insert("alwaysOnTop".into(), json!(true));
        m.insert("autoShowOnBlur".into(), json!(false));
        m.insert("rememberPosition".into(), json!(false));
        m.insert("customPosition".into(), Value::Null);
        m
    }

    pub fn load(data_dir: &std::path::Path) -> Self {
        let mut settings = Self::defaults();
        if let Some(Value::Object(saved)) = read_json(&overlay_path(data_dir)) {
            for key in SETTING_KEYS {
                if let Some(value) = saved.get(key) {
                    settings.insert(key.to_string(), value.clone());
                }
            }
        }
        Self {
            settings,
            authenticated: false,
            snapshot: None,
            visible: false,
            auto_opened: false,
            lyrics_open: false,
            shortcuts_halted: false,
            shortcut_status: Map::new(),
        }
    }

    fn save(&self, data_dir: &std::path::Path) {
        let _ = write_json(&overlay_path(data_dir), &Value::Object(self.settings.clone()));
    }

    fn flag(&self, key: &str, fallback: bool) -> bool {
        self.settings.get(key).and_then(Value::as_bool).unwrap_or(fallback)
    }

    fn text(&self, key: &str) -> String {
        self.settings.get(key).and_then(Value::as_str).unwrap_or("").to_string()
    }
}

fn overlay_path(data_dir: &std::path::Path) -> PathBuf {
    data_dir.join("overlay-settings.json")
}

fn overlay_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("overlay")
}

fn window_height(lyrics_open: bool) -> f64 {
    if lyrics_open { CARD_BASE_HEIGHT + LYRICS_TRAY_HEIGHT } else { CARD_BASE_HEIGHT }
}

fn has_track(snapshot: &Value) -> bool {
    snapshot.get("track").map(|t| !t.is_null()).unwrap_or(false)
}

fn position_overlay(app: &AppHandle, frame: &WebviewWindow, settings: &Map<String, Value>, height: f64) {
    let monitor = frame
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return; };
    let scale = monitor.scale_factor().max(0.1);
    let area = monitor.work_area();
    let ax = area.position.x as f64 / scale;
    let ay = area.position.y as f64 / scale;
    let aw = area.size.width as f64 / scale;
    let _ = height;
    let remember = settings.get("rememberPosition").and_then(Value::as_bool).unwrap_or(false);
    if remember {
        if let Some(pos) = settings.get("customPosition").and_then(Value::as_object) {
            let x = pos.get("x").and_then(Value::as_f64);
            let y = pos.get("y").and_then(Value::as_f64);
            if let (Some(x), Some(y)) = (x, y) {
                let _ = frame.set_position(LogicalPosition::new(x, y));
                return;
            }
        }
    }
    let placement = settings.get("position").and_then(Value::as_str).unwrap_or("top-center");
    let x = match placement {
        "top-left" => ax + SCREEN_EDGE_GAP,
        "top-right" => ax + aw - DEFAULT_WIDTH - SCREEN_EDGE_GAP,
        _ => ax + (aw - DEFAULT_WIDTH) / 2.0,
    };
    let y = ay + SCREEN_EDGE_GAP;
    let _ = frame.set_position(LogicalPosition::new(x, y));
}

fn create_overlay_window(app: &AppHandle, state: &AppState) -> Option<WebviewWindow> {
    let (settings, height) = {
        let ov = state.overlay.lock().unwrap();
        (ov.settings.clone(), window_height(ov.lyrics_open))
    };
    let boot = window::boot_script(state, "overlay");
    let mut builder = WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("index.html#/overlay".into()))
        .data_directory(state.storage_root.join("EBWebView"))
        .title(OVERLAY_TITLE)
        .inner_size(DEFAULT_WIDTH, height)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(settings.get("alwaysOnTop").and_then(Value::as_bool).unwrap_or(true))
        .focused(false)
        .visible(false)
        .initialization_script(&boot);
    #[cfg(windows)]
    {
        builder = builder.additional_browser_args(&window::windows_browser_args());
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    }
    let frame = builder.build().ok()?;
    position_overlay(app, &frame, &settings, height);
    Some(frame)
}

fn show_overlay(app: &AppHandle, state: &AppState, auto_opened: bool) -> bool {
    let (allowed, snapshot, always_on_top, height) = {
        let ov = state.overlay.lock().unwrap();
        (
            ov.authenticated && ov.flag("enabled", true),
            ov.snapshot.clone(),
            ov.flag("alwaysOnTop", true),
            window_height(ov.lyrics_open),
        )
    };
    if !allowed {
        return false;
    }
    let Some(snapshot) = snapshot else { return false; };
    if !has_track(&snapshot) {
        return false;
    }
    let frame = match overlay_window(app) {
        Some(frame) => frame,
        None => match create_overlay_window(app, state) {
            Some(frame) => frame,
            None => return false,
        },
    };
    let settings = state.overlay.lock().unwrap().settings.clone();
    // On Hyprland/Sway (native Wayland) a client cannot position its own windows: the overlay is
    // placed through the compositor bridge instead. Everywhere else Tauri positions it.
    let compositor_bridge = compositor::active().is_some();
    let _ = frame.set_size(LogicalSize::new(DEFAULT_WIDTH, height));
    if compositor_bridge {
        if !state.overlay.lock().unwrap().visible {
            compositor::capture_focus();
        }
    } else {
        position_overlay(app, &frame, &settings, height);
    }
    let _ = frame.set_always_on_top(always_on_top);
    let _ = frame.show();
    if compositor_bridge {
        let anchor = settings.get("position").and_then(Value::as_str).unwrap_or("top-center");
        let _ = compositor::place_overlay(OVERLAY_TITLE, compositor::Anchor::parse(anchor), always_on_top, DEFAULT_WIDTH, SCREEN_EDGE_GAP);
    }
    {
        let mut ov = state.overlay.lock().unwrap();
        ov.visible = true;
        ov.auto_opened = auto_opened;
    }
    emit(app, "overlay:visibility", vec![json!(true)]);
    emit(app, "overlay:state", vec![snapshot]);
    true
}

pub fn close_overlay(app: &AppHandle, state: &AppState) {
    let was_visible = {
        let mut ov = state.overlay.lock().unwrap();
        ov.visible = false;
        ov.auto_opened = false;
        ov.lyrics_open = false;
        std::mem::replace(&mut ov.visible, false)
    };
    if was_visible {
        emit(app, "overlay:visibility", vec![json!(false)]);
    }
    if let Some(frame) = overlay_window(app) {
        let _ = frame.destroy();
    }
}

fn toggle_overlay(app: &AppHandle, state: &AppState) -> bool {
    let (authenticated, enabled, visible) = {
        let ov = state.overlay.lock().unwrap();
        (ov.authenticated, ov.flag("enabled", true), ov.visible)
    };
    if !authenticated || !enabled {
        close_overlay(app, state);
        return false;
    }
    if visible && overlay_window(app).is_some() {
        close_overlay(app, state);
        return false;
    }
    show_overlay(app, state, false)
}

pub fn on_main_minimized(app: &AppHandle) {
    let state = app.state::<AppState>();
    let (authenticated, enabled, auto_show, show_on_minimize, visible) = {
        let ov = state.overlay.lock().unwrap();
        (
            ov.authenticated,
            ov.flag("enabled", true),
            ov.flag("autoShowOnMinimize", true),
            ov.flag("showOverlayOnMinimize", true),
            ov.visible,
        )
    };
    if authenticated && enabled && auto_show && show_on_minimize && !visible {
        show_overlay(app, &state, true);
    }
}

pub fn on_main_restored(app: &AppHandle) {
    let state = app.state::<AppState>();
    let should_close = {
        let ov = state.overlay.lock().unwrap();
        ov.visible && ov.auto_opened
    };
    if should_close {
        close_overlay(app, &state);
    }
}

pub fn on_signed_out(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut ov = state.overlay.lock().unwrap();
        ov.authenticated = false;
        ov.snapshot = None;
    }
    close_overlay(app, &state);
}

// ---------------------------------------------------------------------------
// Global shortcuts
// ---------------------------------------------------------------------------

fn media_command(action: &str) -> Value {
    match action {
        "playPause" => json!({ "type": "togglePlay" }),
        "nextTrack" => json!({ "type": "next" }),
        "prevTrack" => json!({ "type": "prev" }),
        "seekForward" => json!({ "type": "seekBy", "payload": { "deltaMs": 5000 } }),
        "seekBackward" => json!({ "type": "seekBy", "payload": { "deltaMs": -5000 } }),
        "volumeUp" => json!({ "type": "volumeUp" }),
        "volumeDown" => json!({ "type": "volumeDown" }),
        "toggleMute" => json!({ "type": "toggleMute" }),
        _ => Value::Null,
    }
}

fn handle_hotkey(app: &AppHandle, action: &str) {
    let state = app.state::<AppState>();
    let (authenticated, halted) = {
        let ov = state.overlay.lock().unwrap();
        (ov.authenticated, ov.shortcuts_halted)
    };
    if !authenticated || halted {
        return;
    }
    match action {
        "toggleOverlay" => {
            toggle_overlay(app, &state);
        }
        "quickLikeSong" => {
            emit(app, "overlay:action", vec![json!({ "type": "like", "payload": { "fromGlobalShortcut": true } })]);
        }
        "showMainWindow" => {
            window::show_main(app);
        }
        other => {
            let command = media_command(other);
            if !command.is_null() {
                emit(app, "overlay:action", vec![command]);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Wayland compositor action pipe (Hyprland / Sway)
// ---------------------------------------------------------------------------

static COMPOSITOR_APP: OnceLock<AppHandle> = OnceLock::new();

/// Short, shell-safe action name used inside the compositor binding command.
fn compositor_action(slot: &str) -> Option<&'static str> {
    Some(match slot {
        "toggleOverlay" => "toggle-overlay",
        "quickLikeSong" => "quick-like",
        "playPause" => "play-pause",
        "nextTrack" => "next-track",
        "prevTrack" => "prev-track",
        "seekForward" => "seek-forward",
        "seekBackward" => "seek-backward",
        "volumeUp" => "volume-up",
        "volumeDown" => "volume-down",
        "toggleMute" => "toggle-mute",
        "showMainWindow" => "show-main",
        _ => return None,
    })
}

fn slot_from_compositor_action(action: &str) -> Option<&'static str> {
    let slots = [
        "toggleOverlay",
        "quickLikeSong",
        "playPause",
        "nextTrack",
        "prevTrack",
        "seekForward",
        "seekBackward",
        "volumeUp",
        "volumeDown",
        "toggleMute",
        "showMainWindow",
    ];
    slots.into_iter().find(|slot| compositor_action(slot) == Some(action))
}

/// Called from the command-pipe reader thread when a compositor binding fires.
fn compositor_action_received(action: &str) {
    let Some(app) = COMPOSITOR_APP.get() else { return; };
    if let Some(slot) = slot_from_compositor_action(action) {
        handle_hotkey(app, slot);
    }
}

fn register_hotkeys(app: &AppHandle, state: &AppState) {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();
    compositor::unbind_all();
    let (enabled, shortcut, like, media) = {
        let ov = state.overlay.lock().unwrap();
        let media = ov.settings.get("mediaShortcuts").and_then(Value::as_object).cloned().unwrap_or_default();
        (ov.flag("enabled", true), ov.text("shortcut"), ov.text("likeShortcut"), media)
    };
    let mut status = Map::new();
    if enabled {
        let mut slots: Vec<(String, String)> = vec![
            ("toggleOverlay".to_string(), shortcut.trim().to_string()),
            ("quickLikeSong".to_string(), like.trim().to_string()),
        ];
        for action in MEDIA_ACTIONS {
            let value = media.get(action).and_then(Value::as_str).unwrap_or("").trim().to_string();
            slots.push((action.to_string(), value));
        }
        for (slot, accelerator) in slots {
            if accelerator.is_empty() {
                continue;
            }
            // Hyprland/Sway: bind in the compositor first; other sessions (X11, Windows) and a
            // refused compositor bind fall through to the global-shortcut plugin.
            let compositor_bound = compositor_action(&slot)
                .and_then(compositor::action_command)
                .map(|command| compositor::bind_shortcut(&slot, accelerator.as_str(), &command))
                .unwrap_or(false);
            if compositor_bound {
                status.insert(slot, json!("ok"));
                continue;
            }
            let action = slot.clone();
            let outcome = manager.on_shortcut(accelerator.as_str(), move |app, _shortcut, event| {
                if event.state() == ShortcutState::Pressed {
                    handle_hotkey(app, &action);
                }
            });
            let state_label = match outcome {
                Ok(()) => "ok",
                Err(err) => {
                    let text = err.to_string().to_ascii_lowercase();
                    if text.contains("already") || text.contains("taken") || text.contains("register") && !text.contains("parse") {
                        "taken"
                    } else {
                        "invalid"
                    }
                }
            };
            status.insert(slot, json!(state_label));
        }
    }
    {
        let mut ov = state.overlay.lock().unwrap();
        ov.shortcut_status = status.clone();
    }
    emit(app, "shortcuts:status", vec![Value::Object(status)]);
}

/// Registers hotkeys from the persisted overlay settings at startup.
pub fn init(app: &AppHandle) {
    let state = app.state::<AppState>();
    let _ = COMPOSITOR_APP.set(app.clone());
    // Creates the action FIFO on Hyprland/Sway; no-op elsewhere.
    compositor::prepare(compositor_action_received);
    register_hotkeys(app, &state);
    // warm boot for the overlay auth flag: the main window reports it on mount.
}

// ---------------------------------------------------------------------------
// Settings updates and action relay
// ---------------------------------------------------------------------------

fn update_settings(app: &AppHandle, state: &AppState, patch: &Value) {
    let Some(patch) = patch.as_object() else { return; };
    let mut hotkeys_changed = false;
    let mut appearance_changed = false;
    {
        let mut ov = state.overlay.lock().unwrap();
        for key in SETTING_KEYS {
            if let Some(value) = patch.get(key) {
                if key == "position" {
                    if !matches!(value.as_str(), Some("top-left") | Some("top-center") | Some("top-right")) {
                        continue;
                    }
                }
                if key == "enabled" && !value.is_boolean() { continue; }
                if key == "shortcut" || key == "likeShortcut" || key == "mediaShortcuts" {
                    hotkeys_changed = true;
                }
                if key == "enabled" {
                    hotkeys_changed = true;
                }
                if matches!(key, "position" | "alwaysOnTop" | "rememberPosition" | "customPosition") {
                    appearance_changed = true;
                }
                ov.settings.insert(key.to_string(), value.clone());
            }
        }
        ov.save(&state.data_dir);
    }
    if hotkeys_changed {
        register_hotkeys(app, state);
    }
    let (enabled, visible) = {
        let ov = state.overlay.lock().unwrap();
        (ov.flag("enabled", true), ov.visible)
    };
    if !enabled {
        close_overlay(app, state);
    } else if appearance_changed && visible {
        let (settings, height) = {
            let ov = state.overlay.lock().unwrap();
            (ov.settings.clone(), window_height(ov.lyrics_open))
        };
        if let Some(frame) = overlay_window(app) {
            let _ = frame.set_always_on_top(settings.get("alwaysOnTop").and_then(Value::as_bool).unwrap_or(true));
            let _ = frame.set_size(LogicalSize::new(DEFAULT_WIDTH, height));
            position_overlay(app, &frame, &settings, height);
        }
    }
    let normalized = {
        let ov = state.overlay.lock().unwrap();
        Value::Object(ov.settings.clone())
    };
    emit(app, "overlay:settings-changed", vec![normalized]);
}

fn set_lyrics_tray(app: &AppHandle, state: &AppState, open: bool) {
    let height = window_height(open);
    {
        let mut ov = state.overlay.lock().unwrap();
        ov.lyrics_open = open;
    }
    if let Some(frame) = overlay_window(app) {
        let _ = frame.set_size(LogicalSize::new(DEFAULT_WIDTH, height));
        let _ = height;
    }
}

fn save_dragged_position(app: &AppHandle, state: &AppState) {
    let remember = {
        let ov = state.overlay.lock().unwrap();
        ov.flag("rememberPosition", false)
    };
    if !remember {
        return;
    }
    let Some(frame) = overlay_window(app) else { return; };
    let (Ok(pos), Ok(size)) = (frame.outer_position(), frame.outer_size()) else { return; };
    let scale = frame.scale_factor().unwrap_or(1.0).max(0.1);
    let x = (pos.x as f64 / scale).round();
    let y = (pos.y as f64 / scale).round();
    let _ = size;
    let settings = {
        let mut ov = state.overlay.lock().unwrap();
        ov.settings.insert("customPosition".into(), json!({ "x": x, "y": y }));
        ov.save(&state.data_dir);
        Value::Object(ov.settings.clone())
    };
    emit(app, "overlay:settings-changed", vec![settings]);
}

fn save_snapshot(app: &AppHandle, state: &AppState, snapshot: Value) {
    let (authenticated, visible) = {
        let ov = state.overlay.lock().unwrap();
        (ov.authenticated, ov.visible)
    };
    if !authenticated || !snapshot.is_object() {
        return;
    }
    let no_track = !has_track(&snapshot);
    {
        let mut ov = state.overlay.lock().unwrap();
        ov.snapshot = Some(snapshot.clone());
    }
    if no_track {
        if visible {
            close_overlay(app, state);
        }
        return;
    }
    if visible && overlay_window(app).is_some() {
        emit(app, "overlay:state", vec![snapshot]);
    }
}

fn dispatch_action(app: &AppHandle, state: &AppState, from_overlay: bool, command: &Value) {
    let Some(kind) = command.get("type").and_then(Value::as_str) else { return; };
    match kind {
        "dragStart" => {
            if from_overlay {
                if let Some(frame) = overlay_window(app) {
                    let _ = frame.start_dragging();
                }
            }
        }
        "dragEnd" => {
            if from_overlay {
                save_dragged_position(app, state);
            }
        }
        "lyricsTray" => {
            if from_overlay {
                let open = command.pointer("/payload/open").and_then(Value::as_bool).unwrap_or(false);
                set_lyrics_tray(app, state, open);
            }
        }
        "closeOverlay" => close_overlay(app, state),
        "focusMainWindow" => window::show_main(app),
        _ => {
            if from_overlay {
                emit(app, "overlay:action", vec![command.clone()]);
            }
        }
    }
}

pub fn overlay_route(app: &AppHandle, state: &AppState, sender: &str, route: &str, args: &[Value]) -> Result<Value, String> {
    match route {
        "overlay:update-settings" => {
            let patch = arg_value(args, 0).cloned().unwrap_or(Value::Null);
            update_settings(app, state, &patch);
            Ok(Value::Null)
        }
        "overlay:update-state" => {
            let snapshot = arg_value(args, 0).cloned().unwrap_or(Value::Null);
            save_snapshot(app, state, snapshot);
            Ok(Value::Null)
        }
        "overlay:ready" | "overlay:warm" => Ok(Value::Null),
        "overlay:toggle" => Ok(json!(toggle_overlay(app, state))),
        "overlay:is-open" => {
            let open = overlay_window(app).map(|f| f.is_visible().unwrap_or(false)).unwrap_or(false);
            Ok(json!(open))
        }
        "overlay:close" => {
            close_overlay(app, state);
            Ok(Value::Null)
        }
        "overlay:get-initial-state" => {
            let ov = state.overlay.lock().unwrap();
            if !ov.authenticated {
                return Ok(Value::Null);
            }
            let Some(snapshot) = ov.snapshot.clone() else { return Ok(Value::Null); };
            let mut out = snapshot;
            if let Some(obj) = out.as_object_mut() {
                obj.insert("visible".into(), json!(ov.visible));
            }
            Ok(out)
        }
        "overlay:send-action" => {
            let command = arg_value(args, 0).cloned().unwrap_or(Value::Null);
            dispatch_action(app, state, sender == "overlay", &command);
            Ok(Value::Null)
        }
        "overlay:pause-shortcuts" => {
            let halted = args.first().and_then(Value::as_bool).unwrap_or(false);
            state.overlay.lock().unwrap().shortcuts_halted = halted;
            Ok(Value::Null)
        }
        "overlay:set-authenticated" => {
            let auth = args.first().and_then(Value::as_bool).unwrap_or(false);
            {
                let mut ov = state.overlay.lock().unwrap();
                ov.authenticated = auth;
                if !auth {
                    ov.snapshot = None;
                }
            }
            if !auth {
                close_overlay(app, state);
            }
            Ok(Value::Null)
        }
        "shortcuts:get-status" => {
            let status = state.overlay.lock().unwrap().shortcut_status.clone();
            Ok(Value::Object(status))
        }
        "shortcuts:sync" => {
            register_hotkeys(app, state);
            Ok(Value::Null)
        }
        _ => Err(format!("unknown route {}", route)),
    }
}

#[allow(dead_code)]
fn _unused(args: &[Value]) -> String {
    arg_str(args, 0)
}
