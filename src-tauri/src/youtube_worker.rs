use crate::util::{arg_value, now_ms};
use crate::AppState;
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

/// Hidden WebView2/WKWebView/WebKitGTK window running on youtube.com that does YouTube's
/// BotGuard, PO token, TV session, "n" signature and player-script work. This module is
/// the Rust port of the old Electron PoTokenService (air/electron/youtube/potoken.ts) and
/// its renderer-facing validation (worker-ipc.ts). The page script it injects is the bundle
/// built from src/tauri/youtube-worker by the npm script "build:worker".

const WORKER_LABEL: &str = "youtube-worker";
const WORKER_PAGE: &str = "https://www.youtube.com/robots.txt";
const WORKER_SCRIPT: &str = include_str!("youtube/worker.js");

const START_TIMEOUT_MS: u64 = 20_000;
const DEFAULT_REQUEST_TIMEOUT_MS: u64 = 20_000;
const TV_SESSION_TIMEOUT_MS: u64 = 30_000;
const SOLVE_TIMEOUT_MS: u64 = 45_000;
const PLAYER_EVAL_TIMEOUT_MS: u64 = 20_000;
const INTERPRETER_TIMEOUT_MS: u64 = 20_000;
const IDLE_SHUTDOWN_MS: u64 = 5 * 60_000;
const INTERPRETER_HOSTS: [&str; 2] = ["www.google.com", "www.gstatic.com"];
const MINT_CACHE_LIMIT: usize = 256;
const N_CACHE_LIMIT: usize = 1024;
const MAX_N_VALUES: usize = 32;
const MAX_SCRIPT_LENGTH: usize = 3_000_000;
const MAX_ENV_LENGTH: usize = 4_096;

struct Inner {
    /// Bumped for every worker window (and once more when one is torn down) so late
    /// signals from a closed window can never be mistaken for the current one.
    generation: u64,
    window_generation: u64,
    worker_ready: bool,
    ready_waiters: Vec<oneshot::Sender<Result<(), String>>>,
    pending: HashMap<u64, oneshot::Sender<Result<Value, String>>>,
    last_call_id: u64,
    /// Bumped on every request so an idle timer from an earlier call becomes a no-op.
    activity: u64,
    token_cache: HashMap<String, (String, i64)>,
    token_order: VecDeque<String>,
    tv_session: Option<(Value, i64)>,
    n_cache: HashMap<String, String>,
    n_order: VecDeque<String>,
    stamps: HashMap<String, i64>,
}

#[derive(Clone)]
pub struct YouTubeWorker {
    app: AppHandle,
    data_dir: PathBuf,
    inner: Arc<Mutex<Inner>>,
    create_lock: Arc<tokio::sync::Mutex<()>>,
}

fn fail_waiters(waiters: &mut Vec<oneshot::Sender<Result<(), String>>>, message: &str) {
    for waiter in waiters.drain(..) {
        let _ = waiter.send(Err(message.to_string()));
    }
}

fn expiry_of(value: &Value) -> i64 {
    value
        .as_object()
        .and_then(|o| o.get("expiresAt"))
        .and_then(Value::as_f64)
        .filter(|f| f.is_finite())
        .map(|f| f as i64)
        .unwrap_or(0)
}

/// JS truthiness for the JSON values a worker reply can carry.
fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().map(|f| f != 0.0 && !f.is_nan()).unwrap_or(false),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// JS string length (UTF-16 code units), used for the size caps ported from worker-ipc.ts.
fn js_len(value: &str) -> usize {
    value.encode_utf16().count()
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn valid_identifier(value: &str) -> bool {
    (1..=128).contains(&value.len()) && value.bytes().all(|b| is_word_byte(b) || b == b'-' || b == b'=')
}

fn valid_player_id(value: &str) -> bool {
    (4..=32).contains(&value.len()) && value.bytes().all(|b| is_word_byte(b) || b == b'-')
}

fn valid_n_value(value: &str) -> bool {
    (1..=64).contains(&value.len()) && value.bytes().all(|b| is_word_byte(b) || b == b'-')
}

/// Moves the key to the newest end and evicts the stalest entries beyond the limit.
fn touch<V>(map: &mut HashMap<String, V>, order: &mut VecDeque<String>, key: &str, value: V, limit: usize) {
    map.remove(key);
    order.retain(|k| k != key);
    order.push_back(key.to_string());
    map.insert(key.to_string(), value);
    while order.len() > limit {
        if let Some(stalest) = order.pop_front() {
            map.remove(&stalest);
        }
    }
}

/// JS (source[name] ?? "") with a typeof-string and length check.
fn require_field(source: &serde_json::Map<String, Value>, name: &str, max_length: usize) -> Result<String, String> {
    match source.get(name) {
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(value)) if js_len(value) <= max_length => Ok(value.clone()),
        Some(_) => Err(format!("invalid {}", name)),
    }
}

impl YouTubeWorker {
    pub fn new(app: AppHandle, data_dir: PathBuf) -> Self {
        Self {
            app,
            data_dir,
            inner: Arc::new(Mutex::new(Inner {
                generation: 0,
                window_generation: 0,
                worker_ready: false,
                ready_waiters: Vec::new(),
                pending: HashMap::new(),
                last_call_id: 0,
                activity: 0,
                token_cache: HashMap::new(),
                token_order: VecDeque::new(),
                tv_session: None,
                n_cache: HashMap::new(),
                n_order: VecDeque::new(),
                stamps: HashMap::new(),
            })),
            create_lock: Arc::new(tokio::sync::Mutex::new(())),
        }
    }

    // -----------------------------------------------------------------------
    // Worker window lifecycle
    // -----------------------------------------------------------------------

    async fn ensure_ready(&self) -> Result<(), String> {
        let _guard = self.create_lock.lock().await;

        // A torn-down window can still be registered for a moment while the event loop
        // closes it; give it time to disappear before reusing its label.
        for _ in 0..20 {
            let stale = {
                let inner = self.inner.lock().unwrap();
                self.app.get_webview_window(WORKER_LABEL).is_some()
                    && inner.window_generation != inner.generation
            };
            if !stale {
                break;
            }
            if let Some(window) = self.app.get_webview_window(WORKER_LABEL) {
                let _ = window.destroy();
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }

        let (create, generation, rx) = {
            let mut inner = self.inner.lock().unwrap();
            if self.app.get_webview_window(WORKER_LABEL).is_some() {
                if inner.window_generation != inner.generation {
                    return Err("PO token window is not available".to_string());
                }
                if inner.worker_ready {
                    return Ok(());
                }
                let (tx, rx) = oneshot::channel();
                inner.ready_waiters.push(tx);
                (false, inner.generation, rx)
            } else {
                inner.generation += 1;
                inner.window_generation = inner.generation;
                inner.worker_ready = false;
                let generation = inner.generation;
                let (tx, rx) = oneshot::channel();
                inner.ready_waiters.push(tx);
                (true, generation, rx)
            }
        };

        if create {
            let init = format!("window.__AIR_WORKER_GEN__ = {};\n{}", generation, WORKER_SCRIPT);
            let url = WORKER_PAGE
                .parse()
                .map_err(|e| format!("PO token window failed to load: {}", e))?;
            let built = WebviewWindowBuilder::new(&self.app, WORKER_LABEL, WebviewUrl::External(url))
                .data_directory(self.data_dir.clone())
                .title("Air YouTube Worker")
                .inner_size(320.0, 240.0)
                .visible(false)
                .skip_taskbar(true)
                .decorations(false)
                .shadow(false)
                .focused(false)
                .initialization_script(&init)
                .build();
            if let Err(error) = built {
                let message = format!("PO token window failed to load: {}", error);
                let mut inner = self.inner.lock().unwrap();
                if inner.generation == generation {
                    inner.worker_ready = false;
                    inner.window_generation = 0;
                    inner.generation += 1;
                    fail_waiters(&mut inner.ready_waiters, &message);
                }
                return Err(message);
            }
        }

        match tokio::time::timeout(Duration::from_millis(START_TIMEOUT_MS), rx).await {
            Ok(Ok(Ok(()))) => Ok(()),
            Ok(Ok(Err(message))) => Err(message),
            Ok(Err(_)) => Err("PO token window closed".to_string()),
            Err(_) => {
                self.teardown(generation, "PO token window did not start");
                Err("PO token window did not start".to_string())
            }
        }
    }

    /// Closes the worker window if generation is still current and fails everything waiting on it.
    fn teardown(&self, generation: u64, message: &str) {
        let window = {
            let mut inner = self.inner.lock().unwrap();
            if inner.generation != generation {
                return;
            }
            inner.generation += 1;
            inner.window_generation = 0;
            inner.worker_ready = false;
            fail_waiters(&mut inner.ready_waiters, message);
            for (_, waiter) in inner.pending.drain() {
                let _ = waiter.send(Err(message.to_string()));
            }
            self.app.get_webview_window(WORKER_LABEL)
        };
        if let Some(window) = window {
            let _ = window.destroy();
        }
    }

    /// Five idle minutes after the last reply the worker is closed (the old service also kept
    /// it warm during playback; the Rust side is not told about playback, so it always idles out).
    fn schedule_idle_shutdown(&self, activity: u64) {
        let this = self.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(IDLE_SHUTDOWN_MS)).await;
            let generation = {
                let inner = this.inner.lock().unwrap();
                if inner.activity != activity || !inner.pending.is_empty() || inner.window_generation != inner.generation {
                    return;
                }
                inner.generation
            };
            if this.app.get_webview_window(WORKER_LABEL).is_some() {
                this.teardown(generation, "PO token window closed");
            }
        });
    }

    // -----------------------------------------------------------------------
    // Talking to the worker window
    // -----------------------------------------------------------------------

    async fn request(&self, method: &str, payload: Value, timeout_ms: u64) -> Result<Value, String> {
        self.ensure_ready().await?;
        let (id, activity, rx) = {
            let mut inner = self.inner.lock().unwrap();
            if !inner.worker_ready || inner.window_generation != inner.generation {
                return Err("PO token window is not available".to_string());
            }
            inner.last_call_id += 1;
            let id = inner.last_call_id;
            inner.activity += 1;
            let activity = inner.activity;
            let (tx, rx) = oneshot::channel();
            inner.pending.insert(id, tx);
            (id, activity, rx)
        };
        // Push the request straight into the worker page. The youtube.com origin cannot reach
        // the airipc scheme, so the worker talks to Tauri's own IPC; for the other direction
        // a small hook the worker installs before signalling ready is called through eval.
        let request = json!({ "id": id, "method": method, "payload": payload });
        let pushed = match self.app.get_webview_window(WORKER_LABEL) {
            Some(window) => window
                .eval(&format!(
                    "window.__AIR_WORKER_DELIVER__ && window.__AIR_WORKER_DELIVER__({})",
                    request
                ))
                .map_err(|error| error.to_string()),
            None => Err("window is gone".to_string()),
        };
        if let Err(error) = pushed {
            let mut inner = self.inner.lock().unwrap();
            inner.pending.remove(&id);
            return Err(format!("PO token window is not available: {}", error));
        }
        match tokio::time::timeout(Duration::from_millis(timeout_ms), rx).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err("PO token window closed".to_string()),
            Err(_) => {
                {
                    let mut inner = self.inner.lock().unwrap();
                    inner.pending.remove(&id);
                }
                self.schedule_idle_shutdown(activity);
                Err(format!("YouTube worker {} timed out", method))
            }
        }
    }

    // -----------------------------------------------------------------------
    // Cached operations (port of PoTokenService.mint / getTvSession / solveN / evalPlayer)
    // -----------------------------------------------------------------------

    async fn mint(&self, identifier: &str) -> Result<String, String> {
        {
            let inner = self.inner.lock().unwrap();
            if let Some((token, expires_at)) = inner.token_cache.get(identifier) {
                if now_ms() < *expires_at {
                    return Ok(token.clone());
                }
            }
        }
        let result = self
            .request("mint", json!({ "identifier": identifier }), DEFAULT_REQUEST_TIMEOUT_MS)
            .await?;
        let Some(token) = result.as_object().and_then(|o| o.get("token")).and_then(Value::as_str) else {
            return Err("PO token minting failed".to_string());
        };
        let token = token.to_string();
        let expires_at = expiry_of(&result);
        {
            let mut inner = self.inner.lock().unwrap();
            let Inner { token_cache, token_order, .. } = &mut *inner;
            touch(token_cache, token_order, identifier, (token.clone(), expires_at), MINT_CACHE_LIMIT);
        }
        Ok(token)
    }

    async fn tv_session(&self) -> Result<Value, String> {
        {
            let inner = self.inner.lock().unwrap();
            if let Some((value, expires_at)) = &inner.tv_session {
                if now_ms() < *expires_at {
                    return Ok(value.clone());
                }
            }
        }
        let result = self
            .request("tv-session", json!({}), TV_SESSION_TIMEOUT_MS)
            .await?;
        let Some(session) = result.as_object().and_then(|o| o.get("session")) else {
            return Err("YouTube TV session failed".to_string());
        };
        if !truthy(session) {
            return Err("YouTube TV session failed".to_string());
        }
        let expires_at = expiry_of(&result);
        {
            let mut inner = self.inner.lock().unwrap();
            inner.tv_session = Some((session.clone(), expires_at));
        }
        Ok(session.clone())
    }

    async fn solve_n(&self, player_id: &str, values: &[String]) -> Result<Value, String> {
        let mut uncached: Vec<String> = Vec::new();
        let stamp_known;
        {
            let inner = self.inner.lock().unwrap();
            stamp_known = inner.stamps.contains_key(player_id);
            for value in values {
                let key = format!("{}:{}", player_id, value);
                if !inner.n_cache.contains_key(&key) && !uncached.iter().any(|v| v == value) {
                    uncached.push(value.clone());
                }
            }
        }
        if uncached.is_empty() && stamp_known {
            return self.assemble_solve_result(player_id, values);
        }
        let result = self
            .request(
                "solve-n",
                json!({ "playerId": player_id, "values": uncached }),
                SOLVE_TIMEOUT_MS,
            )
            .await?;
        let object = result.as_object();
        let stamp = object.and_then(|o| o.get("signatureTimestamp")).and_then(|v| {
            v.as_i64().or_else(|| v.as_f64().filter(|f| f.is_finite()).map(|f| f as i64))
        });
        let solved = object.and_then(|o| o.get("values")).and_then(Value::as_array);
        let (Some(stamp), Some(solved)) = (stamp, solved) else {
            return Err("YouTube n solving failed".to_string());
        };
        if solved.len() != uncached.len() {
            return Err("YouTube n solving failed".to_string());
        }
        {
            let mut inner = self.inner.lock().unwrap();
            inner.stamps.insert(player_id.to_string(), stamp);
            for (value, output) in uncached.iter().zip(solved.iter()) {
                let key = format!("{}:{}", player_id, value);
                let solved_value = match output {
                    Value::String(text) => text.clone(),
                    other => other.to_string(),
                };
                let Inner { n_cache, n_order, .. } = &mut *inner;
                touch(n_cache, n_order, &key, solved_value, N_CACHE_LIMIT);
            }
        }
        self.assemble_solve_result(player_id, values)
    }

    fn assemble_solve_result(&self, player_id: &str, values: &[String]) -> Result<Value, String> {
        let inner = self.inner.lock().unwrap();
        let Some(stamp) = inner.stamps.get(player_id) else {
            return Err("YouTube n solving failed".to_string());
        };
        let mut solved = Vec::with_capacity(values.len());
        for value in values {
            let key = format!("{}:{}", player_id, value);
            let Some(output) = inner.n_cache.get(&key) else {
                return Err("YouTube n solving failed".to_string());
            };
            solved.push(Value::String(output.clone()));
        }
        Ok(json!({ "signatureTimestamp": stamp, "values": solved }))
    }

    async fn eval_player(&self, script: &str, env: Value) -> Result<Value, String> {
        let result = self
            .request(
                "player-eval",
                json!({ "script": script, "env": env }),
                PLAYER_EVAL_TIMEOUT_MS,
            )
            .await?;
        let mut fields = serde_json::Map::new();
        if let Some(object) = result.as_object() {
            for (key, value) in object {
                if let Value::String(text) = value {
                    fields.insert(key.clone(), Value::String(text.clone()));
                }
            }
        }
        Ok(Value::Object(fields))
    }

    // -----------------------------------------------------------------------
    // Worker -> backend routes (only the hidden window may call these)
    // -----------------------------------------------------------------------

    fn on_ready(&self, sender: &str, args: &[Value]) -> Value {
        if sender != WORKER_LABEL {
            return Value::Null;
        }
        let generation = arg_value(args, 0)
            .and_then(|v| v.get("gen"))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let mut inner = self.inner.lock().unwrap();
        if generation == 0 || generation != inner.window_generation || generation != inner.generation {
            return Value::Null;
        }
        inner.worker_ready = true;
        for waiter in inner.ready_waiters.drain(..) {
            let _ = waiter.send(Ok(()));
        }
        Value::Null
    }

    fn on_result(&self, sender: &str, args: &[Value]) -> Value {
        if sender != WORKER_LABEL {
            return Value::Null;
        }
        let Some(reply) = arg_value(args, 0) else { return Value::Null; };
        let generation = reply.get("gen").and_then(Value::as_u64).unwrap_or(0);
        let Some(id) = reply.get("id").and_then(Value::as_u64) else { return Value::Null; };
        let (waiter, activity) = {
            let mut inner = self.inner.lock().unwrap();
            if generation == 0 || generation != inner.generation || generation != inner.window_generation {
                return Value::Null;
            }
            let waiter = inner.pending.remove(&id);
            (waiter, inner.activity)
        };
        let Some(waiter) = waiter else { return Value::Null; };
        let outcome = match reply.get("error") {
            Some(Value::String(message)) if !message.is_empty() => Err(message.clone()),
            Some(Value::String(_)) => Err("YouTube worker failed".to_string()),
            _ => Ok(reply.get("value").cloned().unwrap_or(Value::Null)),
        };
        let _ = waiter.send(outcome);
        self.schedule_idle_shutdown(activity);
        Value::Null
    }

    /// Fetches the BotGuard interpreter script on behalf of the worker page after checking
    /// that the URL is an https URL on one of Google's two interpreter hosts.
    async fn fetch_interpreter(&self, state: &AppState, sender: &str, args: &[Value]) -> Result<String, String> {
        if sender != WORKER_LABEL {
            return Err("not allowed".to_string());
        }
        let Some(url) = arg_value(args, 0).and_then(Value::as_str) else {
            return Err("not allowed".to_string());
        };
        let target = url::Url::parse(url).map_err(|_| "interpreter host not allowed".to_string())?;
        let host = target.host_str().unwrap_or("").to_ascii_lowercase();
        if target.scheme() != "https" || !INTERPRETER_HOSTS.contains(&host.as_str()) {
            return Err("interpreter host not allowed".to_string());
        }
        let response = state
            .http
            .get(target)
            .timeout(Duration::from_millis(INTERPRETER_TIMEOUT_MS))
            .send()
            .await
            .map_err(|error| format!("interpreter download failed: {}", error))?;
        if !response.status().is_success() {
            return Err(format!("interpreter download failed with {}", response.status().as_u16()));
        }
        response
            .text()
            .await
            .map_err(|error| format!("interpreter download failed: {}", error))
    }

    /// Fetches a YouTube TV page or TV API response with the Cobalt user agent. The old
    /// Electron main process turned the page's "x-air-user-agent" request header into the
    /// real User-Agent header (a web page cannot set that header itself), and YouTube only
    /// serves the TV page contents that tv-session.ts and the sign-in page scrape to that
    /// client. The worker may reach the TV page and its API responses; the renderer may
    /// only fetch the TV page itself and its kabuki base script (GET only), which is what
    /// the YouTube sign-in flow needs to find the OAuth client credentials.
    async fn fetch_tv(&self, state: &AppState, sender: &str, args: &[Value], page_only: bool) -> Result<Value, String> {
        const NOT_ALLOWED: &str = "TV request not allowed";
        let allowed = if page_only { sender != WORKER_LABEL } else { sender == WORKER_LABEL };
        if !allowed {
            return Err("not allowed".to_string());
        }
        let Some(request) = arg_value(args, 0).and_then(Value::as_object) else {
            return Err(NOT_ALLOWED.to_string());
        };
        let Some(url) = request.get("url").and_then(Value::as_str) else {
            return Err(NOT_ALLOWED.to_string());
        };
        let target = url::Url::parse(url).map_err(|_| NOT_ALLOWED.to_string())?;
        let host = target.host_str().unwrap_or("").to_ascii_lowercase();
        let path = target.path();
        let path_allowed = if page_only {
            path == "/tv" || path.starts_with("/s/_/kabuki/_/js/")
        } else {
            path == "/tv" || path == "/tv_config" || path.starts_with("/api/jnn/")
        };
        if target.scheme() != "https" || host != "www.youtube.com" || !path_allowed {
            return Err(NOT_ALLOWED.to_string());
        }
        let method = match request.get("method").and_then(Value::as_str).unwrap_or("GET") {
            "GET" => reqwest::Method::GET,
            "POST" if !page_only => reqwest::Method::POST,
            _ => return Err(NOT_ALLOWED.to_string()),
        };
        let mut builder = state
            .http
            .request(method, target)
            .timeout(Duration::from_millis(DEFAULT_REQUEST_TIMEOUT_MS));
        let mut user_agent: Option<String> = None;
        if let Some(headers) = request.get("headers").and_then(Value::as_array) {
            for header in headers {
                let Some(pair) = header.as_array() else { continue };
                let (Some(name), Some(value)) = (pair.first().and_then(Value::as_str), pair.get(1).and_then(Value::as_str)) else {
                    continue;
                };
                if name.eq_ignore_ascii_case("x-air-user-agent") {
                    user_agent = Some(value.to_string());
                } else if page_only {
                    if name.eq_ignore_ascii_case("accept-language") {
                        builder = builder.header(name, value);
                    }
                } else if !name.eq_ignore_ascii_case("host") && !name.eq_ignore_ascii_case("content-length") {
                    builder = builder.header(name, value);
                }
            }
        }
        if let Some(agent) = user_agent {
            builder = builder.header(reqwest::header::USER_AGENT, agent);
        }
        if !page_only {
            if let Some(body) = request.get("body").and_then(Value::as_str) {
                if body.len() > 1_000_000 {
                    return Err(NOT_ALLOWED.to_string());
                }
                builder = builder.body(body.to_string());
            }
        }
        let response = builder
            .send()
            .await
            .map_err(|error| format!("TV request failed: {}", error))?;
        let status = response.status().as_u16();
        let body = response
            .text()
            .await
            .map_err(|error| format!("TV request failed: {}", error))?;
        Ok(json!({ "status": status, "body": body }))
    }

    // -----------------------------------------------------------------------
    // Renderer-facing routes (same shapes and validation as worker-ipc.ts)
    // -----------------------------------------------------------------------

    pub async fn route(&self, state: &AppState, sender: &str, route: &str, args: &[Value]) -> Result<Value, String> {
        match route {
            "potoken:ready" => return Ok(self.on_ready(sender, args)),
            "potoken:result" => return Ok(self.on_result(sender, args)),
            "potoken:interpreter" => return self.fetch_interpreter(state, sender, args).await.map(Value::String),
            "potoken:http" => return self.fetch_tv(state, sender, args, false).await,
            "potoken:log" => {
                if sender == WORKER_LABEL {
                    eprintln!("[youtube-worker] {}", arg_value(args, 0).and_then(Value::as_str).unwrap_or(""));
                }
                return Ok(Value::Null);
            }
            _ => {}
        }
        if sender == WORKER_LABEL {
            return Err("not allowed".to_string());
        }
        match route {
            "potoken:mint" => {
                let Some(identifier) = arg_value(args, 0).and_then(Value::as_str) else {
                    return Err("invalid identifier".to_string());
                };
                if !valid_identifier(identifier) {
                    return Err("invalid identifier".to_string());
                }
                Ok(Value::String(self.mint(identifier).await?))
            }
            "youtube:tv-session" => self.tv_session().await,
            "youtube:tv-http" => self.fetch_tv(state, sender, args, true).await,
            "youtube:solve-n" => {
                let payload = arg_value(args, 0);
                let Some(object) = payload.and_then(Value::as_object) else {
                    return Err("invalid request".to_string());
                };
                let player_id = match object.get("playerId") {
                    Some(Value::String(id)) if valid_player_id(id) => id.clone(),
                    _ => return Err("invalid player id".to_string()),
                };
                let Some(values) = object.get("values").and_then(Value::as_array) else {
                    return Err("invalid n values".to_string());
                };
                if values.len() > MAX_N_VALUES {
                    return Err("invalid n values".to_string());
                }
                let mut parsed = Vec::with_capacity(values.len());
                for value in values {
                    match value {
                        Value::String(text) if valid_n_value(text) => parsed.push(text.clone()),
                        _ => return Err("invalid n values".to_string()),
                    }
                }
                self.solve_n(&player_id, &parsed).await
            }
            "youtube:player-eval" => {
                let payload = arg_value(args, 0);
                let Some(object) = payload.and_then(Value::as_object) else {
                    return Err("invalid request".to_string());
                };
                let script = match object.get("script") {
                    Some(Value::String(script)) if !script.is_empty() && js_len(script) <= MAX_SCRIPT_LENGTH => script.clone(),
                    _ => return Err("invalid player script".to_string()),
                };
                let empty = serde_json::Map::new();
                let env = match object.get("env") {
                    Some(Value::Object(env)) => env,
                    _ => &empty,
                };
                let parsed_env = json!({
                    "n": require_field(env, "n", MAX_ENV_LENGTH)?,
                    "sp": require_field(env, "sp", MAX_ENV_LENGTH)?,
                    "sig": require_field(env, "sig", MAX_ENV_LENGTH)?,
                });
                self.eval_player(&script, parsed_env).await
            }
            other => Err(format!("unknown route {}", other)),
        }
    }
}

