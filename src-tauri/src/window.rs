use crate::util::{arg_str, arg_value, emit, read_json, write_json};
use crate::{overlay, AppState};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[derive(Clone)]
pub struct WindowPrefs {
    pub remember: bool,
    pub bounds: Option<[f64; 4]>,
    pub maximized: bool,
    pub close_action: String,
    pub show_overlay_on_minimize: bool,
}

impl Default for WindowPrefs {
    fn default() -> Self {
        Self {
            remember: false,
            bounds: None,
            maximized: false,
            close_action: "exit".to_string(),
            show_overlay_on_minimize: true,
        }
    }
}

fn prefs_path(data_dir: &Path) -> PathBuf {
    data_dir.join("window-state.json")
}

impl WindowPrefs {
    pub fn load(data_dir: &Path) -> Self {
        let Some(raw) = read_json(&prefs_path(data_dir)) else { return Self::default(); };
        let remember = raw.get("remember").and_then(Value::as_bool).unwrap_or(false);
        let close_action = match raw.get("closeAction") {
            Some(Value::String(s)) if s == "minimize-to-tray" => "minimize-to-tray".to_string(),
            _ => "exit".to_string(),
        };
        let show_overlay_on_minimize = raw.get("showOverlayOnMinimize").and_then(Value::as_bool).unwrap_or(true);
        let bounds = raw.get("bounds").and_then(|b| {
            let arr = b.as_array()?;
            if arr.len() != 4 { return None; }
            let nums: Vec<f64> = arr.iter().filter_map(Value::as_f64).collect();
            if nums.len() == 4 { Some([nums[0], nums[1], nums[2], nums[3]]) } else { None }
        });
        let maximized = raw.get("maximized").and_then(Value::as_bool).unwrap_or(false);
        if remember {
            Self { remember, bounds, maximized, close_action, show_overlay_on_minimize }
        } else {
            Self { remember, bounds: None, maximized: false, close_action, show_overlay_on_minimize }
        }
    }

    pub fn save(&self, data_dir: &Path) {
        let mut out = serde_json::Map::new();
        out.insert("remember".into(), json!(self.remember));
        out.insert("closeAction".into(), json!(self.close_action));
        out.insert("showOverlayOnMinimize".into(), json!(self.show_overlay_on_minimize));
        if self.remember {
            if let Some(b) = self.bounds {
                out.insert("bounds".into(), json!({ "x": b[0], "y": b[1], "width": b[2], "height": b[3] }));
            }
            out.insert("maximized".into(), json!(self.maximized));
        }
        let _ = write_json(&prefs_path(data_dir), &Value::Object(out));
    }
}

pub fn platform_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    }
}

pub fn boot_script(state: &AppState, label: &str) -> String {
    let (session, youtube) = {
        let sessions = state.sessions.lock().unwrap();
        (sessions.session.clone(), sessions.youtube.clone())
    };
    let payload = json!({
        "platform": platform_name(),
        "windowLabel": label,
        "isHyprland": crate::compositor::is_hyprland(),
        "authSession": session.unwrap_or(Value::Null),
        "youtubeAuthSession": youtube.unwrap_or(Value::Null),
    });
    format!("window.__AIR_BOOT__ = {};", payload)
}

#[cfg(windows)]
pub fn windows_browser_args() -> String {
    let defaults = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-web-security --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";
    match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
        Ok(extra) if !extra.trim().is_empty() => format!("{} {}", defaults, extra.trim()),
        _ => defaults.to_string(),
    }
}

pub fn create_main_window(app: &AppHandle, state: &AppState) -> tauri::Result<WebviewWindow> {
    let prefs = state.window.lock().unwrap().clone();
    let boot = boot_script(state, "main");
    let webview_data = state.storage_root.join("EBWebView");
    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .data_directory(webview_data)
        .title("Air")
        .inner_size(1200.0, 780.0)
        .min_inner_size(1100.0, 705.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .center()
        .visible(true)
        .maximized(true)
        .initialization_script(&boot);
    #[cfg(windows)]
    {
        builder = builder.additional_browser_args(&windows_browser_args());
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.hidden_title(true);
    }
    if let Some([x, y, w, h]) = prefs.bounds {
        builder = builder.inner_size(w.max(1100.0), h.max(705.0)).position(x, y);
    }
    let window = builder.build()?;
    // Air opens filling the screen on every launch (see the .maximized(true)
    // above). Leaving the maximized state afterwards works as usual through
    // the title bar button and the window: routes.
    if !window.is_maximized().unwrap_or(false) {
        let _ = window.maximize();
    }
    Ok(window)
}

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

pub fn show_main(app: &AppHandle) {
    let Some(window) = main_window(app) else { return; };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_skip_taskbar(false);
    let _ = window.set_focus();
    emit_state(app, &window);
    emit(app, "window:restored", vec![]);
}

pub fn emit_state(app: &AppHandle, window: &WebviewWindow) {
    let is_maximized = window.is_maximized().unwrap_or(false);
    let is_fullscreen = window.is_fullscreen().unwrap_or(false);
    let is_visible = window.is_visible().unwrap_or(true);
    emit(
        app,
        "window:state-changed",
        vec![json!({ "isMaximized": is_maximized, "isFullScreen": is_fullscreen, "isVisible": is_visible })],
    );
}

fn save_bounds(app: &AppHandle, state: &AppState, window: &WebviewWindow) {
    let remember = state.window.lock().unwrap().remember;
    if !remember {
        return;
    }
    let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) else { return; };
    let scale = window.scale_factor().unwrap_or(1.0).max(0.1);
    let x = pos.x as f64 / scale;
    let y = pos.y as f64 / scale;
    let w = size.width as f64 / scale;
    let h = size.height as f64 / scale;
    if w < 200.0 || h < 200.0 {
        return;
    }
    let minimized = window.is_minimized().unwrap_or(false);
    let maximized = window.is_maximized().unwrap_or(false);
    if minimized {
        return;
    }
    let mut prefs = state.window.lock().unwrap();
    if maximized {
        prefs.maximized = true;
    } else {
        prefs.bounds = Some([x, y, w, h]);
        prefs.maximized = false;
    }
    prefs.save(&state.data_dir);
    let _ = app;
}

/// Hides the main window to the tray (closeAction = minimize-to-tray).
pub fn hide_to_tray(app: &AppHandle) {
    let Some(window) = main_window(app) else { return; };
    let _ = window.hide();
    #[cfg(windows)]
    {
        let _ = window.set_skip_taskbar(true);
    }
    emit_state(app, &window);
}

/// The window's close button: hide to tray or quit, depending on the preference.
pub fn request_close(app: &AppHandle, state: &AppState) {
    let action = state.window.lock().unwrap().close_action.clone();
    if action == "minimize-to-tray" {
        hide_to_tray(app);
    } else {
        app.exit(0);
    }
}

pub fn minimize_main(app: &AppHandle, state: &AppState) {
    let Some(window) = main_window(app) else { return; };
    let _ = window.minimize();
    emit(app, "window:minimized", vec![]);
    let show_overlay = state.window.lock().unwrap().show_overlay_on_minimize;
    if show_overlay {
        overlay::on_main_minimized(app);
    }
}

pub fn toggle_maximize(app: &AppHandle) {
    let Some(window) = main_window(app) else { return; };
    #[cfg(target_os = "macos")]
    {
        let full = window.is_fullscreen().unwrap_or(false);
        let _ = window.set_fullscreen(!full);
    }
    #[cfg(not(target_os = "macos"))]
    {
        let max = window.is_maximized().unwrap_or(false);
        if max {
            let _ = window.unmaximize();
        } else {
            let _ = window.maximize();
        }
    }
    emit_state(app, &window);
}

pub fn toggle_fullscreen(app: &AppHandle) {
    let Some(window) = main_window(app) else { return; };
    let full = window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(!full);
    emit_state(app, &window);
}

/// Called from the window event hook for Resized / Moved / Focused events.
pub fn on_window_event(app: &AppHandle, state: &AppState, event_name: &str) {
    let Some(window) = main_window(app) else { return; };
    match event_name {
        "resized" | "moved" => {
            save_bounds(app, state, &window);
            emit_state(app, &window);
        }
        "focused" => {
            let _ = window.set_skip_taskbar(false);
        }
        _ => {}
    }
}

pub fn window_route(app: &AppHandle, state: &AppState, route: &str, args: &[Value]) -> Result<Value, String> {
    let Some(window) = main_window(app) else { return Err("main window is not available".into()); };
    match route {
        "window:minimize" => {
            minimize_main(app, state);
            Ok(Value::Null)
        }
        "window:toggle-maximize" => {
            toggle_maximize(app);
            Ok(Value::Null)
        }
        "window:toggle-fullscreen" => {
            toggle_fullscreen(app);
            Ok(Value::Null)
        }
        "window:close" => {
            request_close(app, state);
            Ok(Value::Null)
        }
        "window:is-maximized" => Ok(json!(window.is_maximized().unwrap_or(false))),
        "window:is-fullscreen" => Ok(json!(window.is_fullscreen().unwrap_or(false))),
        "window:get-remember-bounds" => Ok(json!(state.window.lock().unwrap().remember)),
        "window:set-remember-bounds" => {
            let on = args.first().and_then(Value::as_bool).unwrap_or(false);
            {
                let mut prefs = state.window.lock().unwrap();
                prefs.remember = on;
                if !on {
                    prefs.bounds = None;
                    prefs.maximized = false;
                }
                prefs.save(&state.data_dir);
            }
            if on {
                save_bounds(app, state, &window);
            }
            Ok(json!(on))
        }
        "window:get-close-action" => Ok(json!(state.window.lock().unwrap().close_action)),
        "window:set-close-action" => {
            let action = match arg_str(args, 0).as_str() {
                "minimize-to-tray" => "minimize-to-tray",
                _ => "exit",
            };
            let mut prefs = state.window.lock().unwrap();
            prefs.close_action = action.to_string();
            prefs.save(&state.data_dir);
            Ok(json!(action))
        }
        "window:get-show-overlay-on-minimize" => Ok(json!(state.window.lock().unwrap().show_overlay_on_minimize)),
        "window:set-show-overlay-on-minimize" => {
            let on = args.first().and_then(Value::as_bool).unwrap_or(true);
            let mut prefs = state.window.lock().unwrap();
            prefs.show_overlay_on_minimize = on;
            prefs.save(&state.data_dir);
            Ok(json!(on))
        }
        "window:presence" => Ok(Value::Null),
        "window:drag-start" => {
            let _ = window.start_dragging();
            Ok(Value::Null)
        }
        "window:drag-move" => {
            // The OS drag loop started by window:drag-start moves the window natively.
            let _ = arg_value(args, 0);
            Ok(Value::Null)
        }
        "window:drag-end" => Ok(Value::Null),
        // Linux resize grips: a decorations:false GTK window has no native border to grab, so
        // the renderer's edge strips call this and GTK runs its normal resize drag loop.
        "window:resize-start" => {
            let direction = match arg_str(args, 0).as_str() {
                "n" => tauri_runtime::ResizeDirection::North,
                "s" => tauri_runtime::ResizeDirection::South,
                "e" => tauri_runtime::ResizeDirection::East,
                "w" => tauri_runtime::ResizeDirection::West,
                "ne" => tauri_runtime::ResizeDirection::NorthEast,
                "nw" => tauri_runtime::ResizeDirection::NorthWest,
                "se" => tauri_runtime::ResizeDirection::SouthEast,
                "sw" => tauri_runtime::ResizeDirection::SouthWest,
                _ => return Err("window:resize-start expects an edge (n, s, e, w, ne, nw, se, sw)".into()),
            };
            // WebviewWindow has start_dragging() but not start_resize_dragging(); go through the
            // Window handle (Manager::get_window is behind tauri's unstable feature).
            let _ = window.as_ref().window().start_resize_dragging(direction);
            Ok(Value::Null)
        }
        "edge:set-key" => Ok(Value::Null),
        _ => Err(format!("unknown route {}", route)),
    }
}
