use crate::util::{arg_str, arg_value, clear_dir_contents, dir_size, downloads_dir};
use crate::{util, AppState};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const POINTER_FILE: &str = "storage-location.json";
const NEW_FOLDER: &str = "Air";
const EXISTING_FOLDER: &str = "air";
const WEBVIEW_FOLDER: &str = "EBWebView";
/// Everything that moves with the storage location, relative to the storage root
/// (the Electron app moved Chromium's userData entries and saved-tracks the same way).
const MOVABLE_ENTRIES: [&str; 3] = [WEBVIEW_FOLDER, "saved-tracks", "local-tracks"];

#[derive(Clone, Default)]
pub struct Pointer {
    pub dir: Option<String>,
    pub pending: Option<Option<String>>,
    pub result: Option<(bool, Option<String>)>,
}

fn pointer_path(data_dir: &Path) -> PathBuf {
    data_dir.join(POINTER_FILE)
}

pub fn read_pointer(data_dir: &Path) -> Pointer {
    let Some(raw) = crate::util::read_json(&pointer_path(data_dir)) else { return Pointer::default(); };
    let mut pointer = Pointer::default();
    if let Some(dir) = raw.get("dir").and_then(Value::as_str) {
        if !dir.is_empty() {
            pointer.dir = Some(dir.to_string());
        }
    }
    if let Some(pending) = raw.get("pending").and_then(Value::as_object) {
        pointer.pending = Some(pending.get("to").and_then(Value::as_str).map(|s| s.to_string()));
    }
    if let Some(result) = raw.get("result").and_then(Value::as_object) {
        let ok = result.get("ok").and_then(Value::as_bool).unwrap_or(false);
        let to = result.get("to").and_then(Value::as_str).map(|s| s.to_string());
        pointer.result = Some((ok, to));
    }
    pointer
}

fn write_pointer(data_dir: &Path, pointer: &Pointer) {
    let mut out = serde_json::Map::new();
    if let Some(dir) = &pointer.dir {
        out.insert("dir".into(), json!(dir));
    }
    if let Some(to) = &pointer.pending {
        out.insert("pending".into(), json!({ "to": to }));
    }
    if let Some((ok, to)) = &pointer.result {
        out.insert("result".into(), json!({ "ok": ok, "to": to }));
    }
    let _ = crate::util::write_json(&pointer_path(data_dir), &Value::Object(out));
}

pub fn apply_pending(data_dir: &Path, default_root: &Path) -> PathBuf {
    let mut pointer = read_pointer(data_dir);
    if let Some(requested) = pointer.pending.take() {
        let destination = requested.as_ref().map(PathBuf::from).unwrap_or_else(|| default_root.to_path_buf());
        let current = pointer.dir.as_ref().map(PathBuf::from).unwrap_or_else(|| default_root.to_path_buf());
        let moved = current == destination || move_entries(&current, &destination);
        let kept = if moved { requested.clone() } else { pointer.dir.clone() };
        write_pointer(
            data_dir,
            &Pointer { dir: kept.clone(), pending: None, result: Some((moved, requested)) },
        );
        pointer.dir = kept;
    }
    match &pointer.dir {
        Some(dir) if Path::new(dir).is_dir() => PathBuf::from(dir),
        _ => default_root.to_path_buf(),
    }
}

fn copy_recursive(from: &Path, to: &Path) -> std::io::Result<()> {
    let meta = fs::symlink_metadata(from)?;
    if meta.file_type().is_symlink() {
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            copy_recursive(&entry.path(), &to.join(entry.file_name()))?;
        }
    } else {
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(from, to)?;
    }
    Ok(())
}

fn move_entries(from: &Path, to: &Path) -> bool {
    let mut copied: Vec<&str> = Vec::new();
    if fs::create_dir_all(to).is_err() {
        return false;
    }
    for name in MOVABLE_ENTRIES {
        let source = from.join(name);
        if !source.exists() {
            continue;
        }
        if copy_recursive(&source, &to.join(name)).is_err() {
            for done in &copied {
                let _ = fs::remove_dir_all(to.join(done));
            }
            let _ = fs::remove_dir_all(to.join(name));
            return false;
        }
        copied.push(name);
    }
    for name in copied {
        let _ = fs::remove_dir_all(from.join(name));
    }
    true
}

fn is_writable(dir: &Path) -> bool {
    let marker = dir.join(format!(".write-test-{}", std::process::id()));
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let ok = fs::write(&marker, b"").is_ok();
    let _ = fs::remove_file(&marker);
    ok
}

fn payload_exists(root: &Path) -> bool {
    MOVABLE_ENTRIES.iter().any(|name| root.join(name).exists())
}

fn movable_size(root: &Path) -> u64 {
    MOVABLE_ENTRIES.iter().map(|name| dir_size(&root.join(name))).sum()
}

fn canonical(value: &Path) -> String {
    let path = std::path::absolute(value).unwrap_or_else(|_| value.to_path_buf());
    let text = path.to_string_lossy().to_string();
    if cfg!(windows) { text.to_ascii_lowercase() } else { text }
}

fn path_within(parent: &Path, child: &Path) -> bool {
    let prefix = format!("{}{}", canonical(parent), std::path::MAIN_SEPARATOR);
    canonical(child).starts_with(&prefix)
}

fn empty_plan(target: Option<&str>, status: &str) -> Value {
    json!({ "status": status, "target": target, "bytes": 0, "freeBytes": null, "existing": false })
}

fn plan(app: &AppHandle, state: &AppState, target: Option<&str>) -> Value {
    let default_root = app.path().app_local_data_dir().unwrap_or_else(|_| state.data_dir.clone());
    let source = state.storage_root.clone();
    let destination = target.map(PathBuf::from).unwrap_or(default_root);
    if canonical(&source) == canonical(&destination) {
        return empty_plan(target, "same");
    }
    if path_within(&source, &destination) || path_within(&destination, &source) {
        return empty_plan(target, "nested");
    }
    let existed_before = destination.exists();
    let writable = is_writable(&destination);
    let free_bytes = if writable { fs2::available_space(&destination).ok() } else { None };
    let existing = if writable { payload_exists(&destination) } else { false };
    if !existed_before {
        let _ = fs::remove_dir(&destination);
    }
    if !writable {
        return empty_plan(target, "unwritable");
    }
    let bytes = movable_size(&source);
    if let Some(free) = free_bytes {
        if free < bytes {
            return json!({ "status": "no-space", "target": target, "bytes": bytes, "freeBytes": free, "existing": existing });
        }
    }
    json!({ "status": "ok", "target": target, "bytes": bytes, "freeBytes": free_bytes, "existing": existing })
}

fn eval_in_main(app: &AppHandle, script: &str) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.eval(script);
    }
}

fn schedule_restart(app: &AppHandle) {
    let exe = std::env::current_exe().ok();
    if let Some(exe) = exe {
        let exe = exe.to_string_lossy().to_string();
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let line = format!("ping -n 2 127.0.0.1 >NUL & start \"\" \"{}\"", exe);
            let _ = std::process::Command::new("cmd")
                .arg("/C")
                .arg(line)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        #[cfg(not(windows))]
        {
            // In an AppImage current_exe() is the temporary mount (e.g. /tmp/.mount_AirXXXX/...)
            // which disappears when the app exits, so relaunch the AppImage file itself.
            let target = std::env::var("APPIMAGE").ok().filter(|path| !path.is_empty()).unwrap_or(exe);
            // The path is passed as $1 so no quoting of the path is needed.
            let _ = std::process::Command::new("sh")
                .arg("-c")
                .arg("sleep 1; exec \"$1\" >/dev/null 2>&1 &")
                .arg("air-restart")
                .arg(&target)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn();
        }
    }
    app.exit(0);
}

/// Where the webview keeps its profile.
///
/// Windows (WebView2) uses the Chromium layout, EBWebView/Default/<store>. On Linux wry hands
/// EBWebView itself to WebKitGTK as the WebsiteDataManager's base data and base cache
/// directory, so WebKit writes cache/, localstorage/, indexeddb/, serviceworkers/, cookies ...
/// directly inside it, with lowercase names and no "Default" level.
fn profile_dir(state: &AppState) -> PathBuf {
    #[cfg(target_os = "linux")]
    {
        state.storage_root.join(WEBVIEW_FOLDER)
    }
    #[cfg(not(target_os = "linux"))]
    {
        state.storage_root.join(WEBVIEW_FOLDER).join("Default")
    }
}

/// Directories directly inside the profile whose name matches one of `names`, compared
/// case-insensitively so one list works for both WebView2 ("Local Storage", "Service Worker")
/// and WebKitGTK ("localstorage", "serviceworkers").
fn profile_child_dirs(profile: &Path, names: &[&str]) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(profile) else { return Vec::new(); };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if names.iter().any(|candidate| *candidate == name) {
            found.push(path);
        }
    }
    found
}

fn profile_child_size(profile: &Path, names: &[&str]) -> u64 {
    profile_child_dirs(profile, names).iter().map(|path| dir_size(path)).sum()
}

fn clear_profile_children(profile: &Path, names: &[&str]) {
    for path in profile_child_dirs(profile, names) {
        clear_dir_contents(&path);
    }
}

const HTTP_CACHE_DIRS: [&str; 1] = ["Cache"];
const CODE_CACHE_DIRS: [&str; 1] = ["Code Cache"];
const SERVICE_WORKER_DIRS: [&str; 2] = ["Service Worker", "serviceworkers"];
const INDEXED_DB_DIRS: [&str; 1] = ["IndexedDB"];
const LOCAL_STORAGE_DIRS: [&str; 2] = ["Local Storage", "localstorage"];
const BLOB_STORAGE_DIRS: [&str; 1] = ["blob_storage"];

fn cache_directory(state: &AppState) -> PathBuf {
    let profile = profile_dir(state);
    profile_child_dirs(&profile, &HTTP_CACHE_DIRS)
        .into_iter()
        .next()
        .unwrap_or(profile)
}

fn cache_stats(state: &AppState) -> Value {
    let profile = profile_dir(state);
    let http = profile_child_size(&profile, &HTTP_CACHE_DIRS);
    let code = profile_child_size(&profile, &CODE_CACHE_DIRS);
    json!({
        "cacheSize": http + code,
        "httpCacheSize": http,
        "codeCacheSize": code,
        "serviceWorkerSize": profile_child_size(&profile, &SERVICE_WORKER_DIRS),
        "indexedDbSize": profile_child_size(&profile, &INDEXED_DB_DIRS),
        "localStorageSize": profile_child_size(&profile, &LOCAL_STORAGE_DIRS),
        "blobStorageSize": profile_child_size(&profile, &BLOB_STORAGE_DIRS),
        "cachePath": cache_directory(state).to_string_lossy(),
    })
}

async fn pick_location(app: &AppHandle, state: &AppState) -> Value {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut builder = app.dialog().file();
    if let Some(main) = app.get_webview_window("main") {
        builder = builder.set_parent(&main);
    }
    builder.pick_folder(move |folder| {
        let _ = tx.send(folder);
    });
    let picked = rx.await.ok().flatten().and_then(|f| f.into_path().ok());
    let Some(chosen) = picked else {
        return json!({ "status": "cancelled", "target": null, "bytes": 0, "freeBytes": null, "existing": false });
    };
    let already_named = chosen
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase() == EXISTING_FOLDER)
        .unwrap_or(false);
    let target = if already_named { chosen } else { chosen.join(NEW_FOLDER) };
    let target_text = target.to_string_lossy().to_string();
    let result = plan(app, state, Some(&target_text));
    let ok = result.get("status").and_then(Value::as_str) == Some("ok");
    *state.storage_approved.lock().unwrap() = if ok { Some(target_text) } else { None };
    result
}

async fn apply_location(app: &AppHandle, state: &AppState, target: &Value) -> Value {
    let next: Option<String> = match target {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        _ => None,
    };
    if let Some(next) = &next {
        let approved = state.storage_approved.lock().unwrap().clone();
        if approved.as_deref() != Some(next.as_str()) {
            return json!("unwritable");
        }
    }
    let check = plan(app, state, next.as_deref());
    let status = check.get("status").and_then(Value::as_str).unwrap_or("unwritable").to_string();
    if status != "ok" {
        return json!(status);
    }
    let mut pointer = read_pointer(&state.data_dir);
    pointer.pending = Some(next);
    pointer.result = None;
    write_pointer(&state.data_dir, &pointer);
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(150));
        schedule_restart(&handle);
    });
    json!("moving")
}

fn reveal_export_or_downloads(app: &AppHandle, state: &AppState, custom: Option<String>) -> bool {
    if let Some(dir) = custom {
        if !dir.is_empty() && Path::new(&dir).is_dir() {
            return app.opener().open_path(dir, None::<&str>).is_ok();
        }
    }
    let last = state.last_saved_export.lock().unwrap().clone();
    if let Some(path) = last {
        if path.exists() {
            return app.opener().reveal_item_in_dir(&path).is_ok();
        }
    }
    let downloads = downloads_dir();
    app.opener().open_path(downloads.to_string_lossy().to_string(), None::<&str>).is_ok()
}

pub async fn storage_route(app: &AppHandle, state: &AppState, route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    match route {
        "storage:get-cache-stats" => Some(Ok(cache_stats(state))),
        "shell:open-cache-folder" => {
            let dir = cache_directory(state);
            let ok = app.opener().open_path(dir.to_string_lossy().to_string(), None::<&str>).is_ok();
            Some(Ok(json!(ok)))
        }
        "shell:open-downloads" | "shell:open-export-folder" => {
            let custom = args.first().and_then(Value::as_str).map(|s| s.to_string());
            Some(Ok(json!(reveal_export_or_downloads(app, state, custom))))
        }
        "storage:clear-covers-cache" => {
            eval_in_main(
                app,
                "void (async () => { try { const names = await caches.keys(); await Promise.all(names.map((name) => caches.delete(name))); } catch (error) {} })();",
            );
            clear_profile_children(&profile_dir(state), &SERVICE_WORKER_DIRS);
            Some(Ok(json!(true)))
        }
        "storage:clear-audio-cache" => {
            let wipe_db = args.first().and_then(Value::as_bool).unwrap_or(false);
            let profile = profile_dir(state);
            if wipe_db {
                eval_in_main(
                    app,
                    "void (async () => { try { const dbs = await indexedDB.databases(); await Promise.all(dbs.map((info) => info.name ? new Promise((resolve) => { const request = indexedDB.deleteDatabase(info.name); request.onsuccess = request.onerror = request.onblocked = () => resolve(true); }) : Promise.resolve())); } catch (error) {} })();",
                );
            }
            // WebView2: every database is <name>.indexeddb.leveldb plus an optional
            // <name>.indexeddb.blob folder; only the blob folders go unless wipe_db is set.
            for idb in profile_child_dirs(&profile, &INDEXED_DB_DIRS) {
                if let Ok(entries) = fs::read_dir(&idb) {
                    for entry in entries.flatten() {
                        let name = entry.file_name().to_string_lossy().to_string();
                        if entry.path().is_dir() && name.ends_with(".indexeddb.blob") {
                            let path = entry.path();
                            clear_dir_contents(&path);
                            let _ = fs::remove_dir_all(&path);
                        } else if wipe_db && entry.path().is_dir() && name.ends_with(".indexeddb.leveldb") {
                            clear_dir_contents(&entry.path());
                        }
                    }
                }
            }
            // WebKitGTK (Linux) keeps IndexedDB per origin inside indexeddb/; wipe it only when
            // the database itself was requested so the library survives a plain audio cache clear.
            #[cfg(target_os = "linux")]
            if wipe_db {
                clear_profile_children(&profile, &INDEXED_DB_DIRS);
            }
            clear_profile_children(&profile, &BLOB_STORAGE_DIRS);
            clear_profile_children(&profile, &HTTP_CACHE_DIRS);
            Some(Ok(json!(true)))
        }
        "storage:clear-http-cache" => {
            let profile = profile_dir(state);
            clear_profile_children(&profile, &HTTP_CACHE_DIRS);
            clear_profile_children(&profile, &CODE_CACHE_DIRS);
            Some(Ok(json!(true)))
        }
        "storage:get-location" => {
            let mut pointer = read_pointer(&state.data_dir);
            let configured = pointer.dir.clone().filter(|d| !d.is_empty());
            let result = pointer.result.take().map(|(ok, to)| json!({ "ok": ok, "to": to }));
            if result.is_some() {
                write_pointer(&state.data_dir, &pointer);
            }
            let unavailable = configured.as_ref().map(|d| !Path::new(d).exists()).unwrap_or(false);
            Some(Ok(json!({
                "custom": configured.is_some(),
                "dir": state.storage_root.to_string_lossy(),
                "unavailable": unavailable,
                "result": result,
            })))
        }
        "storage:pick-location" => Some(Ok(pick_location(app, state).await)),
        "storage:plan-reset" => Some(Ok(plan(app, state, None))),
        "storage:apply-location" => Some(Ok(apply_location(app, state, arg_value(args, 0).unwrap_or(&Value::Null)).await)),
        _ => None,
    }
}

#[allow(dead_code)]
fn _unused(window: &WebviewWindow) -> String {
    arg_str(&[], 0);
    util::now_ms().to_string() + &window.label().to_string()
}
