//! Local music library (port of air/electron/local-tracks).
//!
//! Layout under <storage_root>/local-tracks:
//!   library.json       record index (array of LocalTrackRecord)
//!   audio/<id>.<ext>   copied audio files
//!   covers/<id>.<ext>  embedded cover art
//! where <id> is the first 20 hex chars of the file's SHA-1, so identical files dedupe.

use crate::util::{self, arg_value};
use crate::AppState;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::tag::{Accessor, ItemKey};
use serde_json::{json, Map, Value};
use sha1::{Digest, Sha1};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

pub const AUDIO_EXTENSIONS: [&str; 8] = ["mp3", "flac", "m4a", "aac", "ogg", "opus", "wav", "webm"];
const INDEX_FILE: &str = "library.json";
const FOLDERS: [&str; 2] = ["audio", "covers"];

pub fn root_dir(storage_root: &Path) -> PathBuf {
    storage_root.join("local-tracks")
}

fn audio_extension(file_path: &str) -> String {
    Path::new(file_path)
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
        .unwrap_or_default()
}

fn mime_type_for(file_path: &str) -> &'static str {
    match audio_extension(file_path).as_str() {
        "mp3" => "audio/mpeg",
        "flac" => "audio/flac",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "ogg" => "audio/ogg",
        "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "webm" => "audio/webm",
        _ => "application/octet-stream",
    }
}

fn image_extension(mime: &str) -> Option<&'static str> {
    match mime.trim().to_ascii_lowercase().as_str() {
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        _ => None,
    }
}

pub fn valid_id(id: &str) -> bool {
    id.len() == 20 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn rec_str<'a>(record: &'a Value, key: &str) -> Option<&'a str> {
    record.get(key).and_then(Value::as_str)
}

fn load_index(root: &Path) -> Vec<Value> {
    match util::read_json(&root.join(INDEX_FILE)) {
        Some(Value::Array(items)) => items,
        _ => Vec::new(),
    }
}

fn persist_index(root: &Path, records: &[Value]) -> std::io::Result<()> {
    fs::create_dir_all(root)?;
    let text = serde_json::to_string(records).unwrap_or_else(|_| "[]".to_string());
    util::atomic_write(&root.join(INDEX_FILE), text.as_bytes())
}

fn safe_child(folder: &Path, name: &str) -> PathBuf {
    folder.join(Path::new(name).file_name().unwrap_or_else(|| std::ffi::OsStr::new("")))
}

fn file_base_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string())
}

fn content_id_of(path: &Path) -> std::io::Result<String> {
    let mut file = fs::File::open(path)?;
    let mut hasher = Sha1::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(40);
    for byte in digest.iter() {
        hex.push_str(&format!("{:02x}", byte));
    }
    hex.truncate(20);
    Ok(hex)
}

// ---------------------------------------------------------------------------
// tags (music-metadata replacement)
// ---------------------------------------------------------------------------

struct Cover {
    data: Vec<u8>,
    extension: &'static str,
}

struct Tags {
    title: String,
    artist: String,
    album: Option<String>,
    duration_ms: i64,
    mime_type: &'static str,
    cover: Option<Cover>,
}

/// Filename fallback tags: "Artist - Title" (after an optional track-number prefix), else title only.
fn tags_from_file_name(path: &str) -> (String, String) {
    let p = Path::new(path);
    let base = p.file_stem().map(|s| s.to_string_lossy().trim().to_string()).unwrap_or_default();
    let chars: Vec<char> = base.chars().collect();
    let mut digits = 0usize;
    while digits < chars.len() && digits < 4 && chars[digits].is_ascii_digit() {
        digits += 1;
    }
    let mut cleaned = base.clone();
    if (1..=3).contains(&digits) && digits < chars.len() {
        let next = chars[digits];
        if next.is_whitespace() || next == '.' || next == '-' || next == '_' {
            let mut i = digits;
            while i < chars.len() && (chars[i].is_whitespace() || chars[i] == '.' || chars[i] == '-' || chars[i] == '_') {
                i += 1;
            }
            let rest: String = chars[i..].iter().collect();
            let rest = rest.trim().to_string();
            if !rest.is_empty() {
                cleaned = rest;
            }
        }
    }
    if let Some(index) = cleaned.find(" - ") {
        if index > 0 {
            let artist = cleaned[..index].trim().to_string();
            let title = cleaned[index + 3..].trim().to_string();
            return (title, artist);
        }
    }
    (cleaned, String::new())
}

fn read_tags(path: &str) -> Tags {
    let (fallback_title, fallback_artist) = tags_from_file_name(path);
    let mime_type = mime_type_for(path);
    let tagged = match lofty::read_from_path(path) {
        Ok(tagged) => tagged,
        Err(_) => {
            return Tags { title: fallback_title, artist: fallback_artist, album: None, duration_ms: 0, mime_type, cover: None };
        }
    };

    let duration_ms = (tagged.properties().duration().as_secs_f64() * 1000.0).round() as i64;
    let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) else {
        return Tags { title: fallback_title, artist: fallback_artist, album: None, duration_ms, mime_type, cover: None };
    };

    let title = tag
        .title()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or(fallback_title);

    let mut artists: Vec<String> = tag
        .get_strings(&ItemKey::TrackArtist)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if artists.is_empty() {
        artists = tag
            .get_strings(&ItemKey::TrackArtists)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
    }
    let joined = artists.join(", ").trim().to_string();
    let artist = if !joined.is_empty() {
        joined
    } else {
        tag.artist()
            .map(|a| a.trim().to_string())
            .filter(|a| !a.is_empty())
            .unwrap_or(fallback_artist)
    };

    let album = tag.album().map(|a| a.trim().to_string()).filter(|a| !a.is_empty());

    let cover = tag.pictures().first().and_then(|picture| {
        let mime = picture.mime_type()?.as_str().to_string();
        let extension = image_extension(&mime)?;
        Some(Cover { data: picture.data().to_vec(), extension })
    });

    Tags { title, artist, album, duration_ms, mime_type, cover }
}

// ---------------------------------------------------------------------------
// import
// ---------------------------------------------------------------------------

fn import_local_file(source: &str, root: &Path, known: &mut Vec<String>) -> Result<Option<Value>, ()> {
    let real = fs::canonicalize(source).map_err(|_| ())?;
    let real_text = real.to_string_lossy().to_string();
    let extension = audio_extension(&real_text);
    if !AUDIO_EXTENSIONS.contains(&extension.as_str()) || audio_extension(source) != extension {
        return Err(());
    }
    let meta = fs::metadata(&real).map_err(|_| ())?;
    if !meta.is_file() {
        return Err(());
    }
    let id = content_id_of(&real).map_err(|_| ())?;
    if known.iter().any(|existing| existing == &id) {
        return Ok(None);
    }
    let audio_file = format!("{}.{}", id, extension);
    fs::copy(&real, root.join("audio").join(&audio_file)).map_err(|_| ())?;
    let tags = read_tags(&real_text);
    let cover_file = tags.cover.as_ref().map(|cover| format!("{}.{}", id, cover.extension));
    if let (Some(cover), Some(name)) = (tags.cover.as_ref(), cover_file.as_ref()) {
        fs::write(root.join("covers").join(name), &cover.data).map_err(|_| ())?;
    }
    let mut record = Map::new();
    record.insert("id".into(), json!(id));
    record.insert("title".into(), json!(tags.title));
    record.insert("artist".into(), json!(tags.artist));
    if let Some(album) = tags.album {
        record.insert("album".into(), json!(album));
    }
    record.insert("durationMs".into(), json!(tags.duration_ms));
    record.insert("fileName".into(), json!(file_base_name(source)));
    record.insert("audioFile".into(), json!(audio_file));
    record.insert("mimeType".into(), json!(tags.mime_type));
    if let Some(name) = cover_file {
        record.insert("coverFile".into(), json!(name));
    }
    record.insert("byteSize".into(), json!(meta.len()));
    record.insert("addedAt".into(), json!(util::now_ms()));
    known.push(id);
    Ok(Some(Value::Object(record)))
}

fn import_files(root: &Path, paths: &[String]) -> Value {
    let mut records = load_index(root);
    let mut known: Vec<String> = records.iter().filter_map(|r| rec_str(r, "id").map(|s| s.to_string())).collect();
    let mut added: Vec<Value> = Vec::new();
    let mut duplicates = 0u64;
    let mut failed: Vec<String> = Vec::new();
    for folder in FOLDERS {
        let _ = fs::create_dir_all(root.join(folder));
    }
    for source in paths {
        match import_local_file(source, root, &mut known) {
            Ok(Some(record)) => {
                records.push(record.clone());
                added.push(record);
            }
            Ok(None) => duplicates += 1,
            Err(()) => failed.push(file_base_name(source)),
        }
    }
    if !added.is_empty() {
        let _ = persist_index(root, &records);
    }
    json!({ "added": added, "duplicates": duplicates, "failed": failed })
}

fn string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .filter(|item| !item.is_empty())
            .map(|item| item.to_string())
            .collect(),
        _ => Vec::new(),
    }
}

fn remove(root: &Path, ids: &[String]) -> Value {
    let records = load_index(root);
    let (dropped, kept): (Vec<Value>, Vec<Value>) = records
        .into_iter()
        .partition(|record| rec_str(record, "id").map(|id| ids.iter().any(|x| x == id)).unwrap_or(false));
    if dropped.is_empty() {
        return Value::Null;
    }
    let _ = persist_index(root, &kept);
    for record in &dropped {
        if let Some(audio_file) = rec_str(record, "audioFile") {
            let _ = fs::remove_file(safe_child(&root.join("audio"), audio_file));
        }
        if let Some(cover_file) = rec_str(record, "coverFile") {
            let _ = fs::remove_file(safe_child(&root.join("covers"), cover_file));
        }
    }
    Value::Null
}

fn remove_all(root: &Path) -> Value {
    let removed_count = load_index(root).len();
    let _ = persist_index(root, &[]);
    for folder in FOLDERS {
        let _ = fs::remove_dir_all(root.join(folder));
    }
    json!(removed_count)
}

fn folder_bytes(folder: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(folder) else { return 0 };
    let mut sum = 0u64;
    for entry in entries.flatten() {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                sum += meta.len();
            }
        }
    }
    sum
}

fn usage(root: &Path) -> Value {
    let records = load_index(root);
    let mut bytes = 0u64;
    for folder in FOLDERS {
        bytes += folder_bytes(&root.join(folder));
    }
    if !records.is_empty() {
        bytes += fs::metadata(root.join(INDEX_FILE)).map(|m| m.len()).unwrap_or(0);
    }
    json!({ "count": records.len(), "bytes": bytes })
}

/// All local-library records for the given storage root (used by playlist export).
pub fn list_records(storage_root: &Path) -> Vec<Value> {
    load_index(&root_dir(storage_root))
}

/// Resolves air-local://audio|cover/<id> to a file on disk plus its record.
pub fn locate(storage_root: &Path, kind: &str, id: &str) -> Option<(PathBuf, Value)> {
    if !valid_id(id) {
        return None;
    }
    let root = root_dir(storage_root);
    let records = load_index(&root);
    let record = records.into_iter().find(|entry| rec_str(entry, "id") == Some(id))?;
    let (folder, file) = if kind == "audio" {
        ("audio", rec_str(&record, "audioFile")?)
    } else if kind == "cover" {
        ("covers", rec_str(&record, "coverFile")?)
    } else {
        return None;
    };
    Some((root.join(folder).join(Path::new(file).file_name()?), record))
}

async fn blocking<F>(task: F) -> Result<Value, String>
where
    F: FnOnce() -> Result<Value, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task).await.map_err(|e| e.to_string())?
}

pub(crate) fn dialog(app: &AppHandle) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
    let mut builder = app.dialog().file();
    if let Some(main) = app.get_webview_window("main") {
        builder = builder.set_parent(&main);
    }
    builder
}

pub async fn local_route(app: &AppHandle, state: &AppState, route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let root = root_dir(&state.storage_root);
    match route {
        "local-tracks:list" => Some(blocking(move || Ok(Value::Array(load_index(&root)))).await),
        "local-tracks:import" => {
            let paths = string_list(arg_value(args, 0));
            Some(blocking(move || Ok(import_files(&root, &paths))).await)
        }
        "local-tracks:pick" => {
            let (tx, rx) = tokio::sync::oneshot::channel();
            dialog(app)
                .add_filter("Audio", &AUDIO_EXTENSIONS)
                .pick_files(move |picked| {
                    let _ = tx.send(picked);
                });
            let picked = rx.await.ok().flatten().unwrap_or_default();
            let paths: Vec<String> = picked
                .into_iter()
                .filter_map(|file| file.into_path().ok())
                .map(|path| path.to_string_lossy().to_string())
                .collect();
            if paths.is_empty() {
                return Some(Ok(Value::Null));
            }
            Some(blocking(move || Ok(import_files(&root, &paths))).await)
        }
        "local-tracks:remove" => {
            let ids = string_list(arg_value(args, 0));
            Some(blocking(move || Ok(remove(&root, &ids))).await)
        }
        "local-tracks:remove-all" => Some(blocking(move || Ok(remove_all(&root))).await),
        "local-tracks:usage" => Some(blocking(move || Ok(usage(&root))).await),
        _ => None,
    }
}
