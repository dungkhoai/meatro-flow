//! Chế độ client: làm việc với project nằm ở máy khác (máy host) qua cổng chia sẻ của máy đó (xem `share`).
//! Dữ liệu vẫn ở máy host. Máy này chỉ lưu địa chỉ kèm token (`hosts.json`) và giữ tạm ảnh đã xem.
use crate::registry::{config_dir, projects_dir};
use crate::util::*;
use crate::{Result, anyhow, bail};
use base64::Engine;
use serde_json::{Value, json};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime};

/// Phiên bản cách hai máy nói chuyện. Khác nhau thì phải cập nhật app.
pub const PROTOCOL: u64 = 1;
/// Cloudflare bản miễn phí từ chối yêu cầu lớn hơn mức này.
const CLOUDFLARE_LIMIT: u64 = 100_000_000;
/// Ảnh giữ tạm quá mức này thì bỏ ảnh lâu không xem.
const CACHE_LIMIT: u64 = 500 << 20;

/// Chuỗi ngẫu nhiên `n` byte, viết được trong link.
pub(crate) fn random(n: usize) -> String {
    let mut b = vec![0; n];
    getrandom::fill(&mut b).expect(tr!("the operating system could not provide random numbers", "hệ điều hành không cấp được số ngẫu nhiên"));
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}
/// Ghi file có token: chỉ người dùng này đọc được.
pub(crate) fn write_private(file: &Path, v: &Value) -> Result<()> {
    if let Some(d) = file.parent() { std::fs::create_dir_all(d)?; }
    let tmp = file.with_extension(format!("{}.tmp", std::process::id()));
    let _ = std::fs::remove_file(&tmp);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; o.mode(0o600); }
    o.open(&tmp)?.write_all((to_pretty(v) + "\n").as_bytes())?;
    Ok(std::fs::rename(tmp, file)?)
}

pub struct Host {
    pub id: String,
    /// Tên máy host.
    pub name: String,
    pub url: String,
    token: String,
    /// Tên mà máy host đặt cho máy này.
    pub me: String,
    http: ureq::Agent,
}
impl std::fmt::Debug for Host { fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { write!(f, "Host({}, {})", self.name, self.url) } }
impl PartialEq for Host { fn eq(&self, o: &Self) -> bool { (&self.id, &self.name, &self.url, &self.token) == (&o.id, &o.name, &o.url, &o.token) } }

fn file() -> PathBuf { config_dir().join("hosts.json") }
fn read() -> Vec<Value> { std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).map(|v| v.arr("hosts").to_vec()).unwrap_or_default() }
pub fn list_hosts() -> Vec<Arc<Host>> { read().iter().filter_map(|v| Some(Arc::new(Host::new(v.str("id")?, v.str("name")?, v.str("url")?, v.str("token")?, v.str("me").unwrap_or(""))))).collect() }
/// Một máy host đã lưu. Giữ lại giữa các lần gọi để dùng tiếp kết nối đang mở.
pub fn host(id: &str) -> Option<Arc<Host>> {
    static KEPT: std::sync::Mutex<Vec<Arc<Host>>> = std::sync::Mutex::new(vec![]);
    let now = list_hosts().into_iter().find(|h| h.id == id)?;
    let mut l = KEPT.lock().unwrap();
    if let Some(h) = l.iter().find(|h| **h == now) { return Some(h.clone()); }
    l.retain(|h| h.id != id);
    l.push(now.clone());
    Some(now)
}
/// Bỏ máy host khỏi danh sách, kèm ảnh giữ tạm của nó.
pub fn forget(id: &str) -> Result<()> {
    write_private(&file(), &json!({ "hosts": read().into_iter().filter(|h| h.str("id") != Some(id)).collect::<Vec<_>>() }))?;
    let _ = std::fs::remove_dir_all(cache_dir().join(slug(id, '-')));
    Ok(())
}
fn cache_dir() -> PathBuf { projects_dir().with_file_name("remote") }

/// `https://…/#token` → (địa chỉ, token). Ô token điền riêng thì dùng ô đó.
pub fn parse_link(link: &str, token: &str) -> Result<(String, String)> {
    let (url, tail) = link.trim().split_once('#').unwrap_or((link.trim(), ""));
    let token = if token.trim().is_empty() { tail.trim() } else { token.trim() };
    let url = url.trim_end_matches('/');
    if url.is_empty() { bail!("{}", tr!("Paste the link sent by the host.", "Dán link mà máy host gửi.")); }
    let url = if url.contains("://") { url.to_string() } else { format!("http://{url}") };
    if !url::Url::parse(&url).is_ok_and(|u| matches!(u.scheme(), "http" | "https") && u.host().is_some()) { bail!("{}", tr!("This address is not valid. Links look like https://…/#token", "Địa chỉ không đúng. Link có dạng https://…/#token")); }
    if token.is_empty() || !token.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b)) { bail!("{}", tr!("The token is missing, or the link was cut off after the # sign.", "Thiếu token, hoặc link bị cắt mất phần sau dấu #.")); }
    Ok((url, token.into()))
}

/// Thử kết nối rồi lưu lại. Máy host đã có trong danh sách (link mới, token mới) thì cập nhật, không thêm lần nữa.
pub fn connect(link: &str, token: &str) -> Result<Arc<Host>> {
    let (url, token) = parse_link(link, token)?;
    let i = Host::new("", "", &url, &token, "").json("GET", "/api/info", None)?;
    if i.str("app") != Some("meatro-flow") { bail!("{}", tr!("This address is not a Meatro Flow host.", "Địa chỉ này không phải máy host Meatro Flow.")); }
    match i["share"].as_u64() {
        Some(PROTOCOL) => {}
        Some(v) if v > PROTOCOL => bail!("{}", trf!("The host runs a newer version ({}). Update the app on this computer.", "Máy host dùng bản mới hơn ({}). Cập nhật app trên máy này.", i.str("version").unwrap_or("?"))),
        Some(_) => bail!("{}", trf!("The host runs an older version ({}). Ask for the app there to be updated.", "Máy host dùng bản cũ ({}). Nhờ cập nhật app trên máy đó.", i.str("version").unwrap_or("?"))),
        None => bail!("{}", tr!("This address is not a sharing port. Ask the host for a new link.", "Địa chỉ này không phải cổng chia sẻ. Xin lại link từ máy host.")),
    }
    let (id, name, me) = (i.str("host").unwrap_or(&url), i.str("name").unwrap_or(tr!("Host", "Máy host")), i.str("guest").unwrap_or(""));
    let new = json!({ "id": id, "name": name, "url": url, "token": token, "me": me });
    let mut l = read();
    match l.iter_mut().find(|h| h.str("id") == Some(id)) { Some(h) => *h = new, None => l.push(new) }
    write_private(&file(), &json!({ "hosts": l }))?;
    Ok(Arc::new(Host::new(id, name, &url, &token, me)))
}

const SHORT: Duration = Duration::from_secs(25);
impl Host {
    fn new(id: &str, name: &str, url: &str, token: &str, me: &str) -> Self {
        let http = ureq::Agent::config_builder().timeout_connect(Some(Duration::from_secs(8))).http_status_as_error(false).max_redirects(0).max_idle_connections_per_host(8).user_agent(format!("meatro-flow/{}", crate::kit::VERSION)).build().into();
        Self { id: id.into(), name: name.into(), url: url.into(), token: token.into(), me: me.into(), http }
    }
    pub fn tunnel(&self) -> bool { self.url.starts_with("https://") }
    /// Nơi giữ tạm ảnh của một project.
    pub fn cache(&self, project: &str) -> PathBuf { cache_dir().join(slug(&self.id, '-')).join(slug(project, '-')) }

    fn send(&self, method: &str, path: &str, body: impl ureq::AsSendBody, size: Option<u64>, limit: Duration) -> Result<ureq::http::Response<ureq::Body>> {
        let mut r = ureq::http::Request::builder().method(method).uri(format!("{}{path}", self.url)).header("authorization", format!("Bearer {}", self.token))
            .header("accept-encoding", "gzip").header("ngrok-skip-browser-warning", "1").header("content-type", "application/json");
        if let Some(n) = size { r = r.header("content-length", n); }
        let r = self.http.configure_request(r.body(body)?).timeout_global(Some(limit)).build();
        let r = self.http.run(r).map_err(|e| anyhow!("{}", trf!("Could not connect to the host{}. {}", "Không nối được tới máy host{}. {}", if self.name.is_empty() { String::new() } else { format!(" {}", self.name) }, match e {
            ureq::Error::Timeout(_) => tr!("It took too long to answer.", "Chờ quá lâu không thấy trả lời.").into(),
            ureq::Error::HostNotFound if self.url.contains(".trycloudflare.com") => tr!("If the link is new, wait half a minute and try again. If it is old, ask for a new one: Cloudflare changes the address every time hosting starts.", "Link vừa tạo thì đợi nửa phút rồi thử lại. Link cũ thì xin link mới, vì Cloudflare đổi địa chỉ mỗi lần bật host.").into(),
            ureq::Error::HostNotFound => tr!("The address was not found.", "Không tìm thấy địa chỉ này.").into(),
            ureq::Error::Io(e) if e.kind() == std::io::ErrorKind::ConnectionRefused => tr!("Hosting is not on at that computer.", "Máy đó chưa bật host.").into(),
            e => e.to_string(),
        })))?;
        if r.status().is_success() { return Ok(r); }
        let status = r.status().as_u16();
        // Lỗi của app là JSON {error}. Trang lỗi của tunnel là HTML hoặc chữ.
        let text = text(r).unwrap_or_default();
        if let Some(e) = serde_json::from_str::<Value>(&text).ok().and_then(|v| v.str("error").map(str::to_string)) { bail!(e); }
        match status {
            413 => bail!("{}", tr!("The file is over the tunnel's size limit.", "File quá lớn so với giới hạn của tunnel.")),
            429 => bail!("{}", tr!("The tunnel is overloaded or out of quota. Try again later.", "Tunnel đang quá tải hoặc hết hạn mức. Thử lại sau.")),
            _ if text.contains("ERR_NGROK") => bail!("{}", trf!("ngrok reported error {}. Ask the host to check.", "ngrok báo lỗi {}. Nhờ máy host kiểm tra.", text.split("ERR_NGROK").nth(1).map(|t| format!("ERR_NGROK{}", t.chars().take_while(|c| c.is_ascii_digit() || *c == '_').collect::<String>())).unwrap_or_default())),
            502..=504 | 520..=530 => bail!("{}", tr!("The host is off or the tunnel is closed.", "Máy host đang tắt hoặc tunnel đã đóng.")),
            s => bail!("{}", trf!("The host answered with error {s}.", "Máy host trả lời lỗi {s}.")),
        }
    }
    pub fn json(&self, method: &str, path: &str, body: Option<&Value>) -> Result<Value> { self.json_in(method, path, body, SHORT) }
    fn json_in(&self, method: &str, path: &str, body: Option<&Value>, limit: Duration) -> Result<Value> {
        let r = self.send(method, path, body.map(|b| b.to_string()).unwrap_or_default().as_bytes(), None, limit)?;
        serde_json::from_str(&text(r)?).map_err(|_| anyhow!("{}", tr!("This address is not a Meatro Flow host.", "Địa chỉ này không phải máy host Meatro Flow.")))
    }
    /// Các project máy host chia sẻ, kèm tóm tắt.
    pub fn projects(&self) -> Result<Vec<Value>> { Ok(self.json("GET", "/api/projects", None)?.arr("projects").to_vec()) }
    /// Chờ tới khi dữ liệu khác `since` (hoặc hết giờ), trả dấu mới. Giữ một yêu cầu lâu thay vì hỏi liên tục, vì tunnel miễn phí tính theo số yêu cầu.
    pub fn wait(&self, project: &str, since: &str) -> Result<String> {
        let v = self.json_in("GET", &format!("/p/{project}/api/wait?since={since}"), None, crate::share::HOLD + SHORT)?;
        v.str("stamp").map(str::to_string).ok_or_else(|| anyhow!("{}", tr!("The host sent an unexpected answer.", "Máy host trả lời không đúng.")))
    }
    /// Gửi ảnh, video. `query`: name, version, screen, author, from, t.
    pub fn upload(&self, project: &str, file: &Path, query: &[(&str, String)]) -> Result<Value> {
        let f = std::fs::File::open(file)?;
        let n = f.metadata()?.len();
        if n > CLOUDFLARE_LIMIT && self.url.contains(".trycloudflare.com") { bail!("{}", trf!("The file is {}, over Cloudflare's 100 MB limit. Shorten it, or connect over the local network.", "File {} vượt mức 100 MB của Cloudflare. Cắt ngắn, hoặc nối qua mạng nội bộ.", crate::storage::fmt_bytes(n))); }
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs(query.iter().filter(|x| !x.1.is_empty())).finish();
        let r = self.send("POST", &format!("/p/{project}/api/qc?{q}"), f, Some(n), Duration::from_secs(1800))?;
        Ok(serde_json::from_str(&text(r)?)?)
    }
    /// Tải ảnh, video, log về chỗ giữ tạm. `url` như trong dữ liệu project; nội dung đổi thì url đổi nên file đã có là dùng luôn.
    pub fn fetch(&self, project: &str, url: &str) -> Result<PathBuf> {
        let ext = url.split('?').next().unwrap_or("").rsplit('.').next().filter(|e| e.len() < 6 && e.bytes().all(|b| b.is_ascii_alphanumeric())).unwrap_or("bin");
        let dir = self.cache(project);
        let f = dir.join(format!("{}.{ext}", sha1_hex(url)));
        if f.exists() { let _ = std::fs::File::options().append(true).open(&f).and_then(|x| x.set_modified(SystemTime::now())); return Ok(f); }
        let r = self.send("GET", &format!("/p/{project}/{url}"), (), None, Duration::from_secs(900))?;
        std::fs::create_dir_all(&dir)?;
        let part = dir.join(format!("{}.part", random(9)));
        let done = (|| { std::io::copy(&mut body(r), &mut std::fs::File::create(&part)?)?; std::fs::rename(&part, &f) })();
        if let Err(e) = done { let _ = std::fs::remove_file(part); bail!("{}", trf!("The download was cut off: {e}", "Tải file bị ngắt giữa chừng: {e}")); }
        Ok(f)
    }
}
fn body(r: ureq::http::Response<ureq::Body>) -> Box<dyn Read> {
    let gz = r.headers().get("content-encoding").is_some_and(|v| v == "gzip");
    let b = r.into_body().into_reader();
    if gz { Box::new(flate2::read::GzDecoder::new(b)) } else { Box::new(b) }
}
fn text(r: ureq::http::Response<ureq::Body>) -> Result<String> {
    let mut s = String::new();
    body(r).take(200 << 20).read_to_string(&mut s).map_err(|e| anyhow!("{}", trf!("The connection to the host was lost: {e}", "Mất kết nối tới máy host giữa chừng: {e}")))?;
    Ok(s)
}

/// Bỏ ảnh giữ tạm lâu không xem khi tổng vượt mức.
pub fn trim_cache() {
    let mut l: Vec<(SystemTime, u64, PathBuf)> = walk(&cache_dir()).into_iter().filter_map(|f| { let m = f.metadata().ok()?; Some((m.modified().ok()?, m.len(), f)) }).collect();
    let mut total: u64 = l.iter().map(|x| x.1).sum();
    l.sort();
    for (_, n, f) in l { if total <= CACHE_LIMIT { break; } if std::fs::remove_file(f).is_ok() { total -= n; } }
}
