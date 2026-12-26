//! Chạy Maestro: chụp lại nhiều màn trong một lượt, hoặc mở app tới một màn rồi dừng để thao tác tay.
//!
//! Lượt chụp nhanh nhất có thể trên một máy: gộp màn dọc đường vào một flow, mọi flow của một làn chạy trong một lần
//! gọi Maestro, ảnh được ghi ngay khi chụp xong. Nhiều thiết bị (hoặc nhiều trình duyệt với app web) thì các làn chạy song song.
use crate::mock::{mock_key, mock_sets};
use crate::mock_server::{Log, Mock};
use crate::path::{FlowOpts, Route, build_flow, find_path, path_to_text, plan_flows, requires_on_path, session_key, shell_subflows};
use crate::proc::{Signal, maestro, maestro_missing, run_lines, shell};
use crate::project::{Project, decl_hash, save_notes, try_capture_lock, write_snapshots};
use crate::util::*;
use crate::versions::{Region, Run, Shots, diff_versions, migrate_version_names, prune_run_artifacts, prune_runs, read_failure, read_shots, record_shot};
use crate::{Result, anyhow, bail, storage};
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Dòng log từ đâu: kết quả của mflow, hay log của Maestro / lệnh build.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Src { Mflow, Maestro, Shell }
/// (dòng, làn chạy, nguồn)
pub type OnLog = Arc<dyn Fn(&str, Option<&str>, Src) + Send + Sync>;
pub type OnProgress = Arc<dyn Fn(&Run) + Send + Sync>;

/// Một lần gọi Maestro cho nhiều flow.
pub struct Call<'a> {
    pub files: &'a [PathBuf],
    pub flows: &'a [LaneFlow],
    pub device: Option<&'a str>,
    pub headless: bool,
    pub screen_size: Option<&'a str>,
    pub output_dir: &'a Path,
    pub on_log: &'a (dyn Fn(&str) + Sync),
    pub signal: &'a Signal,
}
/// Thay Maestro khi test.
pub type Runner = Arc<dyn Fn(&Call) -> Result<bool> + Send + Sync>;

#[derive(Clone, Default)]
pub struct Opts {
    pub label: Option<String>,
    pub trigger: Option<String>,
    pub devices: Vec<String>,
    pub workers: Option<usize>,
    pub build: bool,
    pub signal: Signal,
    pub on_log: Option<OnLog>,
    pub on_progress: Option<OnProgress>,
    pub runner: Option<Runner>,
}

#[derive(Clone, Debug)]
pub struct LaneFlow {
    pub target: String,
    pub route: Route,
    pub screens: Vec<String>,
    /// Mở lại app không xóa dữ liệu, bỏ qua các subflow `keep` mà flow trước đã chạy.
    pub continue_session: bool,
    cost: f64,
    tag: Option<String>,
    shot_times: Vec<f64>,
    retrying: bool,
}
/// Tên ảnh của một màn trong flow: Maestro chỉ cho ghi tên tương đối trong thư mục output.
pub fn shot_name(target: &str, screen: &str) -> String { format!("mflow-shot-{target}-{screen}") }

fn run_maestro(c: &Call) -> Result<bool> {
    let mut cmd = maestro()?;
    if let Some(d) = c.device { cmd.args(["--device", d]); }
    cmd.arg("test");
    if c.headless { cmd.arg("--headless"); }
    if let Some(s) = c.screen_size { cmd.args(["--screen-size", s]); }
    // cwd = thư mục output: Maestro cũ ghi ảnh vào cwd, bản mới vào <output>/.../takeScreenshot/.
    cmd.arg("--test-output-dir").arg(c.output_dir).args(c.files).current_dir(c.output_dir);
    run_lines(cmd, c.signal, c.on_log).map_err(maestro_missing)
}

/// Chia flow cho các làn: flow lâu nhất trước, vào làn đang rảnh nhất.
fn assign_lanes(mut flows: Vec<LaneFlow>, n: usize) -> Vec<Vec<LaneFlow>> {
    flows.sort_by(|a, b| b.cost.total_cmp(&a.cost));
    let mut lanes: Vec<(f64, Vec<LaneFlow>)> = vec![(0.0, vec![]); n.max(1)];
    for f in flows {
        let k = (0..lanes.len()).fold(0, |m, i| if lanes[i].0 < lanes[m].0 { i } else { m });
        lanes[k].0 += f.cost;
        lanes[k].1.push(f);
    }
    lanes.into_iter().map(|l| l.1).filter(|l| !l.is_empty()).collect()
}

/// Các flow chỉ cần cùng nhóm subflow keep (vd. login) đứng liền nhau; flow sau trong nhóm dùng lại phiên.
/// Trả về số flow dùng lại phiên.
pub fn order_for_sessions(p: &Project, lane: &mut Vec<LaneFlow>) -> usize {
    let mut groups: Vec<(Option<String>, Vec<LaneFlow>)> = vec![];
    for f in lane.drain(..) {
        let k = session_key(p, &f.route);
        match groups.iter_mut().find(|g| k.is_some() && g.0 == k) { Some(g) => g.1.push(f), None => groups.push((k, vec![f])) }
    }
    let mut reused = 0;
    for (k, l) in groups {
        for (i, mut f) in l.into_iter().enumerate() {
            f.continue_session = k.is_some() && i > 0;
            reused += f.continue_session as usize;
            lane.push(f);
        }
    }
    reused
}
pub fn lane_flows(p: &Project, ids: &[String]) -> (Vec<LaneFlow>, Vec<crate::path::Skipped>) {
    let (flows, skipped) = plan_flows(p, ids);
    // Ước lượng thời gian theo số bước, để chia đều cho các làn.
    (flows.into_iter().map(|f| LaneFlow { cost: 4000.0 + 2500.0 * (f.route.hops.len() + f.screens.len()) as f64, target: f.target, route: f.route, screens: f.screens, continue_session: false, tag: None, shot_times: vec![], retrying: false }).collect(), skipped)
}

/// Phần chung của lượt chụp, các làn cùng ghi vào.
struct State {
    p: Project,
    run: Run,
    shots: Shots,
    notes_touched: bool,
    current: Vec<Vec<String>>,
    tags: usize,
}
struct Lane { flows: Vec<LaneFlow>, done: HashSet<(String, String)>, active: Option<usize>, out: PathBuf }
impl Lane {
    fn pending(&self, f: &LaneFlow) -> Vec<String> { f.screens.iter().filter(|s| !self.done.contains(&(f.target.clone(), s.to_string()))).cloned().collect() }
}

struct Ctx<'a> {
    st: Mutex<State>,
    o: &'a Opts,
    mock: Option<Mock>,
    t0: f64,
    /// Bản chỉ đọc: khai báo màn không đổi trong lúc chụp (task thì đổi, nằm trong State).
    p: &'a Project,
}
impl Ctx<'_> {
    fn log(&self, l: &str, lane: Option<&str>, src: Src) { if let Some(f) = &self.o.on_log { f(l, lane, src) } }
    fn say(&self, l: &str) { self.log(l, None, Src::Mflow) }
    fn progress(&self, st: &State) { if let Some(f) = &self.o.on_progress { f(&st.run) } }

    /// API màn đã gọi: các lời gọi của flow từ lúc chụp màn trước (trong cùng flow) tới lúc chụp màn này.
    fn apis(&self, f: &mut LaneFlow, file: &Path) -> Option<Value> {
        let (m, tag) = (self.mock.as_ref()?, f.tag.as_ref()?);
        let at = mtime_ms(file)?;
        let prev = f.shot_times.iter().copied().filter(|t| *t < at).fold(0.0, f64::max);
        f.shot_times.push(at);
        let (mut seen, mut out) = (HashSet::new(), vec![]);
        for (t, method, path, mock, when) in &m.server.traffic().calls {
            if t == tag && *when > prev && *when <= at + 50.0 && seen.insert((method.clone(), path.clone())) { out.push(json!({ "method": method, "path": path, "mock": mock })); }
        }
        Some(json!(out))
    }

    fn record(&self, screen: &str, file: &Path, f: &mut LaneFlow) -> Result<()> {
        let at = now_iso();
        let apis = self.apis(f, file);
        let mut guard = self.st.lock().unwrap();
        let st = &mut *guard;
        let commit = st.run.git.as_ref().and_then(|g| g.str("commit")).map(str::to_string);
        let r = record_shot(&st.p, &mut st.shots, screen, file, Some(&st.run.id), commit.as_deref(), &at)?;
        if let Some(a) = apis { st.shots[screen]["apis"] = a; } // mflow show <màn>: màn này dùng những file mock nào
        if let Some(s) = st.p.screens.get(screen) { st.shots[screen]["decl"] = json!(decl_hash(s)); } // để --stale biết khai báo đổi
        write_snapshots(&st.p, &st.shots)?;
        if r.status == "changed" { self.move_to_review(st, screen, r.from, r.v, &at); }
        let pct = r.diff.as_ref().and_then(|d| d.f64("ratio")).map(|x| trf!(" ({:.2}% of pixels differ)", " ({:.2}% pixel khác)", x * 100.0)).unwrap_or_default();
        self.say(&match r.status {
            "new" => trf!("✓ {screen}: first screenshot (v1)", "✓ {screen}: ảnh đầu tiên (v1)"),
            "changed" => format!("✓ {screen}: v{} → v{}{pct}", r.from.unwrap_or(0), r.v),
            _ => trf!("✓ {screen}: unchanged (v{})", "✓ {screen}: không đổi (v{})", r.v),
        });
        let mut x = json!({ "screen": screen, "status": r.status, "v": r.v, "from": r.from, "diff": r.diff, "ms": (now_ms() - self.t0) as u64, "flow": f.target });
        if f.retrying { x["retried"] = json!(true); }
        st.run.results.push(x);
        st.run.pending.retain(|p| p != screen);
        self.progress(st);
        Ok(())
    }
    /// Task đang mở của màn chuyển sang "chờ kiểm tra" vì đã có ảnh mới.
    fn move_to_review(&self, st: &mut State, screen: &str, from: Option<u64>, to: u64, at: &str) {
        for k in 0..st.p.notes.len() {
            let n = &st.p.notes[k];
            if n.str("screen") != Some(screen) || !matches!(n.str("status"), Some("open" | "in_progress")) { continue; }
            let region = n.get("region").filter(|_| n.get("image").is_none()).and_then(Region::from_json);
            let changed = region.zip(from).and_then(|(r, f)| diff_versions(&st.p, screen, Some(&format!("v{f}")), Some(&format!("v{to}")), false, &[r]).ok()).and_then(|d| d.pointer("/regions/0").and_then(Value::as_f64));
            let mut rv = json!({ "run": st.run.id, "from": from, "to": to });
            if let Some(c) = changed { rv["regionChanged"] = json!(c > 0.002); }
            let n = &mut st.p.notes[k];
            (n["status"], n["updated"], n["review"]) = (json!("review"), json!(format!("{}Z", &at[..19])), rv);
            st.notes_touched = true;
        }
    }
    fn fail(&self, st: &mut State, screens: &[String], x: impl Fn(&str) -> Value) {
        for s in screens { st.run.results.push(x(s)); }
        st.run.pending.retain(|p| !screens.contains(p));
    }
    /// Mỗi lần sinh flow một mã mới (lần chạy lại cũng vậy).
    fn new_tag(&self) -> Option<String> {
        self.mock.as_ref()?;
        let mut st = self.st.lock().unwrap();
        st.tags += 1;
        Some(format!("f{}", st.tags))
    }
    fn write_flow(&self, file: &Path, f: &LaneFlow, screens: &[String], cont: bool) -> Result<()> {
        let base = self.mock.as_ref().map(Mock::base);
        let shots: HashMap<String, String> = screens.iter().map(|s| (s.clone(), shot_name(&f.target, s))).collect();
        Ok(std::fs::write(file, build_flow(self.p, &f.route, &FlowOpts { shots, name: Some(format!("mflow-{}", f.target)), continue_session: cont, mock_base: base.as_deref(), mock_tag: f.tag.as_deref() })?)?)
    }
    /// Lệnh shell; lỗi thì in 30 dòng cuối để thấy lý do mà không phải đọc cả log build.
    fn shell(&self, cmd: &str, lane: &str, env: &[(&str, String)]) -> bool {
        let tail = Mutex::new(std::collections::VecDeque::new());
        let mut c = shell(cmd, &self.p.root);
        for (k, v) in env { c.env(k, v); }
        let ok = run_lines(c, &self.o.signal, &|l| {
            let mut t = tail.lock().unwrap();
            if t.len() == 30 { t.pop_front(); }
            t.push_back(l.to_string());
            drop(t);
            self.log(l, Some(lane), Src::Shell);
        });
        let ok = ok.unwrap_or_else(|e| { self.log(&e.to_string(), Some(lane), Src::Mflow); false });
        let tail = tail.into_inner().unwrap();
        if !ok && !self.o.signal.aborted() && !tail.is_empty() {
            self.log(&trf!("── last {} lines of \"{cmd}\" ──", "── {} dòng cuối của \"{cmd}\" ──", tail.len()), Some(lane), Src::Mflow);
            for l in &tail { self.log(l, Some(lane), Src::Mflow); }
        }
        ok
    }

    fn lane(&self, k: usize, flows: Vec<LaneFlow>, device: Option<&str>, many: bool) -> Result<()> {
        let web = self.p.app.is_web();
        let tag = device.map(str::to_string).unwrap_or_else(|| if web { format!("web-{}", k + 1) } else { tr!("device", "máy").into() });
        let lane_name = many.then_some(tag.as_str());
        let run_dir = { let st = self.st.lock().unwrap(); self.p.runs_dir().join(&st.run.id) };
        let out = run_dir.join(format!("lane-{}", k + 1));
        std::fs::create_dir_all(&out)?;
        // Mỗi làn một thư mục, file đánh số để Maestro chạy đúng thứ tự (cần cho giữ phiên).
        let flow_dir = self.p.generated_dir().join("paths").join(format!("lane-{}", k + 1));
        let _ = std::fs::remove_dir_all(&flow_dir);
        std::fs::create_dir_all(&flow_dir)?;
        let mut flows = flows;
        let mut files = vec![];
        for (i, f) in flows.iter_mut().enumerate() {
            f.tag = self.new_tag();
            let file = flow_dir.join(format!("{:02}-{}.yaml", i + 1, f.target));
            self.write_flow(&file, f, &f.screens, f.continue_session)?;
            files.push(file);
        }
        let lane = Mutex::new(Lane { flows, done: HashSet::new(), active: None, out: out.clone() });

        // Flow đang chạy của làn: theo log Maestro (tên flow mflow-<màn>) hoặc flow đầu tiên còn màn chưa chụp.
        let update = |l: &mut Lane| {
            if l.active.is_none_or(|a| l.pending(&l.flows[a]).is_empty()) { l.active = (0..l.flows.len()).find(|i| !l.pending(&l.flows[*i]).is_empty()); }
            let now = l.active.map(|a| l.pending(&l.flows[a])).unwrap_or_default();
            let mut st = self.st.lock().unwrap();
            if st.current[k] == now { return; }
            st.current[k] = now;
            st.run.current = st.current.concat();
            self.progress(&st);
        };
        // Ảnh nào chụp xong thì ghi luôn (chờ file đứng yên ~0.3s để chắc Maestro đã ghi xong).
        let sweep = |last: bool| {
            let mut l = lane.lock().unwrap();
            if l.flows.iter().all(|f| l.pending(f).is_empty()) { return; }
            let mut found: HashMap<String, PathBuf> = HashMap::new();
            for f in walk(&l.out).into_iter().chain(walk(&flow_dir)) {
                if f.extension().is_some_and(|e| e == "png") && let Some(n) = f.file_stem() { found.entry(n.to_string_lossy().into_owned()).or_insert(f); }
            }
            for i in 0..l.flows.len() {
                for s in l.pending(&l.flows[i]) {
                    let Some(file) = found.get(&shot_name(&l.flows[i].target, &s)) else { continue };
                    let ready = std::fs::metadata(file).is_ok_and(|m| m.len() > 0) && mtime_ms(file).is_some_and(|t| now_ms() - t >= 300.0);
                    if !last && !ready { continue; }
                    let r = self.record(&s, file, &mut l.flows[i]);
                    let key = (l.flows[i].target.clone(), s.clone());
                    match r { Ok(()) => { l.done.insert(key); } Err(e) if last => { self.say(&format!("✗ {s}: {e}")); self.fail(&mut self.st.lock().unwrap(), std::slice::from_ref(&s), |s| json!({ "screen": s, "status": "failed", "error": trf!("Could not save the screenshot: {e}", "Không lưu được ảnh: {e}"), "ms": 0 })); l.done.insert(key); } Err(_) => {} }
                }
            }
        };
        let on_log = |line: &str| {
            let mut l = lane.lock().unwrap();
            let hit = (0..l.flows.len()).find(|i| line.contains(&format!("mflow-{}", l.flows[*i].target)) && !l.pending(&l.flows[*i]).is_empty());
            if hit.is_some() && hit != l.active { l.active = hit; update(&mut l); }
            drop(l);
            self.log(line, lane_name, Src::Maestro);
        };
        let attempt = |files: &[PathBuf], flows: &[LaneFlow], dir: &Path| -> bool {
            let call = Call { files, flows, device, headless: web, screen_size: self.p.app.screen_size.as_deref().filter(|_| web), output_dir: dir, on_log: &on_log, signal: &self.o.signal };
            let r = match &self.o.runner { Some(r) => r(&call), None => { let r = run_maestro(&call); std::thread::sleep(Duration::from_millis(300)); r } };
            sweep(true);
            r.unwrap_or_else(|e| { self.say(&format!("✗ {tag}: {e}")); false })
        };

        update(&mut lane.lock().unwrap());
        let stop = AtomicBool::new(false);
        let (mut fail_out, mut ok) = (out.clone(), false);
        std::thread::scope(|s| -> Result<()> {
            s.spawn(|| while !stop.load(Ordering::Relaxed) {
                for _ in 0..8 { if stop.load(Ordering::Relaxed) { return; } std::thread::sleep(Duration::from_millis(50)); }
                sweep(false);
                update(&mut lane.lock().unwrap());
            });
            // Chạy xong hoặc lỗi giữa chừng đều phải báo luồng quét dừng lại.
            struct Done<'a>(&'a AtomicBool);
            impl Drop for Done<'_> { fn drop(&mut self) { self.0.store(true, Ordering::Relaxed) } }
            let _done = Done(&stop);
            let first = lane.lock().unwrap().flows.clone();
            ok = attempt(&files, &first, &out);
            // API chậm/chập chờn: chạy lại flow lỗi (mở app sạch), chỉ chụp các màn chưa có ảnh.
            for i in 1..=self.p.app.retries {
                if ok || self.o.signal.aborted() { break; }
                let dir = run_dir.join(format!("lane-{}-retry{i}", k + 1));
                let mut again = vec![];
                {
                    let mut l = lane.lock().unwrap();
                    for j in 0..l.flows.len() {
                        let left = l.pending(&l.flows[j]);
                        if left.is_empty() { continue; }
                        l.flows[j].retrying = true;
                        l.flows[j].tag = self.new_tag();
                        again.push(LaneFlow { screens: left, ..l.flows[j].clone() });
                    }
                    if again.is_empty() { break; }
                    std::fs::create_dir_all(&dir)?;
                    l.out = dir.clone();
                }
                self.log(&trf!("↻ Retrying {} failed flow‹s› (attempt {i}): {}", "↻ Chạy lại {} flow lỗi (lần {i}): {}", again.len(), again.iter().map(|f| f.target.as_str()).collect::<Vec<_>>().join(", ")), lane_name, Src::Mflow);
                let mut files = vec![];
                for (j, f) in again.iter().enumerate() {
                    let file = flow_dir.join(format!("retry{i}-{:02}-{}.yaml", j + 1, f.target));
                    self.write_flow(&file, f, &f.screens, false)?;
                    files.push(file);
                }
                fail_out = dir;
                ok = attempt(&files, &again, &fail_out);
            }
            Ok(())
        })?;

        // Màn không có ảnh = flow dừng trước khi tới đó.
        let lane = lane.into_inner().unwrap();
        let mut any = false;
        for f in &lane.flows {
            let missing = lane.pending(f);
            if missing.is_empty() { continue; }
            any = true;
            self.explain(f, &missing, if f.retrying { &fail_out } else { &out });
        }
        let mut st = self.st.lock().unwrap();
        st.current[k].clear();
        st.run.current = st.current.concat();
        let retries: Vec<PathBuf> = std::fs::read_dir(&run_dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|d| d.file_name().is_some_and(|n| n.to_string_lossy().starts_with(&format!("lane-{}-retry", k + 1)))).collect();
        // Lỗi cuối nằm ở lần chạy lại sau cùng; các lần trước không cần giữ.
        for d in retries.iter().chain([&out]) { if !any || *d != fail_out { let _ = std::fs::remove_dir_all(d); } }
        self.progress(&st);
        Ok(())
    }

    fn explain(&self, f: &LaneFlow, missing: &[String], dir: &Path) {
        let cancelled = self.o.signal.aborted();
        let failure = if cancelled { Value::Null } else { read_failure(self.p, dir, &f.route, &f.target) };
        let at = &failure["stuckAt"];
        let g = |k: &str| at.str(k).unwrap_or("");
        let place = match at.str("kind") {
            None => String::new(),
            Some("tap") => trf!(" Stuck when tapping {} on screen {}.", " Kẹt khi bấm {} trên màn {}.", g("action"), g("from")),
            Some("state") => trf!(" Reached screen {} but could not enter the state \"{}\" (one of its steps failed).", " Tới màn {} rồi nhưng không vào được trạng thái \"{}\" (một bước trong steps lỗi).", g("from"), g("action")),
            Some("ready") => trf!(" Screen {} opened but its data did not finish loading ({} not found).", " Màn {} mở rồi nhưng dữ liệu chưa tải xong (không thấy {}).", g("to"), g("ready")),
            _ => trf!(" Screen {}{} not found.", " Không thấy màn {}{}.", g("to"), if g("action").is_empty() { String::new() } else { trf!(" after tapping {}", " sau khi bấm {}", g("action")) }),
        };
        // Web: không mở được trang đầu tiên = dev server/staging ở app.url chưa chạy.
        let web = self.p.app.is_web() && at.is_null() && failure.str("step").is_some_and(|s| s.contains("launchApp"));
        let server = if web { trf!(" Could not open {}: is the dev server or staging running?", " Không mở được {}: dev server/staging đã chạy chưa?", self.p.app.url.as_deref().unwrap_or("")) } else { String::new() };
        let lack: Vec<Value> = self.mock.as_ref().map(|m| { let key = mock_key(&mock_sets(self.p, &requires_on_path(self.p, &f.route))); m.server.traffic().misses.iter().filter(|x| x.str("key") == Some(&key)).cloned().collect() }).unwrap_or_default();
        let mock = if lack.is_empty() { String::new() } else { trf!(" APIs without a mock: {}.", " API chưa có mock: {}.", lack.iter().map(|m| trf!("{} {} (add {})", "{} {} (thêm {})", m.str("method").unwrap_or(""), m.str("path").unwrap_or(""), m.str("suggest").unwrap_or(""))).collect::<Vec<_>>().join(", ")) };
        let error = if cancelled { tr!("Cancelled.", "Đã hủy.").to_string() } else { trf!("Maestro stopped partway.{place}{server}{mock}", "Maestro dừng giữa đường.{place}{server}{mock}") };
        for s in missing { self.say(&format!("✗ {s}: {error}")); }
        let ms = (now_ms() - self.t0) as u64;
        self.fail(&mut self.st.lock().unwrap(), missing, |s| {
            let path = find_path(self.p, s).ok().flatten().map(|r| path_to_text(self.p, &r));
            let mut x = json!({ "screen": s, "status": "failed", "error": error, "failure": failure });
            if !lack.is_empty() { x["mockMisses"] = json!(lack); }
            (x["path"], x["ms"], x["flow"]) = (json!(path), json!(ms), json!(f.target));
            if f.retrying { x["retried"] = json!(true); }
            x
        });
    }
}

/// Chụp lại các màn trong một lượt. `p.notes` được cập nhật nếu có task chuyển sang chờ kiểm tra.
pub fn capture(p: &mut Project, ids: &[String], o: &Opts) -> Result<Run> {
    // Một lượt giữ khóa tới khi ghi xong: hai chương trình cùng chụp, hoặc dọn dung lượng giữa chừng, sẽ ghi đè danh sách ảnh của nhau.
    let mut told = false;
    let _busy = loop {
        if let Some(l) = try_capture_lock(&p.dir) { break l; }
        if o.signal.aborted() { bail!("{}", tr!("Cancelled.", "Đã hủy.")); }
        if !told { told = true; if let Some(f) = &o.on_log { f(tr!("Another program is capturing or cleaning this project, waiting for it to finish…", "Project này đang được chụp hoặc dọn ở chương trình khác, chờ tới lượt…"), None, Src::Mflow); } }
        o.signal.sleep(Duration::from_millis(300));
    };
    let mut run = Run::start(p, o.trigger.clone(), o.label.clone(), (!o.devices.is_empty()).then(|| o.devices.join(",")));
    let mut shots = read_shots(p)?;
    std::fs::create_dir_all(p.shots_dir())?;
    if migrate_version_names(p, &mut shots)? > 0 { write_snapshots(p, &shots)?; }
    prune_run_artifacts(p, p.app.keep_run_artifacts.unwrap_or(10) as usize);
    prune_runs(p, p.app.keep_runs.unwrap_or(50).saturating_sub(1) as usize); // chừa chỗ cho lượt này
    storage::tidy(p, &mut shots)?;

    let (mut flows, skipped) = lane_flows(p, ids);
    let uniq: HashSet<&String> = ids.iter().collect();
    run.plan = Map::from_iter([("screens".to_string(), json!(uniq.len())), ("flows".to_string(), json!(flows.len()))]);
    run.pending = flows.iter().flat_map(|f| f.screens.clone()).collect();
    for s in skipped { run.results.push(json!({ "screen": s.screen, "status": "failed", "error": s.error, "ms": 0 })); }

    let web = p.app.is_web();
    let devices: Vec<Option<String>> = if o.devices.is_empty() || web { vec![None] } else { o.devices.iter().cloned().map(Some).collect() };
    let lanes = if web { o.workers.unwrap_or(4).min(flows.len()).max(1) } else { devices.len() };
    let git = run.git.as_ref().map(|g| format!(" · {}@{}{}", g.str("branch").unwrap_or(""), g.str("commit").unwrap_or(""), if truthy(g.get("dirty")) { "*" } else { "" })).unwrap_or_default();
    let head = trf!("Run {}: {} screen‹s› → {} flow‹s›, {} lane‹s›{git}", "Lượt {}: {} màn → {} flow, {} làn chạy{git}", run.id, uniq.len(), flows.len(), lanes.min(flows.len()));
    let read = p.clone();
    let mut c = Ctx { st: Mutex::new(State { p: p.clone(), run, shots, notes_touched: false, current: vec![], tags: 0 }), o, mock: None, t0: now_ms(), p: &read };
    c.say(&head);
    c.progress(&c.st.lock().unwrap());
    let r = run_all(&mut c, &mut flows, &devices, lanes);

    // Xong, hủy hay lỗi đều ghi lại lượt chụp.
    let traffic = c.mock.take().map(|m| { let t = m.server.traffic(); (t.hits, t.misses.clone()) });
    if let Some((hits, misses)) = &traffic && !misses.is_empty() {
        let _ = hits;
        c.say(&trf!("⚠ {} API‹s› without a mock: {}", "⚠ {} API chưa có mock: {}", misses.len(), misses.iter().map(|m| format!("{} {}", m.str("method").unwrap_or(""), m.str("path").unwrap_or(""))).collect::<Vec<_>>().join(", ")));
    }
    let mut st = c.st.into_inner().unwrap();
    if let Err(e) = &r {
        let left = std::mem::take(&mut st.run.pending);
        for s in left { st.run.results.push(json!({ "screen": s, "status": "failed", "error": e.to_string(), "ms": 0 })); }
    }
    st.run.pending.clear();
    st.run.current.clear();
    st.run.finished_at = Some(now_iso());
    st.run.mock = traffic.map(|(h, m)| json!({ "hits": h, "misses": m }));
    st.run.cancelled = o.signal.aborted();
    let _ = std::fs::remove_dir(p.runs_dir().join(&st.run.id)); // chỉ xóa được khi rỗng: không còn output của màn lỗi
    st.run.save(p)?;
    if st.notes_touched && let Err(e) = merge_notes(p, &st.p.notes) && let Some(f) = &o.on_log { f(&trf!("⚠ Could not move the task to review: {e}", "⚠ Chưa chuyển được task sang chờ kiểm tra: {e}"), None, Src::Mflow); }
    if let Some(f) = &o.on_progress { f(&st.run) }
    r.map(|()| st.run)
}

/// Trong lúc chụp người dùng có thể thêm/sửa task: đọc lại file rồi chỉ đổi đúng các task vừa có ảnh mới.
fn merge_notes(p: &mut Project, after: &[Value]) -> Result<()> {
    // Chỉ cần notes.yaml: agent có thể đang sửa dở một file màn. Đọc không được thì thử lại, không bao giờ ghi bản cũ đè lên.
    let mut tries = 0;
    let _g = loop {
        let g = crate::project::edit_lock(&p.dir);
        match crate::project::read_list(&p.notes_file(), "notes") {
            Ok(l) => { p.notes = l; break g; }
            Err(e) if tries >= 10 => return Err(e),
            Err(_) => { drop(g); tries += 1; std::thread::sleep(Duration::from_millis(200)); }
        }
    };
    for n in &mut p.notes {
        let Some(a) = after.iter().find(|a| a["id"] == n["id"] && a.get("review") != n.get("review")) else { continue };
        if matches!(n.str("status"), Some("open" | "in_progress")) { for k in ["status", "updated", "review"] { n[k] = a[k].clone(); } }
    }
    save_notes(p)
}

fn run_all(c: &mut Ctx, flows: &mut Vec<LaneFlow>, devices: &[Option<String>], lanes: usize) -> Result<()> {
    let p = c.p;
    let set_current = |c: &Ctx, s: &str| { let mut st = c.st.lock().unwrap(); st.run.current = vec![s.into()]; c.progress(&st); };
    if c.o.build && !flows.is_empty() && let Some(cmd) = &p.app.build {
        c.say(&trf!("Building & installing the app: {cmd}", "Build & cài app: {cmd}"));
        set_current(c, "build");
        if !c.shell(cmd, "build", &[]) {
            let e = if c.o.signal.aborted() { tr!("Cancelled.", "Đã hủy.").into() } else { trf!("Build failed: {cmd}", "Build lỗi: {cmd}") };
            let mut st = c.st.lock().unwrap();
            for f in flows.iter() { c.fail(&mut st, &f.screens, |s| json!({ "screen": s, "status": "failed", "error": e, "ms": 0 })); }
            return Ok(());
        }
    }
    // Subflow shell (seed backend...): mỗi lệnh chạy một lần cho cả lượt, trước khi mở app.
    let list = devices.iter().flatten().cloned().collect::<Vec<_>>().join(",");
    for name in shell_subflows(p, flows.iter().map(|f| &f.route)) {
        let cmd = p.subflows[&name].shell.clone().unwrap_or_default();
        c.say(&format!("Seed {name}: {cmd}"));
        set_current(c, &name);
        let id = c.st.lock().unwrap().run.id.clone();
        if c.shell(&cmd, &name, &[("MFLOW_DEVICES", list.clone()), ("MFLOW_RUN", id)]) { continue; }
        let aborted = c.o.signal.aborted();
        let e = if aborted { tr!("Cancelled.", "Đã hủy.").into() } else { trf!("subflows.{name} failed: {cmd}", "subflows.{name} lỗi: {cmd}") };
        let mut st = c.st.lock().unwrap();
        flows.retain(|f| {
            if !aborted && !requires_on_path(p, &f.route).contains(&name) { return true; }
            c.fail(&mut st, &f.screens, |s| json!({ "screen": s, "status": "failed", "error": e, "ms": 0, "flow": f.target }));
            false
        });
    }
    c.st.lock().unwrap().run.current.clear();
    if flows.is_empty() { return Ok(()); }

    // Một server mock cho cả lượt, mỗi flow gọi theo khóa bộ mock riêng.
    if let Some(m) = &p.app.mock {
        let on = c.o.on_log.clone();
        let log: Log = Arc::new(move |l| if let Some(f) = &on { f(l, Some("mock"), Src::Mflow) });
        let s = Mock::start(p, None, devices, log)?;
        c.say(&trf!("Mock API: {} (passed to the app as the launch argument \"{}\")", "Mock API: {} (app nhận qua launch argument \"{}\")", s.base(), m.arg));
        c.mock = Some(s);
    }
    let mut lanes = assign_lanes(std::mem::take(flows), lanes);
    let reused: usize = lanes.iter_mut().map(|l| order_for_sessions(p, l)).sum();
    c.st.lock().unwrap().run.plan.insert("reusedSessions".into(), json!(reused));
    if reused > 0 {
        let mut keeps: Vec<String> = vec![];
        for q in lanes.iter().flatten().filter(|f| f.continue_session).flat_map(|f| requires_on_path(p, &f.route)) { if p.subflows.get(&q).is_some_and(|s| s.keep) && !keeps.contains(&q) { keeps.push(q); } }
        c.say(&trf!("Session kept: {reused} flow‹s› reopened the app without erasing its data, skipping {}", "Giữ phiên: {reused} flow mở lại app không xóa dữ liệu, bỏ qua {}", keeps.join(", ")));
    }
    c.st.lock().unwrap().current = vec![vec![]; lanes.len()];
    let many = lanes.len() > 1;
    let c = &*c;
    std::thread::scope(|s| {
        let hs: Vec<_> = lanes.into_iter().enumerate().map(|(k, l)| { let d = devices.get(k).cloned().flatten(); s.spawn(move || c.lane(k, l, d.as_deref(), many)) }).collect();
        hs.into_iter().map(|h| h.join().unwrap_or_else(|_| Err(anyhow!("{}", tr!("mflow failed while capturing (panic).", "Lỗi trong mflow khi chụp (panic)."))))).collect::<Result<Vec<_>>>()
    })?;
    Ok(())
}

// ---------- mở màn ----------
#[derive(Clone, Default)]
pub struct OpenOpts {
    pub device: Option<String>,
    /// Bộ mock để ghi API thật vào trong lúc bấm app.
    pub record: Option<String>,
    pub target: Option<String>,
    pub signal: Signal,
    /// true: Maestro in thẳng ra terminal.
    pub terminal: bool,
}
/// App đang đứng ở màn đã mở. Giữ giá trị này thì server mock còn chạy để bấm tiếp; bỏ đi là tắt.
pub struct Opened { pub screen: String, pub mock: Option<Mock>, pub record: Option<String> }

pub fn open_screen(p: &Project, id: &str, o: &OpenOpts, log: OnLog) -> Result<Opened> {
    let say = |l: &str| log(l, None, Src::Mflow);
    let Some(r) = find_path(p, id)? else { bail!("{}", trf!("Screen \"{id}\" cannot be reached. Add an action that points to it, or a deepLink to its declaration.", "Màn \"{id}\" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong khai báo màn.")) };
    if o.record.is_some() && p.app.mock.is_none() { bail!("{}", tr!("--record needs app.mock in screens.yaml (with app.mock.target set to the real API).", "--record cần app.mock trong screens.yaml (và app.mock.target là API thật).")); }
    say(&format!("→ {}", path_to_text(p, &r)));
    for name in shell_subflows(p, [&r]) {
        let cmd = p.subflows[&name].shell.clone().unwrap_or_default();
        say(&format!("→ {name}: {cmd}"));
        let mut c = shell(&cmd, &p.root);
        c.env("MFLOW_DEVICES", o.device.as_deref().unwrap_or(""));
        if !run_lines(c, &o.signal, &|l| log(l, Some(&name), Src::Shell))? { bail!("{}", trf!("subflows.{name} failed: {cmd}", "subflows.{name} lỗi: {cmd}")); }
    }
    let mock = match &p.app.mock {
        Some(_) => { let l = log.clone(); Some(Mock::start(p, o.target.clone(), &[o.device.clone()], Arc::new(move |s| l(s, Some("mock"), Src::Mflow)))?) }
        None => None,
    };
    let base = mock.as_ref().map(Mock::base);
    let mut content = build_flow(p, &r, &FlowOpts { mock_base: base.as_deref(), ..Default::default() })?;
    if let Some(set) = &o.record { content = regex::Regex::new(r#"/_mflow/[^\s&"']+"#).unwrap().replace(&content, format!("/_mflow/rec~{set}").replace('$', "$$")).into_owned(); }
    let dir = p.generated_dir().join("paths");
    std::fs::create_dir_all(&dir)?;
    let file = dir.join(format!("{id}.open.yaml"));
    std::fs::write(&file, content)?;
    let mut cmd = maestro()?;
    if let Some(d) = o.device.as_ref().filter(|_| !p.app.is_web()) { cmd.args(["--device", d]); }
    cmd.arg("test");
    if let Some(s) = p.app.screen_size.as_ref().filter(|_| p.app.is_web()) { cmd.args(["--screen-size", s]); }
    cmd.arg(&file);
    let ok = if o.terminal { cmd.status().map(|s| s.success()) } else { run_lines(cmd, &o.signal, &|l| log(l, None, Src::Maestro)) }.map_err(maestro_missing)?;
    if o.signal.aborted() { bail!("{}", tr!("Cancelled.", "Đã hủy.")); }
    if !ok {
        let lack: Vec<String> = mock.iter().flat_map(|m| m.server.traffic().misses.iter().map(|x| format!("{} {}", x.str("method").unwrap_or(""), x.str("path").unwrap_or(""))).collect::<Vec<_>>()).collect();
        bail!("{}", trf!("Could not reach screen \"{id}\". See the Maestro log above: the failed step is the transition that broke.{}", "Không tới được màn \"{id}\". Xem log Maestro ở trên: step lỗi là chuyển màn bị hỏng.{}", if lack.is_empty() { String::new() } else { trf!(" APIs without a mock: {}.", " API chưa có mock: {}.", lack.join(", ")) }));
    }
    say(&trf!("✓ The app is on screen {id}.", "✓ App đang ở màn {id}."));
    if let Some(m) = &mock {
        say(&match &o.record { Some(s) => trf!("● Recording APIs into {} (keep tapping in the app to record more).", "● Đang ghi API vào {} (bấm tiếp trong app để ghi thêm).", p.at(&format!("mocks/{s}/"))), None => trf!("The mock server {} is still running so you can keep going.", "Server mock {} vẫn chạy để thao tác tiếp.", m.base()) });
    }
    Ok(Opened { screen: id.into(), mock, record: o.record.clone() })
}
