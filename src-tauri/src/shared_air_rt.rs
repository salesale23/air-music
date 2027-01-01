//! Supabase Realtime client for Shared Air.
//!
//! One actor owns one WebSocket and one private channel. The wire format is the
//! one @supabase/realtime-js 2.121 speaks: JSON arrays [join_ref, ref, topic,
//! event, payload] on /realtime/v1/websocket?apikey=..&vsn=2.0.0, a private
//! phx_join carrying the signed-in user's access token, presence track/untrack
//! pushes and broadcast pushes acknowledged through phx_reply.
//!
//! Statuses mirror the transport the old app used: "subscribed" after every
//! successful (re)join, "errored" when the channel or socket drops (the actor
//! then reconnects and rejoins on its own), "timed_out" when a join is not
//! answered in time, "closed" when the server closes the channel for good.

use crate::auth;
use crate::shared_air_protocol as proto;
use crate::util::now_ms;
use futures_util::stream::SplitSink;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::net::TcpStream;
use tokio::sync::{mpsc, oneshot};
use tokio::time::Instant;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
type Sink = SplitSink<Ws, Message>;

const HEARTBEAT_MS: u64 = 25_000;
const JOIN_TIMEOUT_MS: u64 = 10_000;
const PUSH_TIMEOUT_MS: u64 = 10_000;
const LEAVE_TIMEOUT_MS: u64 = 2_000;
const RECONNECT_BACKOFF_MS: [u64; 10] = [10, 50, 100, 150, 200, 250, 500, 1000, 2000, 5000];
const REJOIN_BACKOFF_MS: [u64; 4] = [1000, 2000, 5000, 10_000];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum RtStatus {
    Subscribed,
    Errored,
    TimedOut,
    Closed,
}

impl RtStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            RtStatus::Subscribed => "subscribed",
            RtStatus::Errored => "errored",
            RtStatus::TimedOut => "timed_out",
            RtStatus::Closed => "closed",
        }
    }
}

#[derive(Debug)]
pub enum RtEvent {
    Status(RtStatus, Option<String>),
    Broadcast { event: String, payload: Value },
    Presence(Vec<String>),
}

enum RtCmd {
    Send { event: String, payload: Value, reply: oneshot::Sender<bool> },
    Track { payload: Value, reply: oneshot::Sender<bool> },
    Leave { reply: oneshot::Sender<()> },
}

/// Cheap clone-able handle the session actors use to talk to the socket.
#[derive(Clone)]
pub struct RealtimeHandle {
    tx: mpsc::UnboundedSender<RtCmd>,
}

impl RealtimeHandle {
    /// broadcasts; true only when the server acknowledged the push
    pub async fn send(&self, event: &str, payload: Value) -> bool {
        let (reply, rx) = oneshot::channel();
        if self.tx.send(RtCmd::Send { event: event.to_string(), payload, reply }).is_err() {
            return false;
        }
        matches!(tokio::time::timeout(Duration::from_millis(PUSH_TIMEOUT_MS), rx).await, Ok(Ok(true)))
    }

    /// announces presence (remembered and re-sent after every rejoin)
    pub async fn track(&self, payload: Value) -> bool {
        let (reply, rx) = oneshot::channel();
        if self.tx.send(RtCmd::Track { payload, reply }).is_err() {
            return false;
        }
        matches!(tokio::time::timeout(Duration::from_millis(PUSH_TIMEOUT_MS), rx).await, Ok(Ok(true)))
    }

    /// stops tracking presence, leaves the channel and closes the socket
    pub async fn leave(&self) {
        let (reply, rx) = oneshot::channel();
        if self.tx.send(RtCmd::Leave { reply }).is_err() {
            return;
        }
        let _ = tokio::time::timeout(Duration::from_millis(LEAVE_TIMEOUT_MS + 1500), rx).await;
    }
}

fn websocket_url() -> String {
    let base = auth::SUPABASE_URL.trim_end_matches('/');
    let host = base.strip_prefix("https://").unwrap_or(base);
    format!(
        "wss://{}/realtime/v1/websocket?apikey={}&vsn=2.0.0",
        host,
        urlencoding::encode(auth::SUPABASE_PUBLISHABLE_KEY)
    )
}

fn backoff(table: &[u64], attempt: usize) -> Duration {
    let index = attempt.min(table.len() - 1);
    Duration::from_millis(table[index])
}

enum Pending {
    Join,
    Send(oneshot::Sender<bool>),
    Track(oneshot::Sender<bool>),
    Discard,
}

enum LeaveResult {
    Leave,
    Continue,
}

/// what a channel frame meant for the actor loop
enum TextOutcome {
    Ignore,
    /// the server closed the channel for good
    Closed,
    /// phx_join answered ok
    Joined,
    /// phx_join answered with an error
    JoinFailed,
    /// phx_error: the channel crashed, its pending pushes are lost
    ChannelError,
}

struct Actor {
    app: AppHandle,
    topic: String,
    presence_key: String,
    events_tx: mpsc::UnboundedSender<RtEvent>,
    cmd_rx: mpsc::UnboundedReceiver<RtCmd>,
    ref_counter: u64,
    pending: HashMap<String, Pending>,
    /// what to track in presence; re-sent after every (re)join
    tracked: Option<Value>,
    presence: HashMap<String, HashSet<String>>,
    join_ref: Option<String>,
    joined: bool,
    heartbeat_ref: Option<String>,
    token: Option<String>,
}

/// Starts the socket actor for one channel. Events flow into events_tx until the
/// actor exits (leave, server close, or every handle dropped).
pub fn spawn(app: AppHandle, topic: &str, presence_key: &str, events_tx: mpsc::UnboundedSender<RtEvent>) -> RealtimeHandle {
    let (tx, cmd_rx) = mpsc::unbounded_channel();
    let actor = Actor {
        app,
        topic: format!("realtime:{}", topic),
        presence_key: presence_key.to_string(),
        events_tx,
        cmd_rx,
        ref_counter: 0,
        pending: HashMap::new(),
        tracked: None,
        presence: HashMap::new(),
        join_ref: None,
        joined: false,
        heartbeat_ref: None,
        token: None,
    };
    tauri::async_runtime::spawn(actor.run());
    RealtimeHandle { tx }
}

impl Actor {
    fn next_ref(&mut self) -> String {
        self.ref_counter += 1;
        self.ref_counter.to_string()
    }

    fn emit(&self, event: RtEvent) {
        let _ = self.events_tx.send(event);
    }

    fn emit_status(&self, status: RtStatus, error: Option<String>) {
        self.emit(RtEvent::Status(status, error));
    }

    async fn fetch_token(&self) -> Option<String> {
        let state = self.app.state::<crate::AppState>();
        auth::shared_air_access_token(&self.app, &state).await
    }

    /// The public key (JSON) is not enough to tell pending sends apart, so this
    /// just fails everything that is waiting for a server reply.
    fn fail_pending(&mut self) {
        for (_, pending) in self.pending.drain() {
            match pending {
                Pending::Send(reply) | Pending::Track(reply) => {
                    let _ = reply.send(false);
                }
                Pending::Join | Pending::Discard => {}
            }
        }
    }

    fn presence_keys(&self) -> Vec<String> {
        let mut keys: Vec<String> = self.presence.iter().filter(|(_, refs)| !refs.is_empty()).map(|(k, _)| k.clone()).collect();
        keys.sort();
        keys
    }

    fn presence_apply_state(&mut self, payload: &Value) {
        self.presence.clear();
        if let Some(map) = payload.as_object() {
            for (key, entry) in map {
                let mut refs = HashSet::new();
                if let Some(metas) = entry.get("metas").and_then(Value::as_array) {
                    for meta in metas {
                        if let Some(r) = meta.get("phx_ref").and_then(Value::as_str) {
                            refs.insert(r.to_string());
                        }
                    }
                }
                if !refs.is_empty() {
                    self.presence.insert(key.clone(), refs);
                }
            }
        }
    }

    fn presence_apply_diff(&mut self, payload: &Value) {
        for (side, joining) in [("joins", true), ("leaves", false)] {
            let Some(map) = payload.get(side).and_then(Value::as_object) else { continue };
            for (key, entry) in map {
                let metas = entry.get("metas").and_then(Value::as_array);
                let mut refs: Vec<String> = Vec::new();
                if let Some(metas) = metas {
                    for meta in metas {
                        if let Some(r) = meta.get("phx_ref").and_then(Value::as_str) {
                            refs.push(r.to_string());
                        }
                    }
                }
                if joining {
                    let set = self.presence.entry(key.clone()).or_default();
                    for r in refs {
                        set.insert(r);
                    }
                } else if let Some(set) = self.presence.get_mut(key) {
                    for r in refs {
                        set.remove(&r);
                    }
                    if set.is_empty() {
                        self.presence.remove(key);
                    }
                }
            }
        }
    }

    async fn send_json(&self, sink: &mut Sink, message: &Value) -> bool {
        sink.send(Message::Text(message.to_string())).await.is_ok()
    }

    async fn send_join(&mut self, sink: &mut Sink) -> bool {
        let Some(token) = self.token.clone() else { return false };
        let r = self.next_ref();
        self.join_ref = Some(r.clone());
        self.joined = false;
        self.pending.insert(r.clone(), Pending::Join);
        let payload = json!({
            "config": {
                "broadcast": { "ack": true, "self": false },
                "presence": { "key": self.presence_key, "enabled": true },
                "postgres_changes": [],
                "private": true,
            },
            "access_token": token,
        });
        self.send_json(sink, &json!([r, r, self.topic, "phx_join", payload])).await
    }

    async fn send_presence_track(&mut self, sink: &mut Sink, reply: Option<oneshot::Sender<bool>>) {
        let Some(tracked) = self.tracked.clone() else {
            if let Some(reply) = reply {
                let _ = reply.send(false);
            }
            return;
        };
        let Some(join_ref) = self.join_ref.clone() else {
            if let Some(reply) = reply {
                let _ = reply.send(false);
            }
            return;
        };
        let r = self.next_ref();
        self.pending.insert(
            r.clone(),
            match reply {
                Some(reply) => Pending::Track(reply),
                None => Pending::Discard,
            },
        );
        let payload = json!({ "type": "presence", "event": "track", "payload": tracked });
        if !self.send_json(sink, &json!([join_ref, r, self.topic, "presence", payload])).await {
            if let Some(Pending::Track(reply)) = self.pending.remove(&r) {
                let _ = reply.send(false);
            }
        }
    }

    async fn send_untrack(&mut self, sink: &mut Sink) {
        let Some(join_ref) = self.join_ref.clone() else { return };
        if !self.joined {
            return;
        }
        let r = self.next_ref();
        self.pending.insert(r.clone(), Pending::Discard);
        let payload = json!({ "type": "presence", "event": "untrack", "payload": {} });
        let _ = self.send_json(sink, &json!([join_ref, r, self.topic, "presence", payload])).await;
    }

    /// order-preserving LEAVE: untrack, phx_leave, close. Never reports a status.
    async fn do_leave(&mut self, sink: &mut Sink) {
        self.send_untrack(sink).await;
        if let Some(join_ref) = self.join_ref.clone() {
            let r = self.next_ref();
            self.pending.insert(r.clone(), Pending::Discard);
            let _ = self.send_json(sink, &json!([join_ref, r, self.topic, "phx_leave", {}])).await;
        }
        self.joined = false;
        self.fail_pending();
        let _ = sink.close().await;
    }

    /// Sends a broadcast push after join; used from the command branch.
    async fn push_broadcast(&mut self, sink: &mut Sink, event: String, payload: Value, reply: oneshot::Sender<bool>) {
        if !self.joined {
            let _ = reply.send(false);
            return;
        }
        let Some(join_ref) = self.join_ref.clone() else {
            let _ = reply.send(false);
            return;
        };
        let r = self.next_ref();
        self.pending.insert(r.clone(), Pending::Send(reply));
        let body = json!({ "type": "broadcast", "event": event, "payload": payload });
        if !self.send_json(sink, &json!([join_ref, r, self.topic, "broadcast", body])).await {
            if let Some(Pending::Send(reply)) = self.pending.remove(&r) {
                let _ = reply.send(false);
            }
        }
    }

    /// Handles one text frame and says what it meant for the actor loop.
    async fn handle_text(&mut self, text: &str, sink: &mut Sink) -> TextOutcome {
        let Ok(value) = serde_json::from_str::<Value>(text) else { return TextOutcome::Ignore };
        let Some(arr) = value.as_array() else { return TextOutcome::Ignore };
        if arr.len() < 5 {
            return TextOutcome::Ignore;
        }
        let ref_str = arr[1].as_str().unwrap_or("").to_string();
        let topic = arr[2].as_str().unwrap_or("");
        let event = arr[3].as_str().unwrap_or("");
        let payload = &arr[4];

        if topic == "phoenix" {
            if event == "phx_reply" && self.heartbeat_ref.as_deref() == Some(ref_str.as_str()) {
                self.heartbeat_ref = None;
            }
            return TextOutcome::Ignore;
        }
        if topic != self.topic {
            return TextOutcome::Ignore;
        }
        match event {
            "phx_reply" => {
                let status = payload.get("status").and_then(Value::as_str).unwrap_or("");
                let ok = status == "ok";
                let is_join = self.join_ref.as_deref() == Some(ref_str.as_str());
                match self.pending.remove(&ref_str) {
                    Some(Pending::Join) if is_join => {
                        if ok {
                            self.joined = true;
                            self.emit_status(RtStatus::Subscribed, None);
                            if self.tracked.is_some() {
                                self.send_presence_track(sink, None).await;
                            }
                            return TextOutcome::Joined;
                        }
                        self.joined = false;
                        self.join_ref = None;
                        let reason = payload
                            .get("response")
                            .and_then(|r| r.get("reason").or_else(|| r.get("message")))
                            .and_then(Value::as_str)
                            .map(|s| s.chars().take(200).collect::<String>())
                            .or_else(|| Some("join rejected".to_string()));
                        self.emit_status(RtStatus::Errored, reason);
                        return TextOutcome::JoinFailed;
                    }
                    Some(Pending::Send(reply)) => {
                        let _ = reply.send(ok);
                    }
                    Some(Pending::Track(reply)) => {
                        let _ = reply.send(ok);
                    }
                    Some(Pending::Discard) | Some(Pending::Join) | None => {}
                }
                TextOutcome::Ignore
            }
            "phx_close" => {
                self.joined = false;
                self.join_ref = None;
                self.fail_pending();
                self.emit_status(RtStatus::Closed, None);
                TextOutcome::Closed
            }
            "phx_error" => {
                // channel crashed or token refused: realtime-js reports CHANNEL_ERROR and rejoins
                self.joined = false;
                if let Some(r) = self.join_ref.take() {
                    self.pending.remove(&r);
                }
                self.fail_pending();
                self.heartbeat_ref = None;
                self.emit_status(RtStatus::Errored, None);
                TextOutcome::ChannelError
            }
            "presence_state" => {
                self.presence_apply_state(payload);
                let keys = self.presence_keys();
                self.emit(RtEvent::Presence(keys));
                TextOutcome::Ignore
            }
            "presence_diff" => {
                self.presence_apply_diff(payload);
                let keys = self.presence_keys();
                self.emit(RtEvent::Presence(keys));
                TextOutcome::Ignore
            }
            "broadcast" => {
                if let Some(name) = payload.get("event").and_then(Value::as_str) {
                    let data = payload.get("payload").cloned().unwrap_or(Value::Null);
                    self.emit(RtEvent::Broadcast { event: name.to_string(), payload: data });
                }
                TextOutcome::Ignore
            }
            _ => TextOutcome::Ignore,
        }
    }

    /// While disconnected (no socket), commands still get answered: sends fail,
    /// tracks are remembered for the next join, leave ends the actor.
    async fn wait_before_reconnect(&mut self, delay: Duration) -> LeaveResult {
        let deadline = Instant::now() + delay;
        loop {
            tokio::select! {
                _ = tokio::time::sleep_until(deadline) => return LeaveResult::Continue,
                cmd = self.cmd_rx.recv() => {
                    match cmd {
                        None => return LeaveResult::Leave,
                        Some(RtCmd::Leave { reply }) => { let _ = reply.send(()); return LeaveResult::Leave; }
                        Some(RtCmd::Send { reply, .. }) => { let _ = reply.send(false); }
                        Some(RtCmd::Track { payload, reply }) => { self.tracked = Some(payload); let _ = reply.send(false); }
                    }
                }
            }
        }
    }

    async fn run(mut self) {
        let mut reconnect_attempt = 0usize;

        'connect: loop {
            // realtime-js asks the token getter on connect; no session means no join
            let token = match self.fetch_token().await {
                Some(t) => t,
                None => {
                    self.emit_status(RtStatus::Errored, Some("not signed in".to_string()));
                    let delay = backoff(&RECONNECT_BACKOFF_MS, reconnect_attempt);
                    if let LeaveResult::Leave = self.wait_before_reconnect(delay).await {
                        return;
                    }
                    reconnect_attempt += 1;
                    continue 'connect;
                }
            };
            self.token = Some(token);

            let ws = match connect_async(websocket_url().as_str()).await {
                Ok((ws, _)) => ws,
                Err(error) => {
                    log_line(&self.app, &format!("shared-air realtime connect failed: {}", error));
                    self.emit_status(RtStatus::Errored, Some("connect failed".to_string()));
                    let delay = backoff(&RECONNECT_BACKOFF_MS, reconnect_attempt);
                    if let LeaveResult::Leave = self.wait_before_reconnect(delay).await {
                        return;
                    }
                    reconnect_attempt += 1;
                    continue 'connect;
                }
            };
            reconnect_attempt = 0;
            let (mut sink, mut stream) = ws.split();
            self.pending.clear();
            self.presence.clear();
            self.heartbeat_ref = None;
            self.joined = false;

            if !self.send_join(&mut sink).await {
                let _ = sink.close().await;
                if let LeaveResult::Leave = self.wait_before_reconnect(backoff(&RECONNECT_BACKOFF_MS, 0)).await {
                    return;
                }
                reconnect_attempt = 1;
                continue 'connect;
            }
            let mut join_deadline = Instant::now() + Duration::from_millis(JOIN_TIMEOUT_MS);
            let mut join_waiting = true;
            let mut rejoin_at: Option<Instant> = None;
            let mut rejoin_attempt = 0usize;
            let mut next_heartbeat = Instant::now() + Duration::from_millis(HEARTBEAT_MS);
            let mut ticker = tokio::time::interval(Duration::from_millis(200));
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

            loop {
                tokio::select! {
                    biased;
                    cmd = self.cmd_rx.recv() => {
                        match cmd {
                            None => {
                                // every handle is gone: leave quietly
                                let _ = sink.close().await;
                                return;
                            }
                            Some(RtCmd::Leave { reply }) => {
                                self.do_leave(&mut sink).await;
                                let _ = reply.send(());
                                return;
                            }
                            Some(RtCmd::Send { event, payload, reply }) => {
                                self.push_broadcast(&mut sink, event, payload, reply).await;
                            }
                            Some(RtCmd::Track { payload, reply }) => {
                                self.tracked = Some(payload);
                                if self.joined {
                                    self.send_presence_track(&mut sink, Some(reply)).await;
                                } else {
                                    let _ = reply.send(false);
                                }
                            }
                        }
                    }
                    incoming = stream.next() => {
                        match incoming {
                            Some(Ok(Message::Text(text))) => {
                                match self.handle_text(&text, &mut sink).await {
                                    TextOutcome::Ignore => {}
                                    TextOutcome::Closed => {
                                        let _ = sink.close().await;
                                        return;
                                    }
                                    TextOutcome::Joined => {
                                        join_waiting = false;
                                        rejoin_at = None;
                                        rejoin_attempt = 0;
                                    }
                                    TextOutcome::JoinFailed | TextOutcome::ChannelError => {
                                        join_waiting = false;
                                        let delay = backoff(&REJOIN_BACKOFF_MS, rejoin_attempt);
                                        rejoin_attempt += 1;
                                        rejoin_at = Some(Instant::now() + delay);
                                    }
                                }
                            }
                            Some(Ok(Message::Close(_))) | Some(Err(_)) | None => {
                                let had_joined = self.joined;
                                self.joined = false;
                                self.heartbeat_ref = None;
                                self.fail_pending();
                                self.emit_status(RtStatus::Errored, None);
                                let _ = sink.close().await;
                                let _ = had_joined;
                                let delay = backoff(&RECONNECT_BACKOFF_MS, reconnect_attempt);
                                if let LeaveResult::Leave = self.wait_before_reconnect(delay).await {
                                    return;
                                }
                                reconnect_attempt += 1;
                                continue 'connect;
                            }
                            Some(Ok(_)) => {}
                        }
                    }
                    _ = ticker.tick() => {
                        let now = Instant::now();
                        // 1. join timeout
                        if join_waiting && now >= join_deadline {
                            join_waiting = false;
                            if let Some(r) = self.join_ref.take() {
                                self.pending.remove(&r);
                            }
                            self.joined = false;
                            self.emit_status(RtStatus::TimedOut, None);
                            let delay = backoff(&REJOIN_BACKOFF_MS, rejoin_attempt);
                            rejoin_attempt += 1;
                            rejoin_at = Some(now + delay);
                        }
                        // 2. heartbeat: a missing reply means the socket is dead
                        if now >= next_heartbeat && rejoin_at.is_none() {
                            next_heartbeat = now + Duration::from_millis(HEARTBEAT_MS);
                            if self.heartbeat_ref.is_some() {
                                self.heartbeat_ref = None;
                                self.joined = false;
                                self.fail_pending();
                                self.emit_status(RtStatus::Errored, Some("heartbeat timeout".to_string()));
                                let _ = sink.close().await;
                                let delay = backoff(&RECONNECT_BACKOFF_MS, reconnect_attempt);
                                if let LeaveResult::Leave = self.wait_before_reconnect(delay).await {
                                    return;
                                }
                                reconnect_attempt += 1;
                                continue 'connect;
                            }
                            if let Some(t) = self.fetch_token().await {
                                self.token = Some(t);
                            }
                            if self.joined {
                                let r = self.next_ref();
                                self.heartbeat_ref = Some(r.clone());
                                let _ = self.send_json(&mut sink, &json!([Value::Null, r, "phoenix", "heartbeat", {}])).await;
                            }
                        }
                        // 3. rejoin after an errored/timed out channel
                        if let Some(at) = rejoin_at {
                            if now >= at {
                                rejoin_at = None;
                                if self.send_join(&mut sink).await {
                                    join_deadline = now + Duration::from_millis(JOIN_TIMEOUT_MS);
                                    join_waiting = true;
                                } else {
                                    rejoin_at = Some(now + backoff(&REJOIN_BACKOFF_MS, rejoin_attempt));
                                    rejoin_attempt += 1;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn log_line(app: &AppHandle, line: &str) {
    let _ = (app, line, now_ms());
    #[cfg(debug_assertions)]
    eprintln!("{}", line);
    #[cfg(not(debug_assertions))]
    let _ = line;
}

// keep the protocol import used for the topic prefix in one place
#[allow(dead_code)]
fn _topic_prefix() -> &'static str {
    proto::INVITE_TOPIC_PREFIX
}
