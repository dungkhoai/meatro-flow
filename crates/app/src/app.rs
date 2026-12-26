//! Trạng thái của cửa sổ: project đang mở, trang, ảnh trong bộ nhớ, và việc chạy nền (đọc, ghi, chụp, nghe agent).
use crate::flow::Flow;
use crate::data::{Data, Filter, group_of, picture};
use crate::modal::Modal;
use crate::panel::Draft;
use crate::store::Store;
use crate::ui::*;
use futures_channel::mpsc::UnboundedReceiver;
use futures_util::StreamExt;
use gpui_kit::component::WindowExt;
use gpui_kit::component::input::{InputEvent, InputState, TextareaState};
use gpui_kit::*;
use mflow_core::{Result, anyhow, graph, ops};
use mflow_core::jobs::{Job, Mode, Request};
use mflow_core::registry::{Entry, config_dir, list_projects};
use mflow_core::service::Service;
use mflow_core::share::{Share, no_capture};
use mflow_core::util::{Json, mtime_ms};
use serde_json::Value;
use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use std::sync::{Arc, Condvar, Mutex, Once};
use std::time::{Duration, Instant};

/// Báo từ lõi (chạy ở luồng khác) sang giao diện.
pub enum Ev { Jobs, Message(String, Value), Share(Option<String>) }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Page { Home, Screens, Tasks, Runs, Qc, Agent, Help }
#[derive(Clone, Copy, PartialEq)]
pub enum Tab { Task, Path, Dev }
#[derive(Clone, Copy, PartialEq)]
pub enum Bottom { Problems, Log }

/// Một dòng của lưới: tên nhóm hoặc một hàng thẻ.
pub enum Row { Group(String, usize), Cards(Vec<usize>) }
/// Một dòng của cây màn hình: nhóm (tên, số màn, đang mở) hoặc màn (chỉ số, có trạng thái con, đang mở).
pub enum Side { Group(String, usize, bool), Screen(usize, bool, bool) }

#[derive(Clone, Copy, PartialEq)]
pub enum Pane { Side, Panel, Bottom }
/// Việc đang làm khi giữ chuột.
pub enum Drag {
    /// Khoanh vùng trên ảnh: điểm đầu, điểm hiện tại (0..1), đã kéo chưa.
    Region { from: (f32, f32), to: (f32, f32), moved: bool },
    Pan(Point<Pixels>, bool),
    Resize(Pane, f32, f32),
    Slide,
    /// Kéo trên bản đồ thu nhỏ.
    Map,
}

struct Pic { img: Option<Arc<RenderImage>>, bytes: usize, used: u64, failed: bool }
const PIC_LIMIT: usize = 220 << 20;

pub struct AppView {
    pub svc: Arc<Service>,
    pub port: Option<u16>,
    /// Chế độ host: cho máy khác vào project của máy này.
    pub share: Arc<Share>,
    /// Các máy host mà máy này nối tới.
    pub hosts: Vec<crate::share::Remote>,
    pub hosts_at: Option<Instant>,
    /// Project của máy host cần mở lại khi nối được.
    pub reopen: Option<String>,
    /// Theo dõi thay đổi của project đang mở ở máy host, và lỗi khi mất kết nối.
    follow: Option<Task<()>>,
    pub offline: Option<String>,
    online_was: usize,
    pub store: Store,
    pub projects: Vec<Entry>,
    /// Tóm tắt từng project cho trang đầu.
    pub summaries: HashMap<String, Value>,
    pub current: Option<Entry>,
    pub data: Option<Arc<Data>>,
    pub error: Option<String>,
    loading: bool,
    again: bool,
    stamp: u64,
    projects_at: Option<f64>,
    pub page: Page,
    pub search: Entity<InputState>,
    pub clear_search: bool,
    /// Bộ lọc của trang Lưới. Sơ đồ có bộ lọc riêng: `only_tasks`, `show_back`. `group` dùng chung cho cả hai.
    pub filter: Filter,
    pub only_tasks: bool,
    pub show_back: bool,
    /// Chọn một màn thì làm mờ các màn không liên quan.
    pub fade: bool,
    pub group: Option<String>,
    /// Sơ đồ chỉ gồm các màn của `group`.
    pub group_flow: Option<Arc<Flow>>,
    pub group_pick: Option<crate::screens::GroupPick>,
    /// Vừa bấm trúng thẻ trên sơ đồ (để nền sơ đồ không coi là bấm ra ngoài).
    pub hit: bool,
    pub task_filter: HashMap<&'static str, String>,
    /// Trang Task: xem dạng danh sách thay vì bảng, cột đang sắp (giảm dần hay không) và các task đang hiện.
    pub task_list: bool,
    pub task_sort: Option<(&'static str, bool)>,
    pub task_rows: Vec<usize>,
    /// Task đang mở ở khung chi tiết của trang Task.
    pub task_open: Option<String>,
    pub task_scroll: UniformListScrollHandle,
    pub closed: HashSet<String>,
    /// Màn đang mở ở khung chi tiết.
    pub selected: Option<String>,
    /// Màn mà sơ đồ và dải chuỗi màn đang theo. Khác `selected` khi xem lướt các màn trong chuỗi.
    pub anchor: Option<String>,
    pub trail: Vec<String>,
    pub tab: Tab,
    pub flow_view: bool,
    pub flow_at: crate::screens::FlowAt,
    pub map_at: Rc<Cell<crate::screens::MapAt>>,
    pub rows: Vec<Row>,
    pub side: Vec<Side>,
    pub cols: usize,
    pub grid: ListState,
    pub side_scroll: UniformListScrollHandle,
    pub panel_scroll: ScrollHandle,
    pics: HashMap<String, Pic>,
    pic_bytes: usize,
    frame: u64,
    pub focus: FocusHandle,
    pub draft: Option<Draft>,
    /// Form thêm task ở trang Task; phần nội dung nằm trong `draft`.
    pub task_form: Option<crate::tasks::TaskForm>,
    pub hover_note: Option<String>,
    pub drag: Option<Drag>,
    pub shot_box: Rc<Cell<Bounds<Pixels>>>,
    /// Bề rộng thật của trang giữa, đo lúc vẽ (cửa sổ còn có viền bóng).
    pub room: Rc<Cell<f32>>,
    pub qc: crate::qc::Qc,
    pub run_id: Option<String>,
    pub run: Option<Arc<Value>>,
    pub run_filter: Option<&'static str>,
    /// Lưới kết quả của lượt đang xem: các hàng (chỉ số trong `results`) và dấu để biết khi nào phải xếp lại.
    pub run_rows: Vec<Vec<usize>>,
    pub run_key: String,
    pub run_list: ListState,
    pub made: HashMap<String, String>,
    pub jobs: Vec<Job>,
    pub opened: Option<String>,
    pub agent: crate::agent::Agent,
    pub composer: Entity<TextareaState>,
    /// Chữ cần đặt vào ô nhắn agent ở lần vẽ tới.
    pub compose: Option<String>,
    pub help: crate::help::Help,
    pub bottom: Option<Bottom>,
    pub log_scroll: ScrollHandle,
    pub log_job: Option<String>,
    pub side_open: bool,
    pub modal: Option<Modal>,
    pub toast: Option<(String, bool, u64)>,
    toast_n: u64,
    /// Màn cần mở ngay khi đọc xong project.
    want: Option<String>,
}

fn search_hint(p: Page) -> &'static str { match p { Page::Tasks => tr!("Search in task text", "Tìm trong nội dung task"), Page::Qc => tr!("Search notes, screens, bugs", "Tìm ghi chú, màn, lỗi"), _ => tr!("Filter by screen, id or button", "Lọc màn, id, nút") } }
fn composer_hint() -> &'static str { tr!("Message the agent… (Enter to send, Shift+Enter for a new line)", "Nhắn cho agent… (Enter để gửi, Shift+Enter xuống dòng)") }

impl AppView {
    pub fn new(svc: Arc<Service>, port: Option<u16>, share: Arc<Share>, mut events: UnboundedReceiver<Ev>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let search = cx.new(|cx| InputState::new(window, cx).placeholder(search_hint(Page::Screens)));
        cx.subscribe_in(&search, window, |v: &mut Self, _, e: &InputEvent, w, cx| match e {
            InputEvent::Change => v.refresh_rows(cx),
            InputEvent::PressEnter { .. } if v.page == Page::Screens => if let (Some(Side::Screen(i, ..)), Some(d)) = (v.side.iter().find(|s| matches!(s, Side::Screen(..))), v.data.clone()) { v.select(d.screens[*i].str("id").unwrap_or(""), w, cx); },
            _ => {}
        }).detach();
        let composer = cx.new(|cx| TextareaState::new(window, cx).placeholder(composer_hint()).rows(2).submit_on_enter(true));
        cx.subscribe_in(&composer, window, |v: &mut Self, _, e: &InputEvent, _, cx| if matches!(e, InputEvent::PressEnter { shift: false, .. }) { v.send_message(cx); }).detach();
        // Ô nhập đang giữ focus bị gỡ khỏi màn (lưu xong, đóng hộp thoại): đưa focus về khung chính để phím tắt vẫn chạy.
        cx.on_focus_lost(window, |v, w, cx| w.focus(&v.focus, cx)).detach();
        let store = Store::open();
        let help = crate::help::Help::new(window, cx);
        let mut v = Self {
            svc, port, share, hosts: crate::share::Remote::all(), hosts_at: None, reopen: None, follow: None, offline: None, online_was: 0, compose: None, projects: list_projects(), summaries: HashMap::new(), current: None, data: None, error: None, loading: false, again: false, stamp: 0, projects_at: None, page: Page::Home, search, clear_search: false, filter: Filter::All, only_tasks: false, show_back: false, fade: store.str("fade") == Some("on"), group: None, group_flow: None, group_pick: None, hit: false, task_filter: HashMap::new(), task_list: store.str("tasks") == Some("list"), task_sort: None, task_rows: vec![], task_open: None, task_scroll: UniformListScrollHandle::new(), closed: HashSet::new(),
            selected: None, anchor: None, trail: vec![], tab: match store.str("tab") { Some("path") => Tab::Path, Some("dev") => Tab::Dev, _ => Tab::Task }, flow_view: store.str("view") != Some("grid"), flow_at: Default::default(), map_at: Rc::new(Cell::new((Bounds::default(), 0., 0., 1.))), rows: vec![], side: vec![], cols: 0,
            grid: ListState::new(0, ListAlignment::Top, px(400.)), side_scroll: UniformListScrollHandle::new(), panel_scroll: ScrollHandle::new(), pics: HashMap::new(), pic_bytes: 0, frame: 0, focus: cx.focus_handle(), draft: None, task_form: None, hover_note: None, drag: None,
            shot_box: Rc::default(), room: Rc::new(Cell::new(900.)), qc: crate::qc::Qc::new(store.str("qcBy")), run_id: None, run: None, run_filter: None, run_rows: vec![], run_key: String::new(), run_list: ListState::new(0, ListAlignment::Top, px(400.)), made: HashMap::new(), jobs: vec![], opened: None, agent: Default::default(), composer, help, bottom: None, log_scroll: ScrollHandle::new(), log_job: None,
            side_open: store.str("side") != Some("off"), modal: None, toast: None, toast_n: 0, want: std::env::args().nth(2), store,
        };
        // Lõi báo có job hoặc tin mới. Log chụp về dồn dập nên gom lại, vẽ tối đa vài lần mỗi giây.
        cx.spawn_in(window, async move |this, cx| {
            while let Some(e) = events.next().await {
                let mut l = vec![e];
                while let Ok(e) = events.try_recv() { l.push(e); }
                if this.update_in(cx, |v, w, cx| v.on_events(l, w, cx)).is_err() { return; }
                cx.background_executor().timer(Duration::from_millis(120)).await;
            }
        }).detach();
        // File trên đĩa đổi (CLI, agent, git pull) thì đọc lại.
        cx.spawn_in(window, async move |this, cx| loop {
            cx.background_executor().timer(Duration::from_millis(1500)).await;
            let Ok(dir) = this.update(cx, |v, _| v.current.as_ref().filter(|e| e.host.is_none()).map(|e| e.dir())) else { return };
            let (s, at, show) = cx.background_spawn(async move {
                let show = config_dir().join("app-r.show");
                (dir.map(|d| graph::stamp(&d)), mtime_ms(&config_dir().join("projects.json")), show.exists() && std::fs::remove_file(show).is_ok())
            }).await;
            if this.update_in(cx, |v, w, cx| {
                if show { w.activate_window(); }
                if at != v.projects_at { v.projects_at = at; v.refresh_projects(cx); } else if v.page == Page::Home { v.refresh_summaries(cx); }
                if v.page == Page::Home && v.hosts_at.is_none_or(|t| t.elapsed() > Duration::from_secs(60)) { v.refresh_hosts(cx); }
                if let Some(s) = s && s != v.stamp { let first = v.stamp == 0; v.stamp = s; if !first { v.load(cx); } }
                v.agent_tick(cx);
                let n = v.online();
                if n != v.online_was { v.online_was = n; cx.notify(); }
            }).is_err() { return; }
        }).detach();
        // `meatro-flow-r <thư mục source>`: mở hoặc tạo project từ thư mục đó.
        let arg = std::env::args().nth(1);
        let folder = arg.as_deref().map(mflow_core::util::absolute).filter(|d| d.is_dir());
        if let Some(d) = &folder { v.add_folder(d.clone(), window, cx); window.focus(&v.focus, cx); return v; }
        let want = arg.or_else(|| v.store.str("project").map(str::to_string));
        let first = want.and_then(|w| v.projects.iter().find(|p| !p.missing() && p.id.starts_with(&w)).cloned());
        match first { Some(e) => v.open_project(e, cx), None => { v.reopen = v.store.str("project").filter(|p| p.contains('~')).map(str::to_string); v.refresh_summaries(cx); } }
        v.refresh_hosts(cx);
        crate::share::trim();
        window.focus(&v.focus, cx);
        v
    }

    fn on_events(&mut self, l: Vec<Ev>, window: &mut Window, cx: &mut Context<Self>) {
        for e in l {
            if let Ev::Share(said) = &e { self.share_changed(said.clone(), cx); }
            let Ev::Message(project, m) = e else { continue };
            // Báo của hệ điều hành khi app không ở trước mặt.
            if m.str("from") == Some("agent") && m.str("status").is_none_or(|s| s == "pending") {
                let name = self.projects.iter().find(|p| p.id == project).map_or("", |p| &p.name).to_string();
                if !window.is_window_active() { notify(&m, &name); window.request_attention(); }
                else if self.page != Page::Agent || self.current.as_ref().is_none_or(|c| c.id != project) { self.say(format!("{} ({name}): {}", m.str("agent").unwrap_or("Agent"), crate::agent::brief(&m)), true, cx); }
            }
        }
        self.refresh_jobs(cx);
        self.agent_tick(cx);
        if self.page == Page::Home { self.refresh_summaries(cx); }
    }
    pub fn refresh_jobs(&mut self, cx: &mut Context<Self>) {
        let Some(e) = &self.current else { return };
        let new = self.svc.jobs(&e.id);
        self.opened = self.svc.queue(e).and_then(|q| q.opened());
        let done: Vec<String> = new.iter().filter(|j| !j.active() && self.jobs.iter().any(|o| o.id == j.id && o.active())).map(|j| match j.status {
            "failed" => trf!("{} failed: {}", "{} lỗi: {}", j.id, j.error.as_deref().unwrap_or(tr!("see the capture log", "xem Log chụp"))),
            "cancelled" => trf!("Cancelled {}", "Đã hủy {}", j.id),
            _ if j.mode == Mode::Open => tr!("Screen opened on the device", "Đã mở màn trên máy").into(),
            _ => { let (d, f) = j.progress.as_ref().map_or((0, 0), |p| (count(p, "/done"), count(p, "/failed"))); trf!("Captured {d} screen‹s›{}", "Chụp xong {d} màn{}", if f > 0 { trf!(", {f} failed", ", {f} màn lỗi") } else { String::new() }) }
        }).collect();
        let bad = new.iter().any(|j| j.status == "failed" && self.jobs.iter().any(|o| o.id == j.id && o.active()));
        self.jobs = new;
        if !done.is_empty() { self.say(done.join(" · "), !bad, cx); self.load(cx); }
        cx.notify();
    }
    pub fn running(&self) -> Option<&Job> { self.jobs.iter().find(|j| j.status == "running") }
    /// Trạng thái chụp của một màn trong hàng đợi.
    pub fn capturing(&self, id: &str) -> Option<&'static str> {
        let has = |l: &Option<Vec<String>>| l.as_ref().is_some_and(|l| l.iter().any(|x| x == id));
        if let Some(j) = self.running().filter(|j| j.mode != Mode::Open) {
            if has(&j.pending) && j.progress.as_ref().is_some_and(|p| p.arr("current").iter().any(|x| x.as_str() == Some(id))) { return Some(tr!("capturing…", "đang chụp…")); }
            if has(&j.pending) || (j.pending.is_none() && has(&j.screens)) { return Some(tr!("waiting to capture", "chờ chụp")); }
        }
        let stale = self.data.as_ref().and_then(|d| d.screen(id)).is_some_and(|s| !s["stale"].is_null());
        self.jobs.iter().any(|j| j.status == "queued" && (j.mode == Mode::All || has(&j.screens) || (j.mode == Mode::Stale && stale))).then_some(tr!("in the queue", "trong hàng đợi"))
    }

    // ---------- project ----------
    pub fn refresh_projects(&mut self, cx: &mut Context<Self>) {
        self.projects = list_projects();
        self.projects.extend(self.hosts.iter().flat_map(|h| h.list.iter().map(|x| x.0.clone())));
        if let Some(c) = &self.current && !self.projects.iter().any(|p| p.id == c.id) { self.close_project(cx); }
        self.refresh_summaries(cx);
        cx.notify();
    }
    pub fn refresh_summaries(&mut self, cx: &mut Context<Self>) {
        let (l, svc): (Vec<_>, _) = (self.projects.iter().filter(|e| e.host.is_none()).cloned().collect(), self.svc.clone());
        let job = cx.background_spawn(async move { l.iter().map(|e| (e.id.clone(), svc.summary(e))).collect::<HashMap<_, _>>() });
        cx.spawn(async move |this, cx| { let mut r = job.await; this.update(cx, |v, cx| { r.extend(v.hosts.iter().flat_map(|h| h.list.iter().map(|(e, s)| (e.id.clone(), s.clone())))); if v.summaries != r { v.summaries = r; cx.notify(); } }).ok(); }).detach();
    }
    fn close_project(&mut self, cx: &mut Context<Self>) {
        self.save_fields(cx);
        (self.follow, self.offline, self.reopen) = (None, None, None);
        FETCHES.lock().unwrap().clear(); // ảnh của project cũ chưa kịp tải
        self.clear_search = true; // chữ đang tìm là của project cũ
        for (_, p) in self.pics.drain() { if let Some(p) = p.img { cx.drop_image(p, None); } }
        self.pic_bytes = 0;
        (self.current, self.data, self.error, self.selected, self.filter, self.stamp) = (None, None, None, None, Filter::All, 0);
        (self.run_id, self.run, self.run_filter, self.draft, self.modal, self.log_job) = (None, None, None, None, None, None);
        (self.jobs, self.opened, self.flow_at) = (vec![], None, Default::default());
        (self.group, self.group_flow, self.group_pick, self.only_tasks) = (None, None, None, false);
        (self.anchor, self.task_open, self.task_form) = (None, None, None);
        self.trail.clear(); self.task_filter.clear(); self.made.clear();
        self.qc.reset();
        self.agent.reset();
        self.page = Page::Home;
    }
    pub fn go_home(&mut self, cx: &mut Context<Self>) { self.close_project(cx); cx.notify(); }
    pub fn open_project(&mut self, e: Entry, cx: &mut Context<Self>) {
        self.close_project(cx);
        self.store.set("project", e.id.clone());
        self.closed = self.store.list(&format!("closed.{}", e.id)).into_iter().collect();
        (self.current, self.page) = (Some(e), Page::Screens);
        self.load(cx);
        self.refresh_jobs(cx);
        self.agent_tick(cx);
    }
    pub fn load(&mut self, cx: &mut Context<Self>) {
        let Some(e) = &self.current else { return };
        if self.loading { self.again = true; return; }
        self.loading = true;
        let (id, e) = (e.id.clone(), e.clone());
        let job = away(move || (if e.host.is_none() { graph::stamp(&e.dir()) } else { 0 }, Data::load(&e).map_err(|e| e.to_string())));
        cx.spawn(async move |this, cx| {
            let (at, r) = job.await.unwrap_or_else(|| (0, Err(tr!("Could not read the data.", "Đọc dữ liệu bị lỗi.").into())));
            this.update(cx, |v, cx| {
                v.loading = false;
                if v.current.as_ref().is_some_and(|c| c.id == id) {
                    match r { Ok(d) => {
                        if let Some(w) = v.want.take().filter(|w| d.screen(w).is_some()) { v.trail = d.trail(&[], "", &w); v.anchor = Some(w.clone()); v.selected = Some(w); }
                        if v.anchor.as_ref().is_some_and(|s| d.screen(s).is_none()) { v.anchor = None; v.selected = None; v.trail.clear(); }
                        if v.selected.as_ref().is_some_and(|s| d.screen(s).is_none()) { v.selected = v.anchor.clone(); }
                        v.trail.retain(|s| d.screen(s).is_some());
                        (v.data, v.error, v.stamp, v.offline) = (Some(d), None, at, None);
                        v.refresh_group();
                        v.agent_tick(cx);
                        // Ảnh lỗi (mất mạng, file chưa có) thì thử lại với bản mới.
                        v.pics.retain(|_, p| !p.failed);
                    } Err(e) => (v.error, v.stamp) = (Some(e), at) }
                    v.start_follow(cx);
                    v.refresh_rows(cx);
                    if v.page == Page::Runs { v.load_run(cx); }
                } else { v.again = true; }
                if std::mem::take(&mut v.again) { v.load(cx); }
            }).ok();
        }).detach();
    }
    /// Đang ở chế độ client: project mở là của máy host.
    pub fn client(&self) -> bool { self.current.as_ref().is_some_and(|e| e.host.is_some()) }
    /// Chờ máy host báo có thay đổi rồi đọc lại. Mất kết nối thì thử lại, thưa dần.
    fn start_follow(&mut self, cx: &mut Context<Self>) {
        let Some((host, id)) = self.current.as_ref().and_then(|e| Some((e.host.clone()?, e.far()?.1.to_string()))) else { return };
        if self.follow.is_some() { return; }
        let mut since = self.data.as_ref().and_then(|d| d.stamp.clone()).unwrap_or_default();
        self.follow = Some(cx.spawn(async move |this, cx| {
            let mut rest = 3;
            loop {
                let (h, p, s) = (host.clone(), id.clone(), since.clone());
                match away(move || h.wait(&p, &s).map_err(|e| e.to_string())).await.unwrap_or_else(|| Err(tr!("Connection error.", "Lỗi kết nối.").into())) {
                    Ok(now) => {
                        (since, rest) = (now, 3);
                        if this.update(cx, |v, cx| {
                            if v.offline.take().is_some() { cx.notify(); }
                            if v.error.is_some() || v.data.as_ref().and_then(|d| d.stamp.as_ref()) != Some(&since) { v.load(cx); }
                        }).is_err() { return; }
                    }
                    Err(e) => {
                        since.clear(); // để lần tới máy host trả lời ngay, không chờ có thay đổi
                        if this.update(cx, |v, cx| if v.offline.as_ref() != Some(&e) { v.offline = Some(e); cx.notify(); }).is_err() { return; }
                        cx.background_executor().timer(Duration::from_secs(rest)).await;
                        rest = (rest * 2).min(10);
                    }
                }
            }
        }));
    }
    pub fn query(&self, cx: &App) -> String { self.search.read(cx).value().to_string() }
    pub fn refresh_rows(&mut self, cx: &mut Context<Self>) {
        let (mut rows, mut side) = (vec![], vec![]);
        if let (Some(d), Page::Screens) = (&self.data, self.page) {
            let q = self.query(cx);
            let found = d.find(&q);
            let narrow = !q.trim().is_empty(); // đang tìm thì mở hết cây
            let mut groups: Vec<(&str, Vec<usize>)> = vec![];
            for i in &found {
                let g = group_of(&d.screens[*i]);
                match groups.iter_mut().find(|x| x.0 == g) { Some(x) => x.1.push(*i), None => groups.push((g, vec![*i])) }
            }
            for (g, l) in groups {
                let open = narrow || !self.closed.contains(&format!("g:{g}"));
                side.push(Side::Group(g.into(), l.iter().filter(|i| d.screens[**i].str("parent").is_none()).count(), open));
                if open { for i in &l {
                    let s = &d.screens[*i];
                    if s.str("parent").is_some_and(|p| !narrow && self.closed.contains(p)) { continue; }
                    side.push(Side::Screen(*i, !narrow && !s.arr("states").is_empty(), !self.closed.contains(s.str("id").unwrap_or(""))));
                } }
                if self.group.as_deref().is_some_and(|x| x != g) { continue; }
                let l: Vec<usize> = l.into_iter().filter(|i| d.test(&d.screens[*i], self.filter)).collect();
                if l.is_empty() { continue; }
                rows.push(Row::Group(g.into(), l.len()));
                rows.extend(l.chunks(self.cols.max(1)).map(|c| Row::Cards(c.to_vec())));
            }
        }
        // Giữ chỗ đang cuộn khi số dòng không đổi (đọc lại dữ liệu).
        if self.grid.item_count() == rows.len() { let at = self.grid.logical_scroll_top(); self.grid.reset(rows.len()); self.grid.scroll_to(at); } else { self.grid.reset(rows.len()); }
        (self.rows, self.side) = (rows, side);
        cx.notify();
    }
    pub fn toggle(&mut self, key: String, cx: &mut Context<Self>) {
        if !self.closed.remove(&key) { self.closed.insert(key); }
        if let Some(e) = &self.current { let mut l: Vec<String> = self.closed.iter().cloned().collect(); l.sort(); self.store.set(&format!("closed.{}", e.id), l); }
        self.refresh_rows(cx);
    }

    /// Đổi ngôn ngữ ngay, không cần mở lại app. Chữ được đọc lại mỗi lần vẽ, trừ chữ gợi ý trong các ô nhập sống lâu.
    pub fn set_lang(&mut self, vi: bool, window: &mut Window, cx: &mut Context<Self>) {
        if let Err(e) = mflow_core::lang::set(vi) { self.say(e.to_string(), false, cx); }
        let page = self.page;
        self.search.update(cx, |s, cx| s.set_placeholder(search_hint(page), window, cx));
        self.composer.update(cx, |s, cx| s.set_placeholder(composer_hint(), window, cx));
        self.help = crate::help::Help::new(window, cx);
        (self.group_pick, self.modal) = (None, None);
        self.qc.relabel();
        // Cảnh báo, lý do lỗi do lõi viết sẵn thành chữ: đọc lại dữ liệu.
        self.load(cx);
        cx.refresh_windows();
    }

    // ---------- đi lại ----------
    pub fn go(&mut self, page: Page, window: &mut Window, cx: &mut Context<Self>) {
        if self.page == page { return; }
        self.page = page;
        self.draft = None;
        self.search.update(cx, |s, cx| {
            s.set_value("", window, cx);
            s.set_placeholder(search_hint(page), window, cx);
        });
        if page == Page::Runs { self.load_run(cx); }
        if page == Page::Home { self.refresh_summaries(cx); self.refresh_hosts(cx); }
        self.agent_tick(cx);
        self.refresh_rows(cx);
        window.focus(&self.focus, cx);
    }
    pub fn select(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        if d.screen(id).is_none() { return; }
        self.go(Page::Screens, window, cx);
        self.trail = d.trail(&self.trail, self.anchor.as_deref().unwrap_or(""), id);
        self.anchor = Some(id.into());
        self.show_detail(id);
        // Mở nhóm và màn cha đang thu gọn để thấy màn vừa chọn.
        let s = d.screen(id).unwrap();
        // Màn nằm ngoài nhóm đang xem thì chuyển sang nhóm của nó.
        if self.group.as_deref().is_some_and(|g| g != group_of(s)) { self.set_group(Some(group_of(s).into()), cx); }
        let (g, p) = (format!("g:{}", group_of(s)), s.str("parent").unwrap_or(""));
        let hidden = [self.closed.remove(&g), self.closed.remove(p)];
        if hidden.contains(&true) { self.refresh_rows(cx); }
        if let Some(k) = self.side.iter().position(|x| matches!(x, Side::Screen(i, ..) if d.screens[*i].str("id") == Some(id))) { self.side_scroll.scroll_to_item(k, ScrollStrategy::Nearest); }
        if self.flow_view { self.flow_reveal(&d, id); }
        window.focus(&self.focus, cx);
        cx.notify();
    }
    fn show_detail(&mut self, id: &str) {
        if self.selected.as_deref() != Some(id) { self.draft = None; self.panel_scroll.set_offset(point(px(0.), px(0.))); }
        self.selected = Some(id.into());
    }
    /// Xem lướt một màn trong chuỗi: đổi khung chi tiết và đưa sơ đồ tới màn đó, luồng đang theo giữ nguyên.
    pub fn peek(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone().filter(|d| d.screen(id).is_some()) else { return };
        if self.anchor.is_none() || !self.flow_view { return self.select(id, window, cx); }
        self.show_detail(id);
        if let Some(k) = self.side.iter().position(|x| matches!(x, Side::Screen(i, ..) if d.screens[*i].str("id") == Some(id))) { self.side_scroll.scroll_to_item(k, ScrollStrategy::Nearest); }
        self.flow_center(&d, id);
        window.focus(&self.focus, cx);
        cx.notify();
    }
    pub fn unselect(&mut self, cx: &mut Context<Self>) { (self.selected, self.anchor, self.draft) = (None, None, None); self.trail.clear(); cx.notify(); }
    pub fn step(&mut self, by: isize, window: &mut Window, cx: &mut Context<Self>) {
        match (self.page, &self.modal) {
            (_, Some(_)) => self.modal_step(by, window, cx),
            (Page::Qc, _) => self.qc_step(by, window, cx),
            (Page::Tasks, _) => self.task_step(by, window, cx),
            (Page::Screens, _) => {
                let (Some(at), Some(d)) = (self.selected.clone(), self.data.clone()) else { return };
                // Trong chuỗi thì chỉ xem lướt; đi quá cuối chuỗi mới nối dài luồng.
                let here = |s: &str| self.trail.iter().position(|x| x == s);
                // Đang xem một màn ngoài chuỗi (ở mục Đi tiếp, Cũng vào từ): lùi là về màn đang theo.
                let to = match here(&at) { Some(k) => k.checked_add_signed(by), None if by < 0 => self.anchor.as_deref().and_then(here), None => None };
                if let Some(id) = to.and_then(|k| self.trail.get(k).cloned()) { return self.peek(&id, window, cx); }
                let n = d.next(&at);
                if by > 0 && n.len() == 1 { let id = n[0].0.clone(); self.select(&at, window, cx); self.select(&id, window, cx); }
            }
            _ => {}
        }
    }
    /// Esc: đóng lớp trên cùng.
    pub fn cancel(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.modal.is_some() { self.modal_cancel(window, cx); }
        else if self.draft.take().is_some() || self.drag.take().is_some() {}
        else if window.has_focused_input(cx) { self.search.update(cx, |s, cx| s.set_value("", window, cx)); }
        else if self.page == Page::Qc && self.qc.open.is_some() { self.open_image(None, window, cx); }
        else if self.page == Page::Tasks { self.task_open = None; }
        else { self.unselect(cx); }
        window.focus(&self.focus, cx);
        cx.notify();
    }

    // ---------- ghi ----------
    pub fn say(&mut self, s: impl Into<String>, ok: bool, cx: &mut Context<Self>) {
        self.toast_n += 1;
        let n = self.toast_n;
        self.toast = Some((s.into(), ok, n));
        cx.spawn(async move |this, cx| {
            cx.background_executor().timer(Duration::from_secs(if ok { 4 } else { 9 })).await;
            this.update(cx, |v, cx| if v.toast.as_ref().is_some_and(|t| t.2 == n) { v.toast = None; cx.notify(); }).ok();
        }).detach();
        cx.notify();
    }
    /// Chạy `job` ở luồng nền rồi báo kết quả về giao diện.
    pub fn act<T: Send + 'static>(&mut self, cx: &mut Context<Self>, job: impl FnOnce() -> Result<T> + Send + 'static, done: impl FnOnce(&mut Self, Result<T>, &mut Context<Self>) + 'static) {
        let t = away(job);
        cx.spawn(async move |this, cx| { let r = t.await.unwrap_or_else(|| Err(anyhow!("{}", tr!("Something went wrong partway through.", "Việc này bị lỗi giữa chừng.")))); this.update(cx, |v, cx| { done(v, r, cx); cx.notify(); }).ok(); }).detach();
    }
    /// Sửa dữ liệu của project đang mở; lỗi thì hiện ra, xong thì đọc lại.
    pub fn change<T: Send + 'static>(&mut self, cx: &mut Context<Self>, f: impl FnOnce(&Entry) -> Result<T> + Send + 'static, done: impl FnOnce(&mut Self, Result<T>, &mut Context<Self>) + 'static) {
        let Some(e) = self.current.clone() else { return };
        let id = e.id.clone();
        self.act(cx, move || f(&e), move |v, r, cx| {
            // Đã sang project khác trong lúc chờ: chỉ còn lỗi là đáng báo.
            if v.current.as_ref().is_none_or(|c| c.id != id) { if let Err(e) = r { v.say(e.to_string(), false, cx); } return; }
            let ok = r.is_ok();
            done(v, r, cx);
            if ok { v.load(cx); }
        });
    }
    pub fn patch_note(&mut self, id: &str, patch: Value, cx: &mut Context<Self>) {
        let id = id.to_string();
        self.change(cx, move |e| ops::run(e, ops::Op::UpdateNote(id, patch)), |v, r, cx| if let Err(e) = r { v.say(e.to_string(), false, cx); });
    }
    /// Xếp lượt chụp (hoặc mở màn). Lỗi trả về để hộp thoại hiện ra.
    pub fn enqueue(&mut self, r: Request, cx: &mut Context<Self>) {
        if self.client() { return self.say(no_capture(), false, cx); }
        let (Some(e), svc) = (self.current.clone(), self.svc.clone()) else { return };
        let open = r.mode == Mode::Open;
        self.act(cx, move || svc.enqueue(&e, r), move |v, r, cx| match r {
            Ok((j, merged, _)) => {
                if matches!(v.modal, Some(crate::modal::Modal::Capture(_))) { v.modal = None; }
                v.log_job = Some(j.id.clone());
                v.say(if merged { trf!("Added to the run already waiting ({})", "Đã gộp vào lượt đang chờ ({})", j.id) } else if open { trf!("Opening the screen on the device ({})", "Đang mở màn trên máy ({})", j.id) } else { trf!("Capture run {} queued", "Đã xếp lượt chụp {}", j.id) }, true, cx);
                v.refresh_jobs(cx);
            }
            Err(e) => if matches!(v.modal, Some(crate::modal::Modal::Capture(_))) { v.modal_error(e.to_string(), cx) } else { v.say(e.to_string(), false, cx) },
        });
    }
    pub fn cancel_job(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(q) = self.current.as_ref().and_then(|e| self.svc.queue(e)) else { return };
        if let Err(e) = q.cancel(id) { self.say(e.to_string(), false, cx); }
        self.refresh_jobs(cx);
    }
    pub fn copy(&mut self, s: impl Into<String>, cx: &mut Context<Self>) { cx.write_to_clipboard(ClipboardItem::new_string(s.into())); self.say(tr!("Copied", "Đã copy"), true, cx); }

    // ---------- ảnh ----------
    /// Ảnh đã thu nhỏ còn cạnh dài `max`, giải nén ở luồng nền; lần đầu trả None rồi tự vẽ lại khi xong.
    pub fn pic(&mut self, url: &str, max: usize, cx: &mut Context<Self>) -> Option<Arc<RenderImage>> {
        let key = self.pic_key(url, max);
        if let Some(p) = self.pics.get_mut(&key) { p.used = self.frame; return p.img.clone(); }
        let (e, url) = (self.data.as_ref()?.entry.clone(), url.to_string());
        self.read_pic(key, move || picture(&ops::fetch(&e, &url).ok()?, max), cx);
        None
    }
    fn pic_key(&self, url: &str, max: usize) -> String { format!("{max}|{}|{url}", self.current.as_ref().map_or("", |e| &e.id)) }
    fn read_pic(&mut self, key: String, read: impl FnOnce() -> Option<image::Frame> + Send + 'static, cx: &mut Context<Self>) {
        self.pics.insert(key.clone(), Pic { img: None, bytes: 0, used: self.frame, failed: false });
        // Ảnh của máy host phải tải: để riêng, không giữ chỗ của luồng nền.
        let (far, (tx, rx)) = (self.client(), futures_channel::oneshot::channel());
        let work = move || { let _ = tx.send(read()); };
        if far { fetch_later(Box::new(work)); } else { cx.background_spawn(async move { work() }).detach(); }
        cx.spawn(async move |this, cx| {
            let f = rx.await.ok().flatten();
            this.update(cx, |v, cx| {
                let Some(p) = v.pics.get_mut(&key) else { return };
                match f { Some(f) => { p.bytes = f.buffer().as_raw().len(); v.pic_bytes += p.bytes; p.img = Some(Arc::new(RenderImage::new(vec![f]))); } None => p.failed = true }
                v.trim_pics(cx);
                cx.notify();
            }).ok();
        }).detach();
    }
    /// Quá mức thì bỏ ảnh lâu không dùng, giữ ảnh đang hiện.
    fn trim_pics(&mut self, cx: &mut Context<Self>) {
        if self.pic_bytes <= PIC_LIMIT { return; }
        let mut old: Vec<(u64, String)> = self.pics.iter().filter(|(_, p)| p.img.is_some() && p.used + 2 < self.frame).map(|(k, p)| (p.used, k.clone())).collect();
        old.sort();
        for (_, k) in old {
            if self.pic_bytes <= PIC_LIMIT * 3 / 4 { break; }
            if let Some(p) = self.pics.remove(&k) { self.pic_bytes -= p.bytes; if let Some(i) = p.img { cx.drop_image(i, None); } }
        }
    }
    pub fn pic_failed(&self, url: &str, max: usize) -> bool { self.pics.get(&self.pic_key(url, max)).is_some_and(|p| p.failed) }
    /// Bỏ ảnh khỏi bộ nhớ khi file cùng tên vừa được ghi lại.
    pub fn forget_pic(&mut self, url: &str, max: usize, cx: &mut Context<Self>) {
        if let Some(p) = self.pics.remove(&self.pic_key(url, max)) { self.pic_bytes -= p.bytes; if let Some(i) = p.img { cx.drop_image(i, None); } }
    }
    pub fn pic_error(&self) -> &'static str { if self.client() { tr!("Could not load the image", "Không tải được ảnh") } else { tr!("Image file missing", "Thiếu file ảnh") } }
    pub fn next_frame(&mut self) { self.frame += 1; }
    pub fn thumb(&mut self, url: Option<&str>, w: f32, h: f32, cx: &mut Context<Self>) -> Div {
        let b = div().flex_none().w(px(w)).h(px(h)).overflow_hidden().bg(CHROME).flex().items_center().justify_center().text_size(px(11.));
        match url {
            Some(u) => match self.pic(u, 480, cx) { Some(p) => b.child(img(p).size_full().object_fit(ObjectFit::Contain)), None if self.pic_failed(u, 480) => b.child(text(self.pic_error(), MUTED)), None => b },
            None => b.child(text(tr!("No screenshot yet", "Chưa có ảnh"), MUTED)),
        }
    }
}

/// Chạy `job` ở luồng riêng: việc qua mạng có thể chờ lâu, không được giữ chỗ của luồng nền. None: `job` hỏng.
pub fn away<T: Send + 'static>(job: impl FnOnce() -> T + Send + 'static) -> impl Future<Output = Option<T>> {
    let (tx, rx) = futures_channel::oneshot::channel();
    std::thread::spawn(move || { let _ = tx.send(job()); });
    async move { rx.await.ok() }
}
type Job0 = Box<dyn FnOnce() + Send>;
static FETCHES: Mutex<Vec<Job0>> = Mutex::new(vec![]);
/// Tải ảnh từ máy host bằng vài luồng; ảnh hỏi sau cùng (đang hiện) được tải trước.
fn fetch_later(job: Job0) {
    static MORE: Condvar = Condvar::new();
    static START: Once = Once::new();
    START.call_once(|| for _ in 0..6 { std::thread::spawn(|| loop {
        let mut l = FETCHES.lock().unwrap();
        let job = loop { match l.pop() { Some(j) => break j, None => l = MORE.wait(l).unwrap() } };
        drop(l);
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
    }); });
    FETCHES.lock().unwrap().push(job);
    MORE.notify_one();
}

/// Báo của hệ điều hành. Chỉ để gọi người dùng quay lại app, không hiện được thì thôi.
fn notify(m: &Value, project: &str) {
    let kind = match m.str("kind") { Some("approval") => tr!("Agent asks to capture", "Agent xin chụp"), Some("question") => tr!("Agent has a question", "Agent hỏi"), _ => tr!("Agent update", "Agent báo") };
    let (title, body) = (format!("{kind} · {project}"), crate::agent::brief(m));
    let quote = |s: &str| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""));
    let r = if cfg!(target_os = "macos") { mflow_core::util::command("osascript").args(["-e", &format!("display notification {} with title {}", quote(&body), quote(&title))]).spawn() }
        else if cfg!(target_os = "linux") { mflow_core::util::command("notify-send").args(["-a", crate::NAME, "--", &title, &body]).spawn() } else { return };
    if let Ok(mut c) = r { std::thread::spawn(move || c.wait()); }
}
