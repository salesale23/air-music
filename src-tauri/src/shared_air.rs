//! Shared Air: host and guest listening sessions over Supabase Realtime.
//! Port of air/electron/shared-air-host.ts, shared-air-guest.ts and shared-air-ipc.ts.
//! One host or guest session can run per Air window at a time; its events are pushed
//! to the window that started it as "shared-air:event".

use crate::shared_air_protocol as proto;
use crate::shared_air_protocol::{
    ack_proof_parts, add_proof_parts, clean_text, clean_url, create_key_pair, derive_guest_auth_key,
    event_guest_ended, event_guest_joined, event_guest_result, event_guest_snapshot, event_host_add,
    event_host_connection, event_host_members, event_host_remove, event_host_stopped, fits_size,
    format_invite_code, generate_invite_code, invite_topic, is_token, new_token, parse_ack,
    parse_add_request, parse_ended, parse_hello, parse_invite_code, parse_rejected, parse_remove_request,
    parse_welcome, remove_proof_parts, sanitize_snapshot, sanitize_track, shared_secret,
    sign_request, verify_request, AirHostInfo, AirMemberRef, AirSnapshot, KeyPair, ADD_COOLDOWN_MS,
    HOST_SILENCE_MS, MAX_GUEST_ITEMS, MAX_MEMBERS, MAX_MESSAGE_CHARS, MAX_NAME_LENGTH, MAX_UP_NEXT,
    OWNERSHIP_PENDING_MS, PRESENCE_GRACE_MS, REQUEST_TIMEOUT_MS, SHARED_AIR_PROTOCOL,
    WELCOME_TIMEOUT_MS,
};
use crate::shared_air_rt::{self, RealtimeHandle, RtEvent, RtStatus};
use crate::util::now_ms;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::future::pending;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::AppHandle;
use tauri::async_runtime::JoinHandle;
use tokio::sync::{mpsc, oneshot};
use tokio::time::{sleep_until, Instant};

/// wire event names (WIRE_EVENTS in the old protocol module)
const W_HELLO: &str = "hello";
const W_WELCOME: &str = "welcome";
const W_REJECTED: &str = "rejected";
const W_ADD: &str = "add";
const W_REMOVE: &str = "remove";
const W_ACK: &str = "ack";
const W_STATE: &str = "state";
const W_ENDED: &str = "ended";

const MAX_RESULTS_PER_MEMBER: usize = 32;
const MAX_POSITION_MS: f64 = 86_400_000.0;
const MAX_PENDING_REQUESTS: usize = 8;

async fn wait_until(deadline: Option<Instant>) {
    match deadline {
        Some(at) => sleep_until(at).await,
        None => pending::<()>().await,
    }
}

/* ---------- registry shared by both session kinds ---------- */

/// Where the current session's events go and which session actors are alive.
/// Mirrors the closure state in registerSharedAirIpc: one target window, one
/// host or guest slot, and an epoch that pretends stale completions.
pub struct Hub {
    app: AppHandle,
    target: Mutex<Option<(String, u64)>>,
    epoch: AtomicU64,
    host: Mutex<Option<(u64, mpsc::UnboundedSender<HostCmd>)>>,
    guest: Mutex<Option<(u64, mpsc::UnboundedSender<GuestCmd>)>>,
    next_gen: AtomicU64,
}

impl Hub {
    pub fn new(app: AppHandle) -> Arc<Self> {
        Arc::new(Hub {
            app,
            target: Mutex::new(None),
            epoch: AtomicU64::new(0),
            host: Mutex::new(None),
            guest: Mutex::new(None),
            next_gen: AtomicU64::new(1),
        })
    }

    fn new_gen(&self) -> u64 {
        self.next_gen.fetch_add(1, Ordering::SeqCst)
    }

    fn current_epoch(&self) -> u64 {
        self.epoch.load(Ordering::SeqCst)
    }

    /// makes sender the window this session talks to
    fn begin_target(&self, sender: &str) -> u64 {
        let mine = self.epoch.fetch_add(1, Ordering::SeqCst) + 1;
        *self.target.lock().unwrap() = Some((sender.to_string(), mine));
        mine
    }

    /// drops the target unless a newer session replaced it meanwhile
    fn finish_target(&self, mine: Option<u64>) {
        if let Some(mine) = mine {
            if mine != self.current_epoch() {
                return;
            }
        }
        *self.target.lock().unwrap() = None;
        self.epoch.fetch_add(1, Ordering::SeqCst);
    }

    fn target_is(&self, sender: &str) -> bool {
        self.target.lock().unwrap().as_ref().map(|(label, _)| label == sender).unwrap_or(false)
    }

    /// one event to the window that started the session; the last event of a
    /// session (guest_ended / host_stopped) also releases the target
    fn emit(&self, event: Value) {
        if self.target.lock().unwrap().is_none() {
            return;
        }
        let last = matches!(event.get("type").and_then(Value::as_str), Some("guest_ended") | Some("host_stopped"));
        crate::util::emit(&self.app, "shared-air:event", vec![event]);
        if last {
            self.finish_target(None);
        }
    }

    fn busy(&self) -> bool {
        let host = self.host.lock().unwrap().as_ref().map(|(_, tx)| !tx.is_closed()).unwrap_or(false);
        let guest = self.guest.lock().unwrap().as_ref().map(|(_, tx)| !tx.is_closed()).unwrap_or(false);
        host || guest
    }

    fn set_host(&self, gen: u64, tx: mpsc::UnboundedSender<HostCmd>) {
        *self.host.lock().unwrap() = Some((gen, tx));
    }

    fn clear_host(&self, gen: u64) {
        let mut slot = self.host.lock().unwrap();
        if slot.as_ref().map(|(g, _)| *g == gen).unwrap_or(false) {
            *slot = None;
        }
    }

    fn set_guest(&self, gen: u64, tx: mpsc::UnboundedSender<GuestCmd>) {
        *self.guest.lock().unwrap() = Some((gen, tx));
    }

    fn clear_guest(&self, gen: u64) {
        let mut slot = self.guest.lock().unwrap();
        if slot.as_ref().map(|(g, _)| *g == gen).unwrap_or(false) {
            *slot = None;
        }
    }
}

/* ---------- host ---------- */

enum HostCmd {
    Start { input: Value, reply: oneshot::Sender<Value> },
    Publish { input: Value, reply: oneshot::Sender<bool> },
    End { input: Option<Value>, reply: oneshot::Sender<()> },
}

struct OutMsg {
    event: String,
    payload: Value,
}

struct OwnershipRecord {
    member_id: String,
    /// the name the guest joined with, kept so "Added by" still reads right after it leaves
    name: String,
    at: i64,
    /// true once a snapshot carrying this song went out
    published: bool,
}

struct GuestRecord {
    member_id: String,
    client_id: String,
    nonce: String,
    pub_key: String,
    name: String,
    avatar_url: Option<String>,
    joined_at: i64,
    auth_key: [u8; 32],
    in_presence: bool,
    /// when the member stops counting if it never shows up in presence
    grace: Option<Instant>,
    /// None stands for Number.NEGATIVE_INFINITY
    last_add_at: Option<i64>,
    /// replies remembered per guest so a repeated requestId gets the same answer
    results: Vec<(String, proto::Ack)>,
}

struct HostSession {
    code: String,
    topic: String,
    host_id: String,
    session_id: String,
    host: AirHostInfo,
    keys: KeyPair,
    rt: RealtimeHandle,
    out_tx: Option<mpsc::UnboundedSender<OutMsg>>,
    out_task: Option<JoinHandle<()>>,
    /// false until start() has finished; the window should not hear about a half-started session
    ready: bool,
    /// the channel reported subscribed at some point during start()
    subscribed: bool,
    connected: bool,
    closed: bool,
    seq: i64,
    last_snapshot: Option<AirSnapshot>,
    /// insertion ordered, like a JS Map
    members: Vec<GuestRecord>,
    ownership: Vec<(String, OwnershipRecord)>,
    present_keys: HashSet<String>,
}

fn out_task_spawn(mut rx: mpsc::UnboundedReceiver<OutMsg>, rt: RealtimeHandle) -> JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        while let Some(msg) = rx.recv().await {
            rt.send(&msg.event, msg.payload).await;
        }
    })
}

impl HostSession {
    /// all channel traffic goes out in order
    fn send(&self, event: &str, payload: Value) {
        if let Some(tx) = &self.out_tx {
            let _ = tx.send(OutMsg { event: event.to_string(), payload });
        }
    }

    /// stops the queue (after whatever is queued has gone out) and leaves the channel
    async fn shutdown(&mut self) {
        self.out_tx = None;
        if let Some(task) = self.out_task.take() {
            let _ = task.await;
        }
        self.rt.leave().await;
    }

    fn member_index(&self, client_id: &str) -> Option<usize> {
        self.members.iter().position(|m| m.client_id == client_id)
    }

    fn owned_count(&self, member_id: &str) -> usize {
        self.ownership.iter().filter(|(_, entry)| entry.member_id == member_id).count()
    }

    fn emit_members(&self, hub: &Hub) {
        let mut order: Vec<usize> = (0..self.members.len()).collect();
        order.sort_by_key(|&i| self.members[i].joined_at);
        let list: Vec<Value> = order
            .iter()
            .map(|&i| {
                let m = &self.members[i];
                json!({ "memberId": m.member_id, "name": m.name, "avatarUrl": m.avatar_url, "joinedAt": m.joined_at })
            })
            .collect();
        hub.emit(event_host_members(&list));
    }

    fn send_welcome(&self, member: &GuestRecord) {
        self.send(
            W_WELCOME,
            json!({
                "protocol": SHARED_AIR_PROTOCOL,
                "hostId": self.host_id,
                "sessionId": self.session_id,
                "clientId": member.client_id,
                "nonce": member.nonce,
                "hostPub": self.keys.public_key,
            }),
        );
    }

    fn reject(&self, client_id: &str, nonce: &str, reason: &str) {
        self.send(
            W_REJECTED,
            json!({
                "protocol": SHARED_AIR_PROTOCOL,
                "hostId": self.host_id,
                "clientId": client_id,
                "nonce": nonce,
                "reason": reason,
            }),
        );
    }

    fn send_ack(&self, ack: &proto::Ack) {
        let mut payload = json!({
            "protocol": SHARED_AIR_PROTOCOL,
            "hostId": ack.host_id,
            "clientId": ack.client_id,
            "requestId": ack.request_id,
            "action": ack.action,
            "ok": ack.ok,
        });
        if let Some(reason) = &ack.reason {
            payload["reason"] = json!(reason);
        }
        if let Some(item_id) = &ack.item_id {
            payload["itemId"] = json!(item_id);
        }
        payload["proof"] = json!(ack.proof);
        self.send(W_ACK, payload);
    }

    /// signs and sends the host's answer, and remembers it for repeats
    fn answer(&mut self, member_index: usize, request_id: &str, action: &str, ok: bool, reason: Option<&str>, item_id: Option<&str>) {
        let mut ack = proto::Ack {
            host_id: self.host_id.clone(),
            client_id: self.members[member_index].client_id.clone(),
            request_id: request_id.to_string(),
            action: action.to_string(),
            ok,
            reason: reason.map(str::to_string),
            item_id: item_id.map(str::to_string),
            proof: String::new(),
        };
        let parts = ack_proof_parts(
            &ack.host_id,
            &ack.client_id,
            &ack.request_id,
            &ack.action,
            ack.ok,
            ack.reason.as_deref(),
            ack.item_id.as_deref(),
        );
        ack.proof = sign_request(&self.members[member_index].auth_key, &parts);
        {
            let member = &mut self.members[member_index];
            member.results.push((request_id.to_string(), ack.clone()));
            while member.results.len() > MAX_RESULTS_PER_MEMBER {
                member.results.remove(0);
            }
        }
        self.send_ack(&ack);
    }

    fn drop_member(&mut self, index: usize) {
        self.members.remove(index);
    }
}

/// Sends the host's queue and player state to the host's own session.
fn build_snapshot(session: &mut HostSession, input: &Value) -> AirSnapshot {
    let now = now_ms();
    let obj = input.as_object();
    let owned_ids: HashSet<String> = session.ownership.iter().map(|(id, _)| id.clone()).collect();
    let playing = obj.and_then(|o| o.get("playing")).and_then(Value::as_bool) == Some(true);
    let position_ms = match obj.and_then(|o| o.get("positionMs")) {
        Some(Value::Number(n)) => match n.as_f64() {
            Some(v) if v.is_finite() && v >= 0.0 => v.round().min(MAX_POSITION_MS) as i64,
            _ => 0,
        },
        _ => 0,
    };
    let current = match obj.and_then(|o| o.get("current")) {
        None | Some(Value::Null) => None,
        Some(value) => sanitize_track(value),
    };
    let mut up_next: Vec<proto::AirUpNextItem> = Vec::new();
    if let Some(list) = obj.and_then(|o| o.get("upNext")).and_then(Value::as_array) {
        for raw in list {
            if up_next.len() >= MAX_UP_NEXT {
                break;
            }
            let Some(raw) = raw.as_object() else { continue };
            let Some(track) = raw.get("track").and_then(sanitize_track) else { continue };
            let item_id = is_token(raw.get("itemId"), "i").filter(|id| owned_ids.contains(id));
            let added_by = item_id.as_ref().and_then(|id| {
                session.ownership.iter().find(|(owned, _)| owned == id).map(|(_, owner)| AirMemberRef {
                    member_id: owner.member_id.clone(),
                    name: owner.name.clone(),
                })
            });
            up_next.push(proto::AirUpNextItem { item_id, track, added_by });
        }
    }
    // a guest may only remove a song while it is really in the host's queue
    let present: HashSet<&str> = up_next.iter().filter_map(|item| item.item_id.as_deref()).collect();
    session.ownership.retain_mut(|(item_id, entry)| {
        if present.contains(item_id.as_str()) {
            entry.published = true;
            true
        } else if entry.published {
            false
        } else {
            !(now - entry.at > OWNERSHIP_PENDING_MS)
        }
    });
    session.seq += 1;
    AirSnapshot {
        host_id: session.host_id.clone(),
        session_id: session.session_id.clone(),
        seq: session.seq,
        playing,
        position_ms,
        current,
        up_next,
        host: session.host.clone(),
    }
}

struct HostActor {
    hub: Arc<Hub>,
    gen: u64,
    cmd_rx: mpsc::UnboundedReceiver<HostCmd>,
    events_tx: mpsc::UnboundedSender<RtEvent>,
    events_rx: mpsc::UnboundedReceiver<RtEvent>,
    started: bool,
    session: Option<HostSession>,
}

impl HostActor {
    fn new(hub: Arc<Hub>, gen: u64, cmd_rx: mpsc::UnboundedReceiver<HostCmd>) -> Self {
        let (events_tx, events_rx) = mpsc::unbounded_channel();
        HostActor { hub, gen, cmd_rx, events_tx, events_rx, started: false, session: None }
    }

    async fn run(mut self) {
        loop {
            if self.started && self.session.is_none() {
                break;
            }
            let next = self
                .session
                .as_ref()
                .and_then(|s| s.members.iter().filter_map(|m| m.grace).min());
            tokio::select! {
                biased;
                cmd = self.cmd_rx.recv() => {
                    let Some(cmd) = cmd else { break };
                    self.handle_cmd(cmd).await;
                }
                Some(ev) = self.events_rx.recv() => {
                    self.handle_event(ev).await;
                }
                _ = wait_until(next) => {
                    self.expire_grace();
                }
            }
        }
        self.hub.clear_host(self.gen);
    }

    async fn handle_cmd(&mut self, cmd: HostCmd) {
        match cmd {
            HostCmd::Start { input, reply } => self.handle_start(input, reply).await,
            HostCmd::Publish { input, reply } => {
                let ok = self.publish(&input);
                let _ = reply.send(ok);
            }
            HostCmd::End { input, reply } => {
                self.end(input).await;
                let _ = reply.send(());
            }
        }
    }

    async fn handle_event(&mut self, event: RtEvent) {
        match event {
            RtEvent::Status(status, _error) => self.handle_status(status).await,
            RtEvent::Broadcast { event, payload } => self.handle_broadcast(&event, &payload),
            RtEvent::Presence(keys) => self.handle_presence(&keys),
        }
    }

    async fn handle_start(&mut self, input: Value, reply: oneshot::Sender<Value>) {
        let empty = json!({});
        let input = if input.is_object() { &input } else { &empty };
        let Some(name) = clean_text(input.get("name"), MAX_NAME_LENGTH) else {
            let _ = reply.send(json!({ "ok": false, "error": "bad_name" }));
            return;
        };
        let avatar_url = clean_url(input.get("avatarUrl"));
        let Some(keys) = create_key_pair() else {
            let _ = reply.send(json!({ "ok": false, "error": "connect_failed" }));
            return;
        };
        let code = generate_invite_code();
        let topic = invite_topic(&code);
        let host_id = new_token("h", 16);
        let session_id = new_token("s", 16);

        let rt = shared_air_rt::spawn(self.hub.app.clone(), &topic, &host_id, self.events_tx.clone());
        let (out_tx, out_rx) = mpsc::unbounded_channel::<OutMsg>();
        let out_task = out_task_spawn(out_rx, rt.clone());
        self.session = Some(HostSession {
            code: code.clone(),
            topic: topic.clone(),
            host_id: host_id.clone(),
            session_id: session_id.clone(),
            host: AirHostInfo { name, avatar_url },
            keys,
            rt,
            out_tx: Some(out_tx),
            out_task: Some(out_task),
            ready: false,
            subscribed: false,
            connected: false,
            closed: false,
            seq: 0,
            last_snapshot: None,
            members: Vec::new(),
            ownership: Vec::new(),
            present_keys: HashSet::new(),
        });
        self.started = true;

        let tracked = self
            .session
            .as_ref()
            .map(|s| s.rt.clone())
            .unwrap_or_else(|| unreachable!())
            .track(json!({ "protocol": SHARED_AIR_PROTOCOL, "role": "host" }))
            .await;
        let still_open = self.session.as_ref().map(|s| !s.closed).unwrap_or(false);
        if !tracked || !still_open {
            // the channel closed before start finished: start reports the failure
            if let Some(mut session) = self.session.take() {
                session.closed = true;
                session.members.clear();
                session.ownership.clear();
                session.present_keys.clear();
                session.shutdown().await;
            }
            let _ = reply.send(json!({ "ok": false, "error": "connect_failed" }));
            return;
        }
        if let Some(session) = self.session.as_mut() {
            session.ready = true;
            if session.subscribed {
                session.connected = true;
                self.hub.emit(event_host_connection(true));
            }
        }
        let _ = reply.send(json!({
            "ok": true,
            "code": code,
            "formattedCode": format_invite_code(&code),
            "hostId": host_id,
            "sessionId": session_id,
            "topic": topic,
        }));
    }

    fn publish(&mut self, input: &Value) -> bool {
        let Some(session) = self.session.as_mut() else { return false };
        if session.closed {
            return false;
        }
        let snapshot = build_snapshot(session, input);
        session.last_snapshot = Some(snapshot.clone());
        let value = serde_json::to_value(&snapshot).unwrap_or(Value::Null);
        session.send(W_STATE, value);
        true
    }

    /// Ends the session: one last snapshot (when given) rides along with "ended".
    async fn end(&mut self, final_input: Option<Value>) {
        let Some(session) = self.session.as_ref() else { return };
        if session.closed {
            return;
        }
        let snapshot = final_input.filter(|value| value.is_object()).map(|input| {
            let s = self.session.as_mut().unwrap();
            build_snapshot(s, &input)
        });
        let Some(mut session) = self.session.take() else { return };
        session.closed = true;
        session.send(
            W_ENDED,
            json!({
                "protocol": SHARED_AIR_PROTOCOL,
                "hostId": session.host_id,
                "sessionId": session.session_id,
                "snapshot": snapshot,
            }),
        );
        // clearSession: nobody is a member any more while the goodbye goes out
        session.members.clear();
        session.ownership.clear();
        session.present_keys.clear();
        session.shutdown().await;
    }

    async fn handle_status(&mut self, status: RtStatus) {
        let Some(session) = self.session.as_mut() else { return };
        if session.closed {
            return;
        }
        if status == RtStatus::Subscribed {
            session.subscribed = true;
            if !session.ready || session.connected {
                return;
            }
            session.connected = true;
            self.hub.emit(event_host_connection(true));
            // after a drop, everyone's view may be behind: send what we have again
            if let Some(last) = session.last_snapshot.clone() {
                session.seq += 1;
                let mut snapshot = last;
                snapshot.seq = session.seq;
                session.last_snapshot = Some(snapshot.clone());
                let value = serde_json::to_value(&snapshot).unwrap_or(Value::Null);
                session.send(W_STATE, value);
            }
            return;
        }
        if !session.ready {
            if status == RtStatus::Closed {
                session.closed = true;
            }
            return;
        }
        if session.connected {
            session.connected = false;
            self.hub.emit(event_host_connection(false));
        }
        if status == RtStatus::Closed {
            self.stop_unexpectedly().await;
        }
    }

    async fn stop_unexpectedly(&mut self) {
        let Some(mut session) = self.session.take() else { return };
        if session.closed {
            return;
        }
        session.closed = true;
        session.members.clear();
        session.ownership.clear();
        session.present_keys.clear();
        self.hub.emit(event_host_stopped());
        session.shutdown().await;
    }

    fn handle_presence(&mut self, present: &[String]) {
        let Some(session) = self.session.as_mut() else { return };
        if session.closed {
            return;
        }
        let keys: HashSet<String> = present.iter().filter(|key| **key != session.host_id).cloned().collect();
        let mut changed = false;
        let mut index = 0;
        while index < session.members.len() {
            let client_id = session.members[index].client_id.clone();
            let was_in_presence = session.members[index].in_presence;
            if keys.contains(&client_id) {
                let member = &mut session.members[index];
                member.in_presence = true;
                member.grace = None;
                index += 1;
            } else if was_in_presence {
                // it was here and now it is not: it left (or its connection did)
                session.members.remove(index);
                changed = true;
            } else {
                index += 1;
            }
        }
        session.present_keys = keys;
        if changed {
            session.emit_members(&self.hub);
        }
    }

    /// members that knocked but never showed up in presence stop counting
    fn expire_grace(&mut self) {
        let Some(session) = self.session.as_mut() else { return };
        if session.closed {
            return;
        }
        let now = Instant::now();
        let before = session.members.len();
        let mut dropped = false;
        session.members.retain(|member| {
            if member.grace.map(|at| at <= now).unwrap_or(false) && !member.in_presence {
                dropped = true;
                false
            } else {
                true
            }
        });
        let _ = before;
        if dropped {
            session.emit_members(&self.hub);
        }
    }

    fn handle_broadcast(&mut self, event: &str, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if session.closed {
            return;
        }
        match event {
            W_HELLO => self.handle_hello(payload),
            W_ADD => self.handle_add(payload),
            W_REMOVE => self.handle_remove(payload),
            _ => {}
        }
    }

    fn handle_hello(&mut self, payload: &Value) {
        let Some(obj) = payload.as_object() else { return };
        let Some(client_id) = is_token(obj.get("clientId"), "c") else { return };
        let Some(nonce) = is_token(obj.get("nonce"), "n") else { return };
        let Some(session) = self.session.as_ref() else { return };

        // the same guest knocking again after a blip gets the same welcome, never a new key:
        // re-keying on request would let anyone in the channel take over that guest's songs
        if let Some(index) = session.member_index(&client_id) {
            let known = &session.members[index];
            let same_pub = obj.get("pub").and_then(Value::as_str) == Some(known.pub_key.as_str());
            if known.nonce == nonce && obj.get("protocol").and_then(Value::as_i64) == Some(SHARED_AIR_PROTOCOL) && same_pub {
                session.send_welcome(known);
            }
            return;
        }
        if obj.get("protocol").and_then(Value::as_i64) != Some(SHARED_AIR_PROTOCOL) {
            return;
        }
        if !fits_size(payload, MAX_MESSAGE_CHARS) {
            return;
        }
        let now = now_ms();
        let mut dropped = self.prune_pending(now);
        let Some(hello) = parse_hello(payload) else {
            if dropped {
                if let Some(session) = self.session.as_ref() {
                    session.emit_members(&self.hub);
                }
            }
            if let Some(session) = self.session.as_ref() {
                session.reject(&client_id, &nonce, "bad_hello");
            }
            return;
        };
        let Some(session) = self.session.as_ref() else { return };
        if session.members.len() >= MAX_MEMBERS {
            if dropped {
                session.emit_members(&self.hub);
            }
            session.reject(&client_id, &nonce, "full");
            return;
        }
        let Some(shared) = shared_secret(&session.keys.secret, &hello.public_key) else {
            if dropped {
                session.emit_members(&self.hub);
            }
            session.reject(&client_id, &nonce, "bad_hello");
            return;
        };
        let in_presence = session.present_keys.contains(&hello.client_id);
        let auth_key = derive_guest_auth_key(&shared, &session.session_id, &hello.client_id, &hello.nonce);
        let grace = if in_presence { None } else { Some(Instant::now() + Duration::from_millis(PRESENCE_GRACE_MS as u64)) };
        let Some(session) = self.session.as_mut() else { return };
        let member = GuestRecord {
            member_id: hello.client_id.clone(),
            client_id: hello.client_id.clone(),
            nonce: hello.nonce.clone(),
            pub_key: hello.public_key.clone(),
            name: hello.name.clone(),
            avatar_url: hello.avatar_url.clone(),
            joined_at: now,
            auth_key,
            in_presence,
            grace,
            last_add_at: None,
            results: Vec::new(),
        };
        session.members.push(member);
        session.emit_members(&self.hub);
        let member = session.members.last().expect("member was just pushed");
        session.send_welcome(member);
        let _ = &mut dropped;
    }

    fn prune_pending(&mut self, now: i64) -> bool {
        let Some(session) = self.session.as_mut() else { return false };
        let before = session.members.len();
        session.members.retain(|member| member.in_presence || now - member.joined_at < PRESENCE_GRACE_MS);
        session.members.len() != before
    }

    fn live_member(&self, client_id: &str, nonce: &str) -> Option<usize> {
        let session = self.session.as_ref()?;
        let index = session.member_index(client_id)?;
        if session.members[index].nonce == nonce {
            Some(index)
        } else {
            None
        }
    }

    fn handle_add(&mut self, payload: &Value) {
        let Some(request) = parse_add_request(payload) else { return };
        let Some(index) = self.live_member(&request.client_id, &request.nonce) else { return };
        let request_id = request.request_id.clone();
        if let Some(repeated) = self.session.as_ref().and_then(|s| s.members[index].results.iter().find(|(id, _)| *id == request_id)).map(|(_, ack)| ack.clone()) {
            if let Some(session) = self.session.as_ref() {
                session.send_ack(&repeated);
            }
            return;
        }
        let now = now_ms();
        let limited = match self.session.as_ref() {
            Some(session) => session.members[index].last_add_at.map(|last| now - last < ADD_COOLDOWN_MS).unwrap_or(false),
            None => return,
        };
        if limited {
            if let Some(session) = self.session.as_mut() {
                session.answer(index, &request_id, "add", false, Some("rate_limited"), None);
            }
            return;
        }
        if let Some(session) = self.session.as_mut() {
            session.members[index].last_add_at = Some(now);
        }
        let Some(track) = sanitize_track(&request.track) else {
            if let Some(session) = self.session.as_mut() {
                session.answer(index, &request_id, "add", false, Some("bad_track"), None);
            }
            return;
        };
        let Some(session) = self.session.as_ref() else { return };
        let member = &session.members[index];
        let parts = add_proof_parts(&member.client_id, &member.nonce, &request_id, &track);
        if !verify_request(&member.auth_key, &parts, request.proof.as_ref()) {
            if let Some(session) = self.session.as_mut() {
                session.answer(index, &request_id, "add", false, Some("bad_request"), None);
            }
            return;
        }
        if session.owned_count(&member.member_id) >= MAX_GUEST_ITEMS {
            if let Some(session) = self.session.as_mut() {
                session.answer(index, &request_id, "add", false, Some("guest_limit"), None);
            }
            return;
        }
        if session.ownership.len() >= MAX_UP_NEXT {
            if let Some(session) = self.session.as_mut() {
                session.answer(index, &request_id, "add", false, Some("queue_full"), None);
            }
            return;
        }
        let Some(session) = self.session.as_mut() else { return };
        let item_id = new_token("i", 12);
        let member_name = session.members[index].name.clone();
        let member_id = session.members[index].member_id.clone();
        session.ownership.push((
            item_id.clone(),
            OwnershipRecord { member_id: member_id.clone(), name: member_name.clone(), at: now, published: false },
        ));
        session.answer(index, &request_id, "add", true, None, Some(&item_id));
        let added_by = AirMemberRef { member_id: member_id.clone(), name: member_name };
        self.hub.emit(event_host_add(&request_id, &item_id, &member_id, &added_by, &track));
    }

    fn handle_remove(&mut self, payload: &Value) {
        let Some(request) = parse_remove_request(payload) else { return };
        let Some(index) = self.live_member(&request.client_id, &request.nonce) else { return };
        let request_id = request.request_id.clone();
        if let Some(repeated) = self.session.as_ref().and_then(|s| s.members[index].results.iter().find(|(id, _)| *id == request_id)).map(|(_, ack)| ack.clone()) {
            if let Some(session) = self.session.as_ref() {
                session.send_ack(&repeated);
            }
            return;
        }
        {
            let Some(session) = self.session.as_ref() else { return };
            let member = &session.members[index];
            let parts = remove_proof_parts(&member.client_id, &member.nonce, &request_id, &request.item_id);
            if !verify_request(&member.auth_key, &parts, request.proof.as_ref()) {
                if let Some(session) = self.session.as_mut() {
                    session.answer(index, &request_id, "remove", false, Some("bad_request"), None);
                }
                return;
            }
            let entry = session.ownership.iter().find(|(id, _)| *id == request.item_id);
            let Some((_, entry)) = entry else {
                if let Some(session) = self.session.as_mut() {
                    session.answer(index, &request_id, "remove", false, Some("not_found"), None);
                }
                return;
            };
            if entry.member_id != member.member_id {
                if let Some(session) = self.session.as_mut() {
                    session.answer(index, &request_id, "remove", false, Some("not_owner"), None);
                }
                return;
            }
        }
        let Some(session) = self.session.as_mut() else { return };
        session.ownership.retain(|(id, _)| *id != request.item_id);
        session.answer(index, &request_id, "remove", true, None, Some(&request.item_id));
        let member_id = session.members[index].member_id.clone();
        self.hub.emit(event_host_remove(&request_id, &request.item_id, &member_id));
    }
}

/* ---------- guest ---------- */

enum GuestCmd {
    Join { input: Value, reply: oneshot::Sender<Value> },
    Add { track: Value, reply: oneshot::Sender<Value> },
    Remove { item_id: Value, reply: oneshot::Sender<Value> },
    Leave { reply: oneshot::Sender<()> },
    SendResult { request_id: String },
}

enum GuestOut {
    Send { event: String, payload: Value, request_id: Option<String> },
}

struct PendingRequest {
    action: &'static str,
    /// the song a remove asks for, so a mismatched answer is ignored
    item_id: Option<String>,
    deadline: Instant,
}

struct GuestSession {
    code: String,
    name: String,
    avatar_url: Option<String>,
    client_id: String,
    nonce: String,
    keys: KeyPair,
    rt: RealtimeHandle,
    out_tx: Option<mpsc::UnboundedSender<GuestOut>>,
    out_task: Option<JoinHandle<()>>,
    /// false while "joining", true once the host's welcome arrived
    phase_joined: bool,
    host_id: Option<String>,
    session_id: Option<String>,
    auth_key: Option<[u8; 32]>,
    last_seq: i64,
    liveness_deadline: Option<Instant>,
    welcome_deadline: Option<Instant>,
    pending: Vec<(String, PendingRequest)>,
    closed: bool,
    join_settled: bool,
    join_reply: Option<oneshot::Sender<Value>>,
}

impl GuestSession {
    fn queue(&self, event: &str, payload: Value, request_id: Option<String>) {
        if let Some(tx) = &self.out_tx {
            let _ = tx.send(GuestOut::Send { event: event.to_string(), payload, request_id });
        }
    }

    fn hello_payload(&self) -> Value {
        json!({
            "protocol": SHARED_AIR_PROTOCOL,
            "clientId": self.client_id,
            "nonce": self.nonce,
            "pub": self.keys.public_key,
            "name": self.name,
            "avatarUrl": self.avatar_url,
        })
    }

    /// lets queued sends drain, then leaves the channel
    async fn shutdown(&mut self) {
        self.out_tx = None;
        if let Some(task) = self.out_task.take() {
            let _ = task.await;
        }
        self.rt.leave().await;
    }

    fn settle_join(&mut self, result: Value) {
        if self.join_settled {
            return;
        }
        self.join_settled = true;
        self.welcome_deadline = None;
        if let Some(reply) = self.join_reply.take() {
            let _ = reply.send(result);
        }
    }

    /// liveness comes from the host's snapshots, not from presence
    fn touch_liveness(&mut self) {
        self.liveness_deadline = Some(Instant::now() + Duration::from_millis(HOST_SILENCE_MS));
    }
}

struct GuestActor {
    hub: Arc<Hub>,
    gen: u64,
    cmd_tx: mpsc::UnboundedSender<GuestCmd>,
    cmd_rx: mpsc::UnboundedReceiver<GuestCmd>,
    events_tx: mpsc::UnboundedSender<RtEvent>,
    events_rx: mpsc::UnboundedReceiver<RtEvent>,
    started: bool,
    session: Option<GuestSession>,
}

impl GuestActor {
    fn new(hub: Arc<Hub>, gen: u64, cmd_tx: mpsc::UnboundedSender<GuestCmd>, cmd_rx: mpsc::UnboundedReceiver<GuestCmd>) -> Self {
        let (events_tx, events_rx) = mpsc::unbounded_channel();
        GuestActor { hub, gen, cmd_tx, cmd_rx, events_tx, events_rx, started: false, session: None }
    }

    async fn run(mut self) {
        loop {
            if self.started && self.session.is_none() {
                break;
            }
            let next = self.session.as_ref().and_then(|s| {
                s.welcome_deadline
                    .into_iter()
                    .chain(s.liveness_deadline)
                    .chain(s.pending.iter().map(|(_, p)| p.deadline))
                    .min()
            });
            tokio::select! {
                biased;
                cmd = self.cmd_rx.recv() => {
                    let Some(cmd) = cmd else { break };
                    self.handle_cmd(cmd).await;
                }
                Some(ev) = self.events_rx.recv() => {
                    self.handle_event(ev).await;
                }
                _ = wait_until(next) => {
                    self.expire_timers().await;
                }
            }
        }
        self.hub.clear_guest(self.gen);
    }

    async fn handle_cmd(&mut self, cmd: GuestCmd) {
        match cmd {
            GuestCmd::Join { input, reply } => self.handle_join(input, reply).await,
            GuestCmd::Add { track, reply } => {
                let response = self.guest_add(track);
                let _ = reply.send(response);
            }
            GuestCmd::Remove { item_id, reply } => {
                let response = self.guest_remove(item_id);
                let _ = reply.send(response);
            }
            GuestCmd::Leave { reply } => {
                self.handle_leave().await;
                let _ = reply.send(());
            }
            GuestCmd::SendResult { request_id } => self.fail_pending(&request_id, "send_failed"),
        }
    }

    async fn handle_event(&mut self, event: RtEvent) {
        match event {
            RtEvent::Status(status, _error) => self.handle_status(status).await,
            RtEvent::Broadcast { event, payload } => self.handle_broadcast(&event, &payload),
            // liveness comes from the host's snapshots, not from presence
            RtEvent::Presence(_) => {}
        }
    }

    async fn handle_join(&mut self, input: Value, reply: oneshot::Sender<Value>) {
        let empty = json!({});
        let input = if input.is_object() { &input } else { &empty };
        let Some(code) = parse_invite_code(input.get("code")) else {
            let _ = reply.send(json!({ "ok": false, "error": "bad_code" }));
            return;
        };
        let Some(name) = clean_text(input.get("name"), MAX_NAME_LENGTH) else {
            let _ = reply.send(json!({ "ok": false, "error": "bad_name" }));
            return;
        };
        let avatar_url = clean_url(input.get("avatarUrl"));
        let Some(keys) = create_key_pair() else {
            let _ = reply.send(json!({ "ok": false, "error": "connect_failed" }));
            return;
        };
        let topic = invite_topic(&code);
        let client_id = new_token("c", 16);
        let nonce = new_token("n", 16);

        let rt = shared_air_rt::spawn(self.hub.app.clone(), &topic, &client_id, self.events_tx.clone());
        let (out_tx, mut out_rx) = mpsc::unbounded_channel::<GuestOut>();
        let rt_for_out = rt.clone();
        let cmd_tx_for_out = self.cmd_tx.clone();
        let out_task = tauri::async_runtime::spawn(async move {
            while let Some(GuestOut::Send { event, payload, request_id }) = out_rx.recv().await {
                let sent = rt_for_out.send(&event, payload).await;
                if !sent {
                    if let Some(request_id) = request_id {
                        let _ = cmd_tx_for_out.send(GuestCmd::SendResult { request_id });
                    }
                }
            }
        });
        let welcome_deadline = Instant::now() + Duration::from_millis(WELCOME_TIMEOUT_MS);
        self.session = Some(GuestSession {
            code,
            name,
            avatar_url,
            client_id,
            nonce,
            keys,
            rt,
            out_tx: Some(out_tx),
            out_task: Some(out_task),
            phase_joined: false,
            host_id: None,
            session_id: None,
            auth_key: None,
            last_seq: -1,
            liveness_deadline: None,
            welcome_deadline: Some(welcome_deadline),
            pending: Vec::new(),
            closed: false,
            join_settled: false,
            join_reply: Some(reply),
        });
        self.started = true;

        // guests announce themselves in presence too, so the host knows they are still here
        let tracked = match self.session.as_ref() {
            Some(session) => session.rt.track(json!({ "protocol": SHARED_AIR_PROTOCOL, "role": "guest" })).await,
            None => false,
        };
        if self.session.as_ref().map(|s| s.closed).unwrap_or(true) {
            return;
        }
        if !tracked {
            self.fail_join("connect_failed").await;
            return;
        }
        let hello = match self.session.as_ref() {
            Some(session) => session.hello_payload(),
            None => return,
        };
        let sent = match self.session.as_ref() {
            Some(session) => session.rt.send(W_HELLO, hello).await,
            None => false,
        };
        if !sent {
            self.fail_join("connect_failed").await;
        }
    }

    fn live_session(&mut self) -> Option<&mut GuestSession> {
        let session = self.session.as_mut()?;
        if session.closed || !session.phase_joined || session.auth_key.is_none() || session.host_id.is_none() {
            return None;
        }
        Some(session)
    }

    /// asks the host to queue a song; the answer arrives later as guest_result
    fn guest_add(&mut self, track_input: Value) -> Value {
        let Some(session) = self.live_session() else {
            return json!({ "ok": false, "error": "not_joined" });
        };
        let Some(track) = sanitize_track(&track_input) else {
            return json!({ "ok": false, "error": "bad_track" });
        };
        if session.pending.len() >= MAX_PENDING_REQUESTS {
            return json!({ "ok": false, "error": "busy" });
        }
        let request_id = new_token("r", 12);
        let auth_key = session.auth_key.unwrap_or([0u8; 32]);
        let parts = add_proof_parts(&session.client_id, &session.nonce, &request_id, &track);
        let proof = sign_request(&auth_key, &parts);
        let track_value = serde_json::to_value(&track).unwrap_or(Value::Null);
        session.pending.push((request_id.clone(), PendingRequest {
            action: "add",
            item_id: None,
            deadline: Instant::now() + Duration::from_millis(REQUEST_TIMEOUT_MS),
        }));
        let payload = json!({
            "protocol": SHARED_AIR_PROTOCOL,
            "clientId": session.client_id,
            "nonce": session.nonce,
            "requestId": request_id,
            "proof": proof,
            "track": track_value,
        });
        session.queue(W_ADD, payload, Some(request_id.clone()));
        json!({ "ok": true, "requestId": request_id })
    }

    /// asks the host to take one of this guest's songs out of the queue
    fn guest_remove(&mut self, item_id_input: Value) -> Value {
        let Some(session) = self.live_session() else {
            return json!({ "ok": false, "error": "not_joined" });
        };
        let Some(item_id) = is_token(Some(&item_id_input), "i") else {
            return json!({ "ok": false, "error": "bad_item" });
        };
        if session.pending.len() >= MAX_PENDING_REQUESTS {
            return json!({ "ok": false, "error": "busy" });
        }
        let request_id = new_token("r", 12);
        let auth_key = session.auth_key.unwrap_or([0u8; 32]);
        let parts = remove_proof_parts(&session.client_id, &session.nonce, &request_id, &item_id);
        let proof = sign_request(&auth_key, &parts);
        session.pending.push((request_id.clone(), PendingRequest {
            action: "remove",
            item_id: Some(item_id.clone()),
            deadline: Instant::now() + Duration::from_millis(REQUEST_TIMEOUT_MS),
        }));
        let payload = json!({
            "protocol": SHARED_AIR_PROTOCOL,
            "clientId": session.client_id,
            "nonce": session.nonce,
            "requestId": request_id,
            "proof": proof,
            "itemId": item_id,
        });
        session.queue(W_REMOVE, payload, Some(request_id.clone()));
        json!({ "ok": true, "requestId": request_id })
    }

    /// leaves the session and tells the window it is over
    async fn handle_leave(&mut self) {
        let was_joined = self.session.as_ref().map(|s| s.phase_joined && !s.closed).unwrap_or(false);
        if let Some(session) = self.session.as_mut() {
            session.settle_join(json!({ "ok": false, "error": "cancelled" }));
        }
        self.teardown_session().await;
        if was_joined {
            self.hub.emit(event_guest_ended("left"));
        }
    }

    /// stops everything this session had going and leaves the channel
    async fn teardown_session(&mut self) {
        let Some(mut session) = self.session.take() else { return };
        session.closed = true;
        session.welcome_deadline = None;
        session.liveness_deadline = None;
        session.pending.clear();
        session.shutdown().await;
    }

    async fn fail_join(&mut self, error: &str) {
        let Some(session) = self.session.as_ref() else { return };
        if session.join_settled {
            return;
        }
        if let Some(session) = self.session.as_mut() {
            session.settle_join(json!({ "ok": false, "error": error }));
        }
        self.teardown_session().await;
    }

    async fn end_guest(&mut self, reason: &str) {
        let Some(mut session) = self.session.take() else { return };
        if session.closed {
            return;
        }
        session.closed = true;
        session.welcome_deadline = None;
        session.liveness_deadline = None;
        session.pending.clear();
        self.hub.emit(event_guest_ended(reason));
        session.shutdown().await;
    }

    async fn handle_status(&mut self, status: RtStatus) {
        let Some(session) = self.session.as_ref() else { return };
        if session.closed {
            return;
        }
        if status == RtStatus::Subscribed {
            // after a reconnect presence is tracked again by the transport; knock again too
            if session.phase_joined {
                let hello = session.hello_payload();
                session.queue(W_HELLO, hello, None);
            }
            return;
        }
        if status == RtStatus::Closed {
            let joined = self.session.as_ref().map(|s| s.phase_joined).unwrap_or(false);
            if !joined {
                self.fail_join("connect_failed").await;
            } else {
                self.end_guest("host_lost").await;
            }
        }
    }

    fn handle_broadcast(&mut self, event: &str, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if session.closed {
            return;
        }
        match event {
            W_WELCOME => self.handle_welcome(payload),
            W_REJECTED => self.handle_rejected(payload),
            W_STATE => self.handle_state(payload),
            W_ENDED => self.handle_ended(payload),
            W_ACK => self.handle_ack(payload),
            _ => {}
        }
    }

    fn handle_welcome(&mut self, payload: &Value) {
        // only the first welcome counts; a repeated knock gets a repeated welcome
        let Some(session) = self.session.as_ref() else { return };
        if session.phase_joined {
            return;
        }
        let Some(welcome) = parse_welcome(payload) else { return };
        if welcome.client_id != session.client_id || welcome.nonce != session.nonce {
            return;
        }
        let Some(shared) = shared_secret(&session.keys.secret, &welcome.host_pub) else { return };
        let auth_key = derive_guest_auth_key(&shared, &welcome.session_id, &session.client_id, &session.nonce);
        let formatted = format_invite_code(&session.code);
        let Some(session) = self.session.as_mut() else { return };
        session.auth_key = Some(auth_key);
        session.host_id = Some(welcome.host_id.clone());
        session.session_id = Some(welcome.session_id.clone());
        session.phase_joined = true;
        session.last_seq = -1;
        session.touch_liveness();
        session.settle_join(json!({
            "ok": true,
            "code": session.code,
            "formattedCode": formatted,
            "hostId": welcome.host_id,
            "sessionId": welcome.session_id,
            "memberId": session.client_id,
        }));
        let event = event_guest_joined(&welcome.host_id, &welcome.session_id, &session.client_id);
        self.hub.emit(event);
    }

    fn handle_rejected(&mut self, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if session.phase_joined {
            return;
        }
        let Some(rejected) = parse_rejected(payload) else { return };
        if rejected.client_id != session.client_id || rejected.nonce != session.nonce {
            return;
        }
        let error = if rejected.reason == "full" { "full" } else { "rejected" };
        // failJoin: settle the caller, then tear the rest down
        if let Some(session) = self.session.as_mut() {
            session.settle_join(json!({ "ok": false, "error": error }));
        }
        if let Some(mut session) = self.session.take() {
            session.closed = true;
            session.welcome_deadline = None;
            session.liveness_deadline = None;
            session.pending.clear();
            // dropping the session closes its send queue; the socket is dropped right after
            drop(session);
        }
    }

    fn handle_state(&mut self, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if !session.phase_joined {
            return;
        }
        let Some(snapshot) = sanitize_snapshot(payload) else { return };
        if session.host_id.as_deref() != Some(snapshot.host_id.as_str()) || session.session_id.as_deref() != Some(snapshot.session_id.as_str()) {
            return;
        }
        if snapshot.seq <= session.last_seq {
            return;
        }
        let Some(session) = self.session.as_mut() else { return };
        session.last_seq = snapshot.seq;
        session.touch_liveness();
        self.hub.emit(event_guest_snapshot(&snapshot));
    }

    fn handle_ended(&mut self, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if !session.phase_joined {
            return;
        }
        let Some(ended) = parse_ended(payload) else { return };
        if session.host_id.as_deref() != Some(ended.host_id.as_str()) || session.session_id.as_deref() != Some(ended.session_id.as_str()) {
            return;
        }
        if let Some(final_snapshot) = ended.snapshot {
            if final_snapshot.seq > session.last_seq {
                if let Some(session) = self.session.as_mut() {
                    session.last_seq = final_snapshot.seq;
                }
                self.hub.emit(event_guest_snapshot(&final_snapshot));
            }
        }
        let joined = self.session.as_ref().map(|s| s.phase_joined && !s.closed).unwrap_or(false);
        if joined {
            // endGuest: teardown, then tell the window
            if let Some(mut session) = self.session.take() {
                session.closed = true;
                session.welcome_deadline = None;
                session.liveness_deadline = None;
                session.pending.clear();
                self.hub.emit(event_guest_ended("host_ended"));
                drop(session);
            }
        }
    }

    fn handle_ack(&mut self, payload: &Value) {
        let Some(session) = self.session.as_ref() else { return };
        if !session.phase_joined {
            return;
        }
        let Some(auth_key) = session.auth_key else { return };
        let Some(ack) = parse_ack(payload) else { return };
        if session.host_id.as_deref() != Some(ack.host_id.as_str()) {
            return;
        }
        if ack.client_id != session.client_id {
            return;
        }
        let parts = ack_proof_parts(
            &ack.host_id,
            &ack.client_id,
            &ack.request_id,
            &ack.action,
            ack.ok,
            ack.reason.as_deref(),
            ack.item_id.as_deref(),
        );
        let proof_value = Value::String(ack.proof.clone());
        if !verify_request(&auth_key, &parts, Some(&proof_value)) {
            return;
        }
        let Some(index) = session.pending.iter().position(|(id, _)| *id == ack.request_id) else { return };
        let pending = &session.pending[index];
        if pending.1.action != ack.action {
            return;
        }
        if ack.ok {
            // a cleared song has to name the right item; an added song has to have an id
            if ack.action == "remove" && ack.item_id.as_deref() != pending.1.item_id.as_deref() {
                return;
            }
            if ack.action == "add" && ack.item_id.is_none() {
                return;
            }
        }
        let Some(session) = self.session.as_mut() else { return };
        let (_, pending) = match session.pending.iter().position(|(id, _)| *id == ack.request_id) {
            Some(at) => session.pending.remove(at),
            None => return,
        };
        let reason = if ack.ok { None } else { Some(ack.reason.as_deref().unwrap_or("bad_request")) };
        self.hub.emit(event_guest_result(&ack.request_id, pending.action, ack.ok, reason, ack.item_id.as_deref()));
    }

    fn fail_pending(&mut self, request_id: &str, reason: &str) {
        let Some(session) = self.session.as_mut() else { return };
        let Some(index) = session.pending.iter().position(|(id, _)| id == request_id) else { return };
        let (_, pending) = session.pending.remove(index);
        self.hub.emit(event_guest_result(request_id, pending.action, false, Some(reason), None));
    }

    async fn expire_timers(&mut self) {
        let now = Instant::now();
        let expired: Vec<String> = match self.session.as_ref() {
            Some(session) => session
                .pending
                .iter()
                .filter(|(_, pending)| pending.deadline <= now)
                .map(|(id, _)| id.clone())
                .collect(),
            None => Vec::new(),
        };
        for request_id in expired {
            self.fail_pending(&request_id, "timeout");
        }
        let welcome_due = self
            .session
            .as_ref()
            .map(|session| !session.join_settled && session.welcome_deadline.map(|at| at <= now).unwrap_or(false))
            .unwrap_or(false);
        if welcome_due {
            self.fail_join("timeout").await;
            return;
        }
        let host_silent = self
            .session
            .as_ref()
            .map(|session| session.phase_joined && !session.closed && session.liveness_deadline.map(|at| at <= now).unwrap_or(false))
            .unwrap_or(false);
        if host_silent {
            self.end_guest("host_lost").await;
        }
    }
}

/* ---------- IPC routes ---------- */

fn object_or_empty(input: Option<&Value>) -> Value {
    match input {
        Some(value) if value.is_object() => value.clone(),
        _ => json!({}),
    }
}

/// Handles the shared-air:* routes. sender is the window label that made the call.
pub async fn shared_route(app: &AppHandle, state: &crate::AppState, sender: &str, route: &str, args: &[Value]) -> Result<Value, String> {
    let hub = state.shared_air.clone();
    match route {
        "shared-air:host-start" => {
            if hub.busy() {
                return Ok(json!({ "ok": false, "error": "busy" }));
            }
            if crate::auth::shared_air_access_token(app, state).await.is_none() {
                return Ok(json!({ "ok": false, "error": "no_account" }));
            }
            if hub.busy() {
                return Ok(json!({ "ok": false, "error": "busy" }));
            }
            let mine = hub.begin_target(sender);
            let gen = hub.new_gen();
            let (tx, rx) = mpsc::unbounded_channel();
            hub.set_host(gen, tx.clone());
            let (reply_tx, reply_rx) = oneshot::channel();
            let actor = HostActor::new(hub.clone(), gen, rx);
            tauri::async_runtime::spawn(actor.run());
            let _ = tx.send(HostCmd::Start { input: object_or_empty(args.first()), reply: reply_tx });
            let result = reply_rx.await.unwrap_or_else(|_| json!({ "ok": false, "error": "connect_failed" }));
            if result.get("ok").and_then(Value::as_bool) != Some(true) {
                hub.finish_target(Some(mine));
            }
            Ok(result)
        }
        "shared-air:host-publish" => {
            let input = object_or_empty(args.first());
            let Some(tx) = hub.host.lock().unwrap().as_ref().map(|(_, tx)| tx.clone()) else {
                return Ok(json!({ "ok": false }));
            };
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx.send(HostCmd::Publish { input, reply: reply_tx }).is_err() {
                return Ok(json!({ "ok": false }));
            }
            let ok = reply_rx.await.unwrap_or(false);
            Ok(json!({ "ok": ok }))
        }
        "shared-air:host-end" => {
            let mine = hub.current_epoch();
            let input = args.first().filter(|value| value.is_object()).cloned();
            let host_tx = hub.host.lock().unwrap().as_ref().map(|(_, tx)| tx.clone());
            if let Some(tx) = host_tx {
                let (reply_tx, reply_rx) = oneshot::channel();
                if tx.send(HostCmd::End { input, reply: reply_tx }).is_ok() {
                    let _ = reply_rx.await;
                }
            }
            if hub.target_is(sender) {
                hub.finish_target(Some(mine));
            }
            Ok(json!({ "ok": true }))
        }
        "shared-air:guest-join" => {
            if hub.busy() {
                return Ok(json!({ "ok": false, "error": "busy" }));
            }
            if crate::auth::shared_air_access_token(app, state).await.is_none() {
                return Ok(json!({ "ok": false, "error": "no_account" }));
            }
            if hub.busy() {
                return Ok(json!({ "ok": false, "error": "busy" }));
            }
            let mine = hub.begin_target(sender);
            let gen = hub.new_gen();
            let (tx, rx) = mpsc::unbounded_channel();
            hub.set_guest(gen, tx.clone());
            let (reply_tx, reply_rx) = oneshot::channel();
            let actor = GuestActor::new(hub.clone(), gen, tx.clone(), rx);
            tauri::async_runtime::spawn(actor.run());
            let _ = tx.send(GuestCmd::Join { input: object_or_empty(args.first()), reply: reply_tx });
            let result = reply_rx.await.unwrap_or_else(|_| json!({ "ok": false, "error": "connect_failed" }));
            if result.get("ok").and_then(Value::as_bool) != Some(true) {
                hub.finish_target(Some(mine));
            }
            Ok(result)
        }
        "shared-air:guest-add" => {
            let Some(tx) = hub.guest.lock().unwrap().as_ref().map(|(_, tx)| tx.clone()) else {
                return Ok(json!({ "ok": false, "error": "not_joined" }));
            };
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx.send(GuestCmd::Add { track: args.first().cloned().unwrap_or(Value::Null), reply: reply_tx }).is_err() {
                return Ok(json!({ "ok": false, "error": "not_joined" }));
            }
            Ok(reply_rx.await.unwrap_or_else(|_| json!({ "ok": false, "error": "not_joined" })))
        }
        "shared-air:guest-remove" => {
            let Some(tx) = hub.guest.lock().unwrap().as_ref().map(|(_, tx)| tx.clone()) else {
                return Ok(json!({ "ok": false, "error": "not_joined" }));
            };
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx.send(GuestCmd::Remove { item_id: args.first().cloned().unwrap_or(Value::Null), reply: reply_tx }).is_err() {
                return Ok(json!({ "ok": false, "error": "not_joined" }));
            }
            Ok(reply_rx.await.unwrap_or_else(|_| json!({ "ok": false, "error": "not_joined" })))
        }
        "shared-air:guest-leave" => {
            let mine = hub.current_epoch();
            let guest_tx = hub.guest.lock().unwrap().as_ref().map(|(_, tx)| tx.clone());
            if let Some(tx) = guest_tx {
                let (reply_tx, reply_rx) = oneshot::channel();
                if tx.send(GuestCmd::Leave { reply: reply_tx }).is_ok() {
                    let _ = reply_rx.await;
                }
            }
            if hub.target_is(sender) {
                hub.finish_target(Some(mine));
            }
            Ok(json!({ "ok": true }))
        }
        _ => Err(format!("unknown route {}", route)),
    }
}
