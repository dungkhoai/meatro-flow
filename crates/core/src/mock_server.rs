//! Server mock API chạy trong lúc chụp.
//!
//! Nhận request ở `/_mflow/<bộ1+bộ2+...>/<đường dẫn API>`, bộ sau đè bộ trước. Mỗi flow một khóa riêng nên nhiều flow
//! chạy song song với dữ liệu khác nhau vẫn không lẫn. Khóa kèm `!<mã flow>` để biết flow nào gọi API nào;
//! khóa `rec~<bộ>`: chuyển tiếp tới API thật và lưu response vào bộ đó.
use crate::devices;
use crate::mock::{Fixture, MOCK_PREFIX, find_fixture, fixture_file, load_set, set_dir};
use crate::project::Project;
use crate::util::*;
use crate::{Result, anyhow, bail};
use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri};
use axum::response::Response;
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde_json::{Map, Value, json};
use std::sync::{Arc, Mutex};

pub type Log = Arc<dyn Fn(&str) + Send + Sync>;

#[derive(Default)]
pub struct Traffic {
    /// API app gọi mà chưa có mock: { key, tag, method, path, query, suggest }.
    pub misses: Vec<Value>,
    pub recorded: Vec<Value>,
    /// (mã flow, method, path, file mock, lúc gọi) của request có mã flow.
    pub calls: Vec<(String, String, String, Option<String>, f64)>,
    pub hits: u64,
}
struct Ctx { p: Project, target: Option<String>, passthrough: bool, log: Log, traffic: Arc<Mutex<Traffic>> }

pub struct MockServer {
    pub port: u16,
    traffic: Arc<Mutex<Traffic>>,
    stop: Option<tokio::sync::oneshot::Sender<()>>,
    thread: Option<std::thread::JoinHandle<()>>,
}
impl MockServer {
    /// Cổng bận (server mock khác đang chạy) thì lấy cổng trống.
    pub fn start(p: &Project, port: u16, target: Option<String>, passthrough: bool, log: Log) -> Result<Self> {
        let l = std::net::TcpListener::bind(("127.0.0.1", port)).or_else(|_| std::net::TcpListener::bind(("127.0.0.1", 0)))?;
        l.set_nonblocking(true)?;
        let port = l.local_addr()?.port();
        let traffic = Arc::new(Mutex::new(Traffic::default()));
        let ctx = Arc::new(Ctx { p: p.clone(), target, passthrough, log, traffic: traffic.clone() });
        let (stop, stopped) = tokio::sync::oneshot::channel();
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build()?;
        let thread = std::thread::spawn(move || {
            rt.block_on(async move {
                let Ok(l) = tokio::net::TcpListener::from_std(l) else { return };
                let app = axum::Router::new().fallback(move |m: Method, u: Uri, h: HeaderMap, b: Body| handle(ctx.clone(), m, u, h, b));
                tokio::select! { _ = axum::serve(l, app) => {}, _ = stopped => {} }
            });
            rt.shutdown_background();
        });
        Ok(Self { port, traffic, stop: Some(stop), thread: Some(thread) })
    }
    pub fn traffic(&self) -> std::sync::MutexGuard<'_, Traffic> { self.traffic.lock().unwrap() }
    pub fn url(&self, host: &str, key: &str) -> String { format!("http://{host}:{}{MOCK_PREFIX}{}", self.port, crate::graph::encode(key).replace("%2B", "+")) }
}
impl Drop for MockServer {
    fn drop(&mut self) {
        if let Some(s) = self.stop.take() { let _ = s.send(()); }
        if let Some(t) = self.thread.take() { let _ = t.join(); }
    }
}

const CORS: [(&str, &str); 4] = [("access-control-allow-origin", "*"), ("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS"), ("access-control-allow-headers", "*"), ("access-control-expose-headers", "*")];
fn reply(status: u16, headers: &[(String, String)], body: Vec<u8>) -> Response {
    let mut r = Response::new(Body::from(body));
    *r.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::OK);
    for (k, v) in CORS.iter().map(|(k, v)| (k.to_string(), v.to_string())).chain(headers.iter().cloned()) {
        if let (Ok(k), Ok(v)) = (HeaderName::try_from(k), HeaderValue::try_from(v)) { r.headers_mut().insert(k, v); }
    }
    r
}
fn ctype(t: &str) -> Vec<(String, String)> { vec![("content-type".into(), t.into())] }
fn error(status: u16, msg: String) -> Response { reply(status, &ctype("application/json; charset=utf-8"), json!({ "error": msg }).to_string().into_bytes()) }

fn body_of(raw: &Value) -> (Vec<u8>, Option<&'static str>) {
    if let Some(b) = raw.str("base64") { return (B64.decode(b).unwrap_or_default(), Some("application/octet-stream")); }
    if let Some(t) = raw.get("text") { return (text_of(t).into_bytes(), Some("text/plain; charset=utf-8")); }
    match raw.get("body") { Some(b) => (b.to_string().into_bytes(), Some("application/json; charset=utf-8")), None => (vec![], None) }
}
/// Response thật → bản ghi mock (JSON giữ nguyên cấu trúc để dễ sửa tay).
fn to_fixture(method: &str, path: &str, query: &Map<String, Value>, status: u16, kind: &str, body: &[u8]) -> Value {
    let mut f = json!({ "method": method, "path": path });
    if !query.is_empty() { f["query"] = json!(query); }
    f["status"] = json!(status);
    let as_text = || json!(String::from_utf8_lossy(body));
    if kind.contains("json") {
        match serde_json::from_slice::<Value>(if body.is_empty() { b"null" } else { body }) { Ok(v) => f["body"] = v, Err(_) => f["text"] = as_text() }
    } else if kind.starts_with("text/") || kind.contains("xml") || kind.contains("javascript") { f["text"] = as_text(); } else if !body.is_empty() { f["base64"] = json!(B64.encode(body)); }
    if !kind.is_empty() && !kind.contains("json") { f["headers"] = json!({ "content-type": kind }); }
    f
}

/// Gọi API thật: (status, content-type, body).
async fn forward(target: String, method: Method, path: String, headers: HeaderMap, body: Bytes) -> Result<(u16, String, Vec<u8>)> {
    tokio::task::spawn_blocking(move || {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).max_redirects(0).timeout_global(Some(std::time::Duration::from_secs(60))).allow_non_standard_methods(true).build().into();
        let mut b = ureq::http::Request::builder().method(method.as_str()).uri(format!("{}{path}", target.trim_end_matches('/')));
        for (k, v) in &headers { if !["host", "origin", "referer", "accept-encoding", "content-length", "connection", "transfer-encoding"].contains(&k.as_str()) { b = b.header(k.as_str(), v.as_bytes()); } }
        let mut r = if body.is_empty() { agent.run(b.body(())?)? } else { agent.run(b.body(body.to_vec())?)? };
        let kind = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        Ok((r.status().as_u16(), kind, r.body_mut().with_config().limit(200 << 20).read_to_vec()?))
    }).await?
}

async fn handle(c: Arc<Ctx>, method: Method, uri: Uri, headers: HeaderMap, body: Body) -> Response {
    if method == Method::OPTIONS { return reply(204, &[], vec![]); }
    let Some(rest) = uri.path().strip_prefix(MOCK_PREFIX) else { return reply(404, &[], b"mflow mock".to_vec()) };
    let (key, path) = rest.find('/').map_or((rest, "/"), |k| rest.split_at(k));
    let key = url::form_urlencoded::parse(format!("k={}", key.replace('+', "%2B")).as_bytes()).next().map(|x| x.1.into_owned()).unwrap_or_default();
    let (key, tag) = key.split_once('!').map_or((key.as_str(), None), |(k, t)| (k, Some(t.to_string())));
    let (m, at) = (method.as_str().to_uppercase(), now_ms());
    let r = answer(&c, method, &m, key, tag, path, uri.query(), headers, body, at).await;
    r.unwrap_or_else(|e| { (c.log)(&format!("✗ mock {m} {path}: {e}")); error(502, e.to_string()) })
}

#[allow(clippy::too_many_arguments)]
async fn answer(c: &Ctx, method: Method, m: &str, key: &str, tag: Option<String>, path: &str, search: Option<&str>, headers: HeaderMap, body: Body, at: f64) -> Result<Response> {
    let body = axum::body::to_bytes(body, 64 << 20).await?;
    let query: Map<String, Value> = url::form_urlencoded::parse(search.unwrap_or("").as_bytes()).map(|(k, v)| (k.into_owned(), json!(v))).collect();
    let full = format!("{path}{}", search.map(|s| format!("?{s}")).unwrap_or_default());
    if let Some(set) = key.strip_prefix("rec~") {
        let Some(target) = c.target.clone() else { bail!("{}", tr!("Recording mocks needs app.mock.target (the real API address) or --target.", "Ghi mock cần app.mock.target (địa chỉ API thật) hoặc --target.")) };
        if set.is_empty() || set.contains(['/', '\\']) || set.contains("..") { bail!("{}", trf!("Invalid mock set name: {set}", "Tên bộ mock không hợp lệ: {set}")); }
        let (status, kind, data) = forward(target, method, full.clone(), headers, body).await?;
        let file = set_dir(&c.p, set).join(fixture_file(m, path, &query));
        write_json(&file, &to_fixture(m, path, &query, status, &kind, &data))?;
        let rel = show_path(&c.p.root, &file);
        (c.log)(&trf!("● recorded {m} {full} → {rel}", "● ghi {m} {full} → {rel}"));
        c.traffic.lock().unwrap().recorded.push(json!({ "set": set, "method": m, "path": path, "file": rel }));
        return Ok(reply(status, &ctype(if kind.is_empty() { "application/octet-stream" } else { &kind }), data));
    }
    // Đọc lại mỗi lần: sửa file là có tác dụng ngay.
    let sets: Vec<&str> = if key == "_" { vec![] } else { key.split('+').collect() };
    let mut list: Vec<Fixture> = vec![];
    for s in &sets { list.extend(load_set(&c.p, s)?); }
    let hit = find_fixture(&list, m, path, &query);
    {
        let mut t = c.traffic.lock().unwrap();
        if let Some(tag) = &tag { t.calls.push((tag.clone(), m.into(), path.into(), hit.map(|f| f.file.clone()), at)); }
        if hit.is_some() { t.hits += 1; }
    }
    if let Some(f) = hit {
        if let Some(d) = f.raw.f64("delay") { tokio::time::sleep(std::time::Duration::from_millis(d.max(0.0) as u64)).await; }
        let (data, kind) = body_of(&f.raw);
        let mut h = kind.map(ctype).unwrap_or_default();
        h.extend(f.raw["headers"].as_object().into_iter().flatten().map(|(k, v)| (k.to_lowercase(), text_of(v))));
        return Ok(reply(f.status(), &h, data));
    }
    if c.passthrough && let Some(target) = c.target.clone() {
        let (status, kind, data) = forward(target, method, full, headers, body).await?;
        return Ok(reply(status, &ctype(if kind.is_empty() { "application/octet-stream" } else { &kind }), data));
    }
    let suggest = c.p.at(&format!("mocks/{}/{}", sets.last().copied().or(c.p.app.mock.as_ref().map(|m| m.base.as_str())).unwrap_or("base"), fixture_file(m, path, &query)));
    let mut t = c.traffic.lock().unwrap();
    if !t.misses.iter().any(|x| x.str("key") == Some(key) && x.str("method") == Some(m) && x.str("path") == Some(path)) {
        t.misses.push(json!({ "key": key, "tag": tag, "method": m, "path": path, "query": query, "suggest": suggest }));
        (c.log)(&trf!("⚠ No mock for {m} {path} (set {}) → add {suggest}", "⚠ Thiếu mock {m} {path} (bộ {}) → thêm {suggest}", if sets.is_empty() { tr!("none", "không có").into() } else { sets.join("+") }));
    }
    Ok(error(404, trf!("mflow mock: no {m} {path} in {}", "mflow mock: không có {m} {path} trong {}", if sets.is_empty() { tr!("(no sets)", "(không bộ nào)").into() } else { sets.join("+") })))
}

/// Địa chỉ app dùng để gọi server mock. Android: `adb reverse` rồi gọi localhost, không được thì máy ảo dùng 10.0.2.2.
pub struct MockHost { pub host: String, reversed: Vec<Option<String>>, port: u16 }
impl MockHost {
    pub fn new(p: &Project, port: u16, list: &[Option<String>]) -> Self {
        let fixed = |h: &str| Self { host: h.into(), reversed: vec![], port };
        if let Some(h) = p.app.mock.as_ref().and_then(|m| m.host.as_deref()) { return fixed(h); }
        if p.app.platform != "android" { return fixed("localhost"); }
        let done: Vec<_> = list.iter().filter(|d| devices::reverse(d.as_deref(), port, true)).cloned().collect();
        Self { host: if done.len() == list.len() { "localhost" } else { "10.0.2.2" }.into(), reversed: done, port }
    }
}
impl Drop for MockHost {
    fn drop(&mut self) { for d in &self.reversed { devices::reverse(d.as_deref(), self.port, false); } }
}

/// Server mock của một lượt chụp hoặc một lần mở màn. Bỏ đi là tắt.
pub struct Mock { pub server: MockServer, host: MockHost }
impl Mock {
    pub fn start(p: &Project, target: Option<String>, list: &[Option<String>], log: Log) -> Result<Self> {
        let m = p.app.mock.as_ref().ok_or_else(|| anyhow!("{}", tr!("app.mock is not enabled for this project.", "Project chưa bật app.mock.")))?;
        let server = MockServer::start(p, m.port, target.or(m.target.clone()), m.passthrough, log)?;
        let host = MockHost::new(p, server.port, list);
        Ok(Self { server, host })
    }
    pub fn base(&self) -> String { format!("http://{}:{}", self.host.host, self.server.port) }
}
