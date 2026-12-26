//! Hàng đợi chụp ảnh và mở màn của một project.
//!
//! - Mỗi lúc chỉ chạy một job; các project dùng chung thiết bị nên chờ nhau qua `Lock`.
//! - Gộp yêu cầu: màn đã có trong job đang chờ thì không thêm job mới; màn đang được chụp thì bỏ qua.
//! - Danh sách màn của job "stale"/"all" được tính lúc job bắt đầu, để luôn chụp theo code mới nhất.
use crate::capture::{OnLog, OnProgress, OpenOpts, Opened, Opts, Runner, capture, open_screen};
use crate::graph::stale;
use crate::path::Paths;
use crate::proc::Signal;
use crate::project::{Project, load_project};
use crate::util::*;
use crate::{Result, bail, devices};
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

/// Khóa chụp chung giữa các project, theo thứ tự xin.
#[derive(Default)]
pub struct Lock { q: Mutex<VecDeque<(u64, String)>>, cv: Condvar, seq: std::sync::atomic::AtomicU64 }
impl Lock {
    pub fn holder(&self) -> Option<String> { self.q.lock().unwrap().front().map(|x| x.1.clone()) }
    /// Chờ tới lượt. Trả None nếu `cancelled` thành đúng trong lúc chờ.
    pub fn acquire(self: &Arc<Self>, who: &str, cancelled: impl Fn() -> bool) -> Option<Held> {
        let id = self.seq.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let mut q = self.q.lock().unwrap();
        q.push_back((id, who.into()));
        while q.front().map(|x| x.0) != Some(id) {
            if cancelled() { q.retain(|x| x.0 != id); return None; }
            q = self.cv.wait_timeout(q, Duration::from_millis(100)).unwrap().0;
        }
        Some(Held(self.clone(), id))
    }
}
pub struct Held(Arc<Lock>, u64);
impl Drop for Held { fn drop(&mut self) { self.0.q.lock().unwrap().retain(|x| x.0 != self.1); self.0.cv.notify_all(); } }

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Mode { #[default] Screens, Stale, All, Open }
impl Mode {
    pub fn parse(s: Option<&str>) -> Self { match s { Some("stale") => Self::Stale, Some("all") => Self::All, Some("open") => Self::Open, _ => Self::Screens } }
    pub fn key(self) -> &'static str { match self { Self::Screens => "screens", Self::Stale => "stale", Self::All => "all", Self::Open => "open" } }
    fn label(self) -> &'static str { match self { Self::Screens => tr!("Recapture selected screens", "Chụp lại màn đã chọn"), Self::Stale => tr!("Capture screens that need it", "Chụp màn cần chụp lại"), Self::All => tr!("Recapture everything", "Chụp lại tất cả"), Self::Open => tr!("Open screen", "Mở màn") } }
}
#[derive(Clone, Default, Debug)]
pub struct Request { pub mode: Mode, pub screens: Vec<String>, pub label: Option<String>, pub build: bool, pub source: Option<String>, pub devices: Vec<String>, /// Source code để build và đối chiếu, khi agent làm ở worktree khác.
    pub root: Option<PathBuf> }
impl Request {
    pub fn from_json(v: &Value) -> Self {
        let l = |k: &str| v.arr(k).iter().map(text_of).collect();
        Self { mode: Mode::parse(v.str("mode")), screens: l("screens"), label: v.str("label").filter(|s| !s.is_empty()).map(str::to_string), build: truthy(v.get("build")), source: v.str("source").map(str::to_string), devices: l("devices"), root: None }
    }
}

#[derive(Clone, Debug)]
pub struct Job {
    pub id: String,
    pub mode: Mode,
    /// None: tính lúc bắt đầu chạy.
    pub screens: Option<Vec<String>>,
    extra: Vec<String>,
    pub label: Option<String>,
    pub source: String,
    pub build: bool,
    pub root: PathBuf,
    pub devices: Vec<String>,
    pub status: &'static str,
    priority: u8,
    pub created: String,
    pub started: Option<String>,
    pub finished: Option<String>,
    pub error: Option<String>,
    pub run_id: Option<String>,
    pub waiting_for: Option<String>,
    pub progress: Option<Value>,
    pub pending: Option<Vec<String>>,
    pub log: VecDeque<String>,
    signal: Signal,
}
impl Job {
    pub fn active(&self) -> bool { matches!(self.status, "queued" | "running") }
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.id, "mode": self.mode.key(), "label": self.label, "source": self.source, "build": self.build, "status": self.status, "screens": self.screens, "createdAt": self.created, "startedAt": self.started,
            "finishedAt": self.finished, "error": self.error, "runId": self.run_id, "devices": if self.devices.is_empty() { Value::Null } else { json!(self.devices) }, "progress": self.progress, "pending": self.pending,
            "waitingFor": self.waiting_for, "log": self.log.iter().skip(self.log.len().saturating_sub(60)).collect::<Vec<_>>(),
        })
    }
}

pub type Changed = Arc<dyn Fn() + Send + Sync>;
#[derive(Clone, Default)]
pub struct Config {
    /// None: để Maestro tự chọn (chỉ khi có đúng một máy).
    pub devices: Option<Vec<String>>,
    pub auto_devices: bool,
    pub workers: Option<usize>,
    pub lock: Arc<Lock>,
    pub runner: Option<Runner>,
    /// Gọi mỗi khi có job đổi trạng thái hoặc tiến độ.
    pub changed: Option<Changed>,
}
struct Inner { jobs: Vec<Job>, seq: usize, busy: bool, closed: bool, opened: Option<Opened> }
pub struct Queue { root: PathBuf, name: String, c: Config, i: Mutex<Inner> }

fn priority(m: Mode, n: usize) -> u8 { match m { Mode::Open => 0, Mode::Screens if n <= 3 => 0, Mode::All => 2, _ => 1 } }
fn union(a: &mut Vec<String>, b: impl IntoIterator<Item = String>) { for x in b { if !a.contains(&x) { a.push(x); } } }

impl Queue {
    pub fn new(root: &Path, name: &str, c: Config) -> Arc<Self> {
        Arc::new(Self { root: root.into(), name: name.into(), c, i: Mutex::new(Inner { jobs: vec![], seq: 0, busy: false, closed: false, opened: None }) })
    }
    fn changed(&self) { if let Some(f) = &self.c.changed { f() } }
    fn edit(&self, id: &str, f: impl FnOnce(&mut Job)) {
        if let Some(j) = self.i.lock().unwrap().jobs.iter_mut().find(|j| j.id == id) { f(j); }
        self.changed();
    }
    /// Mới nhất trước.
    pub fn list(&self) -> Vec<Job> { self.i.lock().unwrap().jobs.iter().rev().cloned().collect() }
    pub fn get(&self, id: &str) -> Option<Job> { self.i.lock().unwrap().jobs.iter().find(|j| j.id == id).cloned() }
    pub fn active(&self) -> bool { self.i.lock().unwrap().jobs.iter().any(Job::active) }
    /// Màn đang mở sẵn với server mock còn chạy.
    pub fn opened(&self) -> Option<String> { self.i.lock().unwrap().opened.as_ref().filter(|o| o.mock.is_some()).map(|o| o.screen.clone()) }
    pub fn close_opened(&self) { let o = self.i.lock().unwrap().opened.take(); drop(o); self.changed(); }

    /// Trả về (job, gộp vào job có sẵn, màn bỏ qua vì đang chờ chụp).
    pub fn enqueue(self: &Arc<Self>, r: Request) -> Result<(Job, bool, Vec<String>)> {
        let root = r.root.unwrap_or_else(|| self.root.clone());
        let p = load_project(&root)?;
        let mut screens = vec![];
        union(&mut screens, r.screens);
        if matches!(r.mode, Mode::Screens | Mode::Open) {
            let bad: Vec<&String> = screens.iter().filter(|s| !p.screens.contains_key(*s)).collect();
            if !bad.is_empty() { bail!("{}", trf!("No such screen: {}", "Không có màn: {}", bad.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))); }
            if screens.is_empty() { bail!("{}", tr!("At least one screen is required.", "Cần ít nhất một màn.")); }
            if r.mode == Mode::Open { screens.truncate(1); }
        }
        let build = r.build && p.app.build.is_some();
        let mut i = self.i.lock().unwrap();
        if i.closed { bail!("{}", tr!("The project was removed from the list.", "Project đã bị bỏ khỏi danh sách.")); }
        let mut skipped = vec![];
        if r.mode == Mode::Screens && !build && let Some(run) = i.jobs.iter().find(|j| j.status == "running" && j.mode != Mode::Open && !j.build && j.root == root && j.devices == r.devices) {
            let pending = run.pending.clone().unwrap_or_default();
            (skipped, screens) = screens.into_iter().partition(|s| pending.contains(s));
            if screens.is_empty() { return Ok((run.clone(), true, skipped)); }
        }
        if r.mode != Mode::Open && let Some(q) = i.jobs.iter_mut().find(|j| j.status == "queued" && j.mode != Mode::Open && j.build == build && j.root == root && j.devices == r.devices) {
            q.priority = q.priority.min(priority(r.mode, screens.len()));
            if q.mode == Mode::All || r.mode == Mode::All { (q.mode, q.screens) = (Mode::All, None); }
            else if q.mode == Mode::Stale || r.mode == Mode::Stale {
                q.mode = Mode::Stale;
                let own = q.screens.take().unwrap_or_default();
                union(&mut q.extra, own.into_iter().chain(screens));
            } else { union(q.screens.get_or_insert_default(), screens); }
            if q.label.is_none() { q.label = r.label; }
            return Ok((q.clone(), true, skipped));
        }
        i.seq += 1;
        let list = matches!(r.mode, Mode::Screens | Mode::Open).then_some(screens);
        let job = Job {
            id: format!("J-{}", i.seq), mode: r.mode, priority: priority(r.mode, list.as_ref().map_or(0, Vec::len)), screens: list, extra: vec![], label: r.label, source: r.source.unwrap_or_else(|| "viewer".into()), build, root, devices: r.devices,
            status: "queued", created: now_iso(), started: None, finished: None, error: None, run_id: None, waiting_for: None, progress: None, pending: None, log: VecDeque::new(), signal: Signal::default(),
        };
        i.jobs.push(job.clone());
        if !i.busy {
            i.busy = true;
            let me = self.clone();
            std::thread::spawn(move || me.work());
        }
        drop(i);
        self.changed();
        Ok((job, false, skipped))
    }

    pub fn cancel(&self, id: &str) -> Result<Job> {
        let mut i = self.i.lock().unwrap();
        let Some(j) = i.jobs.iter_mut().find(|j| j.id == id) else { bail!("{}", trf!("No job {id}.", "Không có job {id}.")) };
        if j.status == "queued" { (j.status, j.finished) = ("cancelled", Some(now_iso())); }
        if j.status == "running" { j.signal.abort(); }
        let j = j.clone();
        drop(i);
        self.changed();
        Ok(j)
    }
    /// Bỏ project: hủy mọi job, không nhận thêm.
    pub fn close(&self) {
        let ids: Vec<String> = { let mut i = self.i.lock().unwrap(); i.closed = true; i.jobs.iter().filter(|j| j.active()).map(|j| j.id.clone()).collect() };
        for id in ids { let _ = self.cancel(&id); }
        self.close_opened();
    }

    fn work(self: Arc<Self>) {
        loop {
            let next = {
                let mut i = self.i.lock().unwrap();
                let n = i.jobs.iter().filter(|j| j.status == "queued").min_by(|a, b| a.priority.cmp(&b.priority).then_with(|| a.created.cmp(&b.created))).map(|j| j.id.clone());
                if n.is_none() { i.busy = false; }
                n
            };
            let Some(id) = next else { return };
            let queued = || self.get(&id).is_some_and(|j| j.status == "queued");
            if let Some(h) = self.c.lock.holder() { self.edit(&id, |j| j.waiting_for = Some(h)); }
            let Some(_held) = self.c.lock.acquire(&self.name, || !queued()) else { continue };
            // Hủy ngay trước lúc bắt đầu thì thôi.
            let job = { let mut i = self.i.lock().unwrap(); i.jobs.iter_mut().find(|j| j.id == id && j.status == "queued").map(|j| { (j.status, j.started, j.waiting_for) = ("running", Some(now_iso()), None); j.clone() }) };
            let Some(job) = job else { continue };
            self.close_opened(); // job mới dùng lại thiết bị: server mock của màn đang mở không còn ý nghĩa
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| self.run(&job))).unwrap_or_else(|_| Err(crate::anyhow!("{}", tr!("Internal mflow error (panic).", "Lỗi trong mflow (panic)."))));
            self.edit(&id, |j| {
                match r { Ok(s) => j.status = s, Err(_) if j.signal.aborted() => j.status = "cancelled", Err(e) => { j.status = "failed"; j.log.push_back(format!("✗ {e}")); j.error = Some(e.to_string()); } }
                j.finished = Some(now_iso());
            });
            // Giữ 20 job gần nhất.
            let mut i = self.i.lock().unwrap();
            let mut over = i.jobs.iter().filter(|j| !j.active()).count().saturating_sub(20);
            i.jobs.retain(|j| j.active() || { let drop = over > 0; over = over.saturating_sub(1); !drop });
        }
    }

    fn screens_of(&self, p: &Project, j: &Job) -> Result<Vec<String>> {
        Ok(match j.mode {
            Mode::All => { let r = Paths::new(p); p.screens.keys().filter(|s| r.has(s)).cloned().collect() }
            Mode::Stale => { let mut l: Vec<String> = stale(p)?.keys().cloned().collect(); union(&mut l, j.extra.iter().filter(|s| p.screens.contains_key(*s)).cloned()); l }
            _ => j.screens.iter().flatten().filter(|s| p.screens.contains_key(*s)).cloned().collect(),
        })
    }
    fn run(self: &Arc<Self>, j: &Job) -> Result<&'static str> {
        let mut p = load_project(&j.root)?;
        let ids = self.screens_of(&p, j)?;
        self.edit(&j.id, |x| x.screens = Some(ids.clone()));
        if ids.is_empty() { self.edit(&j.id, |x| x.log.push_back(tr!("No screens need capturing.", "Không có màn nào cần chụp.").into())); return Ok("done"); }
        let (me, id) = (self.clone(), j.id.clone());
        let on_log: OnLog = Arc::new(move |l, lane, _| me.edit(&id, |x| {
            x.log.push_back(lane.map_or_else(|| l.to_string(), |t| format!("[{t}] {l}")));
            if x.log.len() > 400 { x.log.pop_front(); }
        }));
        let devs = if !j.devices.is_empty() { j.devices.clone() } else if self.c.auto_devices { devices::detect(&p.app.platform) } else { self.c.devices.clone().unwrap_or_default() };
        if j.mode == Mode::Open {
            self.edit(&j.id, |x| x.progress = Some(json!({ "total": 1, "done": 0, "failed": 0, "current": ids, "flows": 1 })));
            let o = open_screen(&p, &ids[0], &OpenOpts { device: devs.first().cloned(), signal: j.signal.clone(), ..Default::default() }, on_log)?;
            self.edit(&j.id, |x| x.progress = Some(json!({ "total": 1, "done": 1, "failed": 0, "current": [], "flows": 1 })));
            self.i.lock().unwrap().opened = Some(o);
            return Ok("done");
        }
        self.edit(&j.id, |x| x.progress = Some(json!({ "total": ids.len(), "done": 0, "failed": 0, "current": [], "flows": 0 })));
        let names = ids.iter().take(3).map(|s| p.screens[s].name.as_str()).collect::<Vec<_>>().join(", ");
        let auto = if j.mode == Mode::Screens { trf!("Recapture: {names}{}", "Chụp lại: {names}{}", if ids.len() > 3 { format!(" +{}", ids.len() - 3) } else { String::new() }) } else { trf!("{} ({} screen‹s›)", "{} ({} màn)", j.mode.label(), ids.len()) };
        let (me, id, total) = (self.clone(), j.id.clone(), ids.len());
        let on_progress: OnProgress = Arc::new(move |r| {
            let failed = r.failed().len();
            let now: Vec<&String> = r.current.iter().filter(|c| r.pending.contains(c) || *c == "build").collect();
            let v = json!({ "total": r.plan.get("screens").cloned().unwrap_or(json!(total)), "flows": r.plan.get("flows").cloned().unwrap_or(json!(0)), "done": r.results.len() - failed, "failed": failed, "current": now });
            me.edit(&id, |x| (x.run_id, x.pending, x.progress) = (Some(r.id.clone()), Some(r.pending.clone()), Some(v)));
        });
        let o = Opts { label: Some(j.label.clone().unwrap_or(auto)), trigger: Some(format!("job {} · {}", j.id, j.mode.label())), devices: devs, workers: self.c.workers, build: j.build, signal: j.signal.clone(), on_log: Some(on_log), on_progress: Some(on_progress), runner: self.c.runner.clone() };
        let r = capture(&mut p, &ids, &o)?;
        Ok(if r.cancelled { "cancelled" } else { "done" })
    }
}

/// Theo dõi file code của các màn (--watch): đổi thì chờ 4 giây cho lưu xong rồi chụp màn bị ảnh hưởng.
/// Đọc giờ sửa file mỗi giây nên chạy giống nhau trên mọi hệ điều hành. Dừng khi hàng đợi bị đóng.
pub fn watch(q: &Arc<Queue>, log: Arc<dyn Fn(&str) + Send + Sync>) -> Result<()> {
    let p = load_project(&q.root)?;
    let mut files: Vec<PathBuf> = p.screens.values().flat_map(|s| s.files.iter().map(|f| resolve(&q.root, f))).collect();
    files.sort();
    files.dedup();
    log(&trf!("[watch] {}: watching {} file‹s›", "[watch] {}: theo dõi {} file", q.name, files.len()));
    let q = q.clone();
    std::thread::spawn(move || {
        let read = || -> HashMap<&PathBuf, Option<f64>> { files.iter().map(|f| (f, mtime_ms(f))).collect() };
        let (mut old, mut quiet) = (read(), None::<u32>);
        while !q.i.lock().unwrap().closed {
            std::thread::sleep(Duration::from_secs(1));
            let now = read();
            if now != old { (old, quiet) = (now, Some(0)); continue; }
            quiet = quiet.map(|n| n + 1);
            if quiet == Some(4) {
                quiet = None;
                match q.enqueue(Request { mode: Mode::Stale, build: true, source: Some("watch".into()), label: Some(tr!("Captured after code changes", "Tự chụp sau khi sửa code").into()), ..Default::default() }) {
                    Ok((j, merged, _)) => log(&trf!("[watch] {}: code changed → {} {}", "[watch] {}: code đổi → {} {}", q.name, if merged { tr!("added to", "gộp vào") } else { tr!("created", "tạo") }, j.id)),
                    Err(e) => log(&format!("[watch] {}: {e}", q.name)),
                }
            }
        }
    });
    Ok(())
}
