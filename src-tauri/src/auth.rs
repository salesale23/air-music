use crate::util::{arg_str, arg_value, atomic_write, emit, now_ms, read_json, write_json};
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Notify;

pub const SUPABASE_URL: &str = "https://ifwhhnhxlncmqergutke.supabase.co";
pub const SUPABASE_PUBLISHABLE_KEY: &str = "sb_publishable_rHzUnHPrsCZ0ScL-smcwPw_nQZLoxy0";
pub const SUPABASE_CALLBACK_PORT: u16 = 43821;
pub const SUPABASE_REDIRECT_URI: &str = "http://localhost:43821/callback";

const USERNAME_PATTERN_MAX: usize = 30;
const USERNAME_PATTERN_MIN: usize = 3;

pub struct SessionState {
    pub session: Option<Value>,
    pub youtube: Option<Value>,
}

pub struct OAuthState {
    pub generation: u64,
    pub pending: bool,
    pub cancel: Option<Arc<Notify>>,
    /// PKCE verifier for the browser sign-in attempt that is currently waiting.
    pub verifier: Option<String>,
    /// Result handed back to the waiting `start_oauth` call by the loopback server.
    pub result: Option<Value>,
}

fn session_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("auth")
}

fn decode_envelope(value: &Value) -> Option<Value> {
    let data = value.get("data")?.as_str()?;
    let bytes = STANDARD.decode(data).ok()?;
    let text = String::from_utf8(bytes).ok()?;
    let parsed: Value = serde_json::from_str(&text).ok()?;
    if valid_session(&parsed) { Some(parsed) } else { None }
}

pub fn valid_session(value: &Value) -> bool {
    let Some(obj) = value.as_object() else { return false };
    let non_empty = |key: &str| obj.get(key).and_then(Value::as_str).map(|s| !s.is_empty()).unwrap_or(false);
    non_empty("accessToken") && non_empty("refreshToken")
}

fn read_session_file(path: &Path) -> Option<Value> {
    read_json(path).and_then(|v| decode_envelope(&v))
}

pub fn write_session_envelope(path: &Path, next: Option<&Value>) {
    match next {
        None => {
            let _ = std::fs::remove_file(path);
        }
        Some(session) => {
            let text = serde_json::to_string(session).unwrap_or_default();
            let envelope = json!({
                "version": 1,
                "encrypted": false,
                "data": STANDARD.encode(text.as_bytes()),
            });
            let _ = write_json(path, &envelope);
        }
    }
}

pub fn session_path(data_dir: &Path) -> PathBuf {
    session_dir(data_dir).join("session.json")
}

pub fn youtube_session_path(data_dir: &Path) -> PathBuf {
    session_dir(data_dir).join("youtube-session.json")
}

pub fn supabase_session_path(data_dir: &Path) -> PathBuf {
    session_dir(data_dir).join("supabase-session.json")
}

/// Convert a raw Supabase session into the renderer's stored auth-session shape.
pub fn supabase_auth_tokens(session: &Value) -> Value {
    let user = session.get("user").cloned().unwrap_or(Value::Null);
    let meta = user.get("user_metadata").and_then(Value::as_object).cloned().unwrap_or_default();
    let app_meta = user.get("app_metadata").and_then(Value::as_object).cloned().unwrap_or_default();
    let expires_at = session
        .get("expires_at")
        .and_then(Value::as_f64)
        .map(|secs| iso_from_ms((secs * 1000.0) as i64))
        .unwrap_or_else(|| {
            let expires_in = session.get("expires_in").and_then(Value::as_f64).unwrap_or(3600.0);
            iso_from_ms(now_ms() + (expires_in * 1000.0) as i64)
        });
    let str_meta = |key: &str| meta.get(key).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    let app_username = str_meta("username");
    let provider_handle = str_meta("user_name").or_else(|| str_meta("name"));
    let display_meta = str_meta("display_name").or_else(|| str_meta("full_name")).or_else(|| str_meta("name"));
    let role = app_meta.get("role").and_then(Value::as_str).unwrap_or("");
    let username_value = match (&app_username, &provider_handle) {
        (Some(v), _) => json!(v),
        (None, Some(v)) => json!(v),
        _ => Value::Null,
    };
    let display_value = match (&display_meta, &app_username, &provider_handle) {
        (Some(v), _, _) => json!(v),
        (None, Some(v), _) => json!(v),
        (None, None, Some(v)) => json!(v),
        _ => Value::Null,
    };
    json!({
        "accessToken": session.get("access_token").cloned().unwrap_or(json!("")),
        "refreshToken": session.get("refresh_token").cloned().unwrap_or(json!("")),
        "accessTokenExpiresAt": expires_at,
        "user": {
            "id": user.get("id").and_then(Value::as_str).unwrap_or("supabase-user"),
            "email": user.get("email").and_then(Value::as_str).unwrap_or(""),
            "username": username_value,
            "displayName": display_value,
            "isAdmin": matches!(role, "admin" | "moderator" | "owner"),
            "avatarUrl": meta.get("avatar_url").and_then(Value::as_str).map(|s| json!(s)).unwrap_or(Value::Null),
            "passwordChangedAt": Value::Null,
            "hasPassword": false,
            "createdAt": user.get("created_at").and_then(Value::as_str).unwrap_or("1970-01-01T00:00:00.000Z"),
        }
    })
}

fn iso_from_ms(ms: i64) -> String {
    // civil date conversion (UTC), no chrono dependency
    let secs = ms.div_euclid(1000);
    let millis = ms.rem_euclid(1000);
    let days = secs.div_euclid(86400);
    let sod = secs.rem_euclid(86400);
    let (h, m, s) = (sod / 3600, (sod % 3600) / 60, sod % 60);
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z", year, month, d, h, m, s, millis)
}

pub fn load_sessions(data_dir: &Path) -> SessionState {
    let mut session = read_session_file(&session_path(data_dir));
    if session.is_none() {
        if let Some(raw) = read_json(&supabase_session_path(data_dir)) {
            if raw.get("access_token").and_then(Value::as_str).is_some() {
                let tokens = supabase_auth_tokens(&raw);
                write_session_envelope(&session_path(data_dir), Some(&tokens));
                session = Some(tokens);
            }
        }
    }
    let youtube = read_session_file(&youtube_session_path(data_dir));
    SessionState { session, youtube }
}

pub fn current_auth_session(state: &crate::AppState) -> Option<Value> {
    state.sessions.lock().unwrap().session.clone()
}

pub fn apply_supabase_session(app: &AppHandle, state: &crate::AppState, session: Option<Value>) {
    let path = supabase_session_path(&state.data_dir);
    let auth_path = session_path(&state.data_dir);
    match &session {
        None => {
            let _ = std::fs::remove_file(&path);
            write_session_envelope(&auth_path, None);
            state.sessions.lock().unwrap().session = None;
            emit(app, "auth:session-changed", vec![Value::Null]);
        }
        Some(s) => {
            let _ = write_json(&path, s);
            let tokens = supabase_auth_tokens(s);
            write_session_envelope(&auth_path, Some(&tokens));
            state.sessions.lock().unwrap().session = Some(tokens.clone());
            emit(app, "auth:session-changed", vec![tokens]);
        }
    }
}

pub fn auth_get_session(state: &crate::AppState) -> Value {
    state.sessions.lock().unwrap().session.clone().unwrap_or(Value::Null)
}

pub fn auth_set_session(app: &AppHandle, state: &crate::AppState, args: &[Value]) -> Value {
    let incoming = args.first().cloned().unwrap_or(Value::Null);
    let accepted = if valid_session(&incoming) { Some(incoming) } else { None };
    write_session_envelope(&session_path(&state.data_dir), accepted.as_ref());
    state.sessions.lock().unwrap().session = accepted.clone();
    emit(app, "auth:session-changed", vec![accepted.clone().unwrap_or(Value::Null)]);
    accepted.unwrap_or(Value::Null)
}

pub fn youtube_auth_set_session(state: &crate::AppState, args: &[Value]) -> Value {
    let incoming = args.first().cloned().unwrap_or(Value::Null);
    let accepted = if valid_session(&incoming) { Some(incoming) } else { None };
    write_session_envelope(&youtube_session_path(&state.data_dir), accepted.as_ref());
    state.sessions.lock().unwrap().youtube = accepted.clone();
    accepted.unwrap_or(Value::Null)
}

fn trusted_api_base(url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url) else { return false };
    if parsed.scheme() == "https" { return true; }
    if parsed.scheme() != "http" { return false; }
    matches!(parsed.host_str(), Some("localhost") | Some("127.0.0.1") | Some("[::1]"))
}

pub async fn auth_refresh(app: &AppHandle, state: &crate::AppState, args: &[Value]) -> Value {
    let input = args.first().cloned().unwrap_or(json!({}));
    let api_base = input.get("apiBaseUrl").and_then(Value::as_str).unwrap_or("").to_string();
    let previous_token = input.get("refreshToken").and_then(Value::as_str).map(str::to_string);
    let stored = { state.sessions.lock().unwrap().session.clone() };
    let Some(stored) = stored else {
        return json!({ "outcome": "no_session", "session": null });
    };
    let stored_refresh = stored.get("refreshToken").and_then(Value::as_str).unwrap_or("").to_string();
    if let Some(prev) = previous_token.as_deref() {
        if !prev.is_empty() && prev != stored_refresh {
            return json!({ "outcome": "rotated", "session": stored });
        }
    }
    if !trusted_api_base(&api_base) {
        return json!({ "outcome": "transient", "session": stored, "reason": "untrusted api base url" });
    }
    let base = api_base.trim_end_matches('/').to_string();
    let url = format!("{}/v1/auth/refresh", base);
    let mut last_reason = String::new();
    let mut outcome = "transient";
    for attempt in 0..2 {
        let response = state
            .http
            .post(&url)
            .timeout(Duration::from_secs(15))
            .header("Content-Type", "application/json")
            .body(json!({ "refreshToken": stored_refresh }).to_string())
            .send()
            .await;
        let response = match response {
            Ok(r) => r,
            Err(err) => {
                return json!({ "outcome": "transient", "session": current_or(state, &stored), "reason": err.to_string() });
            }
        };
        let status = response.status();
        if status.is_success() {
            let body: Value = response.json().await.unwrap_or(json!({}));
            let mut merged = stored.as_object().cloned().unwrap_or_default();
            if let Some(patch) = body.as_object() {
                for (k, v) in patch {
                    if k == "user" && v.is_null() { continue; }
                    merged.insert(k.clone(), v.clone());
                }
            }
            let merged = Value::Object(merged);
            if !valid_session(&merged) {
                return json!({ "outcome": "transient", "session": current_or(state, &stored), "reason": "malformed refresh response" });
            }
            let latest = { state.sessions.lock().unwrap().session.clone() };
            if latest.as_ref().and_then(|s| s.get("refreshToken")).and_then(Value::as_str) != Some(stored_refresh.as_str()) {
                return json!({ "outcome": "rotated", "session": latest });
            }
            write_session_envelope(&session_path(&state.data_dir), Some(&merged));
            state.sessions.lock().unwrap().session = Some(merged.clone());
            emit(app, "auth:session-changed", vec![merged.clone()]);
            return json!({ "outcome": "refreshed", "session": merged });
        }
        let body: Value = response.json().await.unwrap_or(json!({}));
        let code = body.get("code").and_then(Value::as_str).unwrap_or("").to_string();
        last_reason = if code.is_empty() { status.as_str().to_string() } else { format!("{} {}", status.as_str(), code) };
        if status.as_u16() != 401 && status.as_u16() != 403 {
            outcome = "transient";
            break;
        }
        if code == "INVALID_REFRESH_TOKEN" || code == "REFRESH_SESSION_EXPIRED" {
            let current = { state.sessions.lock().unwrap().session.clone() };
            if current.as_ref().and_then(|s| s.get("refreshToken")).and_then(Value::as_str) == Some(stored_refresh.as_str()) {
                write_session_envelope(&session_path(&state.data_dir), None);
                state.sessions.lock().unwrap().session = None;
                emit(app, "auth:session-changed", vec![Value::Null]);
            }
            let remaining = { state.sessions.lock().unwrap().session.clone() };
            return match remaining {
                Some(s) => json!({ "outcome": "rotated", "session": s, "reason": last_reason }),
                None => json!({ "outcome": "signed_out", "session": null, "reason": last_reason }),
            };
        }
        if attempt == 1 {
            outcome = "transient";
        }
    }
    json!({ "outcome": outcome, "session": current_or(state, &stored), "reason": last_reason })
}

fn current_or(state: &crate::AppState, fallback: &Value) -> Value {
    state.sessions.lock().unwrap().session.clone().unwrap_or_else(|| fallback.clone())
}

// ---------------------------------------------------------------------------
// Local cache (per-account library snapshot, secrets scrubbed)
// ---------------------------------------------------------------------------

fn secret_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    ["pass", "token", "secret", "authorization", "cookie", "refresh", "accesskey", "access_key"]
        .iter()
        .any(|needle| lower.contains(needle))
}

fn scrub(value: &Value, depth: usize) -> Value {
    if depth > 12 {
        return value.clone();
    }
    match value {
        Value::Array(items) => Value::Array(items.iter().map(|v| scrub(v, depth + 1)).collect()),
        Value::Object(map) => {
            let mut out = Map::new();
            for (key, entry) in map {
                if secret_key(key) { continue; }
                out.insert(key.clone(), scrub(entry, depth + 1));
            }
            Value::Object(out)
        }
        other => other.clone(),
    }
}

fn as_array(value: Option<&Value>) -> Vec<Value> {
    value.and_then(Value::as_array).cloned().unwrap_or_default()
}

fn local_cache_key(account_key: &str) -> String {
    if !account_key.is_empty() && account_key.chars().count() <= 128 {
        account_key.to_string()
    } else {
        "local".to_string()
    }
}

fn cache_file_path(state: &crate::AppState) -> PathBuf {
    state.data_dir.join("air-local-cache.json")
}

fn read_cache_file(path: &Path) -> Option<Map<String, Value>> {
    let parsed = read_json(path)?;
    if parsed.get("version").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let accounts = parsed.get("accounts")?.as_object()?.clone();
    let mut out = Map::new();
    out.insert("version".into(), json!(1));
    out.insert("accounts".into(), Value::Object(accounts));
    out.into_iter().collect::<Map<String, Value>>().into()
}

/// Cache file of the old Electron build. The old app is named "@air/client", so Electron
/// kept its userData folder in %APPDATA%\@air\client on Windows and, on Linux, in
/// $XDG_CONFIG_HOME/@air/client (~/.config/@air/client when XDG_CONFIG_HOME is unset or
/// relative). Read-only: the old data is never changed, moved or deleted.
fn legacy_cache_file() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let roaming = std::env::var_os("APPDATA")?;
        Some(PathBuf::from(roaming).join("@air").join("client").join("air-local-cache.json"))
    }
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME")?;
        Some(
            PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("@air")
                .join("client")
                .join("air-local-cache.json"),
        )
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let base = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())
            .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))?;
        Some(base.join("@air").join("client").join("air-local-cache.json"))
    }
}

/// Liked songs from the old Electron build's cache file, read-only: the old data is never
/// changed or moved. On Linux that is the old app's ~/.config/@air/client folder; the Tauri
/// app's own cache stays in its XDG data folder and receives the merged result from the
/// renderer (current likes first, old ones appended, nothing removed).
fn legacy_liked_songs(account_key: &str) -> Vec<Value> {
    if account_key == "local" {
        return Vec::new();
    }
    let Some(path) = legacy_cache_file() else {
        return Vec::new();
    };
    read_json(&path)
        .and_then(|file| file.get("accounts")?.get(account_key)?.get("likedSongs")?.as_array().cloned())
        .unwrap_or_default()
}

/// Current likes first, then old ones that are not already there.
fn merge_liked_songs(current: Vec<Value>, legacy: Vec<Value>) -> Vec<Value> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for item in current.into_iter().chain(legacy.into_iter()) {
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        if id.is_empty() || !seen.insert(id.to_string()) {
            continue;
        }
        out.push(scrub(&item, 0));
    }
    out
}

pub fn local_cache_get(state: &crate::AppState, args: &[Value]) -> Value {
    let key = local_cache_key(&arg_str(args, 0));
    let Some(file) = read_cache_file(&cache_file_path(state)) else {
        return json!({ "updatedAt": 0, "cachedSongs": [], "likedSongs": [], "playlists": [] });
    };
    let stored = file.get("accounts").and_then(|a| a.get(&key)).cloned().unwrap_or(Value::Null);
    let Some(s) = stored.as_object() else {
        return json!({ "updatedAt": 0, "cachedSongs": [], "likedSongs": [], "playlists": [] });
    };
    let mut out = Map::new();
    out.insert("updatedAt".into(), json!(s.get("updatedAt").and_then(Value::as_f64).unwrap_or(0.0)));
    out.insert("cachedSongs".into(), Value::Array(as_array(s.get("cachedSongs"))));
    let current_likes = as_array(s.get("likedSongs"));
    let legacy = legacy_liked_songs(&key);
    let liked = if legacy.is_empty() { current_likes } else { merge_liked_songs(current_likes, legacy) };
    out.insert("likedSongs".into(), Value::Array(liked));
    out.insert("playlists".into(), Value::Array(as_array(s.get("playlists"))));
    if let Some(home) = s.get("homeFeed") {
        if home.is_object() || home.is_array() {
            out.insert("homeFeed".into(), home.clone());
        }
    }
    Value::Object(out)
}

pub fn local_cache_set(state: &crate::AppState, args: &[Value]) -> Value {
    let account_key = arg_str(args, 0);
    let slice = arg_value(args, 1).cloned().unwrap_or(json!({}));
    let mut file = read_cache_file(&cache_file_path(state)).unwrap_or_else(|| {
        let mut m = Map::new();
        m.insert("version".into(), json!(1));
        m.insert("accounts".into(), Value::Object(Map::new()));
        m
    });
    let key = local_cache_key(&account_key);
    let mut clean = Map::new();
    clean.insert("updatedAt".into(), json!(now_ms()));
    clean.insert("cachedSongs".into(), Value::Array(as_array(slice.get("cachedSongs")).iter().map(|v| scrub(v, 0)).collect()));
    clean.insert("likedSongs".into(), Value::Array(as_array(slice.get("likedSongs")).iter().map(|v| scrub(v, 0)).collect()));
    clean.insert("playlists".into(), Value::Array(as_array(slice.get("playlists")).iter().map(|v| scrub(v, 0)).collect()));
    if let Some(home) = slice.get("homeFeed") {
        if home.is_object() || home.is_array() {
            clean.insert("homeFeed".into(), scrub(home, 0));
        }
    }
    if let Some(accounts) = file.get_mut("accounts").and_then(Value::as_object_mut) {
        accounts.insert(key, Value::Object(clean));
    }
    let _ = write_json(&cache_file_path(state), &Value::Object(file));
    json!({ "ok": true })
}

// ---------------------------------------------------------------------------
// Supabase auth bridge
// ---------------------------------------------------------------------------

fn auth_headers(extra: Option<(&str, &str)>) -> reqwest::header::HeaderMap {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert("apikey", SUPABASE_PUBLISHABLE_KEY.parse().unwrap());
    headers.insert("Content-Type", "application/json".parse().unwrap());
    if let Some((name, value)) = extra {
        if let Ok(v) = value.parse() {
            headers.insert(reqwest::header::HeaderName::from_bytes(name.as_bytes()).unwrap(), v);
        }
    }
    headers
}

fn bearer_headers(token: &str) -> reqwest::header::HeaderMap {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert("apikey", SUPABASE_PUBLISHABLE_KEY.parse().unwrap());
    headers.insert("Authorization", format!("Bearer {}", token).parse().unwrap());
    headers
}

async fn read_json_body(response: reqwest::Response) -> (bool, u16, Value) {
    let status = response.status();
    let bytes = response.bytes().await.unwrap_or_default();
    let body: Value = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status.is_success(), status.as_u16(), body)
}

async fn call_auth_api(client: &reqwest::Client, pathname: &str, method: reqwest::Method, token: Option<&str>, payload: Option<Value>) -> (bool, u16, Value) {
    let mut headers = auth_headers(None);
    if let Some(token) = token {
        if let Ok(v) = format!("Bearer {}", token).parse() {
            headers.insert("Authorization", v);
        }
    }
    let mut req = client.request(method, format!("{}{}", SUPABASE_URL, pathname)).headers(headers);
    if let Some(body) = payload {
        req = req.json(&body);
    }
    match req.send().await {
        Ok(response) => read_json_body(response).await,
        Err(err) => (false, 0, json!({ "msg": err.to_string() })),
    }
}

/// Username sign-in through the username-login edge function.
async fn username_edge_login(client: &reqwest::Client, username: &str, password: &str) -> Result<Value, (String, String, u16)> {
    let response = client
        .post(format!("{}/functions/v1/username-login", SUPABASE_URL))
        .headers(auth_headers(Some(("Authorization", &format!("Bearer {}", SUPABASE_PUBLISHABLE_KEY)))))
        .json(&json!({ "username": username, "password": password }))
        .send()
        .await;
    let Ok(response) = response else {
        return Err(("Login failed".to_string(), "invalid_credentials".to_string(), 401));
    };
    let status = response.status();
    let body: Value = response.json().await.unwrap_or(json!({}));
    if status.is_success() && body.get("access_token").and_then(Value::as_str).map(|s| !s.is_empty()).unwrap_or(false) {
        return Ok(body);
    }
    let detail = body.get("message").and_then(Value::as_str).unwrap_or("Login failed").to_string();
    let code = if status.as_u16() == 429 { "rate_limited" } else { "invalid_credentials" };
    Err((detail, code.to_string(), status.as_u16()))
}

/// Supabase email + password sign-in.
async fn password_grant(client: &reqwest::Client, email: &str, password: &str) -> Result<Value, (String, String, u16)> {
    let (ok, status, body) = call_auth_api(
        client,
        "/auth/v1/token?grant_type=password",
        reqwest::Method::POST,
        None,
        Some(json!({ "email": email, "password": password })),
    )
    .await;
    if ok && body.get("access_token").and_then(Value::as_str).is_some() {
        return Ok(body);
    }
    let (_, code) = classify_auth_error(&body, "Sign-in failed");
    let code = code.unwrap_or_else(|| "invalid_credentials".to_string());
    let error = if code == "email_not_confirmed" { "Email not confirmed" } else { "Invalid email or password." };
    Err((error.to_string(), code, status))
}

async fn fill_session_user(client: &reqwest::Client, body: &mut Value) {
    if body.get("user").map(Value::is_null).unwrap_or(true) {
        if let Some(token) = body.get("access_token").and_then(Value::as_str) {
            if let Some(user) = fetch_user(client, token).await {
                body["user"] = user;
            }
        }
    }
}

pub fn stored_supabase_session(state: &crate::AppState) -> Option<Value> {
    let session = read_json(&supabase_session_path(&state.data_dir))?;
    let access = session.get("access_token").and_then(Value::as_str).unwrap_or("");
    let refresh = session.get("refresh_token").and_then(Value::as_str).unwrap_or("");
    if access.is_empty() || refresh.is_empty() { None } else { Some(session) }
}

fn active_token(state: &crate::AppState) -> Option<(Value, String)> {
    let session = stored_supabase_session(state)?;
    let token = session.get("access_token").and_then(Value::as_str)?.to_string();
    if token.is_empty() { None } else { Some((session, token)) }
}

async fn fetch_user(client: &reqwest::Client, access_token: &str) -> Option<Value> {
    let response = client
        .get(format!("{}/auth/v1/user", SUPABASE_URL))
        .headers(bearer_headers(access_token))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() { return None; }
    response.json::<Value>().await.ok()
}

fn classify_auth_error(body: &Value, fallback: &str) -> (String, Option<String>) {
    let raw_code = ["code", "error_code", "error"].iter()
        .find_map(|k| body.get(*k).and_then(Value::as_str))
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let message = ["msg", "message", "error_description", "error"]
        .iter()
        .find_map(|k| body.get(*k).and_then(Value::as_str))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback)
        .to_string();
    let lower = message.to_ascii_lowercase();
    let raw_match = |codes: &[&str]| codes.contains(&raw_code.as_str());
    let phrase = |phrases: &[&str]| phrases.iter().any(|p| lower.contains(p));
    let code = if raw_match(&["over_email_send_rate_limit", "over_sms_send_rate_limit"]) || phrase(&["rate limit", "too many"]) {
        "email_rate_limited"
    } else if raw_match(&["email_address_invalid", "invalid_email"]) || phrase(&["unable to validate email", "invalid email"]) {
        "email_address_invalid"
    } else if raw_match(&["weak_password"]) || (lower.contains("password") && lower.contains("at least")) {
        "weak_password"
    } else if raw_match(&["email_exists", "user_already_exists", "identities_already_exists"]) || phrase(&["already registered", "already exists", "user already"]) {
        "email_already_used"
    } else if raw_match(&["captcha_failed", "hcaptcha_failed"]) || lower.contains("captcha") {
        "captcha_failed"
    } else if raw_match(&["signup_disabled", "email_provider_disabled"]) || phrase(&["signups not allowed", "signup disabled", "sign up disabled"]) {
        "signup_disabled"
    } else if raw_match(&["otp_expired", "token_expired"]) || lower.contains("expired") {
        "code_expired"
    } else if raw_match(&["otp_not_found", "token_not_found", "invalid_otp", "token_invalid"])
        || (lower.contains("invalid") && (lower.contains("otp") || lower.contains("token") || lower.contains("code")))
    {
        "invalid_code"
    } else if raw_match(&["email_not_confirmed"]) || lower.contains("email not confirmed") {
        "email_not_confirmed"
    } else if raw_match(&["invalid_grant", "invalid_login_credentials"]) || lower.contains("invalid login credentials") {
        "invalid_credentials"
    } else if !raw_code.is_empty() {
        "supabase_raw"
    } else if lower.contains("password") {
        "weak_password"
    } else {
        ""
    };
    if code == "supabase_raw" {
        let safe: String = raw_code.chars().map(|c| if c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' { c } else { '_' }).collect();
        return (message, Some(format!("supabase_{}", safe)));
    }
    (message, if code.is_empty() { None } else { Some(code.to_string()) })
}

fn api_failure(body: &Value, fallback: &str, status: u16) -> Value {
    let (error, code) = classify_auth_error(body, fallback);
    let mut out = Map::new();
    out.insert("ok".into(), json!(false));
    out.insert("error".into(), json!(error));
    if let Some(code) = code { out.insert("code".into(), json!(code)); }
    if status != 0 { out.insert("status".into(), json!(status)); }
    Value::Object(out)
}

fn session_from_body(body: &Value) -> Option<Value> {
    body.get("access_token").and_then(Value::as_str).filter(|s| !s.is_empty())?;
    Some(body.clone())
}

async fn supabase_rest(client: &reqwest::Client, pathname: &str, method: reqwest::Method, token: Option<&str>, payload: Option<Value>) -> (bool, u16, Value) {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert("apikey", SUPABASE_PUBLISHABLE_KEY.parse().unwrap());
    headers.insert("Content-Type", "application/json".parse().unwrap());
    headers.insert("Prefer", "return=representation".parse().unwrap());
    if let Some(token) = token {
        if let Ok(v) = format!("Bearer {}", token).parse() {
            headers.insert("Authorization", v);
        }
    }
    let mut req = client.request(method, format!("{}{}", SUPABASE_URL, pathname)).headers(headers);
    if let Some(body) = payload {
        req = req.json(&body);
    }
    match req.send().await {
        Ok(response) => read_json_body(response).await,
        Err(err) => (false, 0, json!({ "message": err.to_string() })),
    }
}

fn normalize_username(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

fn valid_username(name: &str) -> bool {
    let len = name.len();
    (USERNAME_PATTERN_MIN..=USERNAME_PATTERN_MAX).contains(&len)
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn is_username_taken(status: u16, body: &Value) -> bool {
    let detail = body.get("message").and_then(Value::as_str).unwrap_or("").to_ascii_lowercase();
    status == 409 || body.get("code").and_then(Value::as_str) == Some("23505") || detail.contains("duplicate") || detail.contains("unique")
}

async fn check_username_available(client: &reqwest::Client, username: &str) -> Value {
    let normalized = normalize_username(username);
    if !valid_username(&normalized) {
        return json!({ "ok": false, "code": "invalid_username", "error": "Invalid username" });
    }
    let query = format!("/rest/v1/profiles?select=id,username&username_lower=eq.{}&limit=1", urlencoding::encode(&normalized));
    let (ok, status, body) = supabase_rest(client, &query, reqwest::Method::GET, None, None).await;
    if !ok {
        return json!({ "ok": false, "status": status, "code": "profiles_unavailable", "error": "Username check unavailable" });
    }
    let existing = body.as_array().map(|a| a.len()).unwrap_or(0);
    if existing == 0 {
        json!({ "ok": true, "username": normalized })
    } else {
        json!({ "ok": false, "code": "username_taken", "username": normalized, "error": "Username is taken" })
    }
}

async fn claim_username(client: &reqwest::Client, token: &str, requested: &str) -> Value {
    let normalized = normalize_username(requested);
    if !valid_username(&normalized) {
        return json!({ "ok": false, "code": "invalid_username", "error": "Invalid username" });
    }
    let (ok, status, body) = supabase_rest(client, "/rest/v1/rpc/claim_username_by_user", reqwest::Method::POST, Some(token), Some(json!({ "p_username": normalized }))).await;
    if !ok {
        if is_username_taken(status, &body) {
            return json!({ "ok": false, "status": status, "code": "username_taken", "error": "Username is taken" });
        }
        if status == 404 {
            return json!({ "ok": false, "status": status, "code": "profiles_unavailable", "error": "Profile service is not set up yet" });
        }
        let detail = body.get("message").and_then(Value::as_str).unwrap_or("Could not claim username");
        return json!({ "ok": false, "status": status, "code": "profile_update_failed", "error": detail });
    }
    let claimed = match &body {
        Value::String(s) => s.trim_matches('"').to_string(),
        other => other.get("username").and_then(Value::as_str).map(str::to_string).unwrap_or_else(|| normalized.clone()),
    };
    json!({ "ok": true, "username": claimed })
}

async fn fetch_my_profile(client: &reqwest::Client, token: &str) -> Value {
    let Some(user) = fetch_user(client, token).await else {
        return json!({ "ok": false, "code": "profiles_unavailable", "error": "Could not load profile" });
    };
    if let Some(my_id) = user.get("id").and_then(Value::as_str) {
        let query = format!("/rest/v1/profiles?select=username,display_name&id=eq.{}&limit=1", urlencoding::encode(my_id));
        let (ok, _, body) = supabase_rest(client, &query, reqwest::Method::GET, Some(token), None).await;
        if ok {
            if let Some(row) = body.as_array().and_then(|a| a.first()) {
                if let Some(username) = row.get("username").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    let display = row.get("display_name").cloned().unwrap_or(Value::Null);
                    return json!({ "ok": true, "username": username, "displayName": display });
                }
            }
        }
    }
    let meta = user.get("user_metadata").and_then(Value::as_object).cloned().unwrap_or_default();
    let email = user.get("email").and_then(Value::as_str).unwrap_or("");
    let requested = meta.get("username").and_then(Value::as_str)
        .map(str::to_string)
        .or_else(|| email.split('@').next().filter(|s| !s.is_empty()).map(str::to_string))
        .unwrap_or_else(|| "user".to_string());
    claim_username(client, token, &requested).await
}

async fn update_user_metadata(client: &reqwest::Client, token: &str, data: Value) -> Value {
    let (ok, status, body) = call_auth_api(client, "/auth/v1/user", reqwest::Method::PUT, Some(token), Some(json!({ "data": data }))).await;
    if ok { json!({ "ok": true }) } else { api_failure(&body, "Could not update profile", status) }
}

async fn set_display_name(client: &reqwest::Client, token: &str, display_name: &str) -> Value {
    let trimmed = display_name.trim();
    if trimmed.is_empty() {
        return json!({ "ok": false, "code": "invalid_display_name", "error": "Display name is empty" });
    }
    let Some(user) = fetch_user(client, token).await else {
        return json!({ "ok": false, "code": "no_session", "error": "No active session" });
    };
    let Some(my_id) = user.get("id").and_then(Value::as_str) else {
        return json!({ "ok": false, "code": "no_session", "error": "No active session" });
    };
    let save_failed = "Could not save display name to your profile";
    let query = format!("/rest/v1/profiles?id=eq.{}", urlencoding::encode(my_id));
    let (ok, status, body) = supabase_rest(client, &query, reqwest::Method::PATCH, Some(token), Some(json!({ "display_name": trimmed }))).await;
    if !ok {
        return json!({ "ok": false, "status": status, "code": "profile_update_failed", "error": save_failed });
    }
    let saved_ok = body.as_array().and_then(|a| a.first()).and_then(|r| r.get("display_name")).and_then(Value::as_str) == Some(trimmed);
    if !saved_ok {
        return json!({ "ok": false, "code": "profile_update_failed", "error": save_failed });
    }
    let meta = update_user_metadata(client, token, json!({ "display_name": trimmed, "full_name": trimmed })).await;
    if meta.get("ok").and_then(Value::as_bool) != Some(true) {
        return meta;
    }
    json!({ "ok": true, "displayName": trimmed })
}

async fn apply_refreshed_session_if_needed(app: &AppHandle, state: &crate::AppState, restored: Value) -> Value {
    let exp_ms = restored.get("expires_at").and_then(Value::as_f64).unwrap_or(0.0) * 1000.0;
    let mut fresh = restored.clone();
    let refresh_token = restored.get("refresh_token").and_then(Value::as_str).unwrap_or("");
    if exp_ms > 0.0 && exp_ms - now_ms() as f64 <= 120_000.0 && !refresh_token.is_empty() {
        let response = state.http
            .post(format!("{}/auth/v1/token?grant_type=refresh_token", SUPABASE_URL))
            .headers(auth_headers(None))
            .json(&json!({ "refresh_token": refresh_token }))
            .send()
            .await;
        if let Ok(response) = response {
            if response.status().is_success() {
                if let Ok(body) = response.json::<Value>().await {
                    if body.get("access_token").and_then(Value::as_str).is_some() {
                        fresh = body;
                    }
                }
            }
        }
    }
    if fresh.get("user").map(Value::is_null).unwrap_or(true) {
        if let Some(token) = fresh.get("access_token").and_then(Value::as_str) {
            if let Some(user) = fetch_user(&state.http, token).await {
                fresh["user"] = user;
            }
        }
    }
    apply_supabase_session(app, state, Some(fresh.clone()));
    fresh
}

static SHARED_AIR_TOKEN_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Supabase access token for the Shared Air realtime socket. Refreshes it when it is
/// about to run out (5 minute window, the same as the old token getter) and saves the
/// rotated session. Returns None when nobody is signed in. Overlapping asks (connect
/// and heartbeat) wait on the same lock so a refresh token is never spent twice.
pub async fn shared_air_access_token(app: &AppHandle, state: &crate::AppState) -> Option<String> {
    let _guard = SHARED_AIR_TOKEN_LOCK.lock().await;
    let session = stored_supabase_session(state)?;
    let access = session.get("access_token").and_then(Value::as_str).unwrap_or("");
    if access.is_empty() {
        return None;
    }
    let expires_at = match crate::shared_air_protocol::jwt_expires_at(access) {
        Some(ms) => Some(ms as f64),
        None => session
            .get("expires_at")
            .and_then(Value::as_f64)
            .filter(|secs| *secs != 0.0)
            .map(|secs| secs * 1000.0),
    };
    let refresh_token = session.get("refresh_token").and_then(Value::as_str).unwrap_or("");
    let needs_refresh = match expires_at {
        Some(ms) => ms - now_ms() as f64 <= 300_000.0,
        None => false,
    };
    if !needs_refresh || refresh_token.is_empty() {
        return Some(access.to_string());
    }
    let response = state.http
        .post(format!("{}/auth/v1/token?grant_type=refresh_token", SUPABASE_URL))
        .headers(auth_headers(None))
        .json(&json!({ "refresh_token": refresh_token }))
        .send()
        .await;
    if let Ok(response) = response {
        if response.status().is_success() {
            if let Ok(body) = response.json::<Value>().await {
                if let Some(token) = body.get("access_token").and_then(Value::as_str) {
                    let mut merged = session.as_object().cloned().unwrap_or_default();
                    if let Some(fresh) = body.as_object() {
                        for (key, value) in fresh {
                            if key == "user" && value.is_null() {
                                continue;
                            }
                            merged.insert(key.clone(), value.clone());
                        }
                    }
                    if merged.get("user").map(Value::is_null).unwrap_or(true) {
                        if let Some(user) = session.get("user") {
                            merged.insert("user".to_string(), user.clone());
                        }
                    }
                    let token = token.to_string();
                    apply_supabase_session(app, state, Some(Value::Object(merged)));
                    return Some(token);
                }
            }
        }
    }
    // never hand out nothing just because the refresh failed; the old token may still work
    Some(access.to_string())
}

/// Called once at startup: refreshes an expiring Supabase session and keeps the
/// stored auth session in sync.
pub async fn restore_supabase_session(app: AppHandle) {
    let state = app.state::<crate::AppState>();
    if let Some(restored) = stored_supabase_session(&state) {
        let _ = apply_refreshed_session_if_needed(&app, &state, restored).await;
    }
}

pub async fn supabase_route(app: &AppHandle, state: &crate::AppState, route: &str, args: &[Value]) -> Result<Value, String> {
    let client = &state.http;
    let no_session = json!({ "ok": false, "error": "No active session" });
    match route {
        "supabase:get-session" => Ok(stored_supabase_session(state).unwrap_or(Value::Null)),
        "supabase:is-sign-in-pending" => Ok(json!(state.oauth.lock().unwrap().pending)),
        "supabase:cancel-sign-in" => {
            cancel_oauth(state);
            Ok(json!({ "ok": true }))
        }
        "supabase:start-discord-sign-in" => start_oauth(app, state, "discord").await,
        "supabase:start-provider-sign-in" => {
            let provider = if arg_str(args, 0) == "google" { "google" } else { "discord" };
            start_oauth(app, state, provider).await
        }
        "supabase:sign-out" => {
            if let Some(current) = stored_supabase_session(state) {
                if let Some(token) = current.get("access_token").and_then(Value::as_str) {
                    let _ = client.post(format!("{}/auth/v1/logout", SUPABASE_URL)).headers(bearer_headers(token)).send().await;
                }
            }
            apply_supabase_session(app, state, None);
            Ok(json!({ "ok": true }))
        }
        "supabase:sign-up-email" => {
            let email = arg_str(args, 0);
            let password = arg_str(args, 1);
            let data = args.get(2).cloned().unwrap_or(json!({}));
            // PKCE challenge so the confirmation link comes back with ?code= to the
            // app's loopback listener instead of tokens in a URL fragment.
            let (_, challenge) = issue_email_pkce(state);
            let path = format!("/auth/v1/signup?redirect_to={}", urlencoding::encode(SUPABASE_REDIRECT_URI));
            let (ok, status, body) = call_auth_api(client, &path, reqwest::Method::POST, None, Some(json!({ "email": email, "password": password, "data": data, "code_challenge": challenge, "code_challenge_method": "s256" }))).await;
            if !ok {
                return Ok(api_failure(&body, "Sign-up failed", status));
            }
            let active = session_from_body(&body);
            let user_id = body.get("user").and_then(|u| u.get("id")).and_then(Value::as_str)
                .or_else(|| body.get("id").and_then(Value::as_str))
                .map(|s| s.to_string());
            if body.get("user").map(Value::is_null).unwrap_or(true) && active.is_none() {
                return Ok(json!({ "ok": true, "needsConfirmation": true }));
            }
            if let Some(session) = &active {
                apply_supabase_session(app, state, Some(session.clone()));
            }
            let mut out = Map::new();
            out.insert("ok".into(), json!(true));
            if let Some(session) = active { out.insert("session".into(), session); }
            if let Some(id) = user_id { out.insert("userId".into(), json!(id)); }
            out.insert("needsConfirmation".into(), json!(session_from_body(&body).is_none()));
            Ok(Value::Object(out))
        }
        "supabase:sign-in-email" => {
            let email = arg_str(args, 0);
            let password = arg_str(args, 1);
            let lower = email.trim().to_lowercase();
            // Legacy accounts were created as <username>@air.local; try the username edge
            // function first for those, then fall back to the normal password grant.
            let outcome = if lower.ends_with("@air.local") {
                let username = normalize_username(&lower[..lower.len() - "@air.local".len()]);
                let edge = if username.is_empty() {
                    Err(("Login failed".to_string(), "invalid_credentials".to_string(), 401))
                } else {
                    username_edge_login(client, &username, &password).await
                };
                match edge {
                    Ok(body) => Ok(body),
                    Err(_) => password_grant(client, &email, &password).await,
                }
            } else {
                password_grant(client, &email, &password).await
            };
            match outcome {
                Ok(mut body) => {
                    fill_session_user(client, &mut body).await;
                    apply_supabase_session(app, state, Some(body.clone()));
                    Ok(json!({ "ok": true, "session": body }))
                }
                Err((error, code, status)) => {
                    let mut out = Map::new();
                    out.insert("ok".into(), json!(false));
                    out.insert("error".into(), json!(error));
                    out.insert("code".into(), json!(code));
                    if status != 0 { out.insert("status".into(), json!(status)); }
                    Ok(Value::Object(out))
                }
            }
        }
        "supabase:verify-email-otp" => {
            let email = arg_str(args, 0);
            let token = arg_str(args, 1);
            let kind = if arg_str(args, 2) == "recovery" { "recovery" } else { "signup" };
            let (ok, status, body) = call_auth_api(client, "/auth/v1/verify", reqwest::Method::POST, None, Some(json!({ "email": email, "token": token, "type": kind }))).await;
            if !ok { return Ok(api_failure(&body, "Verification failed", status)); }
            let session = session_from_body(&body);
            if let Some(session) = &session { apply_supabase_session(app, state, Some(session.clone())); }
            let mut out = Map::new();
            out.insert("ok".into(), json!(true));
            if let Some(s) = session { out.insert("session".into(), s); }
            Ok(Value::Object(out))
        }
        "supabase:resend-signup-otp" => {
            let email = arg_str(args, 0);
            // Keep the existing sign-up verifier when there is one so the resent link
            // still matches; otherwise create a fresh challenge.
            let challenge = match read_email_pkce(state) {
                Some((_, challenge)) => challenge,
                None => issue_email_pkce(state).1,
            };
            let path = format!("/auth/v1/resend?redirect_to={}", urlencoding::encode(SUPABASE_REDIRECT_URI));
            let (ok, status, body) = call_auth_api(client, &path, reqwest::Method::POST, None, Some(json!({ "type": "signup", "email": email, "code_challenge": challenge, "code_challenge_method": "s256" }))).await;
            Ok(if ok { json!({ "ok": true }) } else { api_failure(&body, "Could not resend the code", status) })
        }
        "supabase:request-reset-otp" => {
            let email = arg_str(args, 0);
            let (_, challenge) = issue_email_pkce(state);
            let path = format!("/auth/v1/recover?redirect_to={}", urlencoding::encode(SUPABASE_REDIRECT_URI));
            let (ok, status, body) = call_auth_api(client, &path, reqwest::Method::POST, None, Some(json!({ "email": email, "redirect_to": SUPABASE_REDIRECT_URI, "code_challenge": challenge, "code_challenge_method": "s256" }))).await;
            Ok(if ok { json!({ "ok": true }) } else { api_failure(&body, "Could not send the reset email", status) })
        }
        "supabase:update-password" => {
            let Some((_, token)) = active_token(state) else { return Ok(no_session); };
            let (ok, status, body) = call_auth_api(client, "/auth/v1/user", reqwest::Method::PUT, Some(&token), Some(json!({ "password": arg_str(args, 0) }))).await;
            Ok(if ok { json!({ "ok": true }) } else { api_failure(&body, "Could not update the password", status) })
        }
        "supabase:update-metadata" => {
            let Some((session, token)) = active_token(state) else { return Ok(no_session); };
            let meta = args.first().cloned().unwrap_or(json!({}));
            let result = update_user_metadata(client, &token, meta.clone()).await;
            if result.get("ok").and_then(Value::as_bool) == Some(true) {
                if let Some(user) = fetch_user(client, &token).await {
                    let mut updated = session.clone();
                    updated["user"] = user;
                    apply_supabase_session(app, state, Some(updated));
                } else {
                    let mut updated = session.clone();
                    let existing_meta = updated.pointer("/user/user_metadata").and_then(Value::as_object).cloned().unwrap_or_default();
                    let mut merged = existing_meta;
                    if let Some(patch) = meta.as_object() {
                        for (k, v) in patch { merged.insert(k.clone(), v.clone()); }
                    }
                    let mut user = updated.get("user").cloned().unwrap_or_else(|| json!({ "id": "supabase-user" }));
                    if user.is_null() { user = json!({ "id": "supabase-user" }); }
                    user["user_metadata"] = Value::Object(merged);
                    updated["user"] = user;
                    apply_supabase_session(app, state, Some(updated));
                }
            }
            Ok(result)
        }
        "supabase:update-email" => {
            let Some((session, token)) = active_token(state) else { return Ok(no_session); };
            let (ok, status, body) = call_auth_api(client, "/auth/v1/user", reqwest::Method::PUT, Some(&token), Some(json!({ "email": arg_str(args, 0) }))).await;
            if !ok { return Ok(api_failure(&body, "Could not update email", status)); }
            if let Some(user) = fetch_user(client, &token).await {
                let mut updated = session.clone();
                updated["user"] = user;
                apply_supabase_session(app, state, Some(updated));
            }
            Ok(json!({ "ok": true }))
        }
        "supabase:delete-account" => {
            let Some((_, token)) = active_token(state) else { return Ok(no_session); };
            let unavailable = "Delete account is not available yet";
            let response = client
                .post(format!("{}/functions/v1/delete-account", SUPABASE_URL))
                .headers(auth_headers(Some(("Authorization", &format!("Bearer {}", token)))))
                .body("{}")
                .send()
                .await;
            match response {
                Ok(res) if res.status().is_success() => {
                    let _ = client.post(format!("{}/auth/v1/logout", SUPABASE_URL)).headers(bearer_headers(&token)).send().await;
                    apply_supabase_session(app, state, None);
                    Ok(json!({ "ok": true }))
                }
                Ok(res) => {
                    let body: Value = res.json().await.unwrap_or(json!({}));
                    let message = body.get("message").or_else(|| body.get("error")).and_then(Value::as_str).unwrap_or(unavailable);
                    Ok(json!({ "ok": false, "error": message }))
                }
                Err(_) => Ok(json!({ "ok": false, "error": unavailable })),
            }
        }
        "supabase:check-username" => {
            let r = check_username_available(client, &arg_str(args, 0)).await;
            if r.get("ok").and_then(Value::as_bool) == Some(true) {
                return Ok(json!({ "ok": true, "taken": false, "username": r.get("username") }));
            }
            match r.get("code").and_then(Value::as_str) {
                Some("username_taken") => Ok(json!({ "ok": true, "taken": true, "username": r.get("username") })),
                Some("invalid_username") => Ok(json!({ "ok": false, "taken": false, "code": "invalid_username", "error": "Invalid username" })),
                _ => Ok(json!({ "ok": false, "taken": false, "code": r.get("code").cloned().unwrap_or(json!("profiles_unavailable")), "error": r.get("error").cloned().unwrap_or(json!("Username check unavailable")) })),
            }
        }
        "supabase:claim-username" => {
            let Some((session, token)) = active_token(state) else {
                return Ok(json!({ "ok": false, "code": "no_session", "error": "No active session" }));
            };
            let r = claim_username(client, &token, &arg_str(args, 0)).await;
            if r.get("ok").and_then(Value::as_bool) == Some(true) {
                if let Some(username) = r.get("username").and_then(Value::as_str) {
                    let _ = update_user_metadata(client, &token, json!({ "username": username })).await;
                }
                if let Some(user) = fetch_user(client, &token).await {
                    let mut updated = session.clone();
                    updated["user"] = user;
                    apply_supabase_session(app, state, Some(updated));
                }
                return Ok(json!({ "ok": true, "username": r.get("username") }));
            }
            Ok(json!({ "ok": false, "code": r.get("code"), "error": r.get("error"), "status": r.get("status") }))
        }
        "supabase:set-display-name" => {
            let Some((session, token)) = active_token(state) else {
                return Ok(json!({ "ok": false, "code": "no_session", "error": "No active session" }));
            };
            let r = set_display_name(client, &token, &arg_str(args, 0)).await;
            if r.get("ok").and_then(Value::as_bool) == Some(true) {
                if let Some(user) = fetch_user(client, &token).await {
                    let mut updated = session.clone();
                    updated["user"] = user;
                    apply_supabase_session(app, state, Some(updated));
                }
                return Ok(json!({ "ok": true, "displayName": r.get("displayName") }));
            }
            Ok(json!({ "ok": false, "code": r.get("code"), "error": r.get("error"), "status": r.get("status") }))
        }
        "supabase:get-my-username" => {
            let Some((_, token)) = active_token(state) else {
                return Ok(json!({ "ok": false, "code": "no_session", "error": "No active session" }));
            };
            let r = fetch_my_profile(client, &token).await;
            if r.get("ok").and_then(Value::as_bool) == Some(true) {
                let mut out = Map::new();
                out.insert("ok".into(), json!(true));
                out.insert("username".into(), r.get("username").cloned().unwrap_or(Value::Null));
                if let Some(display) = r.get("displayName").and_then(Value::as_str) {
                    out.insert("displayName".into(), json!(display));
                }
                return Ok(Value::Object(out));
            }
            Ok(json!({ "ok": false, "code": r.get("code"), "error": r.get("error") }))
        }
        "supabase:sign-in-username" => {
            let username = normalize_username(&arg_str(args, 0));
            let password = arg_str(args, 1);
            let rejected = json!({ "ok": false, "error": "Login failed", "code": "invalid_credentials", "status": 401 });
            if username.is_empty() || password.is_empty() { return Ok(rejected); }
            let outcome = match username_edge_login(client, &username, &password).await {
                Ok(body) => Ok(body),
                Err((detail, code, status)) => {
                    // Legacy accounts may exist only as <username>@air.local in Supabase Auth.
                    match password_grant(client, &format!("{}@air.local", username), &password).await {
                        Ok(body) => Ok(body),
                        Err((error, fb_code, fb_status)) => {
                            if fb_code == "email_not_confirmed" {
                                Err((error, fb_code, fb_status))
                            } else {
                                Err((detail, code, status))
                            }
                        }
                    }
                }
            };
            match outcome {
                Ok(mut body) => {
                    fill_session_user(client, &mut body).await;
                    apply_supabase_session(app, state, Some(body.clone()));
                    Ok(json!({ "ok": true, "session": body }))
                }
                Err((error, code, status)) => Ok(json!({ "ok": false, "error": error, "code": code, "status": status })),
            }
        }
        _ => Err(format!("unknown route {}", route)),
    }
}

// ---------------------------------------------------------------------------
// Auth loopback server (127.0.0.1:43821, kept running for the app's lifetime):
// handles OAuth PKCE callbacks, email confirmation / recovery links and the
// fragment handoff used when GoTrue returns tokens in the URL hash.
// ---------------------------------------------------------------------------

fn html_response(status_line: &str, page: &str) -> String {
    format!(
        "HTTP/1.1 {}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        page.len(),
        page
    )
}

fn json_response(status_line: &str, body: &Value) -> String {
    let text = body.to_string();
    format!(
        "HTTP/1.1 {}\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        text.len(),
        text
    )
}

fn callback_page(ok: bool) -> String {
    let (title, body) = if ok {
        ("Signed in to Air", "You can close this tab and return to Air.")
    } else {
        ("Sign-in failed", "Something went wrong signing in. Return to Air and try again.")
    };
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{}</title><style>body{{margin:0;font-family:system-ui,sans-serif;background:#0b0b0d;color:#f5f5f5;display:grid;place-items:center;min-height:100vh;text-align:center}}main{{max-width:420px;padding:32px}}h1{{font-size:22px;margin:0 0 8px}}p{{color:#a3a3ad;margin:0}}</style></head><body><main><h1>{}</h1><p>{}</p></main></body></html>",
        title, title, body
    )
}

/// Served at /callback when the link carries no query parameters. Includes and recovery
/// links that use the implicit flow put the tokens in the URL fragment, which browsers
/// never send to a server, so this page forwards them (or a token_hash) to /handoff.
fn handoff_page() -> String {
    r##"<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signing in to Air</title><style>body{margin:0;font-family:system-ui,sans-serif;background:#0b0b0d;color:#f5f5f5;display:grid;place-items:center;min-height:100vh;text-align:center}main{max-width:420px;padding:32px}h1{font-size:22px;margin:0 0 8px}p{color:#a3a3ad;margin:0}</style></head><body><main><h1 id="t">Finishing sign-in...</h1><p id="m">Please wait.</p></main><script>
(function(){
  var t=document.getElementById('t'),m=document.getElementById('m');
  function fail(msg){t.textContent='Sign-in failed';m.textContent=msg||'Return to Air and try again.';}
  function ok(){t.textContent='Signed in to Air';m.textContent='You can close this tab and return to Air.';try{history.replaceState(null,'','/callback');}catch(e){}setTimeout(function(){try{window.close();}catch(e){}},600);}
  var h={},q=new URLSearchParams(location.search);
  try{new URLSearchParams(location.hash.slice(1)).forEach(function(v,k){h[k]=v;});}catch(e){}
  var payload=null;
  if(h.access_token&&h.refresh_token){payload={access_token:h.access_token,refresh_token:h.refresh_token,expires_in:h.expires_in,expires_at:h.expires_at,token_type:h.token_type};}
  else if(q.get('token_hash')&&q.get('type')){payload={token_hash:q.get('token_hash'),type:q.get('type')};}
  else if(h.error||q.get('error')){fail(h.error_description||q.get('error_description')||h.error||q.get('error'));return;}
  if(!payload){fail('This link is missing its sign-in code. Request a new email from Air and try again.');return;}
  fetch('/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(d){if(r.ok&&d.ok){ok();}else{fail(d.error);}});})
    .catch(function(){fail('Could not reach Air. Make sure Air is still open and try again.');});
})();
</script></body></html>"##
        .to_string()
}

fn email_pkce_path(data_dir: &Path) -> PathBuf {
    session_dir(data_dir).join("email-pkce.json")
}

/// Creates and persists a PKCE verifier for the next email link (sign-up / recovery) and
/// returns (verifier, challenge). Persisted so a link still works after an app restart.
fn issue_email_pkce(state: &crate::AppState) -> (String, String) {
    let verifier = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let _ = write_json(&email_pkce_path(&state.data_dir), &json!({ "verifier": verifier, "createdAt": now_ms() }));
    (verifier, challenge)
}

fn read_email_pkce(state: &crate::AppState) -> Option<(String, String)> {
    let value = read_json(&email_pkce_path(&state.data_dir))?;
    let verifier = value.get("verifier").and_then(Value::as_str).filter(|v| !v.is_empty())?.to_string();
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    Some((verifier, challenge))
}

fn resolve_oauth(state: &crate::AppState, result: Value) {
    let mut oauth = state.oauth.lock().unwrap();
    if oauth.pending {
        oauth.result = Some(result);
        if let Some(notify) = &oauth.cancel {
            notify.notify_one();
        }
    }
}

pub fn cancel_oauth(state: &crate::AppState) {
    let mut oauth = state.oauth.lock().unwrap();
    oauth.generation += 1;
    oauth.pending = false;
    oauth.verifier = None;
    oauth.result = None;
    if let Some(notify) = oauth.cancel.take() {
        notify.notify_waiters();
        notify.notify_one();
    }
}

pub fn start_loopback_server(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut listener = None;
        for _ in 0..30 {
            match TcpListener::bind(("127.0.0.1", SUPABASE_CALLBACK_PORT)).await {
                Ok(l) => {
                    listener = Some(l);
                    break;
                }
                Err(_) => tokio::time::sleep(Duration::from_secs(2)).await,
            }
        }
        let Some(listener) = listener else {
            eprintln!("[auth] could not listen on the sign-in callback port {}", SUPABASE_CALLBACK_PORT);
            return;
        };
        loop {
            match listener.accept().await {
                Ok((socket, _)) => {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        handle_loopback_connection(app, socket).await;
                    });
                }
                Err(_) => tokio::time::sleep(Duration::from_millis(50)).await,
            }
        }
    });
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

async fn handle_loopback_connection(app: AppHandle, mut socket: tokio::net::TcpStream) {
    let _ = tokio::time::timeout(Duration::from_secs(20), async {
        let mut buf: Vec<u8> = Vec::with_capacity(8192);
        let mut chunk = [0u8; 8192];
        let header_end;
        loop {
            let n = match socket.read(&mut chunk).await {
                Ok(0) | Err(_) => return,
                Ok(n) => n,
            };
            buf.extend_from_slice(&chunk[..n]);
            if let Some(pos) = find_header_end(&buf) {
                header_end = pos;
                break;
            }
            if buf.len() > 64 * 1024 {
                return;
            }
        }
        let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
        let mut lines = head.lines();
        let first = lines.next().unwrap_or("");
        let mut parts = first.split_whitespace();
        let method = parts.next().unwrap_or("GET").to_string();
        let target = parts.next().unwrap_or("/").to_string();
        let mut content_length = 0usize;
        for line in lines {
            if let Some((k, v)) = line.split_once(':') {
                if k.trim().eq_ignore_ascii_case("content-length") {
                    content_length = v.trim().parse().unwrap_or(0);
                }
            }
        }
        let content_length = content_length.min(256 * 1024);
        let mut body: Vec<u8> = buf[header_end + 4..].to_vec();
        while body.len() < content_length {
            let n = match socket.read(&mut chunk).await {
                Ok(0) | Err(_) => break,
                Ok(n) => n,
            };
            body.extend_from_slice(&chunk[..n]);
        }
        body.truncate(content_length);
        let response = route_loopback(&app, &method, &target, &body).await;
        let _ = socket.write_all(response.as_bytes()).await;
        let _ = socket.shutdown().await;
    })
    .await;
}

async fn route_loopback(app: &AppHandle, method: &str, target: &str, body: &[u8]) -> String {
    let state = app.state::<crate::AppState>();
    let Ok(parsed) = url::Url::parse(&format!("http://localhost:{}{}", SUPABASE_CALLBACK_PORT, target)) else {
        return html_response("400 Bad Request", &callback_page(false));
    };
    match (method, parsed.path()) {
        ("GET", "/callback") => handle_callback(app, &state, &parsed).await,
        ("POST", "/handoff") => {
            let payload: Value = serde_json::from_slice(body).unwrap_or(Value::Null);
            match handoff_session(app, &state, &payload).await {
                Ok(()) => {
                    resolve_oauth(&state, json!({ "ok": true }));
                    json_response("200 OK", &json!({ "ok": true }))
                }
                Err(message) => json_response("400 Bad Request", &json!({ "ok": false, "error": message })),
            }
        }
        _ => html_response("404 Not Found", &callback_page(false)),
    }
}

async fn handle_callback(app: &AppHandle, state: &crate::AppState, url: &url::Url) -> String {
    let mut code = String::new();
    let mut error = String::new();
    let mut error_description = String::new();
    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "code" => code = v.to_string(),
            "error" => error = v.to_string(),
            "error_description" => error_description = v.to_string(),
            _ => {}
        }
    }
    if !error.is_empty() {
        let message = if !error_description.is_empty() { error_description } else { error };
        resolve_oauth(state, json!({ "ok": false, "error": message }));
        return html_response("400 Bad Request", &callback_page(false));
    }
    if code.is_empty() {
        // No code in the query: either an email link whose tokens live in the URL fragment,
        // or a link missing its code. The page forwards fragments to /handoff.
        return html_response("200 OK", &handoff_page());
    }
    let oauth_verifier = {
        let oauth = state.oauth.lock().unwrap();
        if oauth.pending { oauth.verifier.clone() } else { None }
    };
    let mut candidates: Vec<(bool, String)> = Vec::new();
    if let Some(v) = oauth_verifier.clone() {
        candidates.push((true, v));
    }
    if let Some((v, _)) = read_email_pkce(state) {
        if oauth_verifier.as_deref() != Some(v.as_str()) {
            candidates.push((false, v));
        }
    }
    if candidates.is_empty() {
        return html_response("400 Bad Request", &callback_page(false));
    }
    let mut last_error = String::from("Sign-in was cancelled or denied.");
    for (is_oauth, verifier) in candidates {
        let exchange = state
            .http
            .post(format!("{}/auth/v1/token?grant_type=pkce", SUPABASE_URL))
            .headers(auth_headers(None))
            .json(&json!({ "auth_code": code, "code_verifier": verifier }))
            .send()
            .await;
        match exchange {
            Ok(res) => {
                let status = res.status();
                let mut body: Value = res.json().await.unwrap_or(json!({}));
                if status.is_success() && body.get("access_token").and_then(Value::as_str).is_some() {
                    if body.get("user").map(Value::is_null).unwrap_or(true) {
                        if let Some(token) = body.get("access_token").and_then(Value::as_str) {
                            if let Some(user) = fetch_user(&state.http, token).await {
                                body["user"] = user;
                            }
                        }
                    }
                    apply_supabase_session(app, state, Some(body));
                    if !is_oauth {
                        let _ = std::fs::remove_file(email_pkce_path(&state.data_dir));
                    }
                    resolve_oauth(state, json!({ "ok": true }));
                    return html_response("200 OK", &callback_page(true));
                }
                last_error = body
                    .get("error_description")
                    .or_else(|| body.get("msg"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("Token exchange failed (HTTP {})", status.as_u16()));
            }
            Err(err) => last_error = err.to_string(),
        }
    }
    resolve_oauth(state, json!({ "ok": false, "error": last_error }));
    html_response("400 Bad Request", &callback_page(false))
}

async fn handoff_session(app: &AppHandle, state: &crate::AppState, payload: &Value) -> Result<(), String> {
    let mut session: Value = if let (Some(token_hash), Some(kind)) = (
        payload.get("token_hash").and_then(Value::as_str),
        payload.get("type").and_then(Value::as_str),
    ) {
        let (ok, status, body) = call_auth_api(
            &state.http,
            "/auth/v1/verify",
            reqwest::Method::POST,
            None,
            Some(json!({ "token_hash": token_hash, "type": kind })),
        )
        .await;
        if !ok || body.get("access_token").and_then(Value::as_str).is_none() {
            return Err(body
                .get("error_description")
                .or_else(|| body.get("msg"))
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| format!("The sign-in link is invalid or has expired (HTTP {}).", status)));
        }
        body
    } else {
        let access = payload.get("access_token").and_then(Value::as_str).unwrap_or("");
        let refresh = payload.get("refresh_token").and_then(Value::as_str).unwrap_or("");
        if access.is_empty() || refresh.is_empty() {
            return Err("This link is missing its sign-in tokens.".to_string());
        }
        let expires_in = payload.get("expires_in").and_then(|v| v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok()))).unwrap_or(3600.0);
        let expires_at = payload
            .get("expires_at")
            .and_then(|v| v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok())))
            .unwrap_or_else(|| (now_ms() as f64) / 1000.0 + expires_in);
        json!({
            "access_token": access,
            "refresh_token": refresh,
            "token_type": payload.get("token_type").and_then(Value::as_str).unwrap_or("bearer"),
            "expires_in": expires_in,
            "expires_at": expires_at,
        })
    };
    let Some(token) = session.get("access_token").and_then(Value::as_str).map(str::to_string) else {
        return Err("This link is missing its sign-in tokens.".to_string());
    };
    match fetch_user(&state.http, &token).await {
        Some(user) => session["user"] = user,
        None => return Err("The sign-in link is invalid or has expired.".to_string()),
    }
    apply_supabase_session(app, state, Some(session));
    Ok(())
}

async fn start_oauth(app: &AppHandle, state: &crate::AppState, provider: &str) -> Result<Value, String> {
    let verifier = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let (generation, notify) = {
        let mut oauth = state.oauth.lock().unwrap();
        oauth.generation += 1;
        if let Some(old) = oauth.cancel.take() {
            old.notify_waiters();
            old.notify_one();
        }
        let notify = Arc::new(Notify::new());
        oauth.cancel = Some(notify.clone());
        oauth.pending = true;
        oauth.verifier = Some(verifier);
        oauth.result = None;
        (oauth.generation, notify)
    };
    let authorize_url = format!(
        "{}/auth/v1/authorize?provider={}&redirect_to={}&code_challenge={}&code_challenge_method=s256",
        SUPABASE_URL,
        provider,
        urlencoding::encode(SUPABASE_REDIRECT_URI),
        challenge
    );
    if let Err(err) = app.opener().open_url(authorize_url, None::<&str>) {
        finish_oauth(state, generation);
        return Ok(json!({ "ok": false, "error": format!("Could not open the browser for sign-in: {}", err) }));
    }

    let deadline = tokio::time::Instant::now() + Duration::from_secs(600);
    let result = loop {
        {
            let mut oauth = state.oauth.lock().unwrap();
            if oauth.generation != generation {
                break json!({ "ok": false, "error": "Sign-in cancelled." });
            }
            if let Some(done) = oauth.result.take() {
                break done;
            }
        }
        let notified = notify.notified();
        tokio::pin!(notified);
        {
            let oauth = state.oauth.lock().unwrap();
            if oauth.generation != generation {
                break json!({ "ok": false, "error": "Sign-in cancelled." });
            }
            if oauth.result.is_some() {
                continue;
            }
        }
        tokio::select! {
            biased;
            _ = &mut notified => {}
            _ = tokio::time::sleep_until(deadline) => {
                break json!({ "ok": false, "error": "Sign-in timed out. Please try again." });
            }
        }
    };
    finish_oauth(state, generation);
    Ok(result)
}

fn finish_oauth(state: &crate::AppState, generation: u64) {
    let mut oauth = state.oauth.lock().unwrap();
    if oauth.generation == generation {
        oauth.pending = false;
        oauth.cancel = None;
        oauth.verifier = None;
        oauth.result = None;
    }
}
