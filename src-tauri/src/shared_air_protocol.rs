//! Shared Air wire protocol: tokens, sanitizers, message parsers, X25519 key
//! agreement and request proofs. Port of air/electron/shared-air-protocol.ts,
//! shared-air-token.ts (JWT expiry) and shared-air-code.ts (invite codes).

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use serde::Serialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey as XPublicKey, StaticSecret};

pub const SHARED_AIR_PROTOCOL: i64 = 1;
pub const MAX_NAME_LENGTH: usize = 48;
pub const MAX_MEMBERS: usize = 50;
pub const MAX_UP_NEXT: usize = 50;
pub const MAX_GUEST_ITEMS: usize = 25;
pub const ADD_COOLDOWN_MS: i64 = 2000;
pub const SNAPSHOT_INTERVAL_MS: i64 = 5000;
pub const HOST_SILENCE_MS: u64 = 12000;
pub const PRESENCE_GRACE_MS: i64 = 15000;
pub const WELCOME_TIMEOUT_MS: u64 = 15000;
pub const REQUEST_TIMEOUT_MS: u64 = 10000;
pub const OWNERSHIP_PENDING_MS: i64 = 20000;
pub const MAX_TRACK_BODY_CHARS: usize = 3072;
pub const MAX_MESSAGE_CHARS: usize = 8192;
pub const MAX_SNAPSHOT_CHARS: usize = 128 * 1024;

const MAX_TITLE_LENGTH: usize = 300;
const MAX_ARTIST_NAME_LENGTH: usize = 200;
const MAX_ARTISTS: usize = 20;
const MAX_ID_LENGTH: usize = 200;
const MAX_URL_LENGTH: usize = 1000;
const MAX_DURATION_MS: f64 = 86_400_000.0;
const MAX_DIMENSION: f64 = 20_000.0;

/* ---------- text helpers ---------- */

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// control and bidi characters that are stripped from names and titles
fn is_stripped(c: char) -> bool {
    matches!(
        c as u32,
        0x00..=0x1f | 0x7f..=0x9f | 0x200b..=0x200f | 0x202a..=0x202e | 0x2066..=0x2069
    )
}

/// the characters JavaScript's \s and trim() cover
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{0b}' | '\u{0c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

fn js_trim(s: &str) -> String {
    s.trim_matches(is_js_space).to_string()
}

/// one line of plain text, no control or direction-override characters, cut to fit
pub fn clean_text(value: Option<&Value>, max_length: usize) -> Option<String> {
    let raw = value?.as_str()?;
    let mut text = String::new();
    let mut pending_space = false;
    for c in raw.chars() {
        let c = if is_stripped(c) { ' ' } else { c };
        if is_js_space(c) {
            pending_space = !text.is_empty();
        } else {
            if pending_space {
                text.push(' ');
                pending_space = false;
            }
            text.push(c);
        }
    }
    if text.is_empty() {
        return None;
    }
    let chars: Vec<char> = text.chars().collect();
    if chars.len() > max_length {
        let cut: String = chars[..max_length].iter().collect();
        Some(cut.trim_end_matches(is_js_space).to_string())
    } else {
        Some(text)
    }
}

/// artwork has to be a normal https address; anything else is dropped
pub fn clean_url(value: Option<&Value>) -> Option<String> {
    let raw = value?.as_str()?;
    let text = js_trim(raw);
    if text.is_empty() || utf16_len(&text) > MAX_URL_LENGTH {
        return None;
    }
    if text.chars().any(is_stripped) {
        return None;
    }
    match url::Url::parse(&text) {
        Ok(parsed) if parsed.scheme() == "https" => Some(text),
        _ => None,
    }
}

/// catalog ids only: audio files on the sender's PC mean nothing to anyone else
pub fn clean_track_id(value: Option<&Value>) -> Option<String> {
    let s = value?.as_str()?;
    if s.is_empty() || s.len() > MAX_ID_LENGTH {
        return None;
    }
    if !s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b':' | b'-')) {
        return None;
    }
    if s.to_ascii_lowercase().starts_with("local:") {
        return None;
    }
    Some(s.to_string())
}

/// every id the app makes starts with a one-letter role and stays in this alphabet
pub fn is_token(value: Option<&Value>, prefix: &str) -> Option<String> {
    let s = value?.as_str()?;
    if s.len() < 10 || s.len() > 64 {
        return None;
    }
    let rest = s.strip_prefix(prefix)?;
    if rest.is_empty() {
        return None;
    }
    if !rest.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
        return None;
    }
    Some(s.to_string())
}

pub fn new_token(prefix: &str, bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    let _ = getrandom::getrandom(&mut buf);
    format!("{}{}", prefix, URL_SAFE_NO_PAD.encode(&buf))
}

pub fn fits_size(value: &Value, max_chars: usize) -> bool {
    match serde_json::to_string(value) {
        Ok(text) => utf16_len(&text) <= max_chars,
        Err(_) => false,
    }
}

/* ---------- invite codes ---------- */

pub const INVITE_TOPIC_PREFIX: &str = "shared-air:";
const INVITE_ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/// 15 random bytes as 24 characters of uppercase base32
pub fn generate_invite_code() -> String {
    let mut bytes = [0u8; 15];
    let _ = getrandom::getrandom(&mut bytes);
    let mut out = String::with_capacity(24);
    let mut buffer: u32 = 0;
    let mut bits: u32 = 0;
    for byte in bytes {
        buffer = (buffer << 8) | byte as u32;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(INVITE_ALPHABET[((buffer >> bits) & 31) as usize] as char);
        }
    }
    out
}

pub fn format_invite_code(code: &str) -> String {
    let chars: Vec<char> = code.chars().collect();
    chars.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}

/// accepts what a person might type: any case, spaces or dashes anywhere
pub fn parse_invite_code(value: Option<&Value>) -> Option<String> {
    let raw = value?.as_str()?;
    if raw.len() > 200 {
        return None;
    }
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-' && *c != '\u{feff}')
        .collect::<String>()
        .to_ascii_uppercase();
    if cleaned.len() != 24 || !cleaned.bytes().all(|b| b.is_ascii_uppercase() || (b'2'..=b'7').contains(&b)) {
        return None;
    }
    Some(cleaned)
}

pub fn invite_topic(code: &str) -> String {
    format!("{}{}", INVITE_TOPIC_PREFIX, code)
}

/* ---------- sanitized wire shapes (field order matters for signatures) ---------- */

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirArtist {
    pub id: Option<String>,
    pub name: String,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirCover {
    pub url: String,
    pub width: Option<i64>,
    pub height: Option<i64>,
    #[serde(rename = "fallbackUrl", skip_serializing_if = "Option::is_none")]
    pub fallback_url: Option<String>,
}

/// the catalog fields of a song that travel between Airs; nothing device-local
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirTrack {
    pub id: String,
    pub title: String,
    pub artists: Vec<AirArtist>,
    #[serde(rename = "durationMs")]
    pub duration_ms: Option<i64>,
    pub cover: Option<AirCover>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub explicit: Option<bool>,
    #[serde(rename = "audioVariant", skip_serializing_if = "Option::is_none")]
    pub audio_variant: Option<String>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirMemberRef {
    #[serde(rename = "memberId")]
    pub member_id: String,
    pub name: String,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirUpNextItem {
    #[serde(rename = "itemId")]
    pub item_id: Option<String>,
    pub track: AirTrack,
    #[serde(rename = "addedBy")]
    pub added_by: Option<AirMemberRef>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirHostInfo {
    pub name: String,
    #[serde(rename = "avatarUrl")]
    pub avatar_url: Option<String>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct AirSnapshot {
    #[serde(rename = "hostId")]
    pub host_id: String,
    #[serde(rename = "sessionId")]
    pub session_id: String,
    pub seq: i64,
    pub playing: bool,
    #[serde(rename = "positionMs")]
    pub position_ms: i64,
    pub current: Option<AirTrack>,
    #[serde(rename = "upNext")]
    pub up_next: Vec<AirUpNextItem>,
    pub host: AirHostInfo,
}

fn clean_dimension(value: Option<&Value>) -> Option<i64> {
    let n = value?.as_f64()?;
    if !n.is_finite() || n <= 0.0 || n > MAX_DIMENSION {
        return None;
    }
    Some(n.round() as i64)
}

/// Rebuilds a song from scratch with only the catalog fields, in a fixed order.
pub fn sanitize_track(input: &Value) -> Option<AirTrack> {
    let obj = input.as_object()?;
    let id = clean_track_id(obj.get("id"))?;
    let title = clean_text(obj.get("title"), MAX_TITLE_LENGTH)?;
    let raw_artists = obj.get("artists")?.as_array()?;
    if raw_artists.is_empty() || raw_artists.len() > MAX_ARTISTS {
        return None;
    }
    let mut artists = Vec::with_capacity(raw_artists.len());
    for raw in raw_artists {
        let artist = raw.as_object()?;
        let name = clean_text(artist.get("name"), MAX_ARTIST_NAME_LENGTH)?;
        let artist_id = match artist.get("id") {
            None | Some(Value::Null) => None,
            other => Some(clean_track_id(other)?),
        };
        artists.push(AirArtist { id: artist_id, name });
    }
    let duration_ms = match obj.get("durationMs") {
        None | Some(Value::Null) => None,
        Some(value) => {
            let ms = value.as_f64()?;
            if !ms.is_finite() || ms < 0.0 || ms > MAX_DURATION_MS {
                return None;
            }
            Some(ms.round() as i64)
        }
    };
    let cover = match obj.get("cover") {
        None | Some(Value::Null) => None,
        Some(value) => {
            let raw = value.as_object()?;
            let url = clean_url(raw.get("url"))?;
            let fallback_url = clean_url(raw.get("fallbackUrl"));
            Some(AirCover {
                url,
                width: clean_dimension(raw.get("width")),
                height: clean_dimension(raw.get("height")),
                fallback_url,
            })
        }
    };
    let explicit = if obj.get("explicit").and_then(Value::as_bool) == Some(true) { Some(true) } else { None };
    let audio_variant = match obj.get("audioVariant").and_then(Value::as_str) {
        Some("music-video") => Some("music-video".to_string()),
        Some("premium-only") => Some("premium-only".to_string()),
        _ => None,
    };
    Some(AirTrack { id, title, artists, duration_ms, cover, explicit, audio_variant })
}

fn sanitize_member_ref(input: &Value) -> Option<AirMemberRef> {
    let obj = input.as_object()?;
    let member_id = is_token(obj.get("memberId"), "c")?;
    let name = clean_text(obj.get("name"), MAX_NAME_LENGTH)?;
    Some(AirMemberRef { member_id, name })
}

pub fn sanitize_host_info(input: &Value) -> Option<AirHostInfo> {
    let obj = input.as_object()?;
    let name = clean_text(obj.get("name"), MAX_NAME_LENGTH)?;
    Some(AirHostInfo { name, avatar_url: clean_url(obj.get("avatarUrl")) })
}

fn sanitize_up_next_item(input: &Value) -> Option<AirUpNextItem> {
    let obj = input.as_object()?;
    let track = sanitize_track(obj.get("track")?)?;
    let item_id = match obj.get("itemId") {
        None | Some(Value::Null) => None,
        other => Some(is_token(other, "i")?),
    };
    let added_by = match obj.get("addedBy") {
        None | Some(Value::Null) => None,
        Some(other) => Some(sanitize_member_ref(other)?),
    };
    // a guest song always says who added it, a host song never does
    if item_id.is_none() != added_by.is_none() {
        return None;
    }
    Some(AirUpNextItem { item_id, track, added_by })
}

pub fn sanitize_snapshot(input: &Value) -> Option<AirSnapshot> {
    let obj = input.as_object()?;
    if !fits_size(input, MAX_SNAPSHOT_CHARS) {
        return None;
    }
    let host_id = is_token(obj.get("hostId"), "h")?;
    let session_id = is_token(obj.get("sessionId"), "s")?;
    let seq = obj.get("seq")?;
    let seq = if let Some(n) = seq.as_i64() {
        if seq.is_u64() && n < 0 { return None; }
        n
    } else if let Some(n) = seq.as_f64() {
        // JSON numbers above i64 range arrive as floats; only exact safe integers count
        if !n.is_finite() || n.fract() != 0.0 || n < 0.0 || n > 9_007_199_254_740_991.0 { return None; }
        n as i64
    } else {
        return None;
    };
    if seq < 0 {
        return None;
    }
    let playing = obj.get("playing")?.as_bool()?;
    let position = obj.get("positionMs")?.as_f64()?;
    if !position.is_finite() || position < 0.0 || position > MAX_DURATION_MS {
        return None;
    }
    let current = match obj.get("current") {
        None | Some(Value::Null) => None,
        Some(value) => Some(sanitize_track(value)?),
    };
    let raw_up_next = obj.get("upNext")?.as_array()?;
    if raw_up_next.len() > MAX_UP_NEXT {
        return None;
    }
    let mut up_next = Vec::with_capacity(raw_up_next.len());
    for raw in raw_up_next {
        up_next.push(sanitize_up_next_item(raw)?);
    }
    let host = sanitize_host_info(obj.get("host")?)?;
    Some(AirSnapshot {
        host_id,
        session_id,
        seq,
        playing,
        position_ms: position.round() as i64,
        current,
        up_next,
        host,
    })
}

/* ---------- keys and proofs ---------- */

#[derive(Clone)]
pub struct KeyPair {
    pub secret: [u8; 32],
    pub public_key: String,
}

/// a throwaway key pair; one is made for every guest that knocks
pub fn create_key_pair() -> Option<KeyPair> {
    let mut secret = [0u8; 32];
    getrandom::getrandom(&mut secret).ok()?;
    let sk = StaticSecret::from(secret);
    let pk = XPublicKey::from(&sk);
    Some(KeyPair { secret, public_key: URL_SAFE_NO_PAD.encode(pk.as_bytes()) })
}

pub fn decode_public_key(text: &str) -> Option<[u8; 32]> {
    if text.len() != 43 {
        return None;
    }
    let bytes = URL_SAFE_NO_PAD.decode(text.as_bytes()).ok()?;
    if bytes.len() != 32 || URL_SAFE_NO_PAD.encode(&bytes) != text {
        return None;
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Some(out)
}

/// X25519 shared secret; None when the other key is malformed or degenerate
pub fn shared_secret(secret: &[u8; 32], peer_public_key: &str) -> Option<[u8; 32]> {
    let peer = decode_public_key(peer_public_key)?;
    let sk = StaticSecret::from(*secret);
    let shared = sk.diffie_hellman(&XPublicKey::from(peer));
    if !shared.was_contributory() {
        return None;
    }
    Some(*shared.as_bytes())
}

/// the key a guest signs its requests with; only the host and that guest know it
pub fn derive_guest_auth_key(shared: &[u8; 32], session_id: &str, client_id: &str, nonce: &str) -> [u8; 32] {
    let salt = format!("shared-air:{}:{}:{}", session_id, client_id, nonce);
    let hk = Hkdf::<Sha256>::new(Some(salt.as_bytes()), shared);
    let mut okm = [0u8; 32];
    let _ = hk.expand(b"shared-air-guest-v1", &mut okm);
    okm
}

pub fn sha256_hex(text: &str) -> String {
    let digest = Sha256::digest(text.as_bytes());
    digest.iter().map(|b| format!("{:02x}", b)).collect()
}

fn hmac_sha256(key: &[u8; 32], parts: &[String]) -> [u8; 32] {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(key).expect("hmac accepts any key length");
    let text = format!("{}\n", parts.join("\n"));
    mac.update(text.as_bytes());
    let result = mac.finalize().into_bytes();
    let mut out = [0u8; 32];
    out.copy_from_slice(&result);
    out
}

pub fn sign_request(auth_key: &[u8; 32], parts: &[String]) -> String {
    URL_SAFE_NO_PAD.encode(hmac_sha256(auth_key, parts))
}

pub fn verify_request(auth_key: &[u8; 32], parts: &[String], proof: Option<&Value>) -> bool {
    let Some(proof) = proof.and_then(Value::as_str) else { return false };
    if proof.len() != 43 {
        return false;
    }
    let Ok(given) = URL_SAFE_NO_PAD.decode(proof.as_bytes()) else { return false };
    if given.len() != 32 || URL_SAFE_NO_PAD.encode(&given) != proof {
        return false;
    }
    let expected = hmac_sha256(auth_key, parts);
    let mut diff = 0u8;
    for (a, b) in given.iter().zip(expected.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

/// the canonical signed text for an add: binds the request to this exact song
pub fn add_proof_parts(client_id: &str, nonce: &str, request_id: &str, track: &AirTrack) -> Vec<String> {
    let canonical = serde_json::to_string(track).unwrap_or_default();
    vec![
        "add".to_string(),
        client_id.to_string(),
        nonce.to_string(),
        request_id.to_string(),
        sha256_hex(&canonical),
    ]
}

pub fn remove_proof_parts(client_id: &str, nonce: &str, request_id: &str, item_id: &str) -> Vec<String> {
    vec![
        "remove".to_string(),
        client_id.to_string(),
        nonce.to_string(),
        request_id.to_string(),
        item_id.to_string(),
    ]
}

pub fn ack_proof_parts(
    host_id: &str,
    client_id: &str,
    request_id: &str,
    action: &str,
    ok: bool,
    reason: Option<&str>,
    item_id: Option<&str>,
) -> Vec<String> {
    vec![
        "ack".to_string(),
        host_id.to_string(),
        client_id.to_string(),
        request_id.to_string(),
        action.to_string(),
        if ok { "1".to_string() } else { "0".to_string() },
        reason.unwrap_or("").to_string(),
        item_id.unwrap_or("").to_string(),
    ]
}

/* ---------- wire messages ---------- */

fn wire_record<'a>(payload: &'a Value) -> Option<&'a Map<String, Value>> {
    let obj = payload.as_object()?;
    if obj.get("protocol").and_then(Value::as_i64) != Some(SHARED_AIR_PROTOCOL) {
        return None;
    }
    if !fits_size(payload, MAX_MESSAGE_CHARS) {
        return None;
    }
    Some(obj)
}

fn is_refusal(value: &Value) -> Option<String> {
    let s = value.as_str()?;
    match s {
        "not_member" | "bad_request" | "bad_track" | "rate_limited" | "queue_full" | "guest_limit" | "not_found" | "not_owner" => {
            Some(s.to_string())
        }
        _ => None,
    }
}

pub struct Hello {
    pub client_id: String,
    pub nonce: String,
    pub public_key: String,
    pub name: String,
    pub avatar_url: Option<String>,
}

pub fn parse_hello(payload: &Value) -> Option<Hello> {
    let raw = wire_record(payload)?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let nonce = is_token(raw.get("nonce"), "n")?;
    let public_key = raw.get("pub")?.as_str()?;
    decode_public_key(public_key)?;
    let name = clean_text(raw.get("name"), MAX_NAME_LENGTH)?;
    Some(Hello { client_id, nonce, public_key: public_key.to_string(), name, avatar_url: clean_url(raw.get("avatarUrl")) })
}

pub struct Welcome {
    pub host_id: String,
    pub session_id: String,
    pub client_id: String,
    pub nonce: String,
    pub host_pub: String,
}

pub fn parse_welcome(payload: &Value) -> Option<Welcome> {
    let raw = wire_record(payload)?;
    let host_id = is_token(raw.get("hostId"), "h")?;
    let session_id = is_token(raw.get("sessionId"), "s")?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let nonce = is_token(raw.get("nonce"), "n")?;
    let host_pub = raw.get("hostPub")?.as_str()?;
    decode_public_key(host_pub)?;
    Some(Welcome { host_id, session_id, client_id, nonce, host_pub: host_pub.to_string() })
}

pub struct Rejected {
    pub host_id: String,
    pub client_id: String,
    pub nonce: String,
    pub reason: String,
}

pub fn parse_rejected(payload: &Value) -> Option<Rejected> {
    let raw = wire_record(payload)?;
    let host_id = is_token(raw.get("hostId"), "h")?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let nonce = is_token(raw.get("nonce"), "n")?;
    let reason = match raw.get("reason").and_then(Value::as_str) {
        Some("full") => "full".to_string(),
        Some("bad_hello") => "bad_hello".to_string(),
        _ => return None,
    };
    Some(Rejected { host_id, client_id, nonce, reason })
}

pub struct AddRequest {
    pub client_id: String,
    pub nonce: String,
    pub request_id: String,
    pub proof: Option<Value>,
    pub track: Value,
}

pub fn parse_add_request(payload: &Value) -> Option<AddRequest> {
    let raw = wire_record(payload)?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let nonce = is_token(raw.get("nonce"), "n")?;
    let request_id = is_token(raw.get("requestId"), "r")?;
    if !raw.get("proof").map(Value::is_string).unwrap_or(false) {
        return None;
    }
    let track = raw.get("track")?.clone();
    if !fits_size(&track, MAX_TRACK_BODY_CHARS) {
        return None;
    }
    Some(AddRequest { client_id, nonce, request_id, proof: raw.get("proof").cloned(), track })
}

pub struct RemoveRequest {
    pub client_id: String,
    pub nonce: String,
    pub request_id: String,
    pub proof: Option<Value>,
    pub item_id: String,
}

pub fn parse_remove_request(payload: &Value) -> Option<RemoveRequest> {
    let raw = wire_record(payload)?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let nonce = is_token(raw.get("nonce"), "n")?;
    let request_id = is_token(raw.get("requestId"), "r")?;
    if !raw.get("proof").map(Value::is_string).unwrap_or(false) {
        return None;
    }
    let item_id = is_token(raw.get("itemId"), "i")?;
    Some(RemoveRequest { client_id, nonce, request_id, proof: raw.get("proof").cloned(), item_id })
}

#[derive(Clone)]
pub struct Ack {
    pub host_id: String,
    pub client_id: String,
    pub request_id: String,
    pub action: String,
    pub ok: bool,
    pub reason: Option<String>,
    pub item_id: Option<String>,
    pub proof: String,
}

pub fn parse_ack(payload: &Value) -> Option<Ack> {
    let raw = wire_record(payload)?;
    let host_id = is_token(raw.get("hostId"), "h")?;
    let client_id = is_token(raw.get("clientId"), "c")?;
    let request_id = is_token(raw.get("requestId"), "r")?;
    let proof = raw.get("proof")?.as_str()?.to_string();
    let ok = raw.get("ok")?.as_bool()?;
    let action = match raw.get("action").and_then(Value::as_str) {
        Some("add") => "add".to_string(),
        Some("remove") => "remove".to_string(),
        _ => return None,
    };
    let item_id = match raw.get("itemId") {
        None => None,
        Some(value) => Some(is_token(Some(value), "i")?),
    };
    let reason = match raw.get("reason") {
        None => None,
        Some(value) => Some(is_refusal(value)?),
    };
    Some(Ack { host_id, client_id, request_id, action, ok, reason, item_id, proof })
}

pub struct Ended {
    pub host_id: String,
    pub session_id: String,
    pub snapshot: Option<AirSnapshot>,
}

pub fn parse_ended(payload: &Value) -> Option<Ended> {
    let raw = wire_record(payload)?;
    let host_id = is_token(raw.get("hostId"), "h")?;
    let session_id = is_token(raw.get("sessionId"), "s")?;
    let snapshot = match raw.get("snapshot") {
        None | Some(Value::Null) => None,
        Some(value) => sanitize_snapshot(value),
    };
    Some(Ended { host_id, session_id, snapshot })
}

/* ---------- Supabase token expiry ---------- */

/// when a Supabase access token expires, read from its own JWT payload (ms since epoch)
pub fn jwt_expires_at(token: &str) -> Option<i64> {
    let payload = token.split('.').nth(1)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload.as_bytes()).ok()?;
    let claims: Value = serde_json::from_slice(&bytes).ok()?;
    let exp = claims.get("exp")?.as_f64()?;
    if exp.is_finite() {
        Some((exp * 1000.0) as i64)
    } else {
        None
    }
}

/* ---------- renderer events ---------- */

pub fn event_host_connection(connected: bool) -> Value {
    json!({ "type": "host_connection", "connected": connected })
}

pub fn event_host_members(members: &[Value]) -> Value {
    json!({ "type": "host_members", "members": members })
}

pub fn event_host_add(request_id: &str, item_id: &str, member_id: &str, added_by: &AirMemberRef, track: &AirTrack) -> Value {
    json!({
        "type": "host_add",
        "requestId": request_id,
        "itemId": item_id,
        "memberId": member_id,
        "addedBy": added_by,
        "track": track,
    })
}

pub fn event_host_remove(request_id: &str, item_id: &str, member_id: &str) -> Value {
    json!({ "type": "host_remove", "requestId": request_id, "itemId": item_id, "memberId": member_id })
}

pub fn event_host_stopped() -> Value {
    json!({ "type": "host_stopped", "reason": "connection_lost" })
}

pub fn event_guest_joined(host_id: &str, session_id: &str, member_id: &str) -> Value {
    json!({ "type": "guest_joined", "hostId": host_id, "sessionId": session_id, "memberId": member_id })
}

pub fn event_guest_snapshot(snapshot: &AirSnapshot) -> Value {
    json!({ "type": "guest_snapshot", "snapshot": snapshot })
}

pub fn event_guest_result(request_id: &str, action: &str, ok: bool, reason: Option<&str>, item_id: Option<&str>) -> Value {
    let mut event = json!({ "type": "guest_result", "requestId": request_id, "action": action, "ok": ok });
    if !ok {
        event["reason"] = json!(reason.unwrap_or("bad_request"));
    }
    if let Some(item_id) = item_id {
        event["itemId"] = json!(item_id);
    }
    event
}

pub fn event_guest_ended(reason: &str) -> Value {
    json!({ "type": "guest_ended", "reason": reason })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invite_code_round_trip() {
        let code = generate_invite_code();
        assert_eq!(code.len(), 24);
        let formatted = format_invite_code(&code);
        assert_eq!(formatted.len(), 29);
        let parsed = parse_invite_code(Some(&json!(formatted.to_lowercase())));
        assert_eq!(parsed.as_deref(), Some(code.as_str()));
        assert!(parse_invite_code(Some(&json!("short"))).is_none());
        assert!(parse_invite_code(Some(&json!(""))).is_none());
        assert!(parse_invite_code(Some(&json!("000000000000000000000000"))).is_none());
        assert!(invite_topic(&code).starts_with("shared-air:"));
    }

    #[test]
    fn key_agreement_and_proofs() {
        let a = create_key_pair().unwrap();
        let b = create_key_pair().unwrap();
        let sa = shared_secret(&a.secret, &b.public_key).unwrap();
        let sb = shared_secret(&b.secret, &a.public_key).unwrap();
        assert_eq!(sa, sb);
        let key_a = derive_guest_auth_key(&sa, "sSESSION", "cCLIENT", "nNONCE");
        let key_b = derive_guest_auth_key(&sb, "sSESSION", "cCLIENT", "nNONCE");
        assert_eq!(key_a, key_b);
        let parts = add_proof_parts("cCLIENT", "nNONCE", "rREQUEST", &sample_track());
        let proof = sign_request(&key_a, &parts);
        assert_eq!(proof.len(), 43);
        assert!(verify_request(&key_b, &parts, Some(&json!(proof))));
        assert!(!verify_request(&key_b, &parts, Some(&json!("x".repeat(43)))));
        // all-zero peer key is rejected as degenerate
        let zero = URL_SAFE_NO_PAD.encode([0u8; 32]);
        assert!(shared_secret(&a.secret, &zero).is_none());
    }

    fn sample_track() -> AirTrack {
        AirTrack {
            id: "spotify:track:abc".into(),
            title: "Song \"One\" \u{00e9}".into(),
            artists: vec![AirArtist { id: Some("artist1".into()), name: "Artist".into() }],
            duration_ms: Some(1234),
            cover: Some(AirCover { url: "https://example.com/a.jpg".into(), width: Some(64), height: None, fallback_url: None }),
            explicit: Some(true),
            audio_variant: None,
        }
    }

    #[test]
    fn track_canonical_json_matches_js_shape() {
        let text = serde_json::to_string(&sample_track()).unwrap();
        assert_eq!(
            text,
            r#"{"id":"spotify:track:abc","title":"Song \"One\" é","artists":[{"id":"artist1","name":"Artist"}],"durationMs":1234,"cover":{"url":"https://example.com/a.jpg","width":64,"height":null},"explicit":true}"#
        );
    }

    #[test]
    fn sanitizers() {
        assert_eq!(clean_text(Some(&json!("  a\u{200b}b \n c  ")), 48).as_deref(), Some("a b c"));
        assert_eq!(clean_text(Some(&json!("   ")), 48), None);
        assert_eq!(clean_text(Some(&json!("abcdefgh")), 5).as_deref(), Some("abcde"));
        assert_eq!(clean_url(Some(&json!("http://x.test/a"))), None);
        assert_eq!(clean_url(Some(&json!(" https://x.test/a.png "))).as_deref(), Some("https://x.test/a.png"));
        assert!(clean_track_id(Some(&json!("local:abc"))).is_none());
        assert!(clean_track_id(Some(&json!("Local:abc"))).is_none());
        assert_eq!(clean_track_id(Some(&json!("spotify:track:1"))).as_deref(), Some("spotify:track:1"));
        assert!(is_token(Some(&json!("cabcdefghij")), "c").is_some());
        assert!(is_token(Some(&json!("cabc")), "c").is_none());
        assert!(is_token(Some(&json!("xabcdefghij")), "c").is_none());
    }

    #[test]
    fn snapshot_round_trip() {
        let host_id = new_token("h", 16);
        let session_id = new_token("s", 16);
        let item_id = new_token("i", 12);
        let member_id = new_token("c", 16);
        let snapshot = AirSnapshot {
            host_id: host_id.clone(),
            session_id: session_id.clone(),
            seq: 3,
            playing: true,
            position_ms: 1000,
            current: Some(sample_track()),
            up_next: vec![
                AirUpNextItem { item_id: None, track: sample_track(), added_by: None },
                AirUpNextItem {
                    item_id: Some(item_id.clone()),
                    track: sample_track(),
                    added_by: Some(AirMemberRef { member_id: member_id.clone(), name: "Guest".into() }),
                },
            ],
            host: AirHostInfo { name: "Host".into(), avatar_url: None },
        };
        let value = serde_json::to_value(&snapshot).unwrap();
        let parsed = sanitize_snapshot(&value).unwrap();
        assert_eq!(parsed, snapshot);
        // an item id without an owner is rejected
        let mut bad = value.clone();
        bad["upNext"][0]["itemId"] = json!(item_id);
        assert!(sanitize_snapshot(&bad).is_none());
        let mut bad = value.clone();
        bad["seq"] = json!(1.5);
        assert!(sanitize_snapshot(&bad).is_none());
        let mut bad = value.clone();
        bad["protocol"] = json!(1);
        bad["extra"] = json!("x".repeat(200_000));
        assert!(sanitize_snapshot(&bad).is_none());
    }

    #[test]
    fn ack_and_ended_parse() {
        let ack = json!({
            "protocol": 1,
            "hostId": "hHOSTTOKEN1", "clientId": "cCLIENTTOKEN", "requestId": "rREQUESTTOKEN",
            "action": "add", "ok": true, "itemId": "iITEMTOKEN1", "proof": "x".repeat(43),
        });
        let parsed = parse_ack(&ack).unwrap();
        assert!(parsed.ok);
        assert_eq!(parsed.item_id.as_deref(), Some("iITEMTOKEN1"));
        let mut bad = ack.clone();
        bad["reason"] = json!("nope");
        assert!(parse_ack(&bad).is_none());
        let ended = json!({ "protocol": 1, "hostId": "hHOSTTOKEN1", "sessionId": "sSESSIONTOKEN", "snapshot": null });
        let parsed = parse_ended(&ended).unwrap();
        assert!(parsed.snapshot.is_none());
    }
}
