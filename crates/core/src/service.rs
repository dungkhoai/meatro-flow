//! Phần lõi đang chạy của app: hàng đợi chụp của từng project, tin nhắn với agent, thiết bị.
//! Giao diện desktop gọi thẳng; viewer web và agent đi qua `http` và `mcp`.
use crate::hub::{Hub, OnMessage};
use crate::jobs::{Changed, Config, Job, Lock, Mode, Queue, Request, watch};
use crate::capture::Runner;
use crate::project::{Project, load_project};
use crate::registry::{Entry, add_project, config_dir, get_project, list_projects, locate};
use crate::share::Share;
use crate::util::*;
use crate::versions::list_runs;
use crate::{Result, bail, devices};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

#[derive(Clone, Default)]
pub struct Options {
    /// Cho chụp ảnh. Chụp điều khiển thiết bị và xóa dữ liệu app nên chỉ bật khi được yêu cầu.
    pub jobs: bool,
    pub watch: bool,
    /// Chỉ dùng các máy này. None: hỏi khi có nhiều máy.
    pub devices: Option<Vec<String>>,
    /// Chia cho mọi máy đang nối.
    pub auto_devices: bool,
    pub workers: Option<usize>,
    pub runner: Option<Runner>,
    /// Thay adb/simctl khi test.
    pub list_devices: Option<fn(&str) -> Vec<String>>,
    /// Nơi lưu tin nhắn với agent. Hai app cùng chạy thì không được dùng chung.
    pub agent_dir: Option<std::path::PathBuf>,
    pub on_message: Option<OnMessage>,
    pub on_jobs: Option<Changed>,
}
pub struct Service { pub hub: Hub, pub o: Options, lock: Arc<Lock>, queues: Mutex<HashMap<String, Arc<Queue>>>, share: std::sync::OnceLock<std::sync::Weak<Share>> }

/// Kết quả agent xin chụp: chạy luôn, hoặc chờ người dùng duyệt.
pub enum Asked { Job(String), Message(String) }

impl Service {
    pub fn new(o: Options) -> Arc<Self> {
        let s = Arc::new(Self { hub: Hub::new(o.agent_dir.clone().unwrap_or_else(|| config_dir().join("agent")), o.on_message.clone()), o, lock: Arc::default(), queues: Mutex::default(), share: Default::default() });
        if s.o.watch { for p in list_projects() { if !p.missing() { s.queue(&p); } } }
        s
    }
    /// Chế độ host của app này. None: chạy bằng `mflow serve`, không có chế độ host.
    pub fn share(&self) -> Option<Arc<Share>> { self.share.get()?.upgrade() }
    pub(crate) fn set_share(&self, s: &Arc<Share>) { let _ = self.share.set(Arc::downgrade(s)); }
    /// Hàng đợi của project; None khi đang tắt chụp. Mỗi project một hàng đợi, dùng chung thiết bị nên chạy lần lượt.
    pub fn queue(&self, e: &Entry) -> Option<Arc<Queue>> {
        if !self.o.jobs || e.host.is_some() { return None; }
        let mut q = self.queues.lock().unwrap();
        Some(q.entry(e.id.clone()).or_insert_with(|| {
            let q = Queue::new(&e.root, &e.name, Config { devices: self.o.devices.clone(), auto_devices: self.o.auto_devices, workers: self.o.workers, lock: self.lock.clone(), runner: self.o.runner.clone(), changed: self.o.on_jobs.clone() });
            if self.o.watch && let Err(x) = watch(&q, Arc::new(|l| println!("{l}"))) { eprintln!("[watch] {}: {x}", e.name); }
            q
        }).clone())
    }
    pub fn jobs(&self, id: &str) -> Vec<Job> { let q = self.queues.lock().unwrap().get(id).cloned(); q.map(|q| q.list()).unwrap_or_default() }
    /// Tên project đang chụp.
    pub fn capturing(&self) -> Option<String> { self.lock.holder() }
    pub fn close_project(&self, id: &str) { let q = self.queues.lock().unwrap().remove(id); if let Some(q) = q { q.close(); } }
/// Tắt lõi: hủy job đang chạy rồi chờ Maestro dừng và lượt chụp dở được ghi lại (tối đa 8 giây).
    pub fn close(&self) {
        let l: Vec<Arc<Queue>> = self.queues.lock().unwrap().drain().map(|x| x.1).collect();
        for q in &l { q.close(); }
        let end = std::time::Instant::now() + std::time::Duration::from_secs(8);
        while std::time::Instant::now() < end && l.iter().any(|q| q.list().iter().any(|j| j.active())) { std::thread::sleep(std::time::Duration::from_millis(40)); }
    }

    pub fn devices(&self, platform: &str) -> Vec<String> {
        if platform == "web" { return vec![]; }
        if let Some(d) = &self.o.devices { return d.clone(); }
        self.o.list_devices.map_or_else(|| devices::detect(platform), |f| f(platform))
    }

    /// Người dùng bấm chụp hoặc mở màn.
    pub fn enqueue(&self, e: &Entry, mut r: Request) -> Result<(Job, bool, Vec<String>)> {
        let Some(q) = self.queue(e) else { bail!("{}", tr!("Capture jobs are off. Run: mflow serve --jobs", "Job chụp ảnh đang tắt. Chạy: mflow serve --jobs")) };
        r.root = Some(e.root.clone());
        let platform = load_project(&e.root)?.app.platform;
        // Chụp xóa dữ liệu app: nhiều máy đang nối thì phải nói rõ máy nào, không để Maestro tự chọn.
        if platform != "web" && self.o.devices.is_none() && !self.o.auto_devices {
            let l = self.devices(&platform);
            if r.devices.is_empty() && l.len() > 1 { bail!("{}", tr!("Several devices are connected. Choose the ones to capture on.", "Có nhiều máy đang nối. Chọn máy để chụp.")); }
            if r.devices.iter().any(|d| !l.contains(d)) { bail!("{}", tr!("The selected device is no longer connected.", "Máy đã chọn không còn kết nối.")); }
        }
        q.enqueue(r)
    }
    fn agent_job(&self, e: &Entry, capture: &Value, device: Option<&str>) -> Result<String> {
        let Some(q) = self.queue(e) else { bail!("{}", tr!("Capturing is off. Open the Meatro Flow app or run: mflow serve --jobs", "Chụp ảnh đang tắt. Mở app Meatro Flow hoặc chạy: mflow serve --jobs")) };
        let mut r = Request::from_json(capture);
        if r.mode == Mode::Open { r.mode = Mode::Screens; }
        (r.source, r.devices) = (Some("agent".into()), device.map(str::to_string).into_iter().collect());
        r.root = Some(capture.str("root").map(std::path::PathBuf::from).filter(|d| d.is_dir()).unwrap_or_else(|| e.root.clone()));
        Ok(q.enqueue(r)?.0.id)
    }
    /// Agent xin chụp: web chạy luôn (không đụng thiết bị); app native hỏi người dùng, trừ khi họ đã cho phép máy đó.
    pub fn request_capture(&self, e: &Entry, p: &Project, mut capture: Value, count: usize, reason: Option<&str>, agent: &str) -> Result<Asked> {
        capture["root"] = json!(e.root); // agent có thể đang làm ở worktree khác với source app đang mở
        if !self.o.jobs { bail!("{}", tr!("Capturing is off (the server runs without --jobs). Ask the user to open the Meatro Flow app, or run: mflow serve --jobs", "Chụp ảnh đang tắt (server chạy không có --jobs). Nhờ người dùng mở app Meatro Flow, hoặc chạy: mflow serve --jobs")); }
        if p.app.is_web() { return Ok(Asked::Job(self.agent_job(e, &capture, None)?)); }
        let l = self.devices(&p.app.platform);
        if l.is_empty() { bail!("{}", trf!("No {} device found. Ask the user to start an emulator/simulator or plug in a device, then call again.", "Không thấy thiết bị {} nào. Nhờ người dùng mở emulator/simulator hoặc cắm máy rồi gọi lại.", if p.app.platform == "ios" { "iOS" } else { "Android" })); }
        if let Some(d) = self.hub.allowed(&e.id).filter(|d| l.contains(d)) { return Ok(Asked::Job(self.agent_job(e, &capture, Some(&d))?)); }
        let m = self.hub.ask(&e.id, json!({ "kind": "approval", "text": reason.unwrap_or(""), "capture": compact(capture), "count": count, "devices": l, "agent": agent }))?;
        Ok(Asked::Message(m.str("id").unwrap_or("").into()))
    }
    /// Người dùng trả lời câu hỏi hoặc duyệt chụp. remember: lần sau chụp trên máy này không hỏi lại.
    pub fn answer(&self, e: &Entry, id: &str, answer: &str, decline: bool, remember: bool) -> Result<Value> {
        if let Some(m) = self.hub.get(&e.id, id).filter(|m| m.str("kind") == Some("approval") && m.str("status") == Some("pending") && !decline) {
            if !m.arr("devices").iter().any(|d| d.as_str() == Some(answer)) { bail!("{}", tr!("Choose a device from the list.", "Chọn một thiết bị trong danh sách.")); }
            let job = self.agent_job(e, &m["capture"], Some(answer))?;
            self.hub.update(&e.id, id, json!({ "job": job }))?;
            if remember { self.hub.allow(&e.id, Some(answer)); }
        }
        self.hub.answer(&e.id, id, answer, decline)
    }

    /// Tóm tắt một project cho trang chọn project.
    pub fn summary(&self, e: &Entry) -> Value {
        let mut v = e.to_json();
        v["missing"] = json!(e.missing());
        if e.missing() { return v; }
        let p = match load_project(&e.root) { Ok(p) => p, Err(x) => { v["error"] = json!(x.to_string()); return v } };
        let count = |l: &[&str]| p.notes.iter().filter(|n| n.str("status").is_some_and(|s| l.contains(&s))).count();
        (v["name"], v["platform"], v["appId"]) = (json!(p.app.name), json!(p.app.platform), json!(p.app.id.as_ref().or(p.app.url.as_ref())));
        (v["screens"], v["open"], v["review"]) = (json!(p.screens.len()), json!(count(&["open", "in_progress"])), json!(count(&["review"])));
        v["lastRun"] = list_runs(&p, 1).first().map_or(Value::Null, |r| json!({ "id": r["id"], "label": r["label"], "startedAt": r["startedAt"], "counts": r["counts"] }));
        v
    }
}

/// Tìm project theo id hoặc đường dẫn. `root` trả về là source ở đúng đường dẫn đó (worktree, bản clone), dữ liệu thì dùng chung.
pub fn resolve_project(r: Option<&str>) -> Result<Entry> {
    let all: Vec<Entry> = list_projects().into_iter().filter(|p| !p.missing()).collect();
    let roots = |l: &[&Entry]| l.iter().map(|p| p.root.display().to_string()).collect::<Vec<_>>().join(", ");
    let Some(r) = r.filter(|r| !r.is_empty()) else {
        if all.len() == 1 { return Ok(all[0].clone()); }
        bail!("{}", trf!("`project` is required (path of the app folder).{}", "Cần `project` (đường dẫn thư mục app).{}", if all.is_empty() { String::new() } else { trf!(" Available: {}", " Đang có: {}", roots(&all.iter().collect::<Vec<_>>())) }));
    };
    if let Some(e) = get_project(r) { return Ok(e); }
    let path = std::path::Path::new(r);
    if !path.is_absolute() { bail!("{}", trf!("No project \"{r}\". Pass the absolute path of the app folder, or an id from list_projects.", "Không có project \"{r}\". Truyền đường dẫn tuyệt đối tới thư mục app, hoặc id từ list_projects.")); }
    if let Some(p) = locate(path) {
        return match p.entry {
            // Source đã ghi trong danh sách không còn: dùng luôn chỗ agent đang làm.
            Some(e) if e.root.is_dir() => Ok(e.at(p.root)),
            _ => add_project(&p.root),
        };
    }
    // Agent mở ở gốc monorepo, app nằm trong thư mục con đã có trong danh sách.
    let inside = crate::registry::inside(&normalize(path));
    match inside.len() {
        1 => Ok(inside[0].clone()),
        0 => bail!("{}", trf!("{r} is not in Meatro Flow yet. If the user wants to integrate Meatro Flow, read guide topic \"setup\" and call init_project.", "{r} chưa có trong Meatro Flow. Người dùng muốn tích hợp Meatro Flow thì đọc guide topic \"setup\" rồi gọi init_project.")),
        _ => bail!("{}", trf!("{r} contains several projects, choose one: {}", "Trong {r} có nhiều project, chọn một: {}", roots(&inside.iter().collect::<Vec<_>>()))),
    }
}
