//! Chế độ host: mở project của máy này cho máy khác (client) làm việc cùng, qua mạng nội bộ hoặc tunnel.
//!
//! - Cổng riêng, tách khỏi cổng của agent. Mỗi client một token, thu hồi riêng được.
//! - Chỉ các project đã chọn. Client làm được mọi việc trên project đó, trừ những gì chạy thiết bị: chụp lại, mở màn, hủy lượt.
//! - Lưu ở `share.json` (chỉ người dùng này đọc được), nhật ký ở `share-log.jsonl`.
use crate::http::{Server, Who, error, reply, route, upload};
use crate::proc::{Signal, run_lines};
use crate::registry::{Entry, config_dir, get_project, list_projects};
use crate::remote::{PROTOCOL, random, write_private};
use crate::service::Service;
use crate::util::*;
use crate::{Result, bail, graph};
use axum::body::{Body, Bytes};
use axum::extract::Request;
use axum::http::{HeaderMap, HeaderValue, Method, header};
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::Write;
use std::net::{IpAddr, SocketAddr, TcpListener, UdpSocket};
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

/// Cổng quen của host (đổi bằng MFLOW_SHARE_PORT): link mạng nội bộ có số cổng nên phải giữ nguyên.
pub const PORT: u16 = 4620;
/// Giữ một yêu cầu chờ thay đổi lâu nhất chừng này. Cloudflare cắt yêu cầu im lặng quá 100 giây.
pub const HOLD: Duration = Duration::from_secs(50);
/// Client gọi gần đây hơn mức này thì coi là đang nối.
const ONLINE: Duration = Duration::from_secs(65);
const LOG_KEEP: usize = 2000;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Via { #[default] Lan, Cloudflare, Ngrok }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Guest { pub id: String, pub name: String, token: String, pub created: String }
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Config { id: String, via: Via, on: bool, projects: Vec<String>, guests: Vec<Guest> }

#[derive(Clone, PartialEq, Debug)]
pub enum Status { Off, Starting, On(String), Failed(String) }
struct Run { status: Status, server: Option<Server>, tunnel: Option<(Signal, std::thread::JoinHandle<()>)>, turn: u64 }
/// Trạng thái đổi, hoặc client vừa làm gì (kèm một dòng để hiện ra).
pub type OnShare = Arc<dyn Fn(Option<String>) + Send + Sync>;

pub struct Share { svc: Arc<Service>, cfg: Mutex<Config>, run: Mutex<Run>, seen: Mutex<HashMap<String, Instant>>, on: OnShare }

fn file() -> PathBuf { config_dir().join("share.json") }
fn log_file() -> PathBuf { config_dir().join("share-log.jsonl") }
fn machine() -> String {
    let host = output("hostname", &[]).map(|h| h.trim().to_string()).filter(|h| !h.is_empty()).unwrap_or_else(|| tr!("host", "máy host").into());
    user().map_or(host.clone(), |u| format!("{u} · {host}"))
}
/// Địa chỉ của máy này trong mạng nội bộ. Hỏi bảng định tuyến, không gửi gói tin nào.
fn lan_ip() -> Option<IpAddr> {
    ["192.0.2.1:9", "10.255.255.255:9"].iter().find_map(|to| { let s = UdpSocket::bind("0.0.0.0:0").ok()?; s.connect(to).ok()?; Some(s.local_addr().ok()?.ip()).filter(|i| !i.is_loopback() && !i.is_unspecified()) })
}
fn bind(via: Via) -> Result<TcpListener> {
    let port = std::env::var("MFLOW_SHARE_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(PORT);
    // Tunnel chạy trên chính máy này nên không cần mở cổng ra mạng, và cổng nào cũng được.
    if via != Via::Lan { return Ok(TcpListener::bind(("127.0.0.1", port)).or_else(|_| TcpListener::bind(("127.0.0.1", 0)))?); }
    TcpListener::bind(("0.0.0.0", port)).map_err(|e| crate::anyhow!("{}", trf!("Could not open port {port}: {e}. Change it with the MFLOW_SHARE_PORT variable.", "Không mở được cổng {port}: {e}. Đổi cổng bằng biến MFLOW_SHARE_PORT.")))
}

// ---------- tunnel ----------
fn tunnel_command(via: Via, port: u16) -> std::process::Command {
    let to = format!("http://127.0.0.1:{port}");
    if via == Via::Ngrok { let mut c = command("ngrok"); c.args(["http", &to, "--log", "stdout", "--log-format", "json"]); return c; }
    // File cấu hình rỗng: máy đã có tunnel riêng (~/.cloudflared/config.yml) thì cấu hình đó không xen vào.
    let empty = config_dir().join("cloudflared.yml");
    let _ = std::fs::write(&empty, "");
    let mut c = command("cloudflared");
    c.args(["tunnel", "--no-autoupdate", "--config"]).arg(empty).args(["--url", &to]);
    c
}
#[derive(PartialEq, Debug)]
enum Said { Url(String), Ready, Error(String), Nothing }
/// Đọc một dòng log của công cụ tunnel.
fn heard(via: Via, line: &str) -> Said {
    if via == Via::Ngrok {
        let v: Value = serde_json::from_str(line).unwrap_or(Value::Null);
        if let Some(u) = v.str("url").filter(|u| u.starts_with("https://")) { return Said::Url(u.into()); }
        return match v.str("err").filter(|e| !e.is_empty() && *e != "nil" && *e != "<nil>") { Some(e) if matches!(v.str("lvl"), Some("eror" | "crit" | "error")) => Said::Error(e.into()), _ if line.starts_with("ERROR:") && line.len() > 8 => Said::Error(line[6..].trim().into()), _ => Said::Nothing };
    }
    if line.contains("Registered tunnel connection") { return Said::Ready; }
    if let Some(u) = line.split_whitespace().find(|w| w.starts_with("https://") && w.ends_with(".trycloudflare.com") && *w != "https://api.trycloudflare.com") { return Said::Url(u.into()); }
    match line.split_once(" ERR ") { Some((_, e)) => Said::Error(e.trim().into()), None => Said::Nothing }
}
/// Cách cài công cụ tunnel trên hệ điều hành này: (lệnh nếu có, trang tải).
pub fn install_help(via: Via) -> (Option<&'static str>, &'static str) {
    let (mac, win) = (cfg!(target_os = "macos"), cfg!(windows));
    match via {
        Via::Cloudflare => (if mac { Some("brew install cloudflared") } else if win { Some("winget install --id Cloudflare.cloudflared") } else { None }, "https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/"),
        _ => (mac.then_some("brew install ngrok"), "https://ngrok.com/download"),
    }
}
pub fn installed(via: Via) -> bool {
    let name = match via { Via::Lan => return true, Via::Cloudflare => "cloudflared", Via::Ngrok => "ngrok" };
    std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join(name).is_file() || d.join(format!("{name}.exe")).is_file()))
}

impl Share {
    /// Mạng nội bộ đang bật lúc tắt app thì mở lại. Tunnel đưa project ra internet nên phải bấm bật.
    pub fn open(svc: Arc<Service>, on: OnShare) -> Arc<Self> {
        let text = std::fs::read_to_string(file()).ok();
        let mut cfg: Config = text.as_deref().and_then(|t| serde_json::from_str(t).ok()).unwrap_or_default();
        // File hỏng: giữ lại để còn xem được, rồi bắt đầu mới.
        if text.is_some() && cfg.id.is_empty() { let _ = std::fs::rename(file(), file().with_extension("json.hong")); }
        if cfg.id.is_empty() { cfg.id = random(9); }
        let resume = cfg.on && cfg.via == Via::Lan;
        cfg.on = false;
        let s = Arc::new(Self { svc, cfg: Mutex::new(cfg), run: Mutex::new(Run { status: Status::Off, server: None, tunnel: None, turn: 0 }), seen: Mutex::default(), on });
        s.svc.set_share(&s);
        if resume { s.start(Via::Lan); }
        s
    }
    fn change(&self, f: impl FnOnce(&mut Config)) -> Result<()> {
        let mut c = self.cfg.lock().unwrap();
        let mut new = c.clone();
        f(&mut new);
        write_private(&file(), &serde_json::to_value(&new)?)?;
        *c = new;
        drop(c);
        (self.on)(None);
        Ok(())
    }
    pub fn via(&self) -> Via { self.cfg.lock().unwrap().via }
    /// Chọn đường nối cho lần bật tới.
    pub fn choose(&self, via: Via) { let _ = self.change(|c| c.via = via); }
    pub fn status(&self) -> Status { self.run.lock().unwrap().status.clone() }
    pub fn projects(&self) -> Vec<String> { self.cfg.lock().unwrap().projects.clone() }
    pub fn guests(&self) -> Vec<Guest> { self.cfg.lock().unwrap().guests.clone() }
    /// Client đang nối.
    pub fn online(&self, id: &str) -> bool { self.status() != Status::Off && self.seen.lock().unwrap().get(id).is_some_and(|t| t.elapsed() < ONLINE) }
    /// Đang mở host thì có bao nhiêu client đang nối.
    pub fn serving(&self) -> Option<usize> { matches!(self.status(), Status::On(_)).then(|| self.guests().iter().filter(|g| self.online(&g.id)).count()) }
    pub fn set_project(&self, id: &str, on: bool) -> Result<()> { self.change(|c| { c.projects.retain(|p| p != id); if on { c.projects.push(id.into()); } }) }
    pub fn invite(&self, name: &str) -> Result<Guest> {
        let name = take(name.trim(), 60);
        if name.is_empty() { bail!("{}", tr!("Enter the name of a computer or person.", "Điền tên máy hoặc người dùng.")); }
        if self.guests().iter().any(|g| g.name == name) { bail!("{}", trf!("\"{name}\" already exists.", "Đã có \"{name}\".")); }
        let g = Guest { id: random(6), name, token: random(24), created: now_z() };
        self.change(|c| c.guests.push(g.clone()))?;
        Ok(g)
    }
    pub fn revoke(&self, id: &str) -> Result<()> { self.change(|c| c.guests.retain(|g| g.id != id)) }
    /// Link gửi cho client. Token nằm sau dấu # nên mở nhầm bằng trình duyệt cũng không bị gửi đi.
    pub fn link(&self, g: &Guest) -> Option<String> { match self.status() { Status::On(u) => Some(format!("{u}/#{}", g.token)), _ => None } }

    fn set(&self, turn: u64, status: Status) -> bool {
        let mut r = self.run.lock().unwrap();
        if r.turn != turn { return false; }
        let failed = matches!(status, Status::Failed(_));
        r.status = status;
        let old = if failed { r.server.take() } else { None };
        drop(r);
        drop(old);
        (self.on)(None);
        true
    }
    pub fn start(self: &Arc<Self>, via: Via) {
        self.halt();
        let turn = { let mut r = self.run.lock().unwrap(); r.status = Status::Starting; r.turn };
        if let Err(e) = self.change(|c| (c.via, c.on) = (via, true)) { self.set(turn, Status::Failed(e.to_string())); return; }
        let me = self.clone();
        let started = bind(via).and_then(|l| Ok(Server::listen(l, move |a, r| me.clone().handle(a, r))?));
        let server = match started { Ok(s) => s, Err(e) => { self.set(turn, Status::Failed(e.to_string())); return; } };
        let port = server.port;
        { let mut r = self.run.lock().unwrap(); if r.turn != turn { return; } r.server = Some(server); }
        if via == Via::Lan {
            self.set(turn, match lan_ip() { Some(i) => Status::On(format!("http://{i}:{port}")), None => Status::Failed(tr!("This computer is not on any network.", "Máy này chưa nối mạng nào.").into()) });
            return;
        }
        let (me, signal) = (self.clone(), Signal::default());
        let stop = signal.clone();
        let t = std::thread::spawn(move || {
            let (url, err) = (Mutex::new(None::<String>), Mutex::new(String::new()));
            let r = run_lines(tunnel_command(via, port), &stop, &|l| match heard(via, l) {
                Said::Url(u) if via == Via::Ngrok => { me.set(turn, Status::On(u)); }
                Said::Url(u) => *url.lock().unwrap() = Some(u),
                Said::Ready => if let Some(u) = url.lock().unwrap().take() { me.set(turn, Status::On(u)); },
                Said::Error(e) => *err.lock().unwrap() = e,
                Said::Nothing => {}
            });
            if stop.aborted() { return; }
            let name = if via == Via::Ngrok { "ngrok" } else { "cloudflared" };
            let e = err.into_inner().unwrap();
            me.set(turn, Status::Failed(match r {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => trf!("{name} is not installed.", "Chưa cài {name}."),
                Err(e) => trf!("Could not run {name}: {e}", "Không chạy được {name}: {e}"),
                Ok(_) if e.is_empty() => trf!("{name} stopped.", "{name} đã dừng."),
                Ok(_) if e.contains("ERR_NGROK_4018") || e.contains("authtoken") => tr!("ngrok is not signed in. Get an authtoken at dashboard.ngrok.com, then run: ngrok config add-authtoken <token>", "ngrok chưa đăng nhập. Lấy authtoken ở dashboard.ngrok.com rồi chạy: ngrok config add-authtoken <token>").into(),
                Ok(_) => format!("{name}: {}", take(&e, 400)),
            }));
        });
        let mut r = self.run.lock().unwrap();
        if r.turn == turn { r.tunnel = Some((signal, t)); } else { signal.abort(); }
    }
    /// Ngắt mọi client và dừng tunnel, chờ tunnel dừng hẳn.
    fn halt(&self) {
        let (server, tunnel) = { let mut r = self.run.lock().unwrap(); r.turn += 1; r.status = Status::Off; (r.server.take(), r.tunnel.take()) };
        drop(server);
        if let Some((s, t)) = tunnel { s.abort(); let _ = t.join(); }
        self.seen.lock().unwrap().clear();
    }
    pub fn stop(&self) { self.halt(); let _ = self.change(|c| c.on = false); }
    /// Tắt app: ngắt hết nhưng nhớ là đang bật.
    pub fn close(&self) { self.halt(); }

    // ---------- nhật ký ----------
    fn log(&self, g: &Guest, project: &str, what: &str) {
        let name = get_project(project).map_or(project.to_string(), |e| e.name);
        let line = json!({ "at": now_iso(), "guest": g.id, "name": g.name, "project": name, "what": what }).to_string();
        let old = std::fs::read_to_string(log_file()).unwrap_or_default();
        let n = old.lines().count();
        let r = if n >= LOG_KEEP + 200 { std::fs::write(log_file(), old.lines().skip(n - LOG_KEEP).chain([line.as_str()]).map(|l| format!("{l}\n")).collect::<String>()) }
            else { std::fs::OpenOptions::new().create(true).append(true).open(log_file()).and_then(|mut f| writeln!(f, "{line}")) };
        if let Err(e) = r { eprintln!("{}", trf!("Could not write the sharing log: {e}", "Không ghi được nhật ký chia sẻ: {e}")); }
        (self.on)(Some(format!("{} {what} · {name}", g.name)));
    }
    /// Các việc gần nhất của client, mới nhất trước.
    pub fn history(&self, n: usize) -> Vec<Value> { std::fs::read_to_string(log_file()).unwrap_or_default().lines().rev().filter_map(|l| serde_json::from_str(l).ok()).take(n).collect() }

    // ---------- trả lời client ----------
    fn guest(&self, h: &HeaderMap) -> Option<Guest> {
        let t = h.get(header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?.to_string();
        // So hết chuỗi dù đã thấy khác, để thời gian trả lời không lộ token đúng tới đâu.
        let same = |a: &[u8], b: &[u8]| a.len() == b.len() && a.iter().zip(b).fold(0, |x, (a, b)| x | (a ^ b)) == 0;
        self.cfg.lock().unwrap().guests.iter().find(|g| same(g.token.as_bytes(), t.as_bytes())).cloned()
    }
    fn shared(&self, id: &str) -> bool { self.cfg.lock().unwrap().projects.iter().any(|p| p == id) }
    async fn handle(self: Arc<Self>, _: SocketAddr, req: Request) -> Response {
        let (h, body) = req.into_parts();
        // App không gửi Origin: có Origin là trang web nào đó đang thử gọi.
        if h.headers.contains_key(header::ORIGIN) { return error(403, tr!("This port is only for the Meatro Flow app.", "Cổng này chỉ dành cho app Meatro Flow.")); }
        let Some(g) = self.guest(&h.headers) else {
            tokio::time::sleep(Duration::from_millis(300)).await;
            return error(401, tr!("The link is not valid or was revoked by the host.", "Link không đúng hoặc đã bị máy host thu hồi."));
        };
        self.seen.lock().unwrap().insert(g.id.clone(), Instant::now());
        let path = h.uri.path().to_string();
        let mut q: HashMap<String, String> = url::form_urlencoded::parse(h.uri.query().unwrap_or("").as_bytes()).into_owned().collect();
        let zip = h.headers.get(header::ACCEPT_ENCODING).and_then(|v| v.to_str().ok()).is_some_and(|v| v.contains("gzip"));
        if h.method == Method::GET && path == "/api/info" {
            return reply(200, &json!({ "app": "meatro-flow", "share": PROTOCOL, "version": crate::kit::VERSION, "host": self.cfg.lock().unwrap().id, "name": machine(), "guest": g.name }));
        }
        if h.method == Method::GET && path == "/api/projects" { let me = self.clone(); return squeeze(tokio::task::spawn_blocking(move || me.list()).await.map_or_else(|_| error(500, tr!("Error on the host.", "Lỗi ở máy host.")), |v| reply(200, &v)), zip).await.0; }
        let Some((id, sub)) = path.strip_prefix("/p/").and_then(|r| r.find('/').map(|k| r.split_at(k))).map(|(a, b)| (a.to_string(), b.to_string())) else { return error(404, tr!("Not found.", "Không có mục này.")) };
        if !self.shared(&id) { return error(404, tr!("The host no longer shares this project.", "Máy host không còn chia sẻ project này.")); }
        if let Err(e) = allowed(&h.method, &sub) { return error(403, e); }
        if sub == "/api/wait" { return self.wait(&g, &id, q.get("since").map_or("", String::as_str)).await; }
        // Không ghi tên người thêm thì lấy tên client, đừng để thành tên người ở máy này.
        let r = if h.method == Method::POST && sub == "/api/qc" {
            if q.get("author").is_none_or(|a| a.trim().is_empty()) { q.insert("author".into(), g.name.clone()); }
            upload(&path, q, body).await
        } else {
            let Ok(mut b) = axum::body::to_bytes(body, 100_000).await else { return error(413, tr!("The content is too large.", "Nội dung quá lớn.")) };
            if h.method == Method::POST && sub == "/api/notes" && let Ok(mut v) = serde_json::from_slice::<Value>(&b) && v.is_object() && !truthy(v.get("author")) { v["author"] = json!(g.name); b = v.to_string().into(); }
            // Cho phép agent chụp cũng là chụp.
            if let Some(m) = sub.strip_prefix("/api/agent/messages/") && h.method == Method::POST && self.svc.hub.get(&id, m).is_some_and(|m| m.str("kind") == Some("approval")) && !serde_json::from_slice::<Value>(&b).is_ok_and(|v| truthy(v.get("decline"))) { return error(403, no_capture()); }
            let (svc, m, h2) = (self.svc.clone(), h.method.clone(), h.headers.clone());
            tokio::task::spawn_blocking(move || route(&svc, &m, &path, &q, &h2, &b, &Who::GUEST)).await.unwrap_or_else(|_| Err(crate::anyhow!("{}", tr!("Error on the host.", "Lỗi ở máy host."))))
        };
        let r = r.unwrap_or_else(|e| error(400, e));
        let good = r.status().is_success();
        let (r, body) = squeeze(r, zip).await;
        if good && h.method != Method::GET && let Some(w) = describe(&h.method, &sub, &body.unwrap_or_default()) { let me = self.clone(); let _ = tokio::task::spawn_blocking(move || me.log(&g, &id, &w)).await; }
        r
    }
    fn list(&self) -> Value {
        let on = self.projects();
        let l: Vec<Value> = list_projects().iter().filter(|e| on.contains(&e.id) && !e.missing()).map(|e| {
            let mut v = self.svc.summary(e);
            if let Some(o) = v.as_object_mut() { for k in ["root", "data", "repo"] { o.shift_remove(k); } }
            v["pending"] = json!(self.svc.hub.pending(&e.id));
            v
        }).collect();
        json!({ "projects": l })
    }
    /// Trả lời khi dữ liệu khác `since`, hoặc sau `HOLD`.
    async fn wait(&self, g: &Guest, id: &str, since: &str) -> Response {
        let end = Instant::now() + HOLD;
        loop {
            // Bị thu hồi hoặc thôi chia sẻ trong lúc đang chờ thì ngắt luôn.
            if !self.cfg.lock().unwrap().guests.contains(g) { return error(401, tr!("The link is not valid or was revoked by the host.", "Link không đúng hoặc đã bị máy host thu hồi.")); }
            if !self.shared(id) { return error(404, tr!("The host no longer shares this project.", "Máy host không còn chia sẻ project này.")); }
            let (svc, id2) = (self.svc.clone(), id.to_string());
            let Ok(Some(now)) = tokio::task::spawn_blocking(move || Some(stamp(&svc, &get_project(&id2)?))).await else { return error(404, tr!("No such project.", "Không có project này.")) };
            if now != since || Instant::now() >= end { return reply(200, &json!({ "stamp": now })); }
            self.seen.lock().unwrap().insert(g.id.clone(), Instant::now());
            tokio::time::sleep(Duration::from_millis(1000)).await;
        }
    }
}

/// Dấu của mọi thứ client nhìn thấy trong một project: file dữ liệu, tin nhắn và agent đang nối.
pub(crate) fn stamp(svc: &Service, e: &Entry) -> String {
    let agents: Vec<_> = svc.hub.clients(&e.id).iter().map(|c| (c.str("name").map(str::to_string), truthy(c.get("waiting")))).collect();
    sha1_hex(format!("{:x} {} {agents:?}", graph::stamp(&e.dir()), json!(svc.hub.list(&e.id))))[..16].to_string()
}

pub fn no_capture() -> &'static str { tr!("Capturing is not available in client mode. Ask someone at the host to capture.", "Chế độ client không chụp lại được. Nhờ người ở máy host chụp.") }
/// Việc client được làm. Đường dẫn không có ở đây thì từ chối, kể cả API thêm sau này.
fn allowed(m: &Method, sub: &str) -> std::result::Result<(), &'static str> {
    let any = |l: &[&str]| l.iter().any(|p| if p.ends_with('/') { sub.starts_with(p) } else { sub == *p });
    let ok = match m.as_str() {
        "GET" => any(&["/api/graph", "/api/wait", "/api/storage", "/api/runs/", "/api/diff", "/api/diff.png", "/shots/", "/runs/", "/qc/files/"]),
        "POST" => any(&["/api/notes", "/api/qc", "/api/storage", "/api/agent/messages", "/api/agent/messages/"]),
        "PATCH" => any(&["/api/notes/", "/api/qc"]),
        "DELETE" => any(&["/api/notes/", "/api/qc", "/api/agent/messages/"]),
        _ => false,
    };
    if ok { Ok(()) } else if any(&["/api/jobs", "/api/jobs/", "/api/devices", "/api/agent/allow"]) { Err(no_capture()) } else { Err(tr!("This is not available in client mode.", "Chế độ client không làm được việc này.")) }
}
/// Một dòng cho nhật ký. `body`: câu trả lời của máy host.
fn describe(m: &Method, sub: &str, body: &[u8]) -> Option<String> {
    let v: Value = serde_json::from_slice(body).unwrap_or(Value::Null);
    let id = v.str("id").unwrap_or("");
    let ids = || v.as_array().into_iter().flatten().map(|x| x.str("id").or(x.as_str()).unwrap_or("").to_string()).collect::<Vec<_>>().join(", ");
    let status = match v.str("status") { Some("open") => tr!("Open", "Mở"), Some("in_progress") => tr!("In progress", "Đang làm"), Some("review") => tr!("In review", "Chờ kiểm tra"), _ => tr!("Done", "Xong") };
    Some(match (m.as_str(), sub) {
        ("POST", "/api/notes") => trf!("added {id}", "thêm {id}"), ("PATCH", s) if s.starts_with("/api/notes/") => trf!("edited {id} ({status})", "sửa {id} ({status})"), ("DELETE", s) if s.starts_with("/api/notes/") => trf!("deleted {id}", "xóa {id}"),
        ("POST", "/api/qc") => trf!("added EVD {id}", "thêm EVD {id}"), ("PATCH", "/api/qc") => trf!("edited EVD {}", "sửa EVD {}", ids()), ("DELETE", "/api/qc") => trf!("deleted EVD {}", "xóa EVD {}", ids()),
        ("POST", "/api/agent/messages") => match v.str("task") { Some(t) => trf!("sent {t} to the agent", "giao {t} cho agent"), None => tr!("messaged the agent", "nhắn agent").into() },
        ("POST", _) if sub.starts_with("/api/agent/") => tr!("replied to the agent", "trả lời agent").into(), ("DELETE", _) if sub.starts_with("/api/agent/") => tr!("withdrew a message to the agent", "thu hồi tin nhắn agent").into(),
        ("POST", "/api/storage") => trf!("freed {} of space", "dọn dung lượng, giảm {}", crate::storage::fmt_bytes(v["freed"].as_u64().unwrap_or(0))),
        _ => return None,
    })
}
/// Nén câu trả lời JSON (bản đồ lớn nhẹ đi nhiều lần). Trả thêm nội dung gốc.
async fn squeeze(r: Response, zip: bool) -> (Response, Option<Bytes>) {
    static KIND: LazyLock<HeaderValue> = LazyLock::new(|| HeaderValue::from_static("application/json; charset=utf-8"));
    if r.headers().get(header::CONTENT_TYPE) != Some(&*KIND) { return (r, None); }
    let (mut h, body) = r.into_parts();
    let Ok(b) = axum::body::to_bytes(body, usize::MAX).await else { return (error(500, tr!("Error on the host.", "Lỗi ở máy host.")), None) };
    if !zip || b.len() < 1500 { return (Response::from_parts(h, Body::from(b.clone())), Some(b)); }
    let raw = b.clone();
    let z = tokio::task::spawn_blocking(move || { let mut e = flate2::write::GzEncoder::new(vec![], flate2::Compression::new(5)); e.write_all(&raw).and_then(|()| e.finish()).unwrap_or_default() }).await.unwrap_or_default();
    h.headers.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    (Response::from_parts(h, Body::from(z)), Some(b))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn chi_cho_viec_trong_danh_sach() {
        for (m, s) in [("GET", "/api/graph"), ("POST", "/api/notes"), ("PATCH", "/api/notes/N-1"), ("DELETE", "/api/qc"), ("GET", "/shots/a.webp"), ("POST", "/api/agent/messages"), ("POST", "/api/storage")] { assert!(allowed(&m.parse().unwrap(), s).is_ok(), "{m} {s}"); }
        for (m, s) in [("POST", "/api/jobs"), ("DELETE", "/api/jobs/J-1"), ("GET", "/api/jobs"), ("GET", "/api/devices"), ("DELETE", "/api/agent/allow")] { assert_eq!(allowed(&m.parse().unwrap(), s), Err(no_capture()), "{m} {s}"); }
        for (m, s) in [("GET", "/"), ("GET", "/api/la"), ("PUT", "/api/notes"), ("POST", "/api/notes/N-1"), ("POST", "/api/graph")] { assert!(allowed(&m.parse().unwrap(), s).is_err(), "{m} {s}"); }
    }
    #[test]
    fn doc_log_tunnel() {
        let cf = |l| heard(Via::Cloudflare, l);
        assert_eq!(cf("2026-12-25T07:00:00Z INF |  https://mot-hai-ba.trycloudflare.com                    |"), Said::Url("https://mot-hai-ba.trycloudflare.com".into()));
        assert_eq!(cf("2026-12-25T07:00:01Z INF Registered tunnel connection connIndex=0"), Said::Ready);
        assert_eq!(cf("2026-12-25T07:00:01Z ERR Failed to request quick Tunnel"), Said::Error("Failed to request quick Tunnel".into()));
        assert_eq!(cf("2026-12-25T07:00:01Z INF Requesting new quick Tunnel on trycloudflare.com..."), Said::Nothing);
        let ng = |l| heard(Via::Ngrok, l);
        assert_eq!(ng(r#"{"addr":"http://127.0.0.1:4620","lvl":"info","msg":"started tunnel","name":"command_line","url":"https://a-b.ngrok-free.app"}"#), Said::Url("https://a-b.ngrok-free.app".into()));
        assert_eq!(ng(r#"{"err":"authentication failed ERR_NGROK_4018","lvl":"eror","msg":"failed to auth"}"#), Said::Error("authentication failed ERR_NGROK_4018".into()));
        assert_eq!(ng(r#"{"err":null,"lvl":"info","msg":"starting web service"}"#), Said::Nothing);
    }
}
