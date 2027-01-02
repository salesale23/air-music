//! Per-account local state for the personalization features (AI detection results,
//! AI detection setting, manual AI marks and the Not Interested list).
//!
//! Stored outside the app's own data folders so it survives uninstall and reinstall:
//!   Windows: %APPDATA%\\Air\\features\\<account>.json
//!   Linux:   $XDG_CONFIG_HOME/Air/features/<account>.json (usually ~/.config/Air/features)
//!
//! Only IDs and short results are kept: track IDs, "ai"/"human" results with a short reason
//! code, timestamp and the uploader channel/account ID and name, manual "human"/"ai"
//! overrides, uploader IDs/names the listener blocked, the AI detection switch, and Not
//! Interested entries (ID, title, artist, optional genre/tags, timestamp). Unknown keys are
//! dropped on write, so no token, key or profile data can end up in these files. Existing
//! files elsewhere under the Air folder are never read or removed.

use crate::util;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;

const APP_FOLDER: &str = "Air";
const DATA_FOLDER: &str = "features";
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_RESULTS: usize = 20_000;
const MAX_NOT_INTERESTED: usize = 2_000;
const MAX_AI_UPLOADERS: usize = 2_000;
const MAX_ID: usize = 80;
const MAX_REASON: usize = 24;
const MAX_TITLE: usize = 240;
const MAX_ARTIST: usize = 160;
const MAX_GENRE: usize = 60;
const MAX_TAG: usize = 40;
const MAX_TAGS: usize = 8;
const REASON_CODES: [&str; 8] = [
    "artist",
    "source-tag",
    "title",
    "channel",
    "description",
    "mixed",
    "old-release",
    "clean",
];

fn valid_account(key: &str) -> bool {
    !key.is_empty() && key.len() <= 64 && key.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

fn base_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            if !appdata.is_empty() {
                return Some(PathBuf::from(appdata).join(APP_FOLDER));
            }
        }
        std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join("AppData").join("Roaming").join(APP_FOLDER))
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(config) = std::env::var_os("XDG_CONFIG_HOME") {
            let path = PathBuf::from(config);
            if path.is_absolute() {
                return Some(path.join(APP_FOLDER));
            }
        }
        std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config").join(APP_FOLDER))
    }
}

fn file_path(account: &str) -> Option<PathBuf> {
    base_dir().map(|dir| dir.join(DATA_FOLDER).join(format!("{}.json", account)))
}

fn default_document() -> Value {
    json!({
        "version": 1,
        "aiDetection": true,
        "aiResults": {},
        "aiOverrides": {},
        "aiUploaders": [],
        "notInterested": [],
    })
}

fn short_text(value: Option<&Value>, max: usize) -> Option<String> {
    let text = value?.as_str()?.trim();
    if text.is_empty() {
        return None;
    }
    let clipped: String = text.chars().take(max).collect();
    Some(clipped)
}

fn clean_id(value: Option<&Value>) -> Option<String> {
    let id = short_text(value, MAX_ID)?;
    if id.chars().any(|c| c.is_control()) {
        return None;
    }
    Some(id)
}

fn clean_results(raw: Option<&Value>) -> Value {
    let mut out = Map::new();
    let Some(entries) = raw.and_then(Value::as_object) else { return Value::Object(out); };
    for (key, value) in entries {
        if out.len() >= MAX_RESULTS {
            break;
        }
        let Some(id) = clean_id(Some(&Value::String(key.clone()))) else { continue; };
        let Some(record) = value.as_object() else { continue; };
        let Some(is_ai) = record.get("ai").and_then(Value::as_bool) else { continue; };
        let reason = short_text(record.get("reason"), MAX_REASON)
            .filter(|code| REASON_CODES.contains(&code.as_str()))
            .unwrap_or_else(|| if is_ai { "mixed".into() } else { "clean".into() });
        let at = record.get("at").and_then(Value::as_f64).unwrap_or(0.0);
        let mut item = Map::new();
        item.insert("ai".into(), json!(is_ai));
        item.insert("reason".into(), json!(reason));
        item.insert("at".into(), json!(at.round()));
        // Uploader channel/account ID of the song (absent for official releases and local files).
        if let Some(uploader_id) = clean_id(record.get("uploaderId")) {
            item.insert("uploaderId".into(), json!(uploader_id));
            if let Some(uploader_name) = short_text(record.get("uploaderName"), MAX_ARTIST) {
                item.insert("uploaderName".into(), json!(uploader_name));
            }
        }
        out.insert(id, Value::Object(item));
    }
    Value::Object(out)
}

fn clean_overrides(raw: Option<&Value>) -> Value {
    let mut out = Map::new();
    let Some(entries) = raw.and_then(Value::as_object) else { return Value::Object(out); };
    for (key, value) in entries {
        if out.len() >= MAX_RESULTS {
            break;
        }
        let Some(id) = clean_id(Some(&Value::String(key.clone()))) else { continue; };
        // "human" = the listener said the detection was wrong, "ai" = marked by hand.
        match value.as_str() {
            Some("human") => {
                out.insert(id, json!("human"));
            }
            Some("ai") => {
                out.insert(id, json!("ai"));
            }
            _ => {}
        }
    }
    Value::Object(out)
}

fn clean_ai_uploaders(raw: Option<&Value>) -> Value {
    let mut out: Vec<Value> = Vec::new();
    let Some(entries) = raw.and_then(Value::as_array) else { return Value::Array(out); };
    for entry in entries {
        if out.len() >= MAX_AI_UPLOADERS {
            break;
        }
        let Some(record) = entry.as_object() else { continue; };
        let Some(id) = clean_id(record.get("id")) else { continue; };
        if out.iter().any(|existing| existing.get("id").and_then(Value::as_str) == Some(id.as_str())) {
            continue;
        }
        let name = short_text(record.get("name"), MAX_ARTIST).unwrap_or_default();
        let at = record.get("at").and_then(Value::as_f64).unwrap_or(0.0);
        out.push(json!({ "id": id, "name": name, "at": at.round() }));
    }
    Value::Array(out)
}

fn clean_not_interested(raw: Option<&Value>) -> Value {
    let mut out: Vec<Value> = Vec::new();
    let Some(entries) = raw.and_then(Value::as_array) else { return Value::Array(out); };
    for entry in entries {
        if out.len() >= MAX_NOT_INTERESTED {
            break;
        }
        let Some(record) = entry.as_object() else { continue; };
        let Some(id) = clean_id(record.get("id")) else { continue; };
        if out.iter().any(|existing| existing.get("id").and_then(Value::as_str) == Some(id.as_str())) {
            continue;
        }
        let title = short_text(record.get("title"), MAX_TITLE).unwrap_or_default();
        let artist = short_text(record.get("artist"), MAX_ARTIST).unwrap_or_default();
        let at = record.get("at").and_then(Value::as_f64).unwrap_or(0.0);
        let mut item = Map::new();
        item.insert("id".into(), json!(id));
        item.insert("title".into(), json!(title));
        item.insert("artist".into(), json!(artist));
        if let Some(artist_id) = clean_id(record.get("artistId")) {
            item.insert("artistId".into(), json!(artist_id));
        }
        if let Some(genre) = short_text(record.get("genre"), MAX_GENRE) {
            item.insert("genre".into(), json!(genre));
        }
        if let Some(tags) = record.get("tags").and_then(Value::as_array) {
            let mut clean_tags: Vec<Value> = Vec::new();
            for tag in tags {
                if clean_tags.len() >= MAX_TAGS {
                    break;
                }
                if let Some(text) = short_text(Some(tag), MAX_TAG) {
                    clean_tags.push(json!(text));
                }
            }
            if !clean_tags.is_empty() {
                item.insert("tags".into(), json!(clean_tags));
            }
        }
        item.insert("at".into(), json!(at.round()));
        out.push(Value::Object(item));
    }
    Value::Array(out)
}

/// Keeps only the known fields with bounded sizes.
pub fn sanitize(raw: &Value) -> Value {
    let record = raw.as_object();
    let ai_detection = record
        .and_then(|r| r.get("aiDetection"))
        .and_then(Value::as_bool)
        .unwrap_or(true);
    json!({
        "version": 1,
        "aiDetection": ai_detection,
        "aiResults": clean_results(record.and_then(|r| r.get("aiResults"))),
        "aiOverrides": clean_overrides(record.and_then(|r| r.get("aiOverrides"))),
        "aiUploaders": clean_ai_uploaders(record.and_then(|r| r.get("aiUploaders"))),
        "notInterested": clean_not_interested(record.and_then(|r| r.get("notInterested"))),
    })
}

fn read_account(account: &str) -> Value {
    let Some(path) = file_path(account) else { return default_document(); };
    let Ok(meta) = fs::metadata(&path) else { return default_document(); };
    if meta.len() > MAX_FILE_BYTES {
        return default_document();
    }
    match util::read_json(&path) {
        Some(value) => sanitize(&value),
        None => default_document(),
    }
}

fn write_account(account: &str, raw: &Value) -> Result<(), String> {
    let Some(path) = file_path(account) else { return Err("account data folder is unavailable".into()); };
    let clean = sanitize(raw);
    util::write_json(&path, &clean).map_err(|err| format!("could not save account data: {}", err))
}

pub fn account_route(route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    match route {
        "account-data:get" => {
            let account = util::arg_str(args, 0);
            if !valid_account(&account) {
                return Some(Err("invalid account key".into()));
            }
            Some(Ok(read_account(&account)))
        }
        "account-data:set" => {
            let account = util::arg_str(args, 0);
            if !valid_account(&account) {
                return Some(Err("invalid account key".into()));
            }
            let Some(payload) = args.get(1) else { return Some(Err("missing account data".into())); };
            Some(write_account(&account, payload).map(|_| json!({ "ok": true })))
        }
        _ => None,
    }
}
