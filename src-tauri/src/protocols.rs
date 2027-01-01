//! The air-local:// and air-local-dict:// URI schemes: ranged streaming of the
//! local-track and saved-track libraries plus the embedded kuromoji dictionary,
//! so the renderer never touches those files directly (port of
//! air/electron/local-tracks/protocol.ts).
//!
//! Windows note: WebView2 only intercepts "http://<scheme>.*" requests, which wry
//! reverts to "<scheme>://localhost/..." before calling us. The renderer therefore
//! asks for http://air-local.localhost/audio/<id> on Windows (see the URL rewrite
//! in src/tauri/bridge.ts) and for air-local://audio/<id> elsewhere; both shapes
//! are understood below.

use crate::{local_tracks, saved_tracks, AppState};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use tauri::http::{Request, Response};
use tauri::{AppHandle, Manager};

const DICT_FILES: [(&str, &[u8]); 12] = [
    ("base.dat.gz", include_bytes!("../../public/kuromoji/dict/base.dat.gz")),
    ("check.dat.gz", include_bytes!("../../public/kuromoji/dict/check.dat.gz")),
    ("tid.dat.gz", include_bytes!("../../public/kuromoji/dict/tid.dat.gz")),
    ("tid_pos.dat.gz", include_bytes!("../../public/kuromoji/dict/tid_pos.dat.gz")),
    ("tid_map.dat.gz", include_bytes!("../../public/kuromoji/dict/tid_map.dat.gz")),
    ("cc.dat.gz", include_bytes!("../../public/kuromoji/dict/cc.dat.gz")),
    ("unk.dat.gz", include_bytes!("../../public/kuromoji/dict/unk.dat.gz")),
    ("unk_pos.dat.gz", include_bytes!("../../public/kuromoji/dict/unk_pos.dat.gz")),
    ("unk_map.dat.gz", include_bytes!("../../public/kuromoji/dict/unk_map.dat.gz")),
    ("unk_char.dat.gz", include_bytes!("../../public/kuromoji/dict/unk_char.dat.gz")),
    ("unk_compat.dat.gz", include_bytes!("../../public/kuromoji/dict/unk_compat.dat.gz")),
    ("unk_invoke.dat.gz", include_bytes!("../../public/kuromoji/dict/unk_invoke.dat.gz")),
];

fn base_headers() -> Vec<(String, String)> {
    vec![
        ("access-control-allow-origin".into(), "*".into()),
        ("accept-ranges".into(), "bytes".into()),
        ("cache-control".into(), "no-cache".into()),
    ]
}

fn respond(status: u16, mut headers: Vec<(String, String)>, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut builder = Response::builder().status(status);
    for (name, value) in headers.drain(..) {
        builder = builder.header(name.as_str(), value.as_str());
    }
    builder.body(body).unwrap_or_else(|_| Response::new(Vec::new()))
}

fn preflight() -> Response<Vec<u8>> {
    let mut headers = base_headers();
    headers.push(("access-control-allow-headers".into(), "Range".into()));
    headers.push(("access-control-allow-methods".into(), "GET, HEAD, OPTIONS".into()));
    headers.push(("access-control-expose-headers".into(), "Content-Range, Content-Length, Accept-Ranges".into()));
    headers.push(("content-length".into(), "0".into()));
    respond(204, headers, Vec::new())
}

fn not_found() -> Response<Vec<u8>> {
    respond(404, base_headers(), Vec::new())
}

/// Same rules as parseRange in the Electron protocol: None means "serve the whole file".
fn parse_range(header: Option<&str>, size: u64) -> Option<(u64, u64)> {
    let header = header?.trim();
    let rest = header.strip_prefix("bytes=")?;
    let (first, last) = rest.split_once('-')?;
    let first = first.trim();
    let last = last.trim();
    if first.is_empty() && last.is_empty() {
        return None;
    }
    if size == 0 {
        return None;
    }
    let start: u64 = if !first.is_empty() {
        first.parse().ok()?
    } else {
        size.saturating_sub(last.parse().ok()?)
    };
    let end: u64 = if !first.is_empty() && !last.is_empty() {
        last.parse::<u64>().ok()?.min(size - 1)
    } else {
        size - 1
    };
    if start > end || start >= size {
        return None;
    }
    Some((start, end))
}

fn file_response(file_path: &Path, mime: &str, range_header: Option<&str>) -> std::io::Result<Response<Vec<u8>>> {
    let mut file = File::open(file_path)?;
    let size = file.metadata()?.len();
    let mut headers = base_headers();
    headers.push(("content-type".into(), mime.to_string()));
    if let Some((start, end)) = parse_range(range_header, size) {
        let length = end - start + 1;
        file.seek(SeekFrom::Start(start))?;
        let mut body = vec![0u8; length as usize];
        file.read_exact(&mut body)?;
        headers.push(("content-length".into(), length.to_string()));
        headers.push(("content-range".into(), format!("bytes {}-{}/{}", start, end, size)));
        return Ok(respond(206, headers, body));
    }
    let mut body = Vec::with_capacity(size as usize);
    file.read_to_end(&mut body)?;
    headers.push(("content-length".into(), body.len().to_string()));
    Ok(respond(200, headers, body))
}

fn bytes_response(bytes: &[u8], mime: &str, range_header: Option<&str>) -> Response<Vec<u8>> {
    let size = bytes.len() as u64;
    let mut headers = base_headers();
    headers.push(("content-type".into(), mime.to_string()));
    if let Some((start, end)) = parse_range(range_header, size) {
        let slice = &bytes[start as usize..=end as usize];
        headers.push(("content-length".into(), slice.len().to_string()));
        headers.push(("content-range".into(), format!("bytes {}-{}/{}", start, end, size)));
        return respond(206, headers, slice.to_vec());
    }
    headers.push(("content-length".into(), bytes.len().to_string()));
    respond(200, headers, bytes.to_vec())
}

fn image_mime_for(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

/// Splits a request URI into (host, path) for both the raw scheme form
/// (air-local://audio/<id>) and the Windows workaround form (air-local://localhost/audio/<id>).
fn split_uri(raw: &str) -> Option<(String, String)> {
    let url = url::Url::parse(raw).ok()?;
    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    let path = url.path().trim_start_matches('/').to_string();
    Some((host, path))
}

fn locate(root: &Path, kind: &str, id: &str) -> Option<(PathBuf, Option<String>)> {
    match kind {
        "audio" | "cover" => local_tracks::locate(root, kind, id).map(|(path, record)| {
            let mime = if kind == "audio" {
                record.get("mimeType").and_then(|v| v.as_str()).map(|s| s.to_string())
            } else {
                None
            };
            (path, mime)
        }),
        "saved-audio" => saved_tracks::locate(root, "audio", id),
        "saved-cover" => saved_tracks::locate(root, "cover", id),
        _ => None,
    }
}

pub async fn handle_air_local(app: &AppHandle, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let method = request.method().as_str().to_ascii_uppercase();
    if method == "OPTIONS" {
        return preflight();
    }
    let Some((host, path)) = split_uri(&request.uri().to_string()) else {
        return not_found();
    };
    let (kind, id) = if host == "localhost" {
        match path.split_once('/') {
            Some((kind, rest)) => (kind.to_string(), rest.to_string()),
            None => (String::new(), String::new()),
        }
    } else {
        (host, path)
    };
    let state = app.state::<AppState>();
    let Some((file, mime)) = locate(&state.storage_root, &kind, &id) else {
        return not_found();
    };
    let mime = mime.unwrap_or_else(|| image_mime_for(&file).to_string());
    let range = request.headers().get("range").and_then(|value| value.to_str().ok());
    if method == "HEAD" {
        let size = std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
        let mut headers = base_headers();
        headers.push(("content-type".into(), mime));
        headers.push(("content-length".into(), size.to_string()));
        return respond(200, headers, Vec::new());
    }
    match file_response(&file, &mime, range) {
        Ok(response) => response,
        Err(_) => not_found(),
    }
}

pub async fn handle_air_dict(_app: &AppHandle, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let method = request.method().as_str().to_ascii_uppercase();
    if method == "OPTIONS" {
        return preflight();
    }
    let Some((host, path)) = split_uri(&request.uri().to_string()) else {
        return not_found();
    };
    let relative = if host == "localhost" {
        path
    } else {
        format!("{}/{}", host, path)
    };
    let relative = relative.trim_start_matches('/');
    let name = relative.strip_prefix("dict/").unwrap_or(relative);
    let Some((_, bytes)) = DICT_FILES.iter().find(|(file, _)| *file == name) else {
        return not_found();
    };
    let range = request.headers().get("range").and_then(|value| value.to_str().ok());
    bytes_response(bytes, "application/octet-stream", range)
}
