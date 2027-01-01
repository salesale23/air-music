use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

fn update_info(update: &Update) -> Value {
    json!({
        "version": update.version.clone(),
        "releaseNotes": update.body.clone(),
    })
}

/// Answers the Settings > About "check for updates" button and the updater store.
/// Never fails the call: an unreachable endpoint or missing release comes back as
/// { available: false } with the reason in "error".
pub async fn check_for_updates(app: &AppHandle) -> Value {
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(error) => return json!({ "available": false, "error": error.to_string() }),
    };
    match updater.check().await {
        Ok(Some(update)) => {
            let mut value = update_info(&update);
            value["available"] = json!(true);
            value
        }
        Ok(None) => json!({ "available": false }),
        Err(error) => json!({ "available": false, "error": error.to_string() }),
    }
}

/// Re-checks the endpoint, downloads the signed artifact, verifies its signature
/// and installs it (silently runs the NSIS installer on Windows, replaces the
/// AppImage on Linux). Progress is pushed to the renderer as updater:download-progress;
/// when it finishes updater:update-downloaded is emitted and the toast offers Restart.
pub async fn download_update(app: &AppHandle) -> Value {
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(error) => return json!({ "success": false, "error": error.to_string() }),
    };
    let update = match updater.check().await {
        Ok(Some(update)) => update,
        Ok(None) => return json!({ "success": false, "error": "Air is already up to date." }),
        Err(error) => return json!({ "success": false, "error": error.to_string() }),
    };
    let version = update.version.clone();
    let mut transferred: u64 = 0;
    let started = Instant::now();
    let mut last_emit: Option<Instant> = None;
    let progress_app = app.clone();
    let result = update
        .download_and_install(
            move |chunk_len, content_len| {
                transferred += chunk_len as u64;
                let now = Instant::now();
                if let Some(last) = last_emit {
                    if now.duration_since(last) < Duration::from_millis(120) {
                        return;
                    }
                }
                last_emit = Some(now);
                let total = content_len.unwrap_or(0);
                let percent = if total > 0 {
                    ((transferred.min(total) * 100) / total) as u32
                } else {
                    0
                };
                let elapsed = started.elapsed().as_secs_f64().max(0.001);
                crate::util::emit(
                    &progress_app,
                    "updater:download-progress",
                    vec![json!({
                        "percent": percent,
                        "transferred": transferred,
                        "total": total,
                        "bytesPerSecond": (transferred as f64 / elapsed) as u64,
                    })],
                );
            },
            || {},
        )
        .await;
    match result {
        Ok(()) => {
            crate::util::emit(app, "updater:update-downloaded", vec![json!({ "version": version })]);
            json!({ "success": true })
        }
        Err(error) => {
            let message = error.to_string();
            crate::util::emit(app, "updater:error", vec![json!({ "message": message })]);
            json!({ "success": false, "error": message })
        }
    }
}

/// Restarts into the freshly installed version after the reply reaches the renderer.
pub fn quit_and_install(app: &AppHandle) -> Value {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        handle.restart();
    });
    json!(true)
}

/// Background check on launch (release builds only). If a newer signed release is
/// published, the renderer opens the update dialog through updater:update-available.
pub fn spawn_startup_check(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        let updater = match handle.updater() {
            Ok(updater) => updater,
            Err(_) => return,
        };
        if let Ok(Some(update)) = updater.check().await {
            crate::util::emit(&handle, "updater:update-available", vec![update_info(&update)]);
        }
    });
}
