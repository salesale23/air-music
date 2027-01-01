//! Offline "saved tracks" library (port of air/electron/saved-tracks).
//!
//! Layout under <storage_root>/saved-tracks:
//!   library.json        record index (array of SavedTrackRecord)
//!   audio/<key>.<ext>   audio payloads
//!   covers/<key>.<ext>  cover art
//!   lyrics/<key>.json   fetched lyrics
//! where <key> is the first 20 hex chars of SHA-1(trackId).

use crate::util::{self, arg_str, arg_value};
use crate::AppState;
use base64::Engine;
use serde_json::{json, Map, Value};
use sha1::{Digest, Sha1};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const KEY_LENGTH: usize = 20;
const INDEX_FILE: &str = "library.json";
const SUBFOLDERS: [&str; 3] = ["audio", "covers", "lyrics"];
const MAX_LYRICS_JSON_LENGTH: usize = 2_000_000;
const MAX_AUDIO_BYTES: usize = 200 * 1024 * 1024;
const MAX_COVER_BYTES: usize = 10 * 1024 * 1024;
const DEFAULT_TEXT_LIMIT: usize = 500;

pub fn root_dir(storage_root: &Path) -> PathBuf {
    storage_root.join("saved-tracks")
}

fn utf16_len(text: &str) -> usize {
    text.encode_utf16().count()
}

fn clean_mime(mime: &str) -> String {
    let head = mime.split(';').next().unwrap_or("");
    head.trim().to_ascii_lowercase()
}

fn audio_extension(mime: &str) -> Option<&'static str> {
    match clean_mime(mime).as_str() {
        "audio/webm" | "video/webm" => Some("webm"),
        "audio/mp4" | "video/mp4" => Some("m4a"),
        "audio/mpeg" => Some("mp3"),
        "audio/ogg" => Some("ogg"),
        "audio/opus" => Some("opus"),
        "audio/flac" => Some("flac"),
        "audio/wav" => Some("wav"),
        _ => None,
    }
}

fn cover_extension(mime: &str) -> Option<&'static str> {
    match clean_mime(mime).as_str() {
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        _ => None,
    }
}

fn audio_mime(mime: &str) -> String {
    let cleaned = clean_mime(mime);
    match cleaned.strip_prefix("video/") {
        Some(rest) => format!("audio/{}", rest),
        None => cleaned,
    }
}

pub fn saved_track_key(track_id: &str) -> String {
    let mut hasher = Sha1::new();
    hasher.update(track_id.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(40);
    for byte in digest.iter() {
        hex.push_str(&format!("{:02x}", byte));
    }
    hex.truncate(KEY_LENGTH);
    hex
}

fn valid_key(key: &str) -> bool {
    key.len() == KEY_LENGTH && key.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Basename only, so an index entry can never point outside its folder.
fn child(folder: &Path, name: &str) -> PathBuf {
    folder.join(Path::new(name).file_name().unwrap_or_else(|| std::ffi::OsStr::new("")))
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

fn folder_size(folder: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(folder) else { return 0 };
    let mut total = 0u64;
    for entry in entries.flatten() {
        if let Ok(meta) = entry.metadata() {
            total += meta.len();
        }
    }
    total
}

fn size_of(file: &Path) -> u64 {
    fs::metadata(file).map(|m| m.len()).unwrap_or(0)
}

fn lyrics_file(root: &Path, key: &str) -> PathBuf {
    root.join("lyrics").join(format!("{}.json", key))
}

// ---------------------------------------------------------------------------
// input validation (mirrors the limits in air/electron/saved-tracks/ipc.ts)
// ---------------------------------------------------------------------------

fn bounded_text(value: Option<&Value>, max: usize) -> Option<String> {
    let text = value?.as_str()?;
    let len = utf16_len(text);
    if len == 0 || len > max {
        return None;
    }
    Some(text.to_string())
}

fn optional_meta(raw: &Map<String, Value>, out: &mut Map<String, Value>) {
    if let Some(album) = bounded_text(raw.get("album"), DEFAULT_TEXT_LIMIT) {
        out.insert("album".into(), json!(album));
    }
    if let Some(album_id) = bounded_text(raw.get("albumId"), 200) {
        out.insert("albumId".into(), json!(album_id));
    }
    if let Some(artist_id) = bounded_text(raw.get("artistId"), 200) {
        out.insert("artistId".into(), json!(artist_id));
    }
    if let Some(cover_url) = bounded_text(raw.get("coverUrl"), 2000) {
        out.insert("coverUrl".into(), json!(cover_url));
    }
}

fn to_meta(value: Option<&Value>) -> Option<Map<String, Value>> {
    let raw = value?.as_object()?;
    let track_id = bounded_text(raw.get("trackId"), 200)?;
    let title = bounded_text(raw.get("title"), DEFAULT_TEXT_LIMIT)?;
    let mut duration_ms = 0i64;
    if let Some(number) = raw.get("durationMs").and_then(Value::as_f64) {
        if number.is_finite() {
            duration_ms = number.round().max(0.0) as i64;
        }
    }
    let artists = bounded_text(raw.get("artists"), DEFAULT_TEXT_LIMIT).unwrap_or_default();
    let mut meta = Map::new();
    meta.insert("trackId".into(), json!(track_id));
    meta.insert("title".into(), json!(title));
    meta.insert("artists".into(), json!(artists));
    meta.insert("durationMs".into(), json!(duration_ms));
    optional_meta(raw, &mut meta);
    if raw.get("explicit").and_then(Value::as_bool) == Some(true) {
        meta.insert("explicit".into(), json!(true));
    }
    Some(meta)
}

/// Decodes a byte payload sent over the JSON bridge. bridge.ts encodes typed arrays as
/// { "__air_b64": "<base64>" }; plain number arrays are accepted too.
fn decode_bytes(value: &Value, max: usize) -> Option<Vec<u8>> {
    let bytes: Vec<u8> = match value {
        Value::Object(map) => {
            if let Some(encoded) = map.get("__air_b64").and_then(Value::as_str) {
                base64::engine::general_purpose::STANDARD.decode(encoded.as_bytes()).ok()?
            } else if let Some(data) = map.get("data").and_then(Value::as_object).and_then(|d| d.get("__air_b64")).and_then(Value::as_str) {
                base64::engine::general_purpose::STANDARD.decode(data.as_bytes()).ok()?
            } else {
                return None;
            }
        }
        Value::Array(items) => {
            let mut out = Vec::with_capacity(items.len());
            for item in items {
                let number = item.as_u64()?;
                if number > 255 {
                    return None;
                }
                out.push(number as u8);
            }
            out
        }
        Value::String(encoded) => base64::engine::general_purpose::STANDARD.decode(encoded.as_bytes()).ok()?,
        _ => return None,
    };
    if bytes.is_empty() || bytes.len() > max {
        return None;
    }
    Some(bytes)
}

fn acceptable_lyrics(value: Option<&Value>) -> bool {
    match value {
        Some(value @ Value::Object(_)) | Some(value @ Value::Array(_)) => {
            serde_json::to_string(value).map(|text| utf16_len(&text) <= MAX_LYRICS_JSON_LENGTH).unwrap_or(false)
        }
        _ => false,
    }
}

struct SaveInput {
    meta: Map<String, Value>,
    audio: Vec<u8>,
    mime_type: String,
    cover: Option<(Vec<u8>, String)>,
    lyrics_state: Option<&'static str>,
    lyrics: Option<Value>,
}

fn to_input(value: &Value) -> Option<SaveInput> {
    let raw = value.as_object()?;
    let meta = to_meta(raw.get("meta"))?;
    let audio = decode_bytes(raw.get("audio")?, MAX_AUDIO_BYTES)?;
    let mime_type = bounded_text(raw.get("mimeType"), 100)?;

    let mut cover = None;
    if let Some(cover_raw) = raw.get("cover").and_then(Value::as_object) {
        let cover_data = decode_bytes(cover_raw.get("data").unwrap_or(&Value::Null), MAX_COVER_BYTES);
        let cover_mime = bounded_text(cover_raw.get("mimeType"), 100);
        if let (Some(data), Some(mime)) = (cover_data, cover_mime) {
            cover = Some((data, mime));
        }
    }

    let mut lyrics_state = None;
    let mut lyrics = None;
    match raw.get("lyricsState").and_then(Value::as_str) {
        Some("missing") => lyrics_state = Some("missing"),
        Some("found") => {
            if acceptable_lyrics(raw.get("lyrics")) {
                lyrics_state = Some("found");
                lyrics = raw.get("lyrics").cloned();
            }
        }
        _ => {}
    }

    Some(SaveInput { meta, audio, mime_type, cover, lyrics_state, lyrics })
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

// ---------------------------------------------------------------------------
// library operations
// ---------------------------------------------------------------------------

fn erase_files(root: &Path, record: &Value) {
    if let Some(audio_file) = rec_str(record, "audioFile") {
        let _ = fs::remove_file(child(&root.join("audio"), audio_file));
    }
    if let Some(cover_file) = rec_str(record, "coverFile") {
        let _ = fs::remove_file(child(&root.join("covers"), cover_file));
    }
    if let Some(key) = rec_str(record, "key") {
        if valid_key(key) {
            let _ = fs::remove_file(lyrics_file(root, key));
        }
    }
}

fn save_track(root: &Path, input: SaveInput) -> Option<Value> {
    let extension = audio_extension(&input.mime_type)?;
    if input.audio.is_empty() {
        return None;
    }
    let track_id = rec_str(&Value::Object(input.meta.clone()), "trackId")?.to_string();
    let key = saved_track_key(&track_id);
    let records = load_index(root);
    let prior = records.iter().find(|record| rec_str(record, "key") == Some(key.as_str())).cloned();

    let audio_dir = root.join("audio");
    fs::create_dir_all(&audio_dir).ok()?;
    let audio_file = format!("{}.{}", key, extension);
    util::atomic_write(&audio_dir.join(&audio_file), &input.audio).ok()?;
    if let Some(prior_audio) = prior.as_ref().and_then(|p| rec_str(p, "audioFile")) {
        if prior_audio != audio_file {
            let _ = fs::remove_file(child(&audio_dir, prior_audio));
        }
    }

    let mut cover_file: Option<String> = None;
    let cover_ok = match &input.cover {
        Some((data, mime)) => match cover_extension(mime) {
            Some(ext) if !data.is_empty() => Some((data, ext)),
            _ => None,
        },
        None => None,
    };
    if let Some((data, ext)) = cover_ok {
        let covers_dir = root.join("covers");
        fs::create_dir_all(&covers_dir).ok()?;
        let name = format!("{}.{}", key, ext);
        util::atomic_write(&covers_dir.join(&name), data).ok()?;
        cover_file = Some(name);
    } else if let Some(prior_cover) = prior.as_ref().and_then(|p| rec_str(p, "coverFile")) {
        cover_file = Some(prior_cover.to_string());
    }

    let mut lyrics_state: Option<String> = prior.as_ref().and_then(|p| rec_str(p, "lyrics")).map(|s| s.to_string());
    if input.lyrics_state == Some("found") {
        if let Some(lyrics) = &input.lyrics {
            let lyrics_dir = root.join("lyrics");
            fs::create_dir_all(&lyrics_dir).ok()?;
            let text = serde_json::to_string(lyrics).ok()?;
            util::atomic_write(&lyrics_file(root, &key), text.as_bytes()).ok()?;
            lyrics_state = Some("found".to_string());
        }
    } else if input.lyrics_state == Some("missing") {
        lyrics_state = Some("missing".to_string());
    }

    let mut record = input.meta;
    record.insert("key".into(), json!(key));
    record.insert("audioFile".into(), json!(audio_file));
    record.insert("mimeType".into(), json!(audio_mime(&input.mime_type)));
    if let Some(cover_file) = cover_file {
        record.insert("coverFile".into(), json!(cover_file));
    }
    record.insert("byteSize".into(), json!(input.audio.len()));
    let saved_at = prior.as_ref().and_then(|p| p.get("savedAt")).and_then(Value::as_i64).unwrap_or_else(util::now_ms);
    record.insert("savedAt".into(), json!(saved_at));
    if let Some(state) = lyrics_state {
        record.insert("lyrics".into(), json!(state));
    }
    let record = Value::Object(record);

    let mut next: Vec<Value> = records.into_iter().filter(|entry| rec_str(entry, "key") != Some(key.as_str())).collect();
    next.push(record.clone());
    persist_index(root, &next).ok()?;
    Some(record)
}

fn remove(root: &Path, track_ids: &[String]) -> u64 {
    let records = load_index(root);
    let (removed, kept): (Vec<Value>, Vec<Value>) = records
        .into_iter()
        .partition(|record| rec_str(record, "trackId").map(|id| track_ids.iter().any(|t| t == id)).unwrap_or(false));
    if removed.is_empty() {
        return 0;
    }
    if persist_index(root, &kept).is_err() {
        return 0;
    }
    for record in &removed {
        erase_files(root, record);
    }
    removed.len() as u64
}

fn remove_all(root: &Path) -> u64 {
    let count = load_index(root).len() as u64;
    let _ = persist_index(root, &[]);
    for folder in SUBFOLDERS {
        let _ = fs::remove_dir_all(root.join(folder));
    }
    count
}

fn usage(root: &Path) -> Value {
    let records = load_index(root);
    let mut bytes = 0u64;
    for folder in SUBFOLDERS {
        bytes += folder_size(&root.join(folder));
    }
    if !records.is_empty() {
        bytes += size_of(&root.join(INDEX_FILE));
    }
    let _ = fs::create_dir_all(root);
    let free_bytes = fs2::available_space(root).ok();
    json!({ "count": records.len(), "bytes": bytes, "freeBytes": free_bytes })
}

fn usage_of(root: &Path, track_ids: &[String]) -> Value {
    let records = load_index(root);
    let mut count = 0u64;
    let mut bytes = 0u64;
    for record in &records {
        let wanted = rec_str(record, "trackId").map(|id| track_ids.iter().any(|t| t == id)).unwrap_or(false);
        if !wanted {
            continue;
        }
        count += 1;
        if let Some(audio_file) = rec_str(record, "audioFile") {
            bytes += size_of(&child(&root.join("audio"), audio_file));
        }
        if let Some(cover_file) = rec_str(record, "coverFile") {
            bytes += size_of(&child(&root.join("covers"), cover_file));
        }
        if let Some(key) = rec_str(record, "key") {
            if valid_key(key) {
                bytes += size_of(&lyrics_file(root, key));
            }
        }
    }
    json!({ "count": count, "bytes": bytes })
}

fn read_lyrics(root: &Path, track_id: &str) -> Value {
    util::read_json(&lyrics_file(root, &saved_track_key(track_id))).unwrap_or(Value::Null)
}

fn set_lyrics(root: &Path, track_id: &str, state: &str, lyrics: Option<&Value>) -> bool {
    let key = saved_track_key(track_id);
    let records = load_index(root);
    let Some(position) = records.iter().position(|record| rec_str(record, "key") == Some(key.as_str())) else {
        return false;
    };
    if state == "found" {
        let Some(lyrics) = lyrics else { return false };
        let Ok(text) = serde_json::to_string(lyrics) else { return false };
        if fs::create_dir_all(root.join("lyrics")).is_err() || util::atomic_write(&lyrics_file(root, &key), text.as_bytes()).is_err() {
            return false;
        }
    } else if fs::remove_file(lyrics_file(root, &key)).is_err() && lyrics_file(root, &key).exists() {
        return false;
    }
    let mut next = records.clone();
    if let Some(record) = next[position].as_object_mut() {
        record.insert("lyrics".into(), json!(state));
    }
    persist_index(root, &next).is_ok()
}

/// Resolves air-local://saved-audio|saved-cover/<key> to a file on disk.
pub fn locate(storage_root: &Path, kind: &str, key: &str) -> Option<(PathBuf, Option<String>)> {
    if !valid_key(key) {
        return None;
    }
    let root = root_dir(storage_root);
    let records = load_index(&root);
    let record = records.iter().find(|entry| rec_str(entry, "key") == Some(key))?;
    if kind == "audio" {
        let audio_file = rec_str(record, "audioFile")?;
        return Some((child(&root.join("audio"), audio_file), rec_str(record, "mimeType").map(|s| s.to_string())));
    }
    if kind == "cover" {
        let cover_file = rec_str(record, "coverFile")?;
        return Some((child(&root.join("covers"), cover_file), None));
    }
    None
}

async fn blocking<F>(task: F) -> Result<Value, String>
where
    F: FnOnce() -> Result<Value, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task).await.map_err(|e| e.to_string())?
}

pub async fn saved_route(app: &AppHandle, state: &AppState, route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let root = root_dir(&state.storage_root);
    match route {
        "saved-tracks:list" => Some(blocking(move || Ok(Value::Array(load_index(&root)))).await),
        "saved-tracks:save" => {
            let input = arg_value(args, 0).cloned().unwrap_or(Value::Null);
            Some(blocking(move || Ok(to_input(&input).and_then(|parsed| save_track(&root, parsed)).unwrap_or(Value::Null))).await)
        }
        "saved-tracks:remove" => {
            let ids = string_list(arg_value(args, 0));
            Some(blocking(move || Ok(json!(remove(&root, &ids)))).await)
        }
        "saved-tracks:remove-all" => Some(blocking(move || Ok(json!(remove_all(&root)))).await),
        "saved-tracks:usage" => Some(blocking(move || Ok(usage(&root))).await),
        "saved-tracks:usage-of" => {
            let ids = string_list(arg_value(args, 0));
            Some(blocking(move || Ok(usage_of(&root, &ids))).await)
        }
        "saved-tracks:open-folder" => {
            let ok = if fs::create_dir_all(&root).is_ok() {
                app.opener().open_path(root.to_string_lossy().to_string(), None::<&str>).is_ok()
            } else {
                false
            };
            Some(Ok(json!(ok)))
        }
        "saved-tracks:lyrics-get" => {
            let track_id = arg_str(args, 0);
            if track_id.is_empty() {
                return Some(Ok(Value::Null));
            }
            Some(blocking(move || Ok(read_lyrics(&root, &track_id))).await)
        }
        "saved-tracks:lyrics-set" => {
            let track_id = arg_str(args, 0);
            let state_name = arg_str(args, 1);
            let lyrics = arg_value(args, 2).cloned();
            if track_id.is_empty() || (state_name != "found" && state_name != "missing") {
                return Some(Ok(json!(false)));
            }
            if state_name == "found" && !acceptable_lyrics(lyrics.as_ref()) {
                return Some(Ok(json!(false)));
            }
            let payload = if state_name == "found" { lyrics } else { None };
            Some(blocking(move || Ok(json!(set_lyrics(&root, &track_id, &state_name, payload.as_ref())))).await)
        }
        _ => None,
    }
}
