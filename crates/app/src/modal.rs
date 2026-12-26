//! Hộp thoại: chụp/mở màn, dọn dung lượng, so ảnh, kiểm tra task, xem ảnh lớn, bảng lệnh, xác nhận.
use crate::app::{AppView, Drag, Page};
use crate::data::{Data, types, group_of, label_of, qc_url, region, reported};
use crate::panel::{fixed, frame, review_hint};
use crate::ui::*;
use gpui_kit::component::input::{Input, InputEvent, InputState, MoveDown, MoveUp, Textarea, TextareaState};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::radio::Radio;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::init::{About, PLATFORMS, init_project};
use mflow_core::jobs::{Mode, Request};
use mflow_core::ops::{self, Op};
use mflow_core::registry::Entry;
use mflow_core::storage::fmt_bytes;
use mflow_core::util::{Json, local_time, plain};
use mflow_core::devices;
use serde_json::{Value, json};
use std::collections::HashSet;
use std::path::PathBuf;

#[derive(Clone, Copy, PartialEq)]
pub enum Scope { Picked, Stale, Group, All }
pub struct Capture { picked: Vec<String>, open: bool, group: Option<String>, scope: Scope, build: bool, label: Entity<InputState>, devices: Option<Vec<(String, String)>>, device: Option<String>, error: Option<String>, busy: bool }
pub struct Clean { entry: Entry, keep: u32, runs: u32, on: HashSet<&'static str>, remember: bool, plan: Option<(u64, Vec<(String, usize, u64)>)>, /// Số bản và số lượt mà `plan` được tính theo.
    planned: (u32, u32), error: Option<String>, busy: bool }
#[derive(Clone, Copy, PartialEq)]
pub enum Look { Side, Slide, Diff }
/// EVD lúc báo lỗi đặt cạnh các ảnh mới hơn của cùng màn.
struct Pair { left: (String, String), right: Vec<(String, String)>, at: usize }
pub struct Review { ids: Vec<String>, at: usize, reason: Option<Entity<TextareaState>>, error: Option<String>, busy: bool }
pub struct Cmp { screen: Option<String>, a: Option<u64>, b: Option<u64>, region: Option<[f32; 4]>, pair: Option<Pair>, look: Look, pos: f32, stats: Option<Result<(f64, Option<[f32; 4]>, String), String>>, review: Option<Review> }
#[derive(Clone)]
enum Go { Screen(String), Note(String), Image(String), Project(String), Run(&'static str) }
struct Item { kind: &'static str, label: String, detail: String, find: String, go: Go }
pub struct Palette { input: Entity<InputState>, items: Vec<Item>, at: usize, scroll: UniformListScrollHandle }
type Action = Box<dyn FnOnce(&mut AppView, &mut Context<AppView>)>;

pub enum Modal { Capture(Capture), Clean(Clean), Cmp(Cmp), Image { items: Vec<(String, String, String)>, at: usize }, Palette(Palette), Confirm { text: String, ok: &'static str, run: Option<Action> }, New(NewProject), Connect(crate::share::Connect), Share(crate::share::Panel) }
/// Thư mục mà app không tự nhận ra là loại gì: hỏi người dùng.
pub struct NewProject { dir: PathBuf, platform: &'static str, app: Entity<InputState>, name: Entity<InputState>, error: Option<String> }

/// Ý nghĩa của từng mục dọn: (khóa, tên, giải thích, chọn sẵn).
fn clean() -> [(&'static str, &'static str, &'static str, bool); 8] { [
    ("twins", tr!("Duplicate screenshots", "Ảnh bị lưu trùng"), tr!("The latest version is stored twice. Nothing is lost by cleaning this.", "Bản mới nhất đang được lưu hai lần. Dọn không mất gì."), true),
    ("webp", tr!("PNG images to convert to WebP", "Ảnh PNG đổi sang WebP"), tr!("Every pixel stays the same at about half the size. The Electron 0.5 app cannot compare WebP images.", "Giữ nguyên từng điểm ảnh, nhẹ hơn khoảng một nửa. App Electron 0.5 không so được ảnh WebP."), false),
    ("pack", tr!("Uncompressed failure logs", "Log lỗi chưa nén"), tr!("Compressed, still readable.", "Nén lại, vẫn đọc được."), true),
    ("versions", tr!("Old screenshots", "Ảnh cũ"), tr!("Images that unfinished tasks need for before/after are kept.", "Giữ lại ảnh mà task chưa xong còn cần để so trước/sau."), true),
    ("logs", tr!("Logs of failed screens", "Log của màn chụp lỗi"), tr!("Logs and images from failures. The result of each run is kept.", "Log và ảnh lúc lỗi. Kết quả của từng lượt chụp vẫn còn."), true),
    ("temp", tr!("Temporary files", "Tệp tạm"), tr!("Recreated when needed.", "Tự tạo lại khi cần."), true),
    ("qc", tr!("Finished EVD", "EVD đã xong"), tr!("Every bug on the image is closed. The tasks stay, without the image.", "Mọi lỗi trên ảnh đã đóng. Task vẫn còn nhưng không còn ảnh."), false),
    ("unused", tr!("Unused images", "Ảnh không còn dùng"), tr!("From screens removed from the map, or files not in the list.", "Của màn đã xóa khỏi bản đồ, hoặc tệp không có trong danh sách."), false),
] }
fn commands() -> [(&'static str, &'static str, &'static str); 18] { [
    ("task-new", tr!("New task…", "Thêm task…"), "Ctrl+N"),
    ("capture", tr!("Recapture screens…", "Chụp lại ảnh…"), ""), ("page-screens", tr!("Go to: Screens", "Mở: Màn hình"), ""), ("page-tasks", tr!("Go to: Tasks", "Mở: Task"), ""), ("page-runs", tr!("Go to: Runs", "Mở: Lượt chụp"), ""), ("page-qc", tr!("Go to: EVD", "Mở: EVD"), ""), ("page-agent", tr!("Go to: Agent", "Mở: Agent"), ""), ("page-help", tr!("Go to: Help", "Mở: Hướng dẫn"), ""), ("page-home", tr!("Go to: All projects", "Mở: Tất cả project"), ""),
    ("connect", tr!("Connect to a host…", "Nối tới máy host…"), ""), ("share", tr!("Let others connect…", "Cho máy khác kết nối…"), ""),
    ("review", tr!("Review fixed tasks one by one", "Kiểm tra lần lượt task đã sửa"), ""), ("clean", tr!("Free up space…", "Dọn dung lượng…"), ""), ("side", tr!("Toggle sidebar", "Ẩn/hiện thanh bên"), "Ctrl+B"), ("bottom", tr!("Toggle bottom panel", "Ẩn/hiện panel dưới"), "Ctrl+J"), ("theme", tr!("Switch light/dark theme", "Đổi giao diện sáng/tối"), ""), ("lang", tr!("Đổi sang tiếng Việt (Vietnamese)", "Switch to English (tiếng Anh)"), ""), ("reload", tr!("Reload data", "Đọc lại dữ liệu"), "F5"),
] }

impl AppView {
    // ---------- chung ----------
    pub fn modal_error(&mut self, e: String, cx: &mut Context<Self>) {
        match &mut self.modal { Some(Modal::Capture(c)) => (c.error, c.busy) = (Some(e), false), Some(Modal::Clean(c)) => (c.error, c.busy) = (Some(e), false), Some(Modal::New(c)) => c.error = Some(e), Some(Modal::Connect(c)) => (c.error, c.busy) = (Some(e), false), _ => self.say(e, false, cx) }
    }
    pub fn modal_cancel(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(Modal::Cmp(Cmp { review: Some(r), .. })) = &mut self.modal && r.reason.take().is_some() { cx.notify(); return; }
        self.modal = None;
        window.focus(&self.focus, cx);
        cx.notify();
    }
    pub fn modal_step(&mut self, by: isize, _: &mut Window, cx: &mut Context<Self>) {
        match &mut self.modal {
            Some(Modal::Image { items, at }) => if let Some(k) = at.checked_add_signed(by).filter(|k| *k < items.len()) { *at = k; },
            Some(Modal::Cmp(Cmp { review: Some(r), .. })) => if let Some(k) = r.at.checked_add_signed(by).filter(|k| *k < r.ids.len()) { let ids = r.ids.clone(); self.review_at(ids, k, cx); },
            _ => {}
        }
        cx.notify();
    }
    pub fn modal_view(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<AnyElement> {
        let size = window.viewport_size();
        let (vw, vh) = (f32::from(size.width), f32::from(size.height));
        let mut top = false;
        let (body, w) = match self.modal.as_ref()? {
            Modal::Capture(_) => (self.capture_view(cx), 460.), Modal::Clean(_) => (self.clean_view(cx), 540.), Modal::Cmp(_) => (self.cmp_view(vw * 0.92 - 40., vh * 0.94 - 40., cx), vw * 0.92),
            Modal::Image { .. } => (self.image_view(vw * 0.92 - 40., vh * 0.94 - 40., cx), vw * 0.92), Modal::Palette(_) => { top = true; (self.palette_view(cx), 620.) }
            Modal::New(_) => (self.new_view(cx), 460.),
            Modal::Connect(_) => (self.connect_view(cx), 480.), Modal::Share(_) => (self.share_view(vh * 0.86, cx), 620.),
            Modal::Confirm { text: t, ok, .. } => (col().gap(px(14.)).child(text(t.clone(), STRONG)).child(row().gap(px(8.)).justify_end().child(btn("m-no", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))).child(danger_btn("m-yes", *ok).on_click(cx.listener(|v, _, w, cx| {
                if let Some(Modal::Confirm { run: Some(f), .. }) = v.modal.take() { f(v, cx); }
                w.focus(&v.focus, cx);
                cx.notify();
            })))), 420.),
        };
        let pad = if top { 0. } else { 18. };
        Some(self.dragging(div(), cx).absolute().top_0().left_0().size_full().bg(rgba(0x00000088)).occlude().flex().flex_col().items_center().when(!top, |d| d.justify_center()).when(top, |d| d.pt(px(5.)))
            .on_mouse_down(MouseButton::Left, cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))
            .child(div().w(px(w.min(vw - 20.))).max_h(px(vh * 0.96)).p(px(pad)).rounded(px(8.)).bg(SURFACE).border_1().border_color(BORDER).shadow_xl().text_color(TEXT).occlude().on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation()).child(body)).into_any_element())
    }
    pub fn modal_head(&self, t: impl Into<SharedString>, cx: &mut Context<Self>) -> Div { row().pb(px(8.)).child(title(t).flex_1().min_w_0()).child(icon_btn("m-close", "x", tr!("Close (Esc)", "Đóng (Esc)")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))) }

    // ---------- tạo project ----------
    pub fn ask_new(&mut self, dir: PathBuf, seen: About, window: &mut Window, cx: &mut Context<Self>) {
        let platform = PLATFORMS.iter().find(|p| Some(p.0) == seen.platform.as_deref()).map_or("android", |p| p.0);
        let app = cx.new(|cx| InputState::new(window, cx).default_value(seen.app.unwrap_or_default()));
        let name = cx.new(|cx| InputState::new(window, cx).default_value(seen.name));
        app.update(cx, |s, cx| s.focus(window, cx));
        self.modal = Some(Modal::New(NewProject { dir, platform, app, name, error: None }));
        cx.notify();
    }
    fn create_project(&mut self, cx: &mut Context<Self>) {
        let Some(Modal::New(c)) = &self.modal else { return };
        let (dir, platform, app, name) = (c.dir.clone(), c.platform, c.app.read(cx).value().to_string(), c.name.read(cx).value().to_string());
        self.act(cx, move || init_project(&dir, Some(platform), Some(&app), Some(&app), Some(&name)), |v, r, cx| match r {
            Ok(i) => { v.modal = None; v.project_added(i.project, true, cx); }
            Err(e) => v.modal_error(e.to_string(), cx),
        });
    }
    fn new_view(&mut self, cx: &mut Context<Self>) -> Div {
        let Some(Modal::New(c)) = &self.modal else { return div() };
        let field = |l: &'static str, i: &Entity<InputState>| row().gap(px(8.)).child(small(l, MUTED).w(px(110.)).flex_none()).child(div().flex_1().min_w_0().child(Input::new(i).small()));
        col().gap(px(10.)).child(self.modal_head(tr!("Create project", "Tạo project"), cx)).child(line(c.dir.display().to_string(), STRONG)).child(small(tr!("The source code does not say enough about this app. Please fill in the rest.", "App chưa đọc được đủ thông tin từ source code, bạn điền giúp phần dưới."), MUTED))
            .child(row().gap(px(8.)).child(small(tr!("App type", "Loại app"), MUTED).w(px(110.)).flex_none()).children(PLATFORMS.map(|(k, l)| pill(k, l, c.platform == k).on_click(cx.listener(move |v, _, _, cx| { if let Some(Modal::New(c)) = &mut v.modal { c.platform = k; } cx.notify(); })))))
            .child(field(match c.platform { "ios" => "Bundle id", "web" => tr!("Address", "Địa chỉ"), _ => "applicationId" }, &c.app)).child(field(tr!("App name", "Tên app"), &c.name)).children(c.error.clone().map(|e| text(e, DANGER)))
            .child(row().gap(px(8.)).justify_end().child(btn("n-no", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))).child(main_btn("n-yes", tr!("Create project", "Tạo project")).on_click(cx.listener(|v, _, _, cx| v.create_project(cx)))))
    }

    // ---------- chụp, mở màn ----------
    /// `picked`: chụp đúng các màn này. `open`: chỉ mở màn trên máy để xem, không chụp.
    pub fn ask_capture(&mut self, picked: Option<Vec<String>>, open: bool, window: &mut Window, cx: &mut Context<Self>) {
        if self.client() { return self.say(mflow_core::share::no_capture(), false, cx); }
        let Some(d) = self.data.clone() else { return };
        let picked = picked.unwrap_or_default();
        let group = self.group.clone().or_else(|| self.selected.as_ref().and_then(|s| d.screen(s)).map(|s| group_of(s).to_string()));
        let scope = if !picked.is_empty() { Scope::Picked } else if d.stale().next().is_some() { Scope::Stale } else { Scope::All };
        let label = cx.new(|cx| InputState::new(window, cx).placeholder(tr!("Run name, for example Build 1.4.2 (optional)", "Tên lượt, ví dụ Build 1.4.2 (không bắt buộc)")));
        self.modal = Some(Modal::Capture(Capture { build: d.app.str("build").is_some() && picked.is_empty(), picked, open, group, scope, label, devices: d.web.then(Vec::new), device: None, error: None, busy: false }));
        if !d.web { self.find_devices(cx); }
        window.focus(&self.focus, cx);
        cx.notify();
    }
    fn find_devices(&mut self, cx: &mut Context<Self>) {
        let (Some(d), Some(e), svc) = (self.data.clone(), self.current.clone(), self.svc.clone()) else { return };
        let platform = d.app.str("platform").unwrap_or("android").to_string();
        if let Some(Modal::Capture(c)) = &mut self.modal { (c.devices, c.device) = (None, None); }
        self.act(cx, move || { let n = devices::names(&platform); Ok(svc.devices(&platform).into_iter().map(|d| { let l = n.get(&d).cloned().unwrap_or_else(|| d.clone()); (d, l) }).collect::<Vec<_>>()) }, move |v, r, _| {
            let last = v.store.str(&format!("device.{}", e.id)).map(str::to_string);
            // Một máy thì chọn sẵn; nhiều máy thì chỉ chọn sẵn máy đã dùng lần trước, vì chụp xóa dữ liệu app trên máy đó.
            if let (Some(Modal::Capture(c)), Ok(l)) = (&mut v.modal, r) { c.device = if l.len() == 1 { Some(l[0].0.clone()) } else { last.filter(|x| l.iter().any(|y| y.0 == *x)) }; c.devices = Some(l); }
        });
    }
    fn capture_ids(&self, c: &Capture, d: &Data) -> (usize, Vec<String>) {
        let ids = |l: Vec<&Value>| { let l: Vec<String> = l.iter().filter_map(|s| s.str("id").map(str::to_string)).collect(); (l.len(), l) };
        match c.scope { Scope::Picked => (c.picked.len(), c.picked.clone()), Scope::Stale => ids(d.stale().collect()), Scope::All => ids(d.reachable().collect()), Scope::Group => ids(d.reachable().filter(|s| c.group.as_deref() == Some(group_of(s))).collect()) }
    }
    fn start_capture(&mut self, cx: &mut Context<Self>) {
        let (Some(d), Some(Modal::Capture(c))) = (self.data.clone(), &self.modal) else { return };
        if c.busy { return; }
        let (_, ids) = self.capture_ids(c, &d);
        let (mode, screens) = if c.open { (Mode::Open, ids) } else { match c.scope { Scope::Stale => (Mode::Stale, vec![]), Scope::All => (Mode::All, vec![]), _ => (Mode::Screens, ids) } };
        let label = c.label.read(cx).value().trim().to_string();
        let r = Request { mode, screens, label: (!label.is_empty()).then_some(label), build: c.build && !c.open, source: Some("app".into()), devices: c.device.clone().into_iter().collect(), root: None };
        if let (Some(dev), Some(e)) = (c.device.clone(), &self.current) { let k = format!("device.{}", e.id); self.store.set(&k, dev); }
        if let Some(Modal::Capture(c)) = &mut self.modal { (c.busy, c.error) = (true, None); }
        self.enqueue(r, cx);
        cx.notify();
    }
    fn capture_view(&mut self, cx: &mut Context<Self>) -> Div {
        let (Some(d), Some(Modal::Capture(c))) = (self.data.clone(), &self.modal) else { return div() };
        let names = |l: &[String]| format!("{}{}", l.iter().take(3).map(|i| d.name(i)).collect::<Vec<_>>().join(", "), if l.len() > 3 { "…" } else { "" });
        let mut b = col().gap(px(9.)).child(self.modal_head(if c.open { tr!("Open screen on device", "Mở màn trên máy") } else { tr!("Recapture screens", "Chụp lại ảnh") }, cx));
        if !c.picked.is_empty() { b = b.child(text(if c.picked.len() == 1 { trf!("Screen {}", "Màn {}", names(&c.picked)) } else { trf!("{} screen‹s›: {}", "{} màn: {}", c.picked.len(), names(&c.picked)) }, STRONG)); }
        else {
            let mut l = vec![(Scope::Stale, tr!("Screens that need recapture", "Màn cần chụp lại").to_string()), (Scope::All, tr!("All reachable screens", "Tất cả màn có đường vào").to_string())];
            if let Some(g) = &c.group { l.insert(1, (Scope::Group, trf!("Group {g}", "Nhóm {g}"))); }
            for (k, (s, label)) in l.into_iter().enumerate() {
                let probe = Capture { scope: s, picked: vec![], group: c.group.clone(), label: c.label.clone(), devices: None, device: None, error: None, ..*c };
                let (n, ids) = self.capture_ids(&probe, &d);
                b = b.child(col().child(Radio::new(("scope", k)).label(format!("{label} ({n})")).checked(c.scope == s).disabled(n == 0).on_click(cx.listener(move |v, _, _, cx| { if let Some(Modal::Capture(c)) = &mut v.modal { c.scope = s; } cx.notify(); }))).child(small(if n == 0 { tr!("Every screen already has an up-to-date screenshot.", "Mọi màn đã có ảnh mới nhất.").into() } else { names(&ids) }, MUTED).pl(px(24.))));
            }
        }
        let n = self.capture_ids(c, &d).0;
        if !d.web {
            b = b.child(heading(tr!("DEVICE", "MÁY")));
            match &c.devices {
                None => b = b.child(small(tr!("Looking for devices…", "Đang tìm máy…"), MUTED)),
                Some(l) if l.is_empty() => b = b.child(row().gap(px(6.)).child(text(trf!("No {} device found. Start an emulator or plug in a device, then", "Không thấy máy {} nào. Mở máy ảo hoặc cắm máy rồi", if d.app.str("platform") == Some("ios") { "iOS" } else { "Android" }), TEXT)).child(link("find", tr!("search again", "tìm lại")).on_click(cx.listener(|v, _, _, cx| v.find_devices(cx))))),
                Some(l) => for (k, (id, name)) in l.iter().enumerate() {
                    let pick = id.clone();
                    b = b.child(row().gap(px(8.)).child(Radio::new(("device", k)).label(name.clone()).checked(c.device.as_ref() == Some(id)).on_click(cx.listener(move |v, _, _, cx| { if let Some(Modal::Capture(c)) = &mut v.modal { c.device = Some(pick.clone()); } cx.notify(); }))).when(name != id, |b| b.child(mono(id.clone(), MUTED))));
                },
            }
        }
        if !c.open {
            if let Some(x) = d.app.str("build") { b = b.child(Checkbox::new("build").label(tr!("Build and install the app before capturing", "Build và cài app mới trước khi chụp")).tooltip(x.to_string()).checked(c.build).on_click(cx.listener(|v, on: &bool, _, cx| { if let Some(Modal::Capture(c)) = &mut v.modal { c.build = *on; } cx.notify(); }))); }
            if c.picked.is_empty() { b = b.child(Input::new(&c.label)); }
        }
        if !d.web { b = b.child(row().gap(px(6.)).p(px(8.)).rounded(px(5.)).bg(WARN.a(0x18)).child(icon("triangle-alert").text_color(WARN).size(px(15.))).child(small(trf!("{}'s data on the selected device will be erased, including the sign-in.", "Dữ liệu của {} trên máy được chọn sẽ bị xóa, gồm cả đăng nhập.", d.app_name()), TEXT).flex_1().min_w_0())); }
        let ready = n > 0 && (d.web || c.device.is_some());
        b.children(c.error.clone().map(|e| text(e, DANGER))).child(row().gap(px(8.)).justify_end().pt(px(4.)).child(btn("c-no", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx))))
            .child(main_btn("c-go", if c.open { tr!("Open screen", "Mở màn").into() } else { trf!("Capture {n} screen‹s›", "Chụp {n} màn") }).disabled(!ready || c.busy).loading(c.busy).on_click(cx.listener(|v, _, _, cx| v.start_capture(cx)))))
    }

    // ---------- dọn dung lượng ----------
    pub fn ask_clean(&mut self, e: Entry, cx: &mut Context<Self>) {
        self.modal = Some(Modal::Clean(Clean { entry: e, keep: 3, runs: 3, on: clean().iter().filter(|c| c.3).map(|c| c.0).collect(), remember: false, plan: None, planned: (0, 0), error: None, busy: false }));
        self.plan_clean(cx);
    }
    fn plan_clean(&mut self, cx: &mut Context<Self>) {
        let Some(Modal::Clean(c)) = &self.modal else { return };
        let (e, keep, runs) = (c.entry.clone(), c.keep, c.runs);
        let of = (c.entry.id.clone(), c.keep, c.runs);
        self.act(cx, move || ops::storage_plan(&e, keep, runs), move |v, r, _| if let Some(Modal::Clean(c)) = &mut v.modal && (&c.entry.id, c.keep, c.runs) == (&of.0, of.1, of.2) { match r { Ok(p) => (c.plan, c.planned) = (Some(p), (of.1, of.2)), Err(e) => c.error = Some(e.to_string()) } });
        cx.notify();
    }
    fn run_clean(&mut self, cx: &mut Context<Self>) {
        let Some(Modal::Clean(c)) = &mut self.modal else { return };
        if c.planned != (c.keep, c.runs) { return; }
        let Some((_, l)) = &c.plan else { return };
        let items: Vec<String> = l.iter().filter(|(k, n, _)| *n > 0 && c.on.contains(k.as_str())).map(|x| x.0.clone()).collect();
        (c.busy, c.error) = (true, None);
        let (e, keep, runs, remember) = (c.entry.clone(), c.keep, c.runs, c.remember);
        self.act(cx, move || ops::storage_clean(&e, &items, keep, runs, remember), |v, r, cx| match r {
            Ok((freed, left)) => { v.modal = None; v.say(trf!("Freed {}, {} left", "Đã giảm {}, còn {}", fmt_bytes(freed), fmt_bytes(left)), true, cx); v.load(cx); }
            Err(e) => v.modal_error(e.to_string(), cx),
        });
    }
    fn clean_view(&mut self, cx: &mut Context<Self>) -> Div {
        let Some(Modal::Clean(c)) = &self.modal else { return div() };
        let mut b = col().gap(px(8.)).child(self.modal_head(tr!("Free up space", "Dọn dung lượng"), cx));
        let mut bytes = 0;
        match &c.plan {
            None if c.error.is_none() => b = b.child(text(tr!("Calculating…", "Đang tính…"), MUTED)),
            None => {}
            Some((total, l)) => {
                b = b.child(text(trf!("{} is using {}.", "{} đang chiếm {}.", c.entry.name, fmt_bytes(*total)), STRONG));
                for (key, name, detail, _) in clean() {
                    let Some(&(_, n, size)) = l.iter().find(|x| x.0 == key) else { continue };
                    let nums: Option<(&'static [u32], u32, &str, bool)> = match key { "versions" => Some((&[1, 2, 3, 5, 10], c.keep, tr!("versions per screen", "bản mỗi màn"), true)), "logs" => Some((&[0, 1, 3, 5, 10], c.runs, tr!("latest runs", "lượt gần nhất"), false)), _ => None };
                    if n == 0 && nums.is_none() { continue; }
                    let on = n > 0 && c.on.contains(key);
                    if on { bytes += size; }
                    b = b.child(div().flex().gap(px(8.)).child(Checkbox::new(key).checked(on).disabled(n == 0).accessibility_label(name).on_click(cx.listener(move |v, on: &bool, _, cx| { if let Some(Modal::Clean(c)) = &mut v.modal { if *on { c.on.insert(key); } else { c.on.remove(key); } } cx.notify(); })))
                        .child(col().flex_1().child(text(name, if n > 0 { STRONG } else { MUTED })).child(small(detail, MUTED)).children(nums.map(|(l, cur, unit, keep)| row().gap(px(4.)).pt(px(3.)).child(small(tr!("keep", "giữ"), MUTED)).children(l.iter().map(|x| {
                            let x = *x;
                            pill(sid(format!("{key}{x}")), x.to_string(), cur == x).px(px(7.)).py(px(0.)).on_click(cx.listener(move |v, _, _, cx| { if let Some(Modal::Clean(c)) = &mut v.modal { if keep { c.keep = x; } else { c.runs = x; } } v.plan_clean(cx); }))
                        }).collect::<Vec<_>>()).child(small(unit.to_string(), MUTED)))))
                        .child(text(if n > 0 { fmt_bytes(size) } else { tr!("nothing", "không có gì").into() }, if n > 0 { TEXT } else { MUTED })));
                }
                b = b.child(Checkbox::new("remember").label(tr!("Keep to these limits after every capture", "Tự giữ mức này sau mỗi lần chụp")).checked(c.remember).on_click(cx.listener(|v, on: &bool, _, cx| { if let Some(Modal::Clean(c)) = &mut v.modal { c.remember = *on; } cx.notify(); })));
            }
        }
        b.children(c.error.clone().map(|e| text(e, DANGER))).child(row().gap(px(8.)).pt(px(4.)).child(small(tr!("Deleted files cannot be recovered.", "Xóa rồi không lấy lại được."), MUTED)).child(grow()).child(btn("s-no", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx))))
            .child(main_btn("s-go", if bytes > 0 { trf!("Free up {}", "Dọn {}", fmt_bytes(bytes)) } else { tr!("Free up", "Dọn").into() }).disabled(bytes == 0 || c.busy || c.planned != (c.keep, c.runs)).loading(c.busy).on_click(cx.listener(|v, _, _, cx| v.run_clean(cx)))))
    }

    // ---------- so ảnh, kiểm tra ----------
    fn look(&self) -> Look { match self.store.str("look") { Some("slide") => Look::Slide, Some("diff") => Look::Diff, _ => Look::Side } }
    pub fn open_compare(&mut self, screen: &str, a: Option<u64>, b: Option<u64>, region: Option<[f32; 4]>, cx: &mut Context<Self>) {
        self.modal = Some(Modal::Cmp(Cmp { screen: Some(screen.into()), a, b, region, pair: None, look: self.look(), pos: 0.5, stats: None, review: None }));
        self.run_diff(cx);
    }
    /// So hai bản ở luồng nền: tỉ lệ khác, khung chứa chỗ khác, ảnh tô chỗ khác.
    fn run_diff(&mut self, cx: &mut Context<Self>) {
        cx.notify();
        let (Some(e), Some(Modal::Cmp(c))) = (&self.current, &mut self.modal) else { return };
        c.stats = None;
        let (e, Some(s), Some(a), Some(b)) = (e.clone(), c.screen.clone(), c.a, c.b) else { return };
        if a == b { return; }
        let of = s.clone();
        self.act(cx, move || ops::diff(&e, &s, a, b), move |v, r, cx| {
            let url = r.as_ref().ok().and_then(|x| x.str("url")).unwrap_or("").to_string();
            v.forget_pic(&url, 1400, cx);
            if let Some(Modal::Cmp(c)) = &mut v.modal && (c.a, c.b) == (Some(a), Some(b)) && c.screen.as_ref() == Some(&of) {
                c.stats = Some(r.map(|x| { let k = |k: &str| x["box"].f64(k).map(|v| v as f32); (x.f64("ratio").unwrap_or(0.), (|| Some([k("x")?, k("y")?, k("w")?, k("h")?]))(), url) }).map_err(|e| e.to_string()));
            }
        });
    }
    pub fn open_review(&mut self, ids: Vec<String>, window: &mut Window, cx: &mut Context<Self>) { window.focus(&self.focus, cx); self.review_at(ids, 0, cx); }
    /// Mở task thứ `at` để chấm Đạt / Chưa đạt.
    fn review_at(&mut self, ids: Vec<String>, at: usize, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        let Some(n) = ids.get(at).and_then(|i| d.note(i)) else { self.modal = None; cx.notify(); return };
        let s = n.str("screen").and_then(|s| d.screen(s));
        let now = s.and_then(|s| s.pointer("/shot/v")).and_then(Value::as_u64);
        let pair = n.str("image").and_then(|i| d.image(i)).map(|e| {
            let mut right: Vec<(String, String)> = d.qc.iter().rev().filter(|x| x.str("type") == Some("image") && x.str("id") != e.str("id") && e.str("screen").is_some() && x.str("screen") == e.str("screen") && x.str("added") > n.str("created"))
                .map(|x| (format!("EVD {}{} · {}", x.str("id").unwrap_or(""), x.str("version").map(|v| trf!(" · build {v}", " · bản {v}")).unwrap_or_default(), when_text(x.str("added"))), qc_url(x))).collect();
            if let Some(u) = s.and_then(|s| crate::ui::at(s, "/shot/url")) { right.push((trf!("Captured screenshot · {}", "Ảnh app chụp · {}", when_text(s.and_then(|s| crate::ui::at(s, "/shot/capturedAt")))), u.into())); }
            Pair { left: (trf!("When reported{}", "Lúc báo{}", e.str("version").map(|v| trf!(" · build {v}", " · bản {v}")).unwrap_or_default()), qc_url(e)), right, at: 0 }
        });
        let a = reported(n, s).and_then(|v| v["v"].as_u64()).or(now);
        self.modal = Some(Modal::Cmp(Cmp { screen: n.str("screen").map(str::to_string), a, b: now, region: region(n), look: if pair.is_some() { Look::Side } else { self.look() }, pair, pos: 0.5, stats: None, review: Some(Review { ids, at, reason: None, error: None, busy: false }) }));
        self.run_diff(cx);
    }
    fn decide(&mut self, ok: bool, cx: &mut Context<Self>) {
        let (Some(d), Some(Modal::Cmp(Cmp { review: Some(r), .. }))) = (self.data.clone(), &mut self.modal) else { return };
        let Some(n) = r.ids.get(r.at).and_then(|i| d.note(i)) else { return };
        if r.busy { return; }
        let reason = r.reason.as_ref().map(|t| t.read(cx).value().trim().to_string()).unwrap_or_default();
        let patch = if ok { json!({ "status": "done" }) } else if reason.is_empty() { json!({ "status": "open" }) } else { json!({ "status": "open", "text": trf!("{}\n\nFailed ({}): {reason}", "{}\n\nChưa đạt ({}): {reason}", n.str("text").unwrap_or(""), local_time(&mflow_core::util::now_iso())) }) };
        (r.busy, r.error) = (true, None);
        let (id, ids, at) = (r.ids[r.at].clone(), r.ids.clone(), r.at);
        self.change(cx, move |e| ops::run(e, Op::UpdateNote(id, patch)), move |v, r, cx| match r {
            // Đã đóng hoặc chuyển sang việc khác trong lúc lưu: không mở lại.
            Ok(_) if !matches!(&v.modal, Some(Modal::Cmp(Cmp { review: Some(r), .. })) if r.busy && r.at == at && r.ids == ids) => {}
            Ok(_) => {
                // Qua task kế; chấm xong hết thì đóng.
                let mut left = ids.clone();
                left.remove(at);
                if left.is_empty() { v.modal = None; v.say(if ids.len() > 1 { tr!("All reviewed", "Đã kiểm tra hết").to_string() } else if ok { trf!("{} is done", "{} đã xong", ids[0]) } else { trf!("Sent {} back", "Đã trả lại {}", ids[0]) }, true, cx); } else { let at = at.min(left.len() - 1); v.review_at(left, at, cx); }
            }
            Err(e) => if let Some(Modal::Cmp(Cmp { review: Some(r), .. })) = &mut v.modal { (r.busy, r.error) = (false, Some(e.to_string())); },
        });
    }
    /// Một ảnh vừa khung, kèm các khung đánh dấu.
    fn fitted(&mut self, url: Option<&str>, w: f32, h: f32, marks: Vec<Div>, cx: &mut Context<Self>) -> (Div, f32, f32) {
        let none = |s: &'static str| (div().w(px(w.min(300.))).h(px(h.min(300.))).flex().items_center().justify_center().bg(CHROME).child(text(s, MUTED)), w.min(300.), h.min(300.));
        let Some(u) = url else { return none(tr!("No screenshot yet", "Chưa có ảnh")) };
        let Some(p) = self.pic(u, 1400, cx) else { return none(if self.pic_failed(u, 1400) { self.pic_error() } else { tr!("Opening image…", "Đang mở ảnh…") }) };
        let s = p.size(0);
        let r = i32::from(s.width) as f32 / i32::from(s.height).max(1) as f32;
        let (iw, ih) = if w / r > h { (h * r, h) } else { (w, w / r) };
        (div().relative().flex_none().w(px(iw)).h(px(ih)).child(img(p).size_full()).children(marks), iw, ih)
    }
    fn cmp_view(&mut self, w: f32, h: f32, cx: &mut Context<Self>) -> Div {
        let (Some(d), Some(Modal::Cmp(c))) = (self.data.clone(), &self.modal) else { return div() };
        let s = c.screen.as_ref().and_then(|s| d.screen(s)).cloned();
        let note = c.review.as_ref().and_then(|r| d.note(r.ids.get(r.at)?)).cloned();
        let (a, b, look, pos, area) = (c.a, c.b, c.look, c.pos, c.region);
        let versions = s.as_ref().and_then(|s| s.pointer("/shot/versions")).and_then(Value::as_array).cloned().unwrap_or_default();
        let url = |v: Option<u64>| versions.iter().find(|x| x["v"].as_u64() == v).and_then(|x| x.str("url")).map(str::to_string);
        let (diff_box, diff_url, stat) = match &c.stats { Some(Ok((r, b, u))) => (*b, Some(u.clone()), if *r == 0. { tr!("The two versions are identical", "Hai bản giống hệt nhau").into() } else { trf!("{} of pixels differ", "Khác {} điểm ảnh", pct(*r)) }), Some(Err(e)) => (None, None, e.clone()), None if a == b => (None, None, tr!("No newer version to compare with", "Chưa có bản mới để so").into()), None => (None, None, tr!("Comparing…", "Đang so…").into()) };
        let pair = c.pair.as_ref().map(|p| (p.left.clone(), p.right.clone(), p.at));
        let review = c.review.as_ref().map(|r| (r.ids.len(), r.at, r.reason.clone(), r.error.clone(), r.busy));

        let name = s.as_ref().and_then(|s| s.str("name")).unwrap_or("EVD").to_string();
        let mut out = col().child(self.modal_head(note.as_ref().map_or(name.clone(), |n| format!("{} · {name}", n.str("id").unwrap_or(""))), cx));
        let mut used = 96.;
        if let Some(n) = &note {
            out = out.child(col().pb(px(8.)).gap(px(2.)).child(small(format!("{} · {} · {}", label_of(&types(), n.str("type").unwrap_or("bug")), n.str("author").unwrap_or(""), when_text(n.str("created"))), MUTED)).child(div().id("r-text").max_h(px(76.)).overflow_y_scroll().child(text(n.str("text").unwrap_or("").to_string(), STRONG))).children(fixed(n)).children(review_hint(n)));
            used += 150.;
        }
        if review.as_ref().is_some_and(|r| r.2.is_some()) { used += 70.; }
        let marks = |diff: bool| { let mut l = vec![]; if diff && let Some(b) = &diff_box { l.push(frame(b, WARN, None)); } if let Some(r) = &area { l.push(frame(r, DANGER, None).border_dashed().bg(rgba(0))); } l };
        let hh = (h - used - 30.).max(160.);
        if let Some((left, right, k)) = pair {
            let (l, ..) = self.fitted(Some(&left.1), w / 2. - 20., hh, marks(false), cx);
            let cur = right.get(k).cloned();
            let r = match &cur { Some((_, u)) => self.fitted(Some(u), w / 2. - 20., hh, vec![], cx).0, None => div().w(px(320.)).child(text(if s.is_some() { tr!("This screen has no newer screenshot to compare with. Recapture it, or add an image from the new build.", "Màn này chưa có ảnh mới để so. Chụp lại hoặc thêm ảnh từ bản build mới.") } else { tr!("The image is not linked to a screen, so there is nothing newer to compare with. Check the new build itself, then decide.", "Ảnh chưa gắn màn nên không có ảnh mới để so. Xem trực tiếp trên bản build mới rồi chấm.") }, MUTED)) };
            out = out.child(div().flex().gap(px(20.)).justify_center().child(col().items_center().gap(px(5.)).child(l).child(small(left.0, MUTED))).child(col().items_center().gap(px(5.)).child(r).children(cur.map(|c| small(c.0, MUTED)))
                .when(right.len() > 1, |b| b.child(link("next-pair", trf!("Other images ({}/{})", "Ảnh khác ({}/{})", k + 1, right.len())).text_size(px(12.)).on_click(cx.listener(|v, _, _, cx| { if let Some(Modal::Cmp(Cmp { pair: Some(p), .. })) = &mut v.modal { p.at = (p.at + 1) % p.right.len(); } cx.notify(); }))))));
        } else {
            // Chọn hai bản và cách xem.
            let picks = |first: bool, cur: Option<u64>, cx: &mut Context<Self>| row().gap(px(3.)).children(versions.iter().map(|x| {
                let v = x["v"].as_u64();
                pill(sid(format!("{}{}", if first { "va" } else { "vb" }, x["v"])), format!("v{}", x["v"]), v == cur).px(px(7.)).py(px(1.)).on_click(cx.listener(move |t, _, _, cx| { if let Some(Modal::Cmp(c)) = &mut t.modal { if first { c.a = v; } else { c.b = v; } } t.run_diff(cx); }))
            }).collect::<Vec<_>>());
            let modes = [(Look::Side, tr!("Side by side", "Song song"), "side"), (Look::Slide, tr!("Slide", "Trượt"), "slide"), (Look::Diff, tr!("Difference", "Khác biệt"), "diff")].map(|(m, l, k)| pill(k, l, look == m).on_click(cx.listener(move |v, _, _, cx| { v.store.set("look", k); if let Some(Modal::Cmp(c)) = &mut v.modal { c.look = m; } cx.notify(); })));
            out = out.child(row().flex_wrap().gap(px(8.)).pb(px(8.)).children(modes).child(small(tr!("Before", "Trước"), MUTED)).child(picks(true, a, cx)).child(small(tr!("After", "Sau"), MUTED)).child(picks(false, b, cx)).child(grow()).child(small(stat, MUTED)));
            let cap = |v: Option<u64>, l: &str| small(format!("{l} · v{} · {}", v.unwrap_or(0), when_text(versions.iter().find(|x| x["v"].as_u64() == v).and_then(|x| x.str("capturedAt")))), MUTED);
            out = out.child(match look {
                Look::Side => { let (l, ..) = self.fitted(url(a).as_deref(), w / 2. - 20., hh, marks(true), cx); let (r, ..) = self.fitted(url(b).as_deref(), w / 2. - 20., hh, marks(true), cx); div().flex().gap(px(20.)).justify_center().child(col().items_center().gap(px(5.)).child(l).child(cap(a, tr!("Before", "Trước")))).child(col().items_center().gap(px(5.)).child(r).child(cap(b, tr!("After", "Sau")))) }
                Look::Diff => { let (i, ..) = self.fitted(diff_url.as_deref().or(url(b).as_deref()), w, hh, marks(true), cx); div().flex().justify_center().child(i) }
                Look::Slide => {
                    let (under, iw, ih) = self.fitted(url(b).as_deref(), w, hh, marks(true), cx);
                    let (over, ..) = self.fitted(url(a).as_deref(), iw, ih, vec![], cx);
                    let cell = self.shot_box.clone();
                    div().flex().justify_center().child(under.cursor(CursorStyle::ResizeLeftRight).child(canvas(move |b, _, _| cell.set(b), |_, _, _, _| {}).absolute().top_0().left_0().size_full())
                        .child(div().absolute().top_0().left_0().h_full().w(relative(pos)).overflow_hidden().border_r_2().border_color(ACCENT).child(over))
                        .child(chip(trf!("Before v{}", "Trước v{}", a.unwrap_or(0)), STRONG).absolute().left(px(6.)).bottom(px(6.)).bg(CHROME)).child(chip(trf!("After v{}", "Sau v{}", b.unwrap_or(0)), STRONG).absolute().right(px(6.)).bottom(px(6.)).bg(CHROME))
                        .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, _, cx| { v.drag = Some(Drag::Slide); v.slide(e.position, cx); cx.stop_propagation(); })))
                }
            });
        }
        let Some((total, k, reason, error, busy)) = review else { return out };
        let can = s.as_ref().filter(|s| !s["path"].is_null() && a == b).and_then(|s| s.str("id")).map(str::to_string);
        out.children(reason.as_ref().map(|t| div().pt(px(8.)).child(Textarea::new(t)))).children(error.map(|e| text(e, DANGER))).child(row().gap(px(8.)).pt(px(12.))
            .when(total > 1, |b| b.child(btn("r-prev", tr!("← Previous", "← Trước")).disabled(k == 0).on_click(cx.listener(|v, _, w, cx| v.modal_step(-1, w, cx)))).child(small(format!("{}/{total}", k + 1), MUTED)).child(btn("r-next", tr!("Next →", "Sau →")).disabled(k + 1 == total).on_click(cx.listener(|v, _, w, cx| v.modal_step(1, w, cx)))))
            .child(grow()).when_some(can, |b, id| b.child(no_capture(btn("r-shoot", tr!("Recapture this screen…", "Chụp lại màn này…")), self.client()).on_click(cx.listener(move |v, _, w, cx| v.ask_capture(Some(vec![id.clone()]), false, w, cx)))))
            .map(|b| match reason {
                Some(t) => b.child(btn("r-back", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))).child(danger_btn("r-reject", if t.read(cx).value().trim().is_empty() { tr!("Send back without a reason", "Trả lại, không ghi lý do") } else { tr!("Send task back", "Trả lại task") }).loading(busy).on_click(cx.listener(|v, _, _, cx| v.decide(false, cx)))),
                None => b.child(danger_btn("r-no", tr!("Fail…", "Chưa đạt…")).disabled(busy).on_click(cx.listener(|v, _, w, cx| {
                    let t = cx.new(|cx| TextareaState::new(w, cx).placeholder(tr!("What is still wrong? The developer and the agent will read this.", "Còn sai gì? Dev và agent sẽ đọc phần này.")).rows(2));
                    t.update(cx, |t, cx| t.focus(w, cx));
                    cx.subscribe(&t, |v: &mut Self, _, e: &InputEvent, cx| match e { InputEvent::PressEnter { secondary: true, .. } => v.decide(false, cx), InputEvent::Change => cx.notify(), _ => {} }).detach();
                    if let Some(Modal::Cmp(Cmp { review: Some(r), .. })) = &mut v.modal { r.reason = Some(t); }
                    cx.notify();
                }))).child(main_btn("r-ok", tr!("Pass", "Đạt")).loading(busy).on_click(cx.listener(|v, _, _, cx| v.decide(true, cx)))),
            }))
    }
    pub fn slide(&mut self, p: Point<Pixels>, cx: &mut Context<Self>) { let x = self.shot_point(p).0; if let Some(Modal::Cmp(c)) = &mut self.modal { c.pos = x; } cx.notify(); }

    fn image_view(&mut self, w: f32, h: f32, cx: &mut Context<Self>) -> Div {
        let Some(Modal::Image { items, at }) = &self.modal else { return div() };
        let ((url, name, note), n, k) = (items[*at].clone(), items.len(), *at);
        let (i, ..) = self.fitted(Some(&url), w, h - 100., vec![], cx);
        col().child(self.modal_head(name, cx)).child(div().flex().justify_center().child(i)).child(row().gap(px(8.)).pt(px(8.)).child(small(note, MUTED).flex_1())
            .when(n > 1, |b| b.child(btn("i-prev", "←").disabled(k == 0).on_click(cx.listener(|v, _, w, cx| v.modal_step(-1, w, cx)))).child(small(format!("{}/{n}", k + 1), MUTED)).child(btn("i-next", "→").disabled(k + 1 == n).on_click(cx.listener(|v, _, w, cx| v.modal_step(1, w, cx))))))
    }

    // ---------- bảng lệnh ----------
    pub fn open_palette(&mut self, commands: bool, window: &mut Window, cx: &mut Context<Self>) {
        let mut items = vec![];
        let mut add = |kind, label: String, detail: String, go| items.push(Item { kind, find: plain(&format!("{label} {detail}")), label, detail, go });
        if let Some(d) = self.data.as_ref().filter(|_| !commands) {
            for s in &d.screens { let id = s.str("id").unwrap_or(""); add(tr!("Screen", "Màn"), s.str("name").unwrap_or(id).into(), id.into(), Go::Screen(id.into())); }
            for n in &d.notes { let id = n.str("id").unwrap_or(""); add("Task", format!("{id} · {}", n.str("text").unwrap_or("").lines().next().unwrap_or("")), n.str("screen").map_or(String::new(), |s| d.name(s).into()), Go::Note(id.into())); }
            for e in &d.qc { let id = e.str("id").unwrap_or(""); add("EVD", format!("{id} · {}", e.str("note").or(e.str("name")).unwrap_or("")), e.str("version").unwrap_or("").into(), Go::Image(id.into())); }
        }
        if !commands { for p in self.projects.iter().filter(|p| !p.missing()) { add("Project", p.name.clone(), p.host.as_ref().map_or_else(|| p.root.to_string_lossy().into(), |h| trf!("host {}", "máy host {}", h.name)), Go::Project(p.id.clone())); } }
        for (k, l, key) in self::commands() { if self.data.is_some() || matches!(k, "page-help" | "page-home" | "theme" | "lang" | "side" | "share" | "connect") { add(tr!("Command", "Lệnh"), l.into(), key.into(), Go::Run(k)); } }
        add(tr!("Command", "Lệnh"), tr!("Add a project from a folder…", "Thêm project từ thư mục…").into(), String::new(), Go::Run("add"));
        let input = cx.new(|cx| InputState::new(window, cx).placeholder(if commands { tr!("Run a command…", "Chạy lệnh…") } else { tr!("Find screens, tasks, EVD, projects, commands", "Tìm màn, task, ảnh EVD, project, lệnh") }));
        input.update(cx, |i, cx| i.focus(window, cx));
        cx.subscribe_in(&input, window, |v: &mut Self, _, e: &InputEvent, w, cx| match e {
            InputEvent::Change => { if let Some(Modal::Palette(p)) = &mut v.modal { p.at = 0; p.scroll.scroll_to_item(0, ScrollStrategy::Top); } cx.notify(); }
            InputEvent::PressEnter { .. } => { let k = if let Some(Modal::Palette(p)) = &v.modal { p.found(cx).get(p.at).copied() } else { None }; if let Some(k) = k { v.run_item(k, w, cx); } }
            _ => {}
        }).detach();
        self.modal = Some(Modal::Palette(Palette { input, items, at: 0, scroll: UniformListScrollHandle::new() }));
        cx.notify();
    }
    fn palette_move(&mut self, by: isize, cx: &mut Context<Self>) {
        if let Some(Modal::Palette(p)) = &mut self.modal { let n = p.found(cx).len(); if n > 0 { p.at = (p.at as isize + by).rem_euclid(n as isize) as usize; p.scroll.scroll_to_item(p.at, ScrollStrategy::Nearest); } }
        cx.notify();
    }
    fn run_item(&mut self, k: usize, window: &mut Window, cx: &mut Context<Self>) {
        let Some(Modal::Palette(p)) = self.modal.take() else { return };
        window.focus(&self.focus, cx);
        match p.items[k].go.clone() {
            Go::Screen(id) => self.select(&id, window, cx),
            Go::Note(id) => self.open_task(&id, window, cx),
            Go::Image(id) => self.open_image(Some(id), window, cx),
            Go::Project(id) => if let Some(e) = self.projects.iter().find(|p| p.id == id).cloned() { self.open_project(e, cx); },
            Go::Run(k) => self.command(k, window, cx),
        }
        cx.notify();
    }
    pub fn command(&mut self, k: &str, window: &mut Window, cx: &mut Context<Self>) {
        match k {
            "task-new" => if self.data.is_some() && self.modal.is_none() { self.new_task(window, cx); },
            "capture" => self.ask_capture(None, false, window, cx),
            "clean" => if let Some(e) = self.current.clone() { self.ask_clean(e, cx); },
            "side" => { self.side_open = !self.side_open; self.store.set("side", if self.side_open { "on" } else { "off" }); }
            "bottom" => self.bottom = if self.bottom.is_some() { None } else { Some(if self.running().is_some() { crate::app::Bottom::Log } else { crate::app::Bottom::Problems }) },
            "theme" => { let light = !is_light(); apply_theme(light, cx); self.store.set("theme", if light { "light" } else { "dark" }); }
            "lang" => self.set_lang(!mflow_core::lang::vi(), window, cx),
            "reload" => self.load(cx),
            "add" => self.pick_project(window, cx),
            "connect" => self.ask_connect(window, cx),
            "share" => self.open_share(window, cx),
            "review" => { let l = self.review_ids(cx); if l.is_empty() { self.say(tr!("No tasks waiting for review", "Không có task nào chờ kiểm tra"), true, cx); } else { self.open_review(l, window, cx); } }
            _ => { let p = match k { "page-screens" => Page::Screens, "page-tasks" => Page::Tasks, "page-runs" => Page::Runs, "page-qc" => Page::Qc, "page-agent" => Page::Agent, "page-help" => Page::Help, _ => Page::Home }; self.go(p, window, cx); }
        }
        cx.notify();
    }
    fn palette_view(&mut self, cx: &mut Context<Self>) -> Div {
        let Some(Modal::Palette(p)) = &self.modal else { return div() };
        let n = p.found(cx).len();
        col().on_action(cx.listener(|v, _: &MoveUp, _, cx| v.palette_move(-1, cx))).on_action(cx.listener(|v, _: &MoveDown, _, cx| v.palette_move(1, cx)))
            .capture_action(cx.listener(|v, _: &MoveUp, _, cx| { v.palette_move(-1, cx); cx.stop_propagation(); })).capture_action(cx.listener(|v, _: &MoveDown, _, cx| { v.palette_move(1, cx); cx.stop_propagation(); }))
            .child(div().p(px(8.)).child(Input::new(&p.input))).when(n == 0, |b| b.child(text(tr!("Nothing matches.", "Không có gì khớp."), MUTED).p(px(12.))))
            .child(uniform_list("palette", n, cx.processor(|v: &mut Self, r: std::ops::Range<usize>, _, cx| {
                let Some(Modal::Palette(p)) = &v.modal else { return vec![] };
                let l = p.found(cx);
                r.filter_map(|k| { let i = *l.get(k)?; Some((k, i, &p.items[i])) }).map(|(k, i, x)| row().id(("pal", k)).role(Role::Button).aria_label(x.label.clone()).w_full().h(px(28.)).px(px(12.)).gap(px(10.)).cursor_pointer().when(k == p.at, |d| d.bg(SELECT)).hover(|s| s.bg(HOVER))
                    .child(small(x.kind, MUTED).w(px(52.)).flex_none()).child(line(x.label.clone(), STRONG).flex_1().min_w_0()).child(line(x.detail.clone(), MUTED).text_size(px(12.)).max_w(px(220.))).on_click(cx.listener(move |v, _, w, cx| v.run_item(i, w, cx)))).collect()
            })).track_scroll(&p.scroll).h(px((n as f32 * 28.).min(392.))).mb(px(6.)))
    }
}
impl Palette {
    fn found(&self, cx: &App) -> Vec<usize> {
        let q = plain(&self.input.read(cx).value());
        let words: Vec<&str> = q.split_whitespace().collect();
        self.items.iter().enumerate().filter(|(_, x)| words.iter().all(|w| x.find.contains(w))).map(|x| x.0).collect()
    }
}
