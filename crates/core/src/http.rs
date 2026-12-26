//! Server HTTP trên máy này: viewer web của mọi project, API và cổng MCP.
//!
//! - `/`: trang chọn project; `/p/<id>/`: viewer của một project (URL trong viewer đều tương đối với đây)
//! - `/p/<id>/api/...`, `/p/<id>/shots/...`, `/p/<id>/runs/...`
//! - `/mcp`: cổng MCP cho agent (chỉ từ chính máy này)
//! - `/api/info`, `/api/help`, `/api/projects`, và phần của trang đầu ở `web`
use crate::hub::Hub;
use crate::jobs::Request as JobRequest;
use crate::kit::{VERSION, VIEWER, cli_file};
use crate::proc::Signal;
use crate::project::{NewNote, add_note, delete_note, edit, load_project, update_note};
use crate::registry::{data_dir, get_project, list_projects, remove_project};
use crate::service::Service;
use crate::util::*;
use crate::versions::{diff_versions, read_run};
use crate::{Result, bail, devices, graph, mcp, qc, storage, web};
use axum::body::{Body, Bytes};
use axum::extract::{ConnectInfo, Request};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::response::Response;
use futures_util::StreamExt;
use serde_json::{Map, Value, json};
use std::collections::HashMap;
use std::io::{Read, Seek};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock};

static COMMANDS: LazyLock<[Value; 2]> = LazyLock::new(|| [include_str!("commands.json"), include_str!("commands.vi.json")].map(|t| serde_json::from_str(t).unwrap()));
/// Danh sách lệnh, tool và câu lệnh mẫu cho trang Hướng dẫn. `local`: người xem ngồi ở chính máy này.
/// `vi`: bản web còn nguyên tiếng Việt nên luôn lấy bản tiếng Việt.
pub fn help(local: bool, vi: bool) -> Value {
    let c = &COMMANDS[vi as usize];
    let f = cli_file();
    // AppImage (và app macOS chưa kéo vào Applications) chạy từ thư mục tạm, đổi sau mỗi lần mở.
    let cli = local.then(|| json!({ "file": f, "temporary": f.contains("/.mount_") || f.contains("/AppTranslocation/") }));
    let mut v = json!({ "cli": cli, "commands": c["commands"], "common": c["common"] });
    for (k, x) in mcp::describe().as_object().unwrap() { v[k] = x.clone(); }
    v
}

pub struct Server { pub port: u16, stop: Option<tokio::sync::oneshot::Sender<()>>, thread: Option<std::thread::JoinHandle<()>> }
impl Server {
    /// Chạy ở luồng riêng. Cổng bận thì trả lỗi AddrInUse.
    pub fn start(svc: Arc<Service>, host: &str, port: u16) -> std::io::Result<Self> {
        let l = std::net::TcpListener::bind((host, port))?;
        // Mở cho máy khác trong mạng (--host): nhận thêm tên của máy này.
        let mut names = vec![host.to_lowercase()];
        if !l.local_addr()?.ip().is_loopback() && let Some(n) = output("hostname", &[]).map(|n| n.trim().to_lowercase()).filter(|n| !n.is_empty()) { names.extend([format!("{n}.local"), format!("{n}.lan"), n]); }
        let names: Arc<[String]> = names.into();
        Self::listen(l, move |a, r| handle(svc.clone(), names.clone(), a, r))
    }
    /// Nhận yêu cầu ở `l`, trả lời bằng `f`. Bỏ `Server` là ngắt luôn mọi kết nối.
    pub(crate) fn listen<F: Future<Output = Response> + Send + 'static>(l: std::net::TcpListener, f: impl Fn(SocketAddr, Request) -> F + Clone + Send + Sync + 'static) -> std::io::Result<Self> {
        l.set_nonblocking(true)?;
        let port = l.local_addr()?.port();
        let (stop, stopped) = tokio::sync::oneshot::channel();
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build()?;
        let thread = std::thread::spawn(move || {
            rt.block_on(async move {
                let Ok(l) = tokio::net::TcpListener::from_std(l) else { return };
                let app = axum::Router::new().fallback(move |ConnectInfo(a): ConnectInfo<SocketAddr>, r: Request| f(a, r));
                tokio::select! { _ = axum::serve(l, app.into_make_service_with_connect_info::<SocketAddr>()) => {}, _ = stopped => {} }
            });
            rt.shutdown_background();
        });
        Ok(Self { port, stop: Some(stop), thread: Some(thread) })
    }
    /// Chờ tới khi server dừng.
    pub fn join(mut self) { if let Some(t) = self.thread.take() { let _ = t.join(); } }
}
impl Drop for Server {
    fn drop(&mut self) {
        if let Some(t) = self.thread.take() { if let Some(s) = self.stop.take() { let _ = s.send(()); } let _ = t.join(); }
    }
}

/// Nhờ server đang chạy ở `url` thêm project vào danh sách. false: cổng đó không phải Meatro Flow.
pub fn post_project(url: &str, root: Option<&Path>) -> bool {
    let info = ureq::get(format!("{url}/api/info")).call().ok().and_then(|mut r| r.body_mut().read_to_string().ok()).and_then(|t| serde_json::from_str::<Value>(&t).ok());
    if info.is_none_or(|i| i.str("app") != Some("meatro-flow")) { return false; }
    root.is_none_or(|r| ureq::post(format!("{url}/api/projects")).header("content-type", "application/json").send(json!({ "root": r.to_string_lossy() }).to_string()).is_ok())
}

const JSON: &str = "application/json; charset=utf-8";
fn send(status: u16, body: impl Into<Body>, kind: &str) -> Response {
    let mut r = Response::new(body.into());
    *r.status_mut() = StatusCode::from_u16(status).unwrap();
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_str(kind).unwrap());
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}
pub(crate) fn reply(status: u16, v: &Value) -> Response { send(status, v.to_string(), JSON) }
pub(crate) fn error(status: u16, msg: impl std::fmt::Display) -> Response { reply(status, &json!({ "error": msg.to_string() })) }
pub(crate) fn not_found() -> Response { error(404, "not found") }
fn mime(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8", "js" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8", "png" => "image/png", "webp" => "image/webp", "svg" => "image/svg+xml", "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}
pub(crate) fn file(f: Option<PathBuf>) -> Response {
    match f.filter(|f| f.is_file()).and_then(|f| Some((std::fs::read(&f).ok()?, mime(&f.to_string_lossy())))) { Some((d, m)) => send(200, d, m), None => not_found() }
}
pub(crate) fn viewer(path: &str) -> Response {
    match VIEWER.get_file(path) { Some(f) => send(200, Bytes::from_static(f.contents()), mime(path)), None if path == "index.html" => send(500, tr!("The viewer has not been built. Run: npm run build:viewer", "Viewer chưa được build. Chạy: npm run build:viewer"), "text/plain; charset=utf-8"), None => not_found() }
}
/// Ảnh/video bằng chứng: trả theo khoảng byte (Range) để video tua được, không nạp cả file vào bộ nhớ.
pub(crate) fn media(h: &HeaderMap, f: Option<PathBuf>) -> Response {
    let Some((f, (_, kind))) = f.filter(|f| f.is_file()).and_then(|f| { let m = qc::media_of(&f.to_string_lossy())?; Some((f, m)) }) else { return not_found() };
    let Ok(mut r) = std::fs::File::open(&f) else { return not_found() };
    let size = r.metadata().map_or(0, |m| m.len());
    let (mut start, mut end, mut part) = (0, size.saturating_sub(1), false);
    if let Some((a, b)) = h.get(header::RANGE).and_then(|v| v.to_str().ok()?.strip_prefix("bytes=")?.split_once('-')) && !(a.is_empty() && b.is_empty()) && [a, b].iter().all(|x| x.bytes().all(|c| c.is_ascii_digit())) {
        part = true;
        match a.parse::<u64>() { Ok(a) => { start = a; if let Ok(b) = b.parse::<u64>() { end = end.min(b); } } Err(_) => start = size.saturating_sub(b.parse().unwrap_or(0)) }
        if start > end || size == 0 {
            let mut x = send(416, Body::empty(), kind);
            x.headers_mut().insert(header::CONTENT_RANGE, HeaderValue::from_str(&format!("bytes */{size}")).unwrap());
            return x;
        }
    }
    let _ = r.seek(std::io::SeekFrom::Start(start));
    let len = if size == 0 { 0 } else { end - start + 1 };
    let body = Body::from_stream(futures_util::stream::unfold((r, len), |(mut r, left)| async move {
        if left == 0 { return None; }
        let mut buf = vec![0; left.min(256 << 10) as usize];
        match r.read(&mut buf) { Ok(0) | Err(_) => None, Ok(n) => { buf.truncate(n); Some((Ok::<_, std::io::Error>(buf), (r, left - n as u64))) } }
    }));
    let mut x = send(if part { 206 } else { 200 }, body, kind);
    let hs = x.headers_mut();
    if part { hs.insert(header::CONTENT_RANGE, HeaderValue::from_str(&format!("bytes {start}-{end}/{size}")).unwrap()); }
    hs.insert(header::CONTENT_LENGTH, len.into());
    hs.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    hs.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=86400"));
    hs.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    x
}
/// Chỉ cho phép đọc file nằm trong `base`, chặn ../
fn inside(base: PathBuf, rel: &str) -> Option<PathBuf> {
    let f = normalize(&base.join(decode(rel)?));
    (f.starts_with(&base) && f != base).then_some(f)
}
fn decode(s: &str) -> Option<String> {
    let (b, mut out, mut i) = (s.as_bytes(), vec![], 0);
    while i < b.len() {
        if b[i] == b'%' { out.push(u8::from_str_radix(s.get(i + 1..i + 3)?, 16).ok()?); i += 3; } else { out.push(b[i]); i += 1; }
    }
    String::from_utf8(out).ok()
}

const LOCAL: [&str; 3] = ["localhost", "127.0.0.1", "[::1]"];
fn host_name(h: &str) -> String { url::Url::parse(&format!("http://{h}")).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default() }
pub(crate) struct Who { loopback: bool, pub(crate) local: bool, origin_ok: bool, agent: &'static str }
impl Who {
    /// Người vào qua cổng chia sẻ: `share` đã kiểm tra token và chặn việc không được làm, phần còn lại coi như ngồi ở máy này.
    pub(crate) const GUEST: Self = Self { loopback: false, local: true, origin_ok: true, agent: "client" };
    fn new(a: SocketAddr, h: &HeaderMap) -> Self {
        let get = |k: header::HeaderName| h.get(k).and_then(|v| v.to_str().ok()).unwrap_or("");
        let to = host_name(get(header::HOST));
        let loopback = a.ip().to_canonical().is_loopback();
        // Trình duyệt gửi kèm Origin: chỉ nhận từ chính viewer (cùng tên máy), để trang web khác không bấm chụp hộ được.
        let origin_ok = h.get(header::ORIGIN).is_none_or(|o| o.to_str().ok().and_then(|o| url::Url::parse(o).ok()).and_then(|u| u.host_str().map(str::to_string)).is_some_and(|from| from == to || LOCAL.contains(&from.as_str()) && LOCAL.contains(&to.as_str())));
        // Request tới đúng tên máy này từ chính máy này (chặn trang web lạ trỏ tên miền về 127.0.0.1).
        Self { loopback, local: loopback && LOCAL.contains(&to.as_str()), origin_ok, agent: mcp::agent_name(get(header::USER_AGENT)) }
    }
}

/// Trang web lạ có thể trỏ tên miền của nó về 127.0.0.1 để đọc và ra lệnh cho server này. Chỉ nhận địa chỉ IP và tên của chính máy.
fn known_host(h: &HeaderMap, names: &[String]) -> bool {
    let Some(v) = h.get(header::HOST).and_then(|v| v.to_str().ok()) else { return true }; // trình duyệt luôn gửi Host
    let n = host_name(v);
    LOCAL.contains(&n.as_str()) || n.trim_matches(['[', ']']).parse::<std::net::IpAddr>().is_ok() || names.contains(&n)
}

async fn handle(svc: Arc<Service>, names: Arc<[String]>, addr: SocketAddr, req: Request) -> Response {
    let (h, body) = req.into_parts();
    if !known_host(&h.headers, &names) { return error(403, tr!("Unknown host name. Open it with localhost or an IP address.", "Tên máy lạ. Mở bằng localhost hoặc địa chỉ IP.")); }
    let who = Who::new(addr, &h.headers);
    let path = h.uri.path().to_string();
    if path == "/mcp" {
        if !who.local || !who.origin_ok { return error(403, tr!("MCP only works from the computer running the app.", "MCP chỉ dùng được từ chính máy chạy app.")); }
        return mcp_http(svc, h.method, &h.headers, body, who.agent).await;
    }
    if h.method != Method::GET && !who.origin_ok { return error(403, tr!("Requests from other websites are blocked.", "Yêu cầu từ trang web khác bị chặn.")); }
    let q: HashMap<String, String> = url::form_urlencoded::parse(h.uri.query().unwrap_or("").as_bytes()).into_owned().collect();
    let far = web::far(&path).is_some();
    // Yêu cầu tới máy host mang token của người ngồi ở máy này.
    if far && !who.local { return error(403, tr!("Projects on a host can only be opened from the computer connected to it.", "Chỉ mở được project của máy host từ chính máy đã nối.")); }
    let r = if h.method == Method::POST && path.starts_with("/p/") && path.ends_with("/api/qc") { upload(&path, q, body).await } else {
        match axum::body::to_bytes(body, 100_000).await {
            Err(_) => Err(crate::anyhow!("{}", tr!("The request body is too large.", "Body quá lớn."))),
            Ok(b) if far => tokio::task::spawn_blocking(move || web::proxy(&h.method, &path, h.uri.query(), &q, &h.headers, &b)).await.unwrap_or_else(|_| Err(crate::anyhow!("{}", tr!("Internal mflow error (panic).", "Lỗi trong mflow (panic).")))),
            Ok(b) => tokio::task::spawn_blocking(move || route(&svc, &h.method, &path, &q, &h.headers, &b, &who)).await.unwrap_or_else(|_| Err(crate::anyhow!("{}", tr!("Internal mflow error (panic).", "Lỗi trong mflow (panic).")))),
        }
    };
    r.unwrap_or_else(|e| error(400, e))
}

/// Ảnh/video QC tải lên: ghi thẳng ra đĩa, quá cỡ thì dừng ngay.
pub(crate) async fn upload(path: &str, q: HashMap<String, String>, body: Body) -> Result<Response> {
    let id = path.trim_start_matches("/p/").split('/').next().unwrap_or("");
    // Project của máy host: nhận vào file tạm rồi mới gửi đi.
    let p = if web::far(path).is_some() { None } else {
        let Some(e) = get_project(id) else { return Ok(error(404, trf!("No project {id}. Open / to choose a project.", "Không có project {id}. Mở / để chọn project."))) };
        Some(load_project(&e.root)?)
    };
    let g = |k: &str| q.get(k).filter(|v| !v.is_empty());
    let name = g("name").cloned().unwrap_or_default();
    let (video, _) = qc::check_name(&name)?;
    let part = match &p { Some(p) => qc::upload_path(p)?, None => std::env::temp_dir().join(format!("mflow-gui-{}.part", crate::remote::random(9))) };
    let w = async {
        use tokio::io::AsyncWriteExt;
        let mut f = tokio::fs::File::create(&part).await?;
        let (mut s, mut n) = (body.into_data_stream(), 0u64);
        while let Some(c) = s.next().await {
            let c = c?;
            n += c.len() as u64;
            if n > qc::limit(video) { bail!("{}", trf!("The file is too large (up to {} MB).", "File quá lớn (tối đa {} MB).", qc::limit(video) >> 20)); }
            f.write_all(&c).await?;
        }
        Ok(f.flush().await?)
    };
    if let Err(e) = w.await { let _ = std::fs::remove_file(&part); return Err(e); }
    let Some(p) = p else {
        let path = path.to_string();
        return tokio::task::spawn_blocking(move || { let r = web::send_up(&path, &part, &q); let _ = std::fs::remove_file(&part); r }).await?;
    };
    let from = g("from").map(|i| (i.clone(), g("t").and_then(|t| t.parse().ok()).unwrap_or(0.0)));
    let meta: Map<String, Value> = ["version", "screen", "author"].iter().filter_map(|k| Some((k.to_string(), json!(g(k)?)))).collect();
    let v = tokio::task::spawn_blocking(move || edit(&p.root, |p| qc::add_image(p, &part, qc::NewImage { name, meta: Value::Object(meta), from }))).await??;
    Ok(reply(201, &v))
}

async fn mcp_http(svc: Arc<Service>, method: Method, h: &HeaderMap, body: Body, agent: &'static str) -> Response {
    let rpc = |status, code, msg: &str| reply(status, &json!({ "jsonrpc": "2.0", "error": { "code": code, "message": msg }, "id": null }));
    if method != Method::POST {
        // Không có phiên nên không có luồng server → client (GET) hay kết thúc phiên (DELETE).
        let mut r = rpc(405, -32000, "Method not allowed");
        r.headers_mut().insert(header::ALLOW, HeaderValue::from_static("POST"));
        return r;
    }
    let Ok(b) = axum::body::to_bytes(body, 4 << 20).await else { return rpc(413, -32000, tr!("The request body is too large.", "Body quá lớn.")) };
    let Ok(m) = serde_json::from_slice::<Value>(&b) else { return rpc(400, -32700, "Parse error") };
    let list: Vec<Value> = match &m { Value::Array(l) => l.clone(), m => vec![m.clone()] };
    if !list.iter().any(|m| m.get("id").is_some_and(|i| !i.is_null()) && m.get("method").is_some()) { return send(202, Body::empty(), JSON); }
    /// Client ngắt giữa chừng: luồng trả lời bị bỏ, tool đang chờ dừng theo để không nhận tin thay agent.
    struct Bye(Signal);
    impl Drop for Bye { fn drop(&mut self) { self.0.abort(); } }
    let signal = Signal::default();
    let bye = Bye(signal.clone());
    let sse = h.get(header::ACCEPT).and_then(|a| a.to_str().ok()).is_some_and(|a| a.contains("text/event-stream")) && list.iter().any(|m| m.str("method") == Some("tools/call"));
    let work = tokio::task::spawn_blocking(move || list.iter().filter_map(|m| mcp::answer(&svc, m, agent, &signal)).collect::<Vec<_>>());
    if !sse {
        let out = work.await.unwrap_or_default();
        drop(bye);
        return match m { Value::Array(_) => reply(200, &Value::Array(out)), _ => out.first().map_or_else(|| rpc(500, -32603, "Internal error"), |v| reply(200, v)) };
    }
    // Tool có thể chờ vài phút: trả header ngay và gửi dòng giữ kết nối mỗi 15 giây.
    let s = futures_util::stream::unfold(Some((work, bye)), |st| async move {
        let (mut work, bye) = st?;
        tokio::select! {
            r = &mut work => { drop(bye); Some((r.unwrap_or_default().iter().map(|v| format!("event: message\ndata: {v}\n\n")).collect::<String>(), None)) }
            () = tokio::time::sleep(std::time::Duration::from_secs(15)) => Some((tr!(": waiting\n\n", ": chờ\n\n").into(), Some((work, bye)))),
        }
    });
    send(200, Body::from_stream(s.map(Ok::<_, std::io::Error>)), "text/event-stream")
}

fn agent_state(hub: &Hub, id: &str, local: bool) -> Value { json!({ "messages": hub.list(id), "clients": hub.clients(id), "allowed": hub.allowed(id), "canWrite": local }) }

pub(crate) fn route(svc: &Arc<Service>, method: &Method, path: &str, q: &HashMap<String, String>, h: &HeaderMap, body: &[u8], who: &Who) -> Result<Response> {
    let read = || -> Result<Value> { if body.is_empty() { Ok(json!({})) } else { Ok(serde_json::from_slice(body)?) } };
    let ids = |v: &Value| v.arr("ids").iter().map(text_of).collect::<Vec<_>>();
    let m = method.as_str();
    if let Some(r) = web::route(svc, method, path, q, body, who)? { return Ok(r); }
    match (m, path) {
        ("GET", "/api/info") => return Ok(reply(200, &json!({ "app": "meatro-flow", "version": VERSION, "jobs": svc.o.jobs, "mcp": "/mcp", "capturing": svc.capturing(), "local": who.local }))),
        ("GET", "/api/help") => return Ok(reply(200, &help(who.local, true))),
        ("GET", "/") => return Ok(viewer("index.html")),
        ("GET", p) if p.starts_with("/assets/") => return Ok(viewer(&p[1..])),
        ("GET", "/api/projects") => {
            let l: Vec<Value> = list_projects().iter().map(|e| {
                let mut v = svc.summary(e);
                v["pending"] = svc.hub.pending(&e.id).iter().map(|m| compact(json!({ "id": m["id"], "kind": m["kind"], "text": m["text"], "count": m["count"], "agent": m["agent"] }))).collect();
                v["job"] = svc.jobs(&e.id).iter().find(|j| j.active()).map_or(Value::Null, |j| j.to_json());
                v["agents"] = json!(svc.hub.clients(&e.id));
                web::place(e, &mut v);
                v
            }).collect();
            return Ok(reply(200, &json!({ "projects": l, "canEdit": who.loopback, "jobs": svc.o.jobs })));
        }
        ("DELETE", p) if p.starts_with("/api/projects/") => {
            if !who.loopback { return Ok(error(403, tr!("Projects can only be removed from the computer running the server.", "Chỉ bỏ project được từ chính máy chạy server."))); }
            let id = &p["/api/projects/".len()..];
            svc.close_project(id);
            return Ok(reply(200, &remove_project(id)?.to_json()));
        }
        _ => {}
    }

    // ---- một project: /p/<id>/... ----
    let Some(rest) = path.strip_prefix("/p/") else { return Ok(not_found()) };
    let (id, sub) = rest.find('/').map_or((rest, ""), |k| rest.split_at(k));
    let Some(e) = get_project(id) else { return Ok(error(404, trf!("No project {id}. Open / to choose a project.", "Không có project {id}. Mở / để chọn project."))) };
    let root = &e.root;
    let load = || load_project(root);
    let g = |k: &str| q.get(k).map(String::as_str);
    let queue = svc.queue(&e);
    let ok = |v: Value| Ok(reply(200, &v));
    Ok(match (m, sub) {
        ("GET", "") => {
            let mut r = send(302, Body::empty(), JSON);
            r.headers_mut().insert(header::LOCATION, HeaderValue::from_str(&format!("/p/{id}/"))?);
            r
        }
        ("GET", "/") => viewer("index.html"),
        ("GET", "/api/graph") => {
            let stamp = crate::share::stamp(svc, &e); // lấy trước khi đọc: sửa trong lúc đọc thì lần sau thấy khác
            let mut v = graph::build_graph(&load()?)?;
            // Client không cần biết thư mục trên máy này.
            v["project"] = if who.agent == Who::GUEST.agent { json!({ "id": id }) } else { json!({ "id": id, "root": root.to_string_lossy() }) };
            v["stamp"] = json!(stamp);
            v["jobs"] = queue.iter().flat_map(|q| q.list()).map(|j| j.to_json()).collect();
            (v["jobsEnabled"], v["watch"]) = (json!(queue.is_some()), json!(queue.is_some() && svc.o.watch));
            v["agent"] = agent_state(&svc.hub, id, who.local);
            v["opened"] = json!(queue.as_ref().and_then(|q| q.opened()));
            // Đang mở host: mấy máy đang nối. Client không cần biết.
            if who.agent != Who::GUEST.agent { v["hosting"] = json!(svc.share().and_then(|s| s.serving())); }
            reply(200, &v)
        }
        // Tin gửi agent là chỉ thị cho một chương trình sửa được code trên máy này: không nhận từ máy khác trong LAN.
        (_, s) if s.starts_with("/api/agent/") => {
            if !who.local { return Ok(error(403, tr!("Agents can only be messaged from the computer running the app.", "Chỉ nhắn được cho agent từ chính máy chạy app."))); }
            let msg = s.strip_prefix("/api/agent/messages/");
            match (m, s, msg) {
                ("POST", "/api/agent/messages", _) => {
                    let b = read()?;
                    if let Some(t) = b.str("task") && load()?.note(t).is_none() { bail!("{}", trf!("No task {t}.", "Không có task {t}.")); }
                    reply(201, &svc.hub.send(id, b.str("text").unwrap_or(""), b.str("task"), b.str("screen"))?)
                }
                ("POST", _, Some(x)) => { let b = read()?; reply(200, &svc.answer(&e, x, b.str("answer").unwrap_or(""), truthy(b.get("decline")), truthy(b.get("remember")))?) }
                ("DELETE", _, Some(x)) => reply(200, &svc.hub.withdraw(id, x)?),
                ("DELETE", "/api/agent/allow", _) => { svc.hub.allow(id, None); reply(200, &json!({})) }
                _ => not_found(),
            }
        }
        // ---- ảnh QC ----
        ("GET", s) if s.starts_with("/qc/files/") => media(h, inside(data_dir(root).join("qc/files"), &s["/qc/files/".len()..])),
        ("PATCH", "/api/qc") => { let b = read()?; return ok(json!(edit(root, |p| qc::set_images(p, &ids(&b), &b))?)); }
        ("DELETE", "/api/qc") => { let b = read()?; return ok(json!(edit(root, |p| qc::delete_images(p, &ids(&b)))?)); }
        // ---- dung lượng ----
        ("GET", "/api/storage") => return ok(storage::plan(&load()?, g("keep").and_then(|k| k.parse().ok()), g("runs").and_then(|k| k.parse().ok()))?.to_json()),
        ("POST", "/api/storage") => {
            if !who.local { return Ok(error(403, tr!("Cleaning only works from the computer running the app.", "Chỉ dọn được từ chính máy chạy app."))); }
            if queue.is_some_and(|q| q.active()) { bail!("{}", tr!("This project is being captured or waiting to be. Clean it when the run is done.", "Project này đang chụp hoặc chờ chụp. Chụp xong rồi dọn.")); }
            let b = read()?;
            let n = |k: &str| b.get(k).and_then(|v| v.as_f64().or_else(|| v.as_str()?.parse().ok()));
            let items: Vec<String> = b.arr("items").iter().map(text_of).collect();
            let (freed, total) = edit(root, |p| { let r = storage::clean(p, &items, n("keep"), n("runs"))?; if truthy(b.get("remember")) { storage::remember_limits(p, n("keep").unwrap_or(3.0), n("runs").unwrap_or(3.0))?; } Ok(r) })?;
            return ok(json!({ "freed": freed, "total": total }));
        }
        ("GET", "/api/devices") => {
            let platform = load()?.app.platform;
            let names = if svc.o.list_devices.is_some() { HashMap::new() } else { devices::names(&platform) };
            let l: Vec<Value> = svc.devices(&platform).iter().map(|d| json!({ "id": d, "name": names.get(d).unwrap_or(d) })).collect();
            return ok(json!({ "platform": platform, "devices": l }));
        }
        (_, s) if s == "/api/jobs" || s.starts_with("/api/jobs/") => {
            let Some(q) = queue else { return Ok(error(403, tr!("Capture jobs are off. Run: mflow serve --jobs", "Job chụp ảnh đang tắt. Chạy: mflow serve --jobs"))) };
            match (m, s.strip_prefix("/api/jobs/")) {
                ("GET", _) => reply(200, &q.list().iter().map(|j| j.to_json()).collect()),
                ("POST", None) => { let (j, merged, skipped) = svc.enqueue(&e, JobRequest::from_json(&read()?))?; reply(202, &json!({ "job": j.to_json(), "merged": merged, "skipped": skipped })) }
                ("DELETE", Some(j)) => reply(200, &q.cancel(j)?.to_json()),
                _ => not_found(),
            }
        }
        // Dừng server dữ liệu mẫu của màn đang mở trên máy.
        ("DELETE", "/api/opened") => { let Some(q) = queue else { return Ok(not_found()) }; q.close_opened(); return ok(json!({})); }
        ("GET", s) if s.starts_with("/shots/") => file(inside(data_dir(root).join("shots"), &s["/shots/".len()..])),
        ("GET", s) if s.starts_with("/runs/") => file(inside(data_dir(root).join("runs"), &s["/runs/".len()..])),
        ("GET", s) if s.starts_with("/api/runs/R-") => return ok(read_run(&load()?, &s["/api/runs/".len()..])?),
        // So 2 phiên bản: api/diff?screen=cart&a=3&b=5 (JSON), api/diff.png?... (ảnh)
        ("GET", "/api/diff" | "/api/diff.png") => {
            let mut d = diff_versions(&load()?, g("screen").unwrap_or(""), g("a"), g("b"), true, &[])?;
            if sub.ends_with(".png") { return Ok(file(d.str("image").map(PathBuf::from))); }
            d.as_object_mut().unwrap().shift_remove("image");
            for k in ["from", "to"] { d[k] = json!({ "v": d[k]["v"], "capturedAt": d[k]["capturedAt"], "run": d[k]["run"] }); }
            return ok(d);
        }
        ("POST", "/api/notes") => { let b = read()?; reply(201, &edit(root, |p| add_note(p, NewNote::from_json(&b)))?) }
        ("PATCH", s) if s.starts_with("/api/notes/") => { let b = read()?; return ok(edit(root, |p| update_note(p, &s["/api/notes/".len()..], &b))?); }
        ("DELETE", s) if s.starts_with("/api/notes/") => return ok(edit(root, |p| delete_note(p, &s["/api/notes/".len()..]))?),
        _ => not_found(),
    })
}
