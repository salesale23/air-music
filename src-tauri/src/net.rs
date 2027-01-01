use crate::util::{arg_str, arg_value, now_ms};
use base64::Engine;
use serde_json::{json, Map, Value};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const COVER_LIMIT: usize = 5 * 1024 * 1024;
const COVER_DOMAINS: [&str; 4] = ["sndcdn.com", "ytimg.com", "ggpht.com", "googleusercontent.com"];
const PROBE_TIMEOUT_MS: u64 = 5000;
const STATUS_TIMEOUT_MS: u64 = 4500;
const STATUS_CACHE_TTL_MS: i64 = 60_000;
const MAX_STATUS_BODY: usize = 4096;

pub fn cover_url_allowed(candidate: &str) -> bool {
    let Ok(url) = url::Url::parse(candidate) else { return false; };
    if url.scheme() != "https" { return false; }
    if url.port().is_some() || !url.username().is_empty() { return false; }
    let Some(host) = url.host_str() else { return false; };
    let host = host.to_ascii_lowercase();
    COVER_DOMAINS.iter().any(|domain| host == *domain || host.ends_with(&format!(".{}", domain)))
}

/// covers:fetch-local - downloads a cover image on the Rust side (no CORS /
/// referrer restrictions) and returns it as a data URL, or null.
pub async fn fetch_cover(client: &reqwest::Client, args: &[Value]) -> Value {
    let source = arg_str(args, 0);
    if !cover_url_allowed(&source) {
        return Value::Null;
    }
    let Ok(response) = client.get(&source).timeout(Duration::from_secs(10)).send().await else {
        return Value::Null;
    };
    if !response.status().is_success() {
        return Value::Null;
    }
    if !cover_url_allowed(response.url().as_str()) {
        return Value::Null;
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if !matches!(mime.as_str(), "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif") {
        return Value::Null;
    }
    let declared = response
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    if declared > COVER_LIMIT as u64 {
        return Value::Null;
    }
    let mut response = response;
    let mut data: Vec<u8> = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                if data.len() + chunk.len() > COVER_LIMIT {
                    return Value::Null;
                }
                data.extend_from_slice(&chunk);
            }
            Ok(None) => break,
            Err(_) => return Value::Null,
        }
    }
    if data.is_empty() || data.len() > COVER_LIMIT {
        return Value::Null;
    }
    json!(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(&data)))
}

// ---------------------------------------------------------------------------
// net:probe
// ---------------------------------------------------------------------------

enum ProbeOutcome {
    Status { status: u16, body: String },
    Error(String),
}

fn classify_text(text: &str) -> &'static str {
    let lower = text.to_ascii_lowercase();
    if lower.contains("timeout") || lower.contains("timed out") || lower.contains("timedout") {
        "timeout"
    } else if lower.contains("dns") || lower.contains("failed to lookup address") || lower.contains("name or service not known") || lower.contains("no such host") || lower.contains("enotfound") || lower.contains("noname") {
        "dns"
    } else if lower.contains("reset") || lower.contains("closed") || lower.contains("aborted") || lower.contains("ssl") || lower.contains("tls") || lower.contains("handshake") || lower.contains("eof") {
        "reset"
    } else {
        "failed"
    }
}

fn classify_reqwest(err: &reqwest::Error) -> String {
    let mut text = String::new();
    let mut cur: Option<&(dyn std::error::Error + 'static)> = Some(err);
    let mut depth = 0;
    while let Some(e) = cur {
        text.push_str(&e.to_string());
        text.push(' ');
        cur = e.source();
        depth += 1;
        if depth > 6 { break; }
    }
    if err.is_timeout() {
        return "timeout".to_string();
    }
    classify_text(&text).to_string()
}

fn probe_client() -> reqwest::Client {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

async fn probe_once(client: &reqwest::Client, url: &str, read_body: bool, timeout_ms: u64) -> ProbeOutcome {
    let request = client
        .get(url)
        .timeout(Duration::from_millis(timeout_ms))
        .header("Cache-Control", "no-store");
    let response = match request.send().await {
        Ok(r) => r,
        Err(err) => return ProbeOutcome::Error(classify_reqwest(&err)),
    };
    let status = response.status().as_u16();
    if !read_body {
        return ProbeOutcome::Status { status, body: String::new() };
    }
    let mut response = response;
    let mut body: Vec<u8> = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                if body.len() >= MAX_STATUS_BODY { break; }
                let take = chunk.len().min(MAX_STATUS_BODY - body.len());
                body.extend_from_slice(&chunk[..take]);
                if body.len() >= MAX_STATUS_BODY { break; }
            }
            Ok(None) => break,
            Err(err) => return ProbeOutcome::Error(classify_reqwest(&err)),
        }
    }
    ProbeOutcome::Status { status, body: String::from_utf8_lossy(&body).to_string() }
}

fn ok_status(outcome: &ProbeOutcome, status: u16) -> bool {
    matches!(outcome, ProbeOutcome::Status { status: s, .. } if *s == status)
}

fn parse_remote_status(raw: &str) -> Option<Value> {
    let parsed: Value = serde_json::from_str(raw).ok()?;
    let data = parsed.as_object()?;
    let status = data.get("status").and_then(Value::as_str)?;
    if !matches!(status, "operational" | "degraded" | "outage") {
        return None;
    }
    let mut feed = Map::new();
    feed.insert("status".into(), json!(status));
    let mut message = Map::new();
    if let Some(raw_message) = data.get("message").and_then(Value::as_object) {
        for (key, value) in raw_message {
            if let Some(text) = value.as_str() {
                let trimmed = text.trim();
                if !trimmed.is_empty() {
                    message.insert(key.clone(), json!(trimmed));
                }
            }
        }
    }
    if !message.is_empty() {
        feed.insert("message".into(), Value::Object(message));
    }
    if let Some(updated) = data.get("updatedAt").and_then(Value::as_str) {
        feed.insert("updatedAt".into(), json!(updated));
    }
    Some(Value::Object(feed))
}

static STATUS_CACHE: Mutex<Option<(Value, i64)>> = Mutex::new(None);

async fn fetch_remote_status(client: &reqwest::Client, urls: &[String], bypass_cache: bool) -> Value {
    if !bypass_cache {
        if let Ok(guard) = STATUS_CACHE.lock() {
            if let Some((feed, at)) = guard.as_ref() {
                if now_ms() - *at < STATUS_CACHE_TTL_MS {
                    return feed.clone();
                }
            }
        }
    }
    let defaults = ["http://localhost:3000/status.json".to_string(), "http://localhost:3000/status.json".to_string()];
    let candidates: &[String] = if urls.is_empty() { &defaults } else { urls };
    for url in candidates {
        let outcome = probe_once(client, url, true, STATUS_TIMEOUT_MS).await;
        let ProbeOutcome::Status { status, body } = outcome else { continue; };
        if !(200..300).contains(&status) { continue; }
        let Some(feed) = parse_remote_status(&body) else { continue; };
        if let Ok(mut guard) = STATUS_CACHE.lock() {
            *guard = Some((feed.clone(), now_ms()));
        }
        return feed;
    }
    Value::Null
}

async fn probe_api_health(client: &reqwest::Client, api_url: &str) -> Value {
    let clean = api_url.trim_end_matches('/');
    match probe_once(client, &format!("{}/health", clean), false, PROBE_TIMEOUT_MS).await {
        ProbeOutcome::Error(kind) => json!({ "ok": false, "failure": kind }),
        ProbeOutcome::Status { status, .. } => {
            let reachable = (200..300).contains(&status);
            json!({ "ok": reachable, "status": status, "failure": if reachable { Value::Null } else { json!("failed") } })
        }
    }
}

fn failure_of(outcome: &ProbeOutcome, expected: u16) -> Value {
    match outcome {
        ProbeOutcome::Error(kind) => json!(kind),
        ProbeOutcome::Status { status, .. } => {
            if *status == expected { Value::Null } else { json!("failed") }
        }
    }
}

pub async fn probe_network(args: &[Value]) -> Value {
    let options = arg_value(args, 0).cloned().unwrap_or(Value::Null);
    let api_url = options.get("apiUrl").and_then(Value::as_str).unwrap_or("").trim().to_string();
    let include_status = options.get("includeStatus").and_then(Value::as_bool).unwrap_or(false);
    let status_urls: Vec<String> = options
        .get("statusUrls")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(Value::as_str).map(str::to_string).collect())
        .unwrap_or_default();

    let client = probe_client();
    let (apple, yandex, google, cloudflare, youtube, api) = tokio::join!(
        probe_once(&client, "https://captive.apple.com/hotspot-detect.html", false, PROBE_TIMEOUT_MS),
        probe_once(&client, "https://ya.ru/generate_204", false, PROBE_TIMEOUT_MS),
        probe_once(&client, "https://www.google.com/generate_204", false, PROBE_TIMEOUT_MS),
        probe_once(&client, "https://cloudflare.com/cdn-cgi/trace", true, PROBE_TIMEOUT_MS),
        probe_once(&client, "https://www.youtube.com/generate_204", false, PROBE_TIMEOUT_MS),
        async {
            if api_url.is_empty() {
                None
            } else {
                Some(probe_api_health(&client, &api_url).await)
            }
        }
    );

    let cloudflare_ok = ok_status(&cloudflare, 200);
    let internet = cloudflare_ok || ok_status(&apple, 200) || ok_status(&yandex, 204) || ok_status(&google, 204);

    let api_failed = api.as_ref().and_then(|a| a.get("ok")).and_then(Value::as_bool) == Some(false);
    let should_check_status = include_status || (api.is_some() && api_failed);
    let remote_status = if should_check_status {
        fetch_remote_status(&client, &status_urls, include_status).await
    } else {
        Value::Null
    };

    let mut country: Option<String> = None;
    if cloudflare_ok {
        if let ProbeOutcome::Status { body, .. } = &cloudflare {
            for line in body.lines() {
                if let Some(loc) = line.trim().strip_prefix("loc=") {
                    if loc.len() == 2 && loc.chars().all(|c| c.is_ascii_uppercase()) {
                        country = Some(loc.to_string());
                    }
                    break;
                }
            }
        }
    }

    json!({
        "internet": internet,
        "cloudflare": cloudflare_ok,
        "api": api,
        "youtube": ok_status(&youtube, 204),
        "youtubeFailure": failure_of(&youtube, 204),
        "country": country,
        "remoteStatus": remote_status,
    })
}

// ---------------------------------------------------------------------------
// net:diagnose
// ---------------------------------------------------------------------------

pub fn valid_host(host: &str) -> bool {
    let len = host.len();
    if !(1..=253).contains(&len) { return false; }
    let bytes = host.as_bytes();
    let alnum = |b: u8| b.is_ascii_alphanumeric();
    if !alnum(bytes[0]) || !alnum(bytes[len - 1]) { return false; }
    bytes.iter().all(|b| b.is_ascii_alphanumeric() || *b == b'.' || *b == b'-')
}

fn truncate(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

async fn dns_check(host: &str) -> Value {
    let started = Instant::now();
    let result = tokio::time::timeout(Duration::from_secs(5), tokio::net::lookup_host((host, 443u16))).await;
    let ms = started.elapsed().as_millis() as i64;
    match result {
        Ok(Ok(addrs)) => {
            let mut seen: Vec<String> = Vec::new();
            for addr in addrs {
                let ip = addr.ip().to_string();
                if !seen.contains(&ip) { seen.push(ip); }
            }
            if seen.is_empty() {
                json!({ "host": host, "ok": false, "ms": ms, "error": "ENOTFOUND" })
            } else {
                json!({ "host": host, "ok": true, "ms": ms, "addresses": seen })
            }
        }
        Ok(Err(err)) => json!({ "host": host, "ok": false, "ms": ms, "error": truncate(&err.to_string(), 120) }),
        Err(_) => json!({ "host": host, "ok": false, "ms": ms, "error": "timed out" }),
    }
}

async fn tcp_check(host: &str) -> Value {
    let started = Instant::now();
    let result = tokio::time::timeout(Duration::from_millis(5000), tokio::net::TcpStream::connect((host, 443u16))).await;
    let ms = started.elapsed().as_millis() as i64;
    match result {
        Ok(Ok(stream)) => {
            drop(stream);
            json!({ "host": host, "port": 443, "ok": true, "ms": ms })
        }
        Ok(Err(err)) => json!({ "host": host, "port": 443, "ok": false, "ms": ms, "error": truncate(&err.to_string(), 120) }),
        Err(_) => json!({ "host": host, "port": 443, "ok": false, "ms": ms, "error": "timed out" }),
    }
}

#[derive(Debug)]
struct NoVerify(Arc<rustls::crypto::CryptoProvider>);

impl rustls::client::danger::ServerCertVerifier for NoVerify {
    fn verify_server_cert(
        &self,
        _end_entity: &rustls::pki_types::CertificateDer<'_>,
        _intermediates: &[rustls::pki_types::CertificateDer<'_>],
        _server_name: &rustls::pki_types::ServerName<'_>,
        _ocsp_response: &[u8],
        _now: rustls::pki_types::UnixTime,
    ) -> Result<rustls::client::danger::ServerCertVerified, rustls::Error> {
        Ok(rustls::client::danger::ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(message, cert, dss, &self.0.signature_verification_algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(message, cert, dss, &self.0.signature_verification_algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

fn app_data_provider() -> Arc<rustls::crypto::CryptoProvider> {
    Arc::new(rustls::crypto::ring::default_provider())
}

async fn tls_handshake(host: &str, verifier: Arc<NoVerify>, verified_roots: bool) -> Result<(String, bool), String> {
    let provider = app_data_provider();
    let builder = rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?;
    let config = if verified_roots {
        let mut roots = rustls::RootCertStore::empty();
        roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        builder.with_root_certificates(roots).with_no_client_auth()
    } else {
        builder
            .dangerous()
            .with_custom_certificate_verifier(verifier)
            .with_no_client_auth()
    };
    let connector = tokio_rustls::TlsConnector::from(Arc::new(config));
    let stream = tokio::time::timeout(Duration::from_millis(5000), tokio::net::TcpStream::connect((host, 443u16)))
        .await
        .map_err(|_| "timed out".to_string())?
        .map_err(|e| truncate(&e.to_string(), 120))?;
    let server_name = rustls::pki_types::ServerName::try_from(host.to_string()).map_err(|e| e.to_string())?;
    let tls = tokio::time::timeout(Duration::from_millis(5000), connector.connect(server_name, stream))
        .await
        .map_err(|_| "timed out".to_string())?
        .map_err(|e| truncate(&e.to_string(), 120))?;
    let protocol = match tls.get_ref().1.protocol_version() {
        Some(rustls::ProtocolVersion::TLSv1_3) => "TLSv1.3",
        Some(rustls::ProtocolVersion::TLSv1_2) => "TLSv1.2",
        Some(rustls::ProtocolVersion::TLSv1_1) => "TLSv1.1",
        Some(rustls::ProtocolVersion::TLSv1_0) => "TLSv1.0",
        _ => "",
    };
    Ok((protocol.to_string(), false))
}

async fn tls_check(host: &str) -> Value {
    let started = Instant::now();
    let verifier = Arc::new(NoVerify(app_data_provider()));
    match tls_handshake(host, verifier, false).await {
        Ok((protocol, _)) => {
            let authorized = tls_handshake(host, Arc::new(NoVerify(app_data_provider())), true).await.is_ok();
            let ms = started.elapsed().as_millis() as i64;
            let mut out = Map::new();
            out.insert("host".into(), json!(host));
            out.insert("ok".into(), json!(true));
            out.insert("ms".into(), json!(ms));
            if !protocol.is_empty() {
                out.insert("protocol".into(), json!(protocol));
            }
            out.insert("authorized".into(), json!(authorized));
            Value::Object(out)
        }
        Err(err) => {
            let ms = started.elapsed().as_millis() as i64;
            json!({ "host": host, "ok": false, "ms": ms, "error": truncate(&err, 120) })
        }
    }
}

fn mask_ip(ip: &str) -> String {
    if ip.contains('.') && ip.chars().all(|c| c.is_ascii_digit() || c == '.') && ip.split('.').count() == 4 {
        let head: Vec<&str> = ip.split('.').take(2).collect();
        return format!("{}.x.x", head.join("."));
    }
    if ip.contains(':') {
        let head: Vec<&str> = ip.split(':').take(2).collect();
        return format!("{}:x:x", head.join(":"));
    }
    "x".to_string()
}

fn cloudflare_summary(body: &str) -> Option<String> {
    let mut ip: Option<String> = None;
    let mut loc: Option<String> = None;
    for line in body.lines() {
        let line = line.trim();
        if let Some(value) = line.strip_prefix("ip=") {
            if ip.is_none() { ip = Some(value.trim().to_string()); }
        } else if let Some(value) = line.strip_prefix("loc=") {
            if loc.is_none() { loc = Some(value.trim().to_string()); }
        }
    }
    match (ip.filter(|v| !v.is_empty()), loc.filter(|v| !v.is_empty())) {
        (Some(ip), Some(loc)) => Some(format!("ip {} · {}", mask_ip(&ip), loc)),
        (Some(ip), None) => Some(format!("ip {}", mask_ip(&ip))),
        (None, Some(loc)) => Some(loc),
        (None, None) => None,
    }
}

async fn fetch_control(name: &str, url: &str, cloudflare: bool) -> Value {
    let started = Instant::now();
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let request = client
        .get(url)
        .timeout(Duration::from_millis(6000))
        .header("User-Agent", "air-connectivity/1.0");
    let response = match request.send().await {
        Ok(r) => r,
        Err(err) => {
            let ms = started.elapsed().as_millis() as i64;
            return json!({ "name": name, "ok": false, "ms": ms, "error": truncate(&err.to_string(), 120) });
        }
    };
    let status = response.status().as_u16();
    let mut body: Vec<u8> = Vec::new();
    if cloudflare {
        let mut response = response;
        loop {
            match response.chunk().await {
                Ok(Some(chunk)) => {
                    if body.len() >= 2048 { break; }
                    let take = chunk.len().min(2048 - body.len());
                    body.extend_from_slice(&chunk[..take]);
                    if body.len() >= 2048 { break; }
                }
                Ok(_) => break,
                Err(_) => break,
            }
        }
    }
    let ms = started.elapsed().as_millis() as i64;
    let mut out = Map::new();
    out.insert("name".into(), json!(name));
    out.insert("ok".into(), json!(status < 400));
    out.insert("ms".into(), json!(ms));
    out.insert("status".into(), json!(status));
    if cloudflare {
        if let Some(detail) = cloudflare_summary(&String::from_utf8_lossy(&body)) {
            out.insert("detail".into(), json!(detail));
        }
    }
    Value::Object(out)
}

fn parse_trace_output(stdout: &str) -> Vec<String> {
    let mut hops: Vec<String> = Vec::new();
    for raw_line in stdout.lines() {
        let line: String = raw_line.trim().chars().take(160).collect();
        if line.is_empty() { continue; }
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("traceroute to") || lower.starts_with("tracepath") || lower.starts_with("tracing route") || lower.starts_with("over a maximum") {
            continue;
        }
        hops.push(line);
        if hops.len() >= 14 { break; }
    }
    hops
}

async fn trace_to_host(host: &str) -> Value {
    let started = Instant::now();
    let is_win = cfg!(windows);
    let mut command = if is_win {
        let mut c = tokio::process::Command::new("tracert");
        c.args(["-d", "-w", "1000", "-h", "12", host]);
        c
    } else {
        let mut c = tokio::process::Command::new("traceroute");
        c.args(["-n", "-w", "1", "-q", "1", "-m", "12", host]);
        c
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    let result = tokio::time::timeout(Duration::from_secs(30), command.output()).await;
    let ms = started.elapsed().as_millis() as i64;
    match result {
        Ok(Ok(output)) => {
            let stdout = String::from_utf8_lossy(&output.stdout).to_string();
            let hops = parse_trace_output(&stdout);
            let mut out = Map::new();
            out.insert("host".into(), json!(host));
            out.insert("ok".into(), json!(!hops.is_empty()));
            out.insert("hops".into(), json!(hops));
            out.insert("ms".into(), json!(ms));
            if !output.status.success() {
                let code = output.status.code().unwrap_or(-1);
                out.insert("error".into(), json!(format!("exit code {}", code)));
            }
            Value::Object(out)
        }
        Ok(Err(err)) => {
            let message = if err.kind() == std::io::ErrorKind::NotFound {
                "traceroute not installed".to_string()
            } else {
                truncate(&err.to_string(), 120)
            };
            json!({ "host": host, "ok": false, "hops": [], "ms": ms, "error": message })
        }
        Err(_) => json!({ "host": host, "ok": false, "hops": [], "ms": ms, "error": "timed out" }),
    }
}

fn platform_label() -> String {
    let os = if cfg!(windows) { "win32" } else if cfg!(target_os = "macos") { "darwin" } else { "linux" };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        "x86" => "ia32",
        other => other,
    };
    format!("{} {}", os, arch)
}

pub async fn diagnose_network(args: &[Value]) -> Value {
    let hosts: Vec<String> = args
        .first()
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .filter(|h| valid_host(h))
                .take(5)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();

    let (dns_results, tcp_results, tls_results, google, cloudflare) = tokio::join!(
        async {
            let mut out = Vec::new();
            for host in &hosts { out.push(dns_check(host).await); }
            out
        },
        async {
            let futs: Vec<_> = hosts.iter().map(|h| tcp_check(h)).collect();
            futures_util::future::join_all(futs).await
        },
        async {
            let futs: Vec<_> = hosts.iter().map(|h| tls_check(h)).collect();
            futures_util::future::join_all(futs).await
        },
        fetch_control("google", "https://www.google.com/generate_204", false),
        fetch_control("cloudflare", "https://cloudflare.com/cdn-cgi/trace", true),
    );

    let trace = match hosts.first() {
        Some(host) => trace_to_host(host).await,
        None => Value::Null,
    };

    json!({
        "dns": dns_results,
        "tcp": tcp_results,
        "tls": tls_results,
        "controls": [google, cloudflare],
        "trace": trace,
        "platform": platform_label(),
    })
}
