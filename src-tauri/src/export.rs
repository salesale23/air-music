//! Playlist-export routes (port of air/electron/local-tracks/export-ipc.ts):
//! save dialogs for the encrypted .air text and the mp3 zip, chunked writes,
//! and copying local-library files into a chosen folder.

use crate::local_tracks;
use crate::util::{arg_str, arg_value};
use crate::AppState;
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

fn sanitize_name(name: &str, fallback: &str) -> String {
    let replaced: String = name
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || (c as u32) <= 0x1f {
                ' '
            } else {
                c
            }
        })
        .collect();
    let collapsed = replaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let stripped = collapsed.trim_end_matches(|c| c == '.' || c == ' ').to_string();
    if stripped.is_empty() {
        fallback.to_string()
    } else {
        stripped.chars().take(180).collect()
    }
}

fn with_extension(name: &str, ext: &str) -> String {
    let clean = sanitize_name(name, &format!("Playlist{}", ext));
    if clean.to_lowercase().ends_with(ext) {
        clean
    } else {
        format!("{}{}", clean, ext)
    }
}

async fn blocking<F>(task: F) -> Result<Value, String>
where
    F: FnOnce() -> Result<Value, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task).await.map_err(|e| e.to_string())?
}

async fn save_dialog_path(app: &AppHandle, file_name: String, filter_name: &str, extensions: &[&str]) -> Option<PathBuf> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    local_tracks::dialog(app)
        .set_file_name(&file_name)
        .add_filter(filter_name, extensions)
        .save_file(move |picked| {
            let _ = tx.send(picked);
        });
    rx.await.ok().flatten().and_then(|file| file.into_path().ok())
}

async fn open_dialog_path(app: &AppHandle, filter_name: Option<(&str, &[&str])>, folder: bool) -> Option<PathBuf> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let builder = local_tracks::dialog(app);
    if folder {
        builder.pick_folder(move |picked| {
            let _ = tx.send(picked);
        });
    } else {
        let builder = match filter_name {
            Some((name, extensions)) => builder.add_filter(name, extensions),
            None => builder,
        };
        builder.pick_file(move |picked| {
            let _ = tx.send(picked);
        });
    }
    rx.await.ok().flatten().and_then(|file| file.into_path().ok())
}

fn copy_local_files(storage_root: &Path, input: &Value) -> Value {
    let root = local_tracks::root_dir(storage_root);
    let raw = input.as_object();
    let dest_dir = raw
        .and_then(|r| r.get("destDir"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let entries: Vec<(String, String)> = raw
        .and_then(|r| r.get("files"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|entry| {
                    let source_id = entry.get("sourceId").and_then(Value::as_str).unwrap_or("").to_string();
                    let dest_name = entry.get("destName").and_then(Value::as_str).unwrap_or("").to_string();
                    (source_id, dest_name)
                })
                .collect()
        })
        .unwrap_or_default();
    if dest_dir.is_empty() || entries.is_empty() {
        return json!({ "copied": 0, "failed": Vec::<String>::new() });
    }
    let records = local_tracks::list_records(storage_root);
    let mut copied = 0u64;
    let mut failed: Vec<String> = Vec::new();
    let dest_root = PathBuf::from(&dest_dir);
    let _ = fs::create_dir_all(&dest_root);
    let audio_root = root.join("audio");
    for (source_id, dest_name) in entries {
        let record = if local_tracks::valid_id(&source_id) {
            records.iter().find(|record| record.get("id").and_then(Value::as_str) == Some(source_id.as_str()))
        } else {
            None
        };
        let Some(record) = record else {
            if !dest_name.is_empty() {
                failed.push(dest_name);
            }
            continue;
        };
        let audio_file = record.get("audioFile").and_then(Value::as_str).unwrap_or("");
        let source = audio_root.join(Path::new(audio_file).file_name().unwrap_or_else(|| std::ffi::OsStr::new("")));
        let fallback_name = record.get("fileName").and_then(Value::as_str).unwrap_or("");
        let raw_name = if dest_name.is_empty() { fallback_name } else { dest_name.as_str() };
        let base = Path::new(raw_name)
            .file_name()
            .map(|name| name.to_os_string())
            .unwrap_or_else(|| std::ffi::OsString::from(raw_name));
        let dest = dest_root.join(base);
        match fs::copy(&source, &dest) {
            Ok(_) => copied += 1,
            Err(_) => failed.push(dest_name),
        }
    }
    json!({ "copied": copied, "failed": failed })
}

pub async fn export_route(app: &AppHandle, state: &AppState, route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    match route {
        "playlist-export:save-txt" => {
            let final_name = with_extension(&arg_str(args, 0), ".air");
            let content = arg_str(args, 1);
            let Some(path) = save_dialog_path(app, final_name, "Air playlist", &["air"]).await else {
                return Some(Ok(Value::Null));
            };
            match fs::write(&path, content.as_bytes()) {
                Ok(_) => Some(Ok(json!(path.to_string_lossy()))),
                Err(error) => Some(Err(error.to_string())),
            }
        }
        "playlist-export:save-zip" => {
            let name = sanitize_name(&arg_str(args, 0), "Playlist.zip");
            let final_name = if name.to_lowercase().ends_with(".zip") { name } else { format!("{}.zip", name) };
            let Some(path) = save_dialog_path(app, final_name, "Zip", &["zip"]).await else {
                return Some(Ok(Value::Null));
            };
            match fs::write(&path, b"") {
                Ok(_) => Some(Ok(json!(path.to_string_lossy()))),
                Err(error) => Some(Err(error.to_string())),
            }
        }
        "playlist-export:write-chunk" => {
            let file_path = arg_str(args, 0);
            let chunk = arg_str(args, 1);
            if file_path.is_empty() || chunk.is_empty() {
                return Some(Ok(json!(false)));
            }
            let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(chunk.as_bytes()) else {
                return Some(Ok(json!(false)));
            };
            if bytes.is_empty() {
                return Some(Ok(json!(false)));
            }
            let ok = {
                use std::io::Write;
                fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&file_path)
                    .and_then(|mut file| file.write_all(&bytes))
                    .is_ok()
            };
            Some(Ok(json!(ok)))
        }
        "playlist-export:remove-file" => {
            let file_path = arg_str(args, 0);
            if file_path.is_empty() {
                return Some(Ok(json!(false)));
            }
            let path = Path::new(&file_path);
            let ok = match fs::metadata(path) {
                Ok(meta) if meta.is_dir() => false,
                Ok(_) => fs::remove_file(path).is_ok(),
                Err(_) => true,
            };
            Some(Ok(json!(ok)))
        }
        "playlist-export:pick-folder" => {
            let picked = open_dialog_path(app, None, true).await;
            Some(Ok(picked.map(|p| json!(p.to_string_lossy())).unwrap_or(Value::Null)))
        }
        "playlist-export:pick-txt" => {
            let picked = open_dialog_path(app, Some(("Air playlist", &["air", "txt"])), false).await;
            let Some(path) = picked else { return Some(Ok(Value::Null)); };
            let content = tokio::task::spawn_blocking(move || fs::read_to_string(&path).ok())
                .await
                .ok()
                .flatten();
            Some(Ok(content.map(|text| json!(text)).unwrap_or(Value::Null)))
        }
        "playlist-export:local-files" => {
            let input = arg_value(args, 0).cloned().unwrap_or(Value::Null);
            let storage_root = state.storage_root.clone();
            Some(blocking(move || Ok(copy_local_files(&storage_root, &input))).await)
        }
        _ => None,
    }
}
