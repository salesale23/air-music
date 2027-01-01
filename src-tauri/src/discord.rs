use discord_rich_presence::{DiscordIpc, DiscordIpcClient};
use serde_json::{json, Map, Value};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const APP_ID: &str = "1586047123546177729";
const APP_NAME: &str = "Air";
const LOGO: &str = "air_logo";
/// Base URL for the "Listen on Air" and profile buttons in the presence.
const SHARE_ORIGIN: &str = "http://localhost:3000";
/// "Button to get Air" / "Download Air" opens the app's GitHub page.
const DOWNLOAD_LINK: &str = "https://github.com/salesale23/air-music";
const TEXT_CAP: usize = 128;
const PARTY_CAP: usize = 128;
const BUTTON_CAP: usize = 2;
const IMAGE_URL_CAP: usize = 256;
const RECONNECT_DELAY: Duration = Duration::from_secs(15);
const SYNC_DEBOUNCE: Duration = Duration::from_secs(1);
const SYNC_FLOOR: Duration = Duration::from_secs(4);

const FLAG_KEYS: [&str; 9] = [
    "enabled",
    "showArtwork",
    "showArtistSmallImage",
    "showTime",
    "showPaused",
    "showButton",
    "showDownloadButton",
    "showProfileLink",
    "showIdle",
];
const DISPLAY_KINDS: [&str; 5] = ["artist", "title", "artist_title", "title_artist", "app"];

#[derive(Clone)]
struct Prefs {
    enabled: bool,
    show_artwork: bool,
    show_time: bool,
    show_paused: bool,
    show_button: bool,
    show_download_button: bool,
    show_profile_link: bool,
    show_idle: bool,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            enabled: true,
            show_artwork: true,
            show_time: true,
            show_paused: true,
            show_button: true,
            show_download_button: true,
            show_profile_link: false,
            show_idle: true,
        }
    }
}

impl Prefs {
    fn apply_patch(&mut self, patch: &Map<String, Value>) {
        for key in FLAG_KEYS {
            if let Some(value) = patch.get(key).and_then(Value::as_bool) {
                match key {
                    "enabled" => self.enabled = value,
                    "showArtwork" => self.show_artwork = value,
                    "showTime" => self.show_time = value,
                    "showPaused" => self.show_paused = value,
                    "showButton" => self.show_button = value,
                    "showDownloadButton" => self.show_download_button = value,
                    "showProfileLink" => self.show_profile_link = value,
                    "showIdle" => self.show_idle = value,
                    _ => {}
                }
            }
        }
        if let Some(display) = patch.get("statusDisplayType").and_then(Value::as_str) {
            let _ = DISPLAY_KINDS.contains(&display);
        }
    }
}

enum Msg {
    State(Value),
    Settings(Value),
}

#[derive(Default, Clone)]
struct SharedStatus {
    connected: bool,
    username: Option<String>,
    avatar_url: Option<String>,
    via_arrpc: bool,
}

pub struct DiscordManager {
    tx: Sender<Msg>,
    status: Arc<Mutex<SharedStatus>>,
}

impl DiscordManager {
    pub fn new() -> Self {
        let (tx, rx) = channel::<Msg>();
        let status = Arc::new(Mutex::new(SharedStatus::default()));
        let thread_status = Arc::clone(&status);
        let _ = std::thread::Builder::new()
            .name("air-discord-rpc".into())
            .spawn(move || worker(rx, thread_status));
        Self { tx, status }
    }

    pub fn update_state(&self, payload: Value) {
        let _ = self.tx.send(Msg::State(payload));
    }

    pub fn update_settings(&self, patch: Value) {
        let _ = self.tx.send(Msg::Settings(patch));
    }

    pub fn status(&self) -> Value {
        let s = self.status.lock().unwrap().clone();
        if s.via_arrpc {
            json!({ "connected": s.connected, "viaArrpc": true })
        } else {
            json!({ "connected": s.connected, "username": s.username, "avatarUrl": s.avatar_url })
        }
    }
}

// ---------------------------------------------------------------------------
// payload helpers (same rules as air/electron/discord.ts)
// ---------------------------------------------------------------------------

fn field<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    match value.get(key) {
        Some(Value::Null) | None => None,
        Some(other) => Some(other),
    }
}

fn text_field<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    field(value, key).and_then(Value::as_str)
}

fn clip(text: Option<&str>, max_len: usize) -> Option<String> {
    let trimmed = text?.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().count() == 1 {
        return Some(format!("{} ", trimmed));
    }
    Some(trimmed.chars().take(max_len).collect())
}

fn label(payload: Option<&Value>, key: &str, fallback: &str) -> String {
    match payload.and_then(|p| p.get("labels")).and_then(|l| l.get(key)).and_then(Value::as_str) {
        Some(value) if !value.trim().is_empty() => value.to_string(),
        _ => fallback.to_string(),
    }
}

fn secure_image_url(url: Option<&str>) -> Option<String> {
    let url = url?;
    if url.is_empty() || url.len() > IMAGE_URL_CAP {
        return None;
    }
    let parsed = url::Url::parse(url).ok()?;
    if parsed.scheme() == "https" {
        Some(url.to_string())
    } else {
        None
    }
}

fn valid_profile_name(name: &str) -> bool {
    let len = name.len();
    (3..=32).contains(&len) && name.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_')
}

fn profile_url(username: Option<&str>) -> Option<String> {
    let username = username?;
    if !valid_profile_name(username) {
        return None;
    }
    Some(format!("{}/u/{}", SHARE_ORIGIN, username))
}

/// JavaScript encodeURIComponent equivalent.
fn encode_uri_component(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        let ch = byte as char;
        if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | '!' | '~' | '*' | '\'' | '(' | ')') {
            out.push(ch);
        } else {
            out.push_str(&format!("%{:02X}", byte));
        }
    }
    out
}

fn status_of(payload: &Value) -> &str {
    text_field(payload, "status").unwrap_or("")
}

fn is_quiet(payload: Option<&Value>) -> bool {
    let Some(payload) = payload else { return true; };
    let status = status_of(payload);
    if status == "idle" || status == "error" {
        return true;
    }
    field(payload, "track").is_none() && !(status == "loading" || status == "buffering")
}

fn is_loading_payload(payload: &Value) -> bool {
    if field(payload, "track").is_some() {
        return false;
    }
    let status = status_of(payload);
    status == "loading" || status == "buffering"
}

fn num(value: &Value, key: &str) -> f64 {
    field(value, key).and_then(Value::as_f64).unwrap_or(0.0)
}

fn loading_shell(details: &str) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("name".into(), json!(APP_NAME));
    m.insert("type".into(), json!(2));
    m.insert("details".into(), json!(details));
    m.insert("state".into(), json!(APP_NAME));
    m.insert("status_display_type".into(), json!(0));
    m
}

fn finish(mut activity: Map<String, Value>, now_ms: i64) -> Value {
    activity.insert("created_at".into(), json!(now_ms));
    activity.insert("instance".into(), json!(false));
    Value::Object(activity)
}

fn idle_buttons(payload: &Value, profile_url: &str, prefs: &Prefs) -> Vec<Value> {
    let mut buttons = Vec::new();
    if prefs.show_profile_link {
        buttons.push(json!({ "label": label(Some(payload), "myProfile", "My Air profile"), "url": profile_url }));
    }
    if prefs.show_download_button {
        buttons.push(json!({ "label": label(Some(payload), "downloadAir", "Download Air"), "url": DOWNLOAD_LINK }));
    }
    buttons
}

/// The "not listening" presence (or None when it should be wiped).
fn idle_presence(payload: Option<&Value>, prefs: &Prefs, now_ms: i64) -> Option<Value> {
    let payload = payload?;
    if is_loading_payload(payload) {
        let mut activity = loading_shell(&label(Some(payload), "listeningToAir", "Listening to Air"));
        let mut assets = Map::new();
        assets.insert("small_image".into(), json!(LOGO));
        assets.insert("small_text".into(), json!(APP_NAME));
        activity.insert("assets".into(), Value::Object(assets));
        return Some(finish(activity, now_ms));
    }
    let url = profile_url(text_field(payload, "profileUsername"))?;
    if !prefs.show_idle {
        return None;
    }
    let mut activity = Map::new();
    activity.insert("name".into(), json!(APP_NAME));
    activity.insert("type".into(), json!(0));
    activity.insert("details".into(), json!(label(Some(payload), "notListeningNow", "Not listening right now")));
    activity.insert("details_url".into(), json!(url));
    let mut assets = Map::new();
    assets.insert("small_image".into(), json!(LOGO));
    assets.insert("small_text".into(), json!(APP_NAME));
    activity.insert("assets".into(), Value::Object(assets));
    let buttons = idle_buttons(payload, &url, prefs);
    if !buttons.is_empty() {
        activity.insert("buttons".into(), Value::Array(buttons.into_iter().take(BUTTON_CAP).collect()));
    }
    Some(finish(activity, now_ms))
}

fn listening_presence(payload: &Value, prefs: &Prefs, anchor_ms: i64, now_ms: i64) -> Value {
    let track = field(payload, "track").cloned().unwrap_or(Value::Null);
    let title = clip(text_field(&track, "title"), TEXT_CAP)
        .unwrap_or_else(|| label(Some(payload), "unknownTitle", "Unknown Title"));
    let artist = clip(text_field(&track, "artist"), TEXT_CAP)
        .unwrap_or_else(|| label(Some(payload), "unknownArtist", "Unknown Artist"));
    let duration = num(payload, "durationMs").max(num(&track, "durationMs")).max(0.0);
    let is_playing = status_of(payload) == "playing";
    let is_paused = status_of(payload) == "paused";
    let state_text = if is_paused {
        format!("{} ({})", artist, label(Some(payload), "pausedSuffix", "Paused"))
    } else {
        artist.clone()
    };
    let mut activity = Map::new();
    activity.insert("name".into(), json!(APP_NAME));
    activity.insert("type".into(), json!(2));
    if let Some(details) = clip(Some(&title), TEXT_CAP) {
        activity.insert("details".into(), json!(details));
    }
    if let Some(state) = clip(Some(&state_text), TEXT_CAP) {
        activity.insert("state".into(), json!(state));
    }
    activity.insert("status_display_type".into(), json!(0));

    let track_id = text_field(&track, "id").unwrap_or("").trim().to_string();
    if is_playing {
        let party_id: String = track_id.chars().take(PARTY_CAP).collect();
        let mut party = Map::new();
        if !party_id.is_empty() {
            party.insert("id".into(), json!(party_id));
        }
        party.insert("size".into(), json!([1, 1]));
        activity.insert("party".into(), Value::Object(party));
        if prefs.show_time && duration > 0.0 {
            let anchor = anchor_ms.max(0);
            let drift = (now_ms - anchor).max(0) as f64;
            let position = (num(payload, "positionMs") + drift).max(0.0);
            let elapsed = position.min(duration);
            let start = now_ms as f64 - elapsed;
            activity.insert("timestamps".into(), json!({ "start": start as i64, "end": (start + duration) as i64 }));
        }
    }

    let mut assets = Map::new();
    let cover = secure_image_url(text_field(&track, "coverUrl"));
    if prefs.show_artwork {
        if let Some(cover) = cover {
            assets.insert("large_image".into(), json!(cover));
            let caption = clip(text_field(&track, "album").or_else(|| text_field(&track, "title")), TEXT_CAP)
                .unwrap_or_else(|| APP_NAME.to_string());
            assets.insert("large_text".into(), json!(caption));
        }
    }
    assets.insert("small_image".into(), json!(LOGO));
    assets.insert("small_text".into(), json!(APP_NAME));
    activity.insert("assets".into(), Value::Object(assets));

    let mut buttons: Vec<Value> = Vec::new();
    if prefs.show_button && !track_id.is_empty() {
        let track_url = format!("{}/t/{}", SHARE_ORIGIN, encode_uri_component(&track_id));
        activity.insert("details_url".into(), json!(track_url));
        if let Some(artist_id) = text_field(&track, "artistId") {
            activity.insert("state_url".into(), json!(format!("{}/a/{}", SHARE_ORIGIN, encode_uri_component(artist_id))));
        }
        buttons.push(json!({ "label": label(Some(payload), "listenOnAir", "Listen on Air"), "url": track_url }));
    }
    if prefs.show_profile_link {
        if let Some(url) = profile_url(text_field(payload, "profileUsername")) {
            buttons.push(json!({ "label": label(Some(payload), "myProfile", "My Air profile"), "url": url }));
        }
    }
    if prefs.show_download_button {
        buttons.push(json!({ "label": label(Some(payload), "downloadAir", "Download Air"), "url": DOWNLOAD_LINK }));
    }
    if !buttons.is_empty() {
        activity.insert("buttons".into(), Value::Array(buttons.into_iter().take(BUTTON_CAP).collect()));
    }
    finish(activity, now_ms)
}

/// The activity to push right now, or None when the presence should be cleared.
fn build_activity(latest: Option<&Value>, prefs: &Prefs, anchor_ms: i64, now_ms: i64) -> Option<Value> {
    let payload = match latest {
        Some(payload) if !is_quiet(Some(payload)) => payload,
        other => return idle_presence(other, prefs, now_ms),
    };
    let is_paused = status_of(payload) == "paused";
    if is_paused && !prefs.show_paused {
        return idle_presence(Some(payload), prefs, now_ms);
    }
    let track = field(payload, "track").cloned().unwrap_or(Value::Null);
    let title_blank = text_field(&track, "title").map(|t| t.trim().is_empty()).unwrap_or(true);
    let artist_blank = text_field(&track, "artist").map(|t| t.trim().is_empty()).unwrap_or(true);
    if title_blank && artist_blank {
        return Some(finish(loading_shell(APP_NAME), now_ms));
    }
    Some(listening_presence(payload, prefs, anchor_ms, now_ms))
}

// ---------------------------------------------------------------------------
// worker thread: owns the Discord IPC connection
// ---------------------------------------------------------------------------

struct User {
    id: String,
    username: String,
    avatar: Option<String>,
}

impl User {
    fn avatar_url(&self) -> Option<String> {
        let avatar = self.avatar.as_deref().filter(|a| !a.is_empty())?;
        let ext = if avatar.starts_with("a_") { "gif" } else { "png" };
        Some(format!("https://cdn.discordapp.com/avatars/{}/{}.{}?size=128", self.id, avatar, ext))
    }
}

fn connect() -> Result<(DiscordIpcClient, Option<User>), String> {
    let mut client = DiscordIpcClient::new(APP_ID).map_err(|e| e.to_string())?;
    client.connect_ipc().map_err(|e| e.to_string())?;
    client
        .send(json!({ "v": 1, "client_id": APP_ID }), 0)
        .map_err(|e| e.to_string())?;
    let (_op, ready) = client.recv().map_err(|e| e.to_string())?;
    let user = ready
        .get("data")
        .and_then(|d| d.get("user"))
        .or_else(|| ready.get("user"))
        .map(|u| User {
            id: text_field(u, "id").unwrap_or("").to_string(),
            username: text_field(u, "username").unwrap_or("").to_string(),
            avatar: text_field(u, "avatar").map(|a| a.to_string()),
        })
        .filter(|u| !u.username.is_empty());
    Ok((client, user))
}

fn worker(rx: Receiver<Msg>, status: Arc<Mutex<SharedStatus>>) {
    let mut prefs = Prefs::default();
    let mut latest: Option<Value> = None;
    let mut latest_at_ms: i64 = 0;
    let mut client: Option<DiscordIpcClient> = None;
    let mut connected = false;
    let mut next_retry: Option<Instant> = Some(Instant::now());
    let mut due: Option<Instant> = None;
    let mut last_push: Option<Instant> = None;
    let mut nonce: u64 = 0;

    let publish = |status: &Arc<Mutex<SharedStatus>>, connected: bool, user: Option<&User>| {
        let mut s = status.lock().unwrap();
        s.connected = connected;
        s.username = user.map(|u| u.username.clone());
        s.avatar_url = user.and_then(|u| u.avatar_url());
        s.via_arrpc = user.map(|u| u.username == "arrpc").unwrap_or(false);
    };

    let mut user: Option<User> = None;

    loop {
        let now = Instant::now();
        // ---- timers ----
        if prefs.enabled {
            if !connected {
                if let Some(at) = next_retry {
                    if now >= at {
                        match connect() {
                            Ok((c, u)) => {
                                client = Some(c);
                                connected = true;
                                publish(&status, true, u.as_ref());
                                user = u;
                                next_retry = None;
                                if latest.is_some() {
                                    due = Some(now + SYNC_DEBOUNCE);
                                }
                            }
                            Err(_) => {
                                client = None;
                                connected = false;
                                user = None;
                                publish(&status, false, None);
                                next_retry = Some(Instant::now() + RECONNECT_DELAY);
                            }
                        }
                    }
                }
            } else if let Some(at) = due {
                if Instant::now() >= at {
                    due = None;
                    let now_ms = crate::util::now_ms() as i64;
                    let activity = build_activity(latest.as_ref(), &prefs, latest_at_ms, now_ms);
                    let mut failed = false;
                    if let Some(c) = client.as_mut() {
                        nonce += 1;
                        let payload = json!({
                            "cmd": "SET_ACTIVITY",
                            "args": { "pid": std::process::id(), "activity": activity },
                            "nonce": format!("air-{}", nonce),
                        });
                        if c.send(payload, 1).is_err() {
                            failed = true;
                        } else if c.recv().is_err() {
                            failed = true;
                        }
                    }
                    last_push = Some(Instant::now());
                    if failed {
                        client = None;
                        connected = false;
                        user = None;
                        publish(&status, false, None);
                        next_retry = Some(Instant::now() + RECONNECT_DELAY);
                    }
                    continue;
                }
            }
        }

        // ---- next wake-up ----
        let mut wait = Duration::from_millis(500);
        if prefs.enabled {
            if !connected {
                if let Some(at) = next_retry {
                    wait = wait.min(at.saturating_duration_since(Instant::now()));
                }
            } else if let Some(at) = due {
                wait = wait.min(at.saturating_duration_since(Instant::now()));
            }
        }
        let msg = match rx.recv_timeout(wait) {
            Ok(msg) => msg,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
        };
        match msg {
            Msg::State(payload) => {
                latest = Some(payload);
                latest_at_ms = crate::util::now_ms() as i64;
                if !prefs.enabled {
                    continue;
                }
                if !connected {
                    if next_retry.map(|t| t > Instant::now() + Duration::from_millis(50)).unwrap_or(true) {
                        next_retry = Some(Instant::now());
                    }
                    continue;
                }
                let now = Instant::now();
                let floor = last_push.map(|p| p + SYNC_FLOOR).unwrap_or(now);
                due = Some((now + SYNC_DEBOUNCE).max(floor));
            }
            Msg::Settings(patch) => {
                let Some(patch) = patch.as_object() else { continue; };
                let was_enabled = prefs.enabled;
                prefs.apply_patch(patch);
                if prefs.enabled != was_enabled {
                    if prefs.enabled {
                        next_retry = Some(Instant::now());
                    } else {
                        next_retry = None;
                        due = None;
                        if connected {
                            if let Some(c) = client.as_mut() {
                                let _ = c.send(
                                    json!({
                                        "cmd": "SET_ACTIVITY",
                                        "args": { "pid": std::process::id(), "activity": Value::Null },
                                        "nonce": format!("air-clear-{}", nonce),
                                    }),
                                    1,
                                );
                                let _ = c.recv();
                                let _ = c.close();
                            }
                        }
                        client = None;
                        connected = false;
                        user = None;
                        publish(&status, false, None);
                    }
                    continue;
                }
                if connected && latest.is_some() {
                    let now = Instant::now();
                    let floor = last_push.map(|p| p + SYNC_FLOOR).unwrap_or(now);
                    due = Some((now + SYNC_DEBOUNCE).max(floor));
                }
            }
        }
    }
    let _ = &user;
}

pub fn route(app: &crate::AppState, route: &str, args: &[Value]) -> Option<Result<Value, String>> {
    match route {
        "discord:update-state" => {
            let payload = args.first().cloned().unwrap_or(Value::Null);
            if payload.is_object() {
                app.discord.update_state(payload);
            }
            Some(Ok(Value::Null))
        }
        "discord:update-settings" => {
            let patch = args.first().cloned().unwrap_or(Value::Null);
            if patch.is_object() {
                app.discord.update_settings(patch);
            }
            Some(Ok(Value::Null))
        }
        "discord:get-status" => Some(Ok(app.discord.status())),
        _ => None,
    }
}
