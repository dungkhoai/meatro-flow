//! Khung chi tiết một màn, khoanh vùng trên ảnh, và form ghi task (dùng chung với ảnh EVD).
use crate::app::{AppView, Drag, Tab};
use crate::data::{Data, status, types, agent_prompt, label_of, open_note, region, reported};
use crate::modal::Modal;
use crate::ui::*;
use gpui_kit::component::button::Button;
use gpui_kit::component::input::{Input, InputEvent, InputState, Textarea, TextareaState};
use gpui_kit::component::searchable_list::{SearchableListItem, SearchableVec};
use gpui_kit::component::select::{Select, SelectState};
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::ops::{self, Op};
use mflow_core::project::NewNote;
use mflow_core::util::{Json, plain, truthy};
use serde_json::{Value, json};
use std::sync::Arc;

/// Mục của dropdown có ô tìm; tìm không cần dấu.
#[derive(Clone)]
pub struct Opt { pub value: String, pub label: SharedString, pub find: String }
impl Opt { pub fn new(value: &str, label: String) -> Self { Self { value: value.into(), find: plain(&format!("{label} {value}")), label: label.into() } } }
impl SearchableListItem for Opt {
    type Value = String;
    fn title(&self) -> SharedString { self.label.clone() }
    fn value(&self) -> &String { &self.value }
    fn matches(&self, q: &str) -> bool { self.find.contains(&plain(q.trim())) }
}
pub type Pick = Entity<SelectState<SearchableVec<Opt>>>;
pub fn pick_state(l: Vec<Opt>, cur: &str, window: &mut Window, cx: &mut App) -> Pick {
    let k = l.iter().position(|o| o.value == cur).map(|k| gpui_kit::component::IndexPath::default().row(k));
    cx.new(|cx| SelectState::new(SearchableVec::new(l), k, window, cx).searchable(true))
}

/// Dropdown các nút của một màn.
fn element_pick(screen: Option<&Value>, cur: &str, window: &mut Window, cx: &mut App) -> Pick {
    let mut l = vec![Opt::new("", tr!("No button", "Không gắn nút").into())];
    for a in screen.map_or(&[][..], |s| s.arr("actions")) { if let Some(id) = a.str("id") { l.push(Opt::new(id, format!("{} ({id})", a.str("label").unwrap_or("")))); } }
    if !cur.is_empty() && !l.iter().any(|o| o.value == cur) { l.push(Opt::new(cur, cur.into())); }
    pick_state(l, cur, window, cx)
}
/// Task đang viết hoặc đang sửa.
pub struct Draft {
    pub note: Option<String>,
    pub region: Option<[f32; 4]>,
    had_region: Option<[f32; 4]>,
    /// Giá trị lúc mở form: chỉ lưu trường người dùng đổi, để không đè việc agent vừa làm.
    was: Value,
    pub screen: Option<String>,
    pub image: Option<String>,
    build: Option<String>,
    kind: String,
    status: String,
    text: Entity<TextareaState>,
    author: Entity<InputState>,
    element: Pick,
    error: Option<String>,
    busy: bool,
}
/// Ảnh đang khoanh: của màn app chụp, hoặc ảnh EVD.
pub struct Shot<'a> { pub url: &'a str, /// Chỉ xem (ảnh cũ, đã có bản chụp mới hơn): không khoanh lại được.
    pub lock: bool }

fn inside(r: &[f32; 4], p: (f32, f32)) -> bool { p.0 >= r[0] && p.0 <= r[0] + r[2] && p.1 >= r[1] && p.1 <= r[1] + r[3] }
fn rect(a: (f32, f32), b: (f32, f32)) -> [f32; 4] { [a.0.min(b.0), a.1.min(b.1), (a.0 - b.0).abs(), (a.1 - b.1).abs()] }
pub fn status_color(s: Option<&str>) -> Color { match s { Some("in_progress") => ACCENT, Some("review") => STATE, Some("done") => OK, _ => WARN } }
/// Khung chữ nhật đặt theo tỉ lệ trên ảnh.
pub fn frame(r: &[f32; 4], color: Color, label: Option<String>) -> Div {
    div().absolute().left(relative(r[0])).top(relative(r[1])).w(relative(r[2])).h(relative(r[3])).border_2().border_color(color).bg(color.a(0x20)).rounded(px(3.))
        .when_some(label, |d, l| d.child(div().absolute().left(px(-2.)).top(px(-2.)).px(px(5.)).rounded(px(3.)).bg(color).text_color(BG).text_size(px(11.)).line_height(px(16.)).font_weight(FontWeight::BOLD).child(l)))
}
fn num(n: &Value) -> String { n.str("id").unwrap_or("").trim_start_matches("N-").into() }

impl AppView {
    pub fn start_draft(&mut self, note: Option<&Value>, region: Option<[f32; 4]>, screen: Option<&Value>, image: Option<&Value>, window: &mut Window, cx: &mut Context<Self>) {
        let get = |k: &str| note.and_then(|n| n.str(k)).unwrap_or("").to_string();
        let text = cx.new(|cx| TextareaState::new(window, cx).placeholder(tr!("What needs fixing here?", "Cần sửa gì ở đây?")).rows(3).default_value(get("text")));
        cx.subscribe(&text, |v: &mut Self, _, e: &InputEvent, cx| if matches!(e, InputEvent::PressEnter { secondary: true, .. }) { v.save_draft(cx); }).detach();
        text.update(cx, |t, cx| t.focus(window, cx));
        let who = self.store.str("author").unwrap_or("").to_string();
        let author = cx.new(|cx| InputState::new(window, cx).placeholder(tr!("Your name", "Tên bạn")).default_value(who));
        let element = element_pick(screen, &get("element"), window, cx);
        let or = |s: String, d: &str| if s.is_empty() { d.to_string() } else { s };
        self.draft = Some(Draft {
            note: note.and_then(|n| n.str("id")).map(str::to_string), region, had_region: note.and_then(crate::data::region), was: json!({ "text": get("text").trim(), "type": or(get("type"), "bug"), "status": or(get("status"), "open"), "element": Some(get("element")).filter(|e| !e.is_empty()) }), screen: screen.and_then(|s| s.str("id")).map(str::to_string), image: image.and_then(|e| e.str("id")).map(str::to_string),
            build: image.and_then(|e| e.str("version")).map(str::to_string), kind: or(get("type"), "bug"), status: or(get("status"), "open"), text, author, element, error: None, busy: false,
        });
        cx.notify();
    }
    /// Đổi màn của task đang viết: danh sách nút và vùng khoanh theo màn cũ không còn đúng.
    pub fn draft_screen(&mut self, id: Option<String>, window: &mut Window, cx: &mut Context<Self>) {
        let element = element_pick(id.as_ref().and_then(|i| self.data.as_ref()?.screen(i)), "", window, cx);
        if let Some(d) = &mut self.draft { (d.screen, d.element, d.region, d.error) = (id, element, None, None); }
        cx.notify();
    }
    fn save_draft(&mut self, cx: &mut Context<Self>) {
        let form = self.adding();
        let build = self.task_form.as_ref().map(|f| f.build.read(cx).value().trim().to_string()).filter(|b| !b.is_empty());
        let Some(d) = &mut self.draft else { return };
        if d.busy { return; }
        let (text, author) = (d.text.read(cx).value().trim().to_string(), d.author.read(cx).value().trim().to_string());
        if text.is_empty() { d.error = Some(tr!("Describe what needs fixing.", "Nhập nội dung cần sửa.").into()); cx.notify(); return; }
        let element = d.element.read(cx).selected_value().filter(|v| !v.is_empty()).cloned();
        let area = d.region.map(|r| json!({ "x": r[0], "y": r[1], "w": r[2], "h": r[3] }));
        (d.busy, d.error) = (true, None);
        let done = move |v: &mut Self, r: mflow_core::Result<Value>, cx: &mut Context<Self>| match r { Ok(n) => { v.draft = None; if form { v.task_form = None; v.task_open = n.str("id").map(str::to_string); v.say(trf!("Added {}", "Đã thêm {}", n.str("id").unwrap_or("")), true, cx); } } Err(e) => if let Some(d) = &mut v.draft { (d.busy, d.error) = (false, Some(e.to_string())); } };
        match d.note.clone() {
            None => {
                if form && d.screen.is_none() { (d.busy, d.error) = (false, Some(tr!("Choose a screen for this task.", "Chọn màn hình cho task này.").into())); cx.notify(); return; }
                if form { d.build = build; }
                let n = NewNote { screen: d.screen.clone(), text, element, kind: Some(d.kind.clone()), author: (!author.is_empty()).then(|| author.clone()), region: area, image: d.image.clone(), build: d.build.clone() };
                if !author.is_empty() { self.store.set("author", author); }
                self.change(cx, move |e| ops::run(e, Op::AddNote(n)), done);
            }
            Some(id) => {
                let mut patch = json!({ "text": text, "type": d.kind, "status": d.status, "element": element });
                if let Some(m) = patch.as_object_mut() { m.retain(|k, v| d.was.get(k) != Some(&*v)); }
                if d.region != d.had_region { patch["region"] = json!(area); }
                self.change(cx, move |e| ops::run(e, Op::UpdateNote(id, patch)), done);
            }
        }
    }
    pub fn ask_delete_note(&mut self, id: String, cx: &mut Context<Self>) {
        self.confirm(trf!("Delete {id}? This cannot be undone.", "Xóa {id}? Không hoàn tác được."), tr!("Delete", "Xóa"), cx, move |v, cx| {
            v.draft = None;
            v.change(cx, move |e| ops::run(e, Op::DeleteNote(id)), |v, r, cx| if let Err(e) = r { v.say(e.to_string(), false, cx); });
        });
    }
    /// Form nhập task.
    pub fn draft_form(&mut self, cx: &mut Context<Self>) -> Div {
        let Some(d) = &self.draft else { return div() };
        let choose = |l: Vec<(&'static str, &'static str)>, cur: &str, status: bool, cx: &mut Context<Self>| div().flex().flex_wrap().gap(px(4.)).children(l.into_iter().map(|(k, label)| pill(k, label, cur == k).on_click(cx.listener(move |v, _, _, cx| { if let Some(d) = &mut v.draft { if status { d.status = k.into(); } else { d.kind = k.into(); } } cx.notify(); }))).collect::<Vec<_>>());
        let edit = d.note.clone();
        col().gap(px(8.)).p(px(10.)).rounded(px(6.)).bg(SURFACE).border_1().border_color(ACCENT).occlude()
            .child(row().gap(px(6.)).child(text(edit.as_ref().map_or(tr!("New task", "Task mới").into(), |i| trf!("Edit {i}", "Sửa {i}")), STRONG).font_weight(FontWeight::SEMIBOLD)).when(d.region.is_some(), |b| b.child(small(tr!("drag on the image again to change the area", "kéo lại trên ảnh để đổi vùng"), MUTED))))
            .child(Textarea::new(&d.text)).child(choose(types().to_vec(), &d.kind, false, cx))
            .when(edit.is_some(), |b| b.child(choose(status().to_vec(), &d.status, true, cx)))
            .child(Select::new(&d.element).small().placeholder(tr!("Link to a button…", "Gắn với nút…")).search_placeholder(tr!("Find a button", "Tìm nút")))
            .when(edit.is_none(), |b| b.child(Input::new(&d.author).small()))
            .children(d.error.clone().map(|e| small(e, DANGER)))
            .child(row().gap(px(6.)).when_some(edit.clone(), |b, id| b.child(danger_btn("d-del", tr!("Delete", "Xóa")).on_click(cx.listener(move |v, _, _, cx| v.ask_delete_note(id.clone(), cx)))))
                .when((edit.is_some() || self.adding()) && d.region.is_some(), |b| b.child(btn("d-noregion", tr!("Remove area", "Bỏ vùng")).on_click(cx.listener(|v, _, _, cx| { if let Some(d) = &mut v.draft { d.region = None; } cx.notify(); }))))
                .child(grow()).child(btn("d-cancel", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, w, cx| { v.draft = None; w.focus(&v.focus, cx); cx.notify(); })))
                .child(main_btn("d-save", if edit.is_some() { tr!("Save", "Lưu") } else { tr!("Add task", "Thêm task") }).loading(d.busy).tooltip("Ctrl+Enter").on_click(cx.listener(|v, _, _, cx| v.save_draft(cx)))))
    }

    /// Ảnh lớn với các vùng task: kéo để khoanh vùng mới, bấm vùng có sẵn để sửa.
    pub fn shot(&mut self, s: &Shot, notes: &[&Value], w: f32, max_h: f32, cx: &mut Context<Self>) -> AnyElement {
        let Some(p) = self.pic(s.url, 1400, cx) else {
            return div().h(px(260.)).w_full().flex().items_center().justify_center().bg(CHROME).rounded(px(6.)).child(text(if self.pic_failed(s.url, 1400) { tr!("Could not read the image file on this computer.", "Không đọc được file ảnh trên máy này.") } else { tr!("Opening image…", "Đang mở ảnh…") }, MUTED)).into_any_element();
        };
        let size = p.size(0);
        let ratio = i32::from(size.width) as f32 / i32::from(size.height).max(1) as f32;
        let (iw, ih) = if w / ratio > max_h { (max_h * ratio, max_h) } else { (w, w / ratio) };
        let editing = self.draft.as_ref().and_then(|d| d.note.clone());
        let live = match &self.drag { Some(Drag::Region { from, to, moved: true, .. }) => Some(rect(*from, *to)), _ => None };
        let area = live.or(self.draft.as_ref().and_then(|d| d.region));
        let marks: Vec<Div> = notes.iter().filter(|n| n.str("id") != editing.as_deref()).filter_map(|n| {
            let hot = self.hover_note.as_deref() == n.str("id");
            region(n).map(|r| frame(&r, status_color(n.str("status")), Some(num(n))).when(hot, |d| d.bg(status_color(n.str("status")).a(0x55))))
        }).collect();
        let cell = self.shot_box.clone();
        let picture = div().relative().w(px(iw)).h(px(ih)).when(!s.lock, |b| b.cursor_crosshair()).child(img(p).size_full()).child(canvas(move |b, _, _| cell.set(b), |_, _, _, _| {}).absolute().top_0().left_0().size_full()).children(marks)
            .children(area.map(|r| frame(&r, DANGER, Some(editing.as_ref().map_or("+".into(), |i| i.trim_start_matches("N-").into())))))
            .when(!s.lock, |b| b.on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, _, cx| {
                let p = v.shot_point(e.position);
                v.drag = Some(Drag::Region { from: p, to: p, moved: false });
                cx.stop_propagation();
            })));
        let pop = area.filter(|_| live.is_none() && !self.adding()).map(|r| {
            let below = r[1] + r[3] < 0.6;
            let form = self.draft_form(cx);
            deferred(div().absolute().left_0().right_0().map(|d| if below { d.top(px((r[1] + r[3]) * ih + 8.)) } else { d.bottom(px((1. - r[1]) * ih + 8.)) }).child(form.shadow_lg()))
        });
        let tip = ((self.draft.is_none() || self.adding()) && !s.lock).then(|| small(if self.adding() { tr!("Drag on the image to mark what needs fixing (optional)", "Kéo trên ảnh để khoanh chỗ cần sửa (không bắt buộc)") } else if self.page == crate::app::Page::Tasks { tr!("Drag on the image to redraw this task's area", "Kéo trên ảnh để khoanh lại vùng của task") } else { tr!("Drag on the image to mark what needs fixing", "Kéo trên ảnh để khoanh chỗ cần sửa") }, MUTED).pt(px(5.)).text_center());
        col().w_full().child(div().relative().w_full().flex().justify_center().child(picture).children(pop)).children(tip).into_any_element()
    }
    pub fn shot_point(&self, p: Point<Pixels>) -> (f32, f32) {
        let b = self.shot_box.get();
        (((p.x - b.origin.x) / b.size.width).clamp(0., 1.), ((p.y - b.origin.y) / b.size.height).clamp(0., 1.))
    }
    /// Thả chuột sau khi khoanh: vùng đủ lớn thì mở form; bấm vào vùng có sẵn thì sửa task đó; bấm chỗ trống thì lấy khung mặc định.
    pub fn region_done(&mut self, from: (f32, f32), to: (f32, f32), moved: bool, window: &mut Window, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        // Trang Task: ảnh chỉ thuộc về task đang mở, khoanh lại là sửa vùng của chính nó.
        if self.adding() {
            let r = rect(from, to);
            if moved && r[2] > 0.02 && r[3] > 0.01 && let Some(x) = &mut self.draft { x.region = Some(r); cx.notify(); }
            return;
        }
        if self.page == crate::app::Page::Tasks {
            let Some(n) = self.task_open.as_ref().and_then(|i| d.note(i)) else { return };
            let r = rect(from, to);
            if moved && (r[2] <= 0.02 || r[3] <= 0.01) { return; }
            let r = if moved { Some(r) } else { region(n).filter(|r| inside(r, from)) };
            match (&mut self.draft, r) { (Some(x), Some(r)) if moved => x.region = Some(r), (None, Some(r)) => self.start_draft(Some(n), Some(r), n.str("screen").and_then(|s| d.screen(s)), n.str("image").and_then(|i| d.image(i)), window, cx), _ => {} }
            cx.notify();
            return;
        }
        let image = if self.page == crate::app::Page::Qc { self.qc.open.as_ref().and_then(|i| d.image(i)) } else { None };
        let screen = match image { Some(e) => e.str("screen"), None => self.selected.as_deref() }.and_then(|s| d.screen(s));
        let r = rect(from, to);
        if moved && (r[2] <= 0.02 || r[3] <= 0.01) { return; }
        if !moved {
            let mine = |n: &&Value| match image { Some(e) => n.str("image") == e.str("id"), None => n.str("image").is_none() && n.str("screen") == screen.and_then(|s| s.str("id")) };
            let hit = d.notes.iter().filter(mine).filter_map(|n| Some((n, region(n)?))).filter(|(_, r)| inside(r, from)).min_by(|a, b| (a.1[2] * a.1[3]).total_cmp(&(b.1[2] * b.1[3])));
            if let Some((n, r)) = hit { self.start_draft(Some(n), Some(r), screen, image, window, cx); return; }
        }
        let r = if moved { r } else { [(from.0 - 0.2).clamp(0., 0.6), (from.1 - 0.04).clamp(0., 0.92), 0.4, 0.08] };
        match &mut self.draft { Some(d) => d.region = Some(r), None => self.start_draft(None, Some(r), screen, image, window, cx) }
        cx.notify();
    }

    pub fn note_card(&mut self, d: &Arc<Data>, n: &Value, on_image: bool, cx: &mut Context<Self>) -> AnyElement {
        let id = n.str("id").unwrap_or("").to_string();
        let s = n.str("screen").and_then(|s| d.screen(s));
        if self.draft.as_ref().is_some_and(|x| x.note.as_deref() == Some(&id) && x.region.is_none()) { return self.draft_form(cx).mb(px(8.)).into_any_element(); }
        let status = n.str("status").unwrap_or("open");
        let k = |a: &str| sid(format!("{a}-{id}"));
        let before = reported(n, s).and_then(|v| v["v"].as_u64());
        let now = s.and_then(|s| s.pointer("/shot/v")).and_then(Value::as_u64);
        let old = n.get("region").is_some() && n.str("image").is_none() && n.str("shot").is_some_and(|h| !s.and_then(|s| at(s, "/shot/url")).unwrap_or("").contains(&format!("v={h}")));
        let element = n.str("element").map(|e| s.and_then(|s| s.arr("actions").iter().find(|a| a.str("id") == Some(e))).and_then(|a| a.str("label")).map_or(e.to_string(), |l| format!("{l} ({e})")));
        let picks = div().flex().flex_wrap().gap(px(3.)).children(crate::data::status().map(|(key, label)| {
            let (on, id) = (status == key, id.clone());
            div().id(sid(format!("st-{id}-{key}"))).role(Role::Button).aria_label(format!("{id} {label}")).px(px(6.)).rounded(px(8.)).text_size(px(11.)).line_height(px(17.)).cursor_pointer().map(|d| if on { d.bg(status_color(Some(key)).a(0x30)).text_color(status_color(Some(key))) } else { d.text_color(MUTED).hover(|s| s.bg(HOVER)) }).child(label)
                .on_click(cx.listener(move |v, _, _, cx| if !on { v.patch_note(&id, json!({ "status": key }), cx); }))
        }));
        let (h, e, r, c) = (id.clone(), n.clone(), id.clone(), n.clone());
        let mut acts = row().gap(px(5.)).pt(px(3.)).flex_wrap();
        if status == "review" { acts = acts.child(main_btn(k("rv"), tr!("Review", "Kiểm tra")).on_click(cx.listener(move |v, _, w, cx| v.open_review(vec![r.clone()], w, cx)))); }
        if matches!(status, "open" | "in_progress") { acts = acts.child(self.assign_button(n, cx)); }
        if status != "review" && !on_image && before.is_some() && before != now { acts = acts.child(btn(k("cmp"), tr!("Before / after", "Trước / sau")).on_click(cx.listener(move |v, _, _, cx| v.open_compare(c.str("screen").unwrap_or(""), before, now, region(&c), cx)))); }
        acts = acts.child(btn(k("ed"), tr!("Edit", "Sửa")).on_click(cx.listener(move |v, _, w, cx| v.edit_note(&e, w, cx))));
        if matches!(status, "open" | "in_progress") { let t = agent_prompt(n, s); acts = acts.child(icon_btn(k("cp"), "copy", tr!("Copy a message to paste into an agent", "Copy lời nhắn để dán vào agent")).on_click(cx.listener(move |v, _, _, cx| v.copy(t.clone(), cx)))); }
        col().id(k("note")).mb(px(8.)).p(px(9.)).gap(px(4.)).rounded(px(5.)).bg(SURFACE).border_1().border_color(BORDER)
            .on_hover(cx.listener(move |v, on: &bool, _, cx| { v.hover_note = on.then(|| h.clone()); cx.notify(); }))
            .child(row().gap(px(6.)).child(text(id.clone(), STRONG).font_weight(FontWeight::SEMIBOLD)).child(small(format!("{} · {}", label_of(&types(), n.str("type").unwrap_or("bug")), n.str("author").unwrap_or("")), MUTED)))
            .child(picks).child(text(n.str("text").unwrap_or("").to_string(), TEXT)).children(fixed(n)).children(element.map(|e| small(trf!("At: {e}", "Tại: {e}"), MUTED)))
            .when_some(n.str("image").filter(|_| !on_image).map(str::to_string), |b, i| b.child(link(k("qc"), trf!("Marked on EVD image {i}", "Khoanh trên ảnh EVD {i}")).text_size(px(12.)).on_click(cx.listener(move |v, _, w, cx| v.open_image(Some(i.clone()), w, cx)))))
            .when(old, |b| b.child(small(trf!("This area was drawn on image {}. The screen has been recaptured since.", "Vùng này khoanh trên ảnh {}, màn đã được chụp lại sau đó.", before.map_or(tr!("old", "cũ").into(), |v| format!("v{v}"))), MUTED)))
            .children(review_hint(n)).child(acts).into_any_element()
    }
    fn edit_note(&mut self, n: &Value, window: &mut Window, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        let image = n.str("image").and_then(|i| d.image(i));
        // Vùng nằm trên ảnh EVD thì sửa ở đó.
        if let Some(i) = image && self.page != crate::app::Page::Tasks && (self.page != crate::app::Page::Qc || self.qc.open.as_deref() != i.str("id")) { self.open_image(i.str("id").map(str::to_string), window, cx); }
        self.start_draft(Some(n), region(n), n.str("screen").and_then(|s| d.screen(s)), image, window, cx);
        if region(n).is_some() { self.panel_scroll.set_offset(point(px(0.), px(0.))); }
    }

    pub fn panel_width(&self) -> f32 { self.store.f32("panelW", 430.).clamp(330., 900.) }
    pub fn screen_panel(&mut self, d: &Arc<Data>, id: &str, cx: &mut Context<Self>) -> Option<AnyElement> {
        let s = d.screen(id)?.clone();
        let notes: Vec<&Value> = { let mut l: Vec<_> = d.notes.iter().filter(|n| n.str("screen") == Some(id)).collect(); l.sort_by_key(|n| !open_note(n)); l };
        let issues: Vec<&Value> = d.issues.iter().filter(|i| i.str("screen") == Some(id)).collect();
        let open = notes.iter().filter(|n| open_note(n)).count();
        let tabs = [(Tab::Task, tr!("Image and tasks", "Ảnh và task"), open, "task"), (Tab::Path, tr!("Path", "Đường đi"), 0, "path"), (Tab::Dev, tr!("Technical", "Kỹ thuật"), issues.len(), "dev")].map(|(t, l, n, key)| tab(key, if n > 0 { format!("{l} ({n})") } else { l.into() }, self.tab == t).on_click(cx.listener(move |v, _, _, cx| { v.tab = t; v.store.set("tab", key); cx.notify(); })));
        let head = col().flex_none().px(px(14.)).pt(px(12.)).border_b_1().border_color(LINE)
            .child(row().items_start().child(title(s.str("name").unwrap_or(id).to_string()).flex_1()).child(icon_btn("panel-close", "x", tr!("Close (Esc)", "Đóng (Esc)")).on_click(cx.listener(|v, _, _, cx| v.unselect(cx)))))
            .children(s.str("description").map(|x| small(x.to_string(), MUTED))).child(div().flex().children(tabs));
        let body = match self.tab { Tab::Task => self.panel_task(d, id, &s, &notes, cx), Tab::Path => self.panel_path(d, id, &s, cx), Tab::Dev => self.panel_dev(&s, id, &issues, cx) };
        Some(col().size_full().child(head).child(div().id("panel").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.panel_scroll).px(px(14.)).pb(px(24.)).child(body)).into_any_element())
    }
    fn panel_task(&mut self, d: &Arc<Data>, id: &str, s: &Value, notes: &[&Value], cx: &mut Context<Self>) -> Div {
        let w = self.panel_width() - 30.;
        let mut b = col().pt(px(10.));
        if at(s, "/lastResult/status") == Some("failed") {
            let run = at(s, "/lastResult/run").unwrap_or("").to_string();
            b = b.child(col().mb(px(8.)).p(px(8.)).gap(px(3.)).rounded(px(5.)).bg(DANGER.a(0x18)).child(row().gap(px(6.)).child(small(tr!("The last run could not reach this screen.", "Lượt chụp gần nhất không tới được màn này."), TEXT)).child(link("to-run", tr!("View run", "Xem lượt chụp")).text_size(px(12.)).on_click(cx.listener(move |v, _, w, cx| v.show_run(Some(run.clone()), w, cx)))))
                .child(small(format!("{}{}", at(s, "/lastResult/error").unwrap_or(""), at(s, "/lastResult/failure/step").map(|x| format!(" ({x})")).unwrap_or_default()), DANGER)));
        }
        let states = d.states(id);
        if !states.is_empty() {
            let l: Vec<_> = states.iter().map(|x| {
                let s2 = d.screen(x);
                let name = s2.and_then(|s| if s.str("parent").is_some() { s.str("stateName") } else { s.str("defaultState") }).unwrap_or(tr!("Default", "Mặc định")).to_string();
                let sub = if s2.and_then(|s| at(s, "/lastResult/status")) == Some("failed") { tr!("path error", "lỗi đường đi").into() } else { d.open.get(x).map_or(String::new(), |n| format!("{n} task")) };
                self.mini(d, format!("s{x}"), x, name, sub, (x == id).then_some(ACCENT), self.anchor.as_deref() != Some(id), cx)
            }).collect();
            b = b.child(small(trf!("States ({})", "Trạng thái ({})", states.len()), MUTED).pb(px(4.))).child(div().id("states").flex().gap(px(6.)).pb(px(10.)).overflow_x_scroll().children(l));
        }
        let mine: Vec<&Value> = notes.iter().filter(|n| n.str("image").is_none()).copied().collect();
        b = b.child(match at(s, "/shot/url") {
            Some(u) => self.shot(&Shot { url: u, lock: false }, &mine, w, 640., cx),
            None => div().h(px(180.)).flex().items_center().justify_center().rounded(px(6.)).bg(CHROME).child(text(tr!("No screenshot yet. Capture this screen to mark areas on it.", "Chưa có ảnh. Chụp màn này rồi khoanh vùng được."), MUTED)).into_any_element(),
        });
        let (cap, far) = (self.capturing(id), self.client());
        let (one, two) = (id.to_string(), id.to_string());
        let need = truthy(s.get("stale")) || s["shot"].is_null();
        b = b.child(row().gap(px(6.)).pt(px(8.)).flex_wrap()
            .when_some(s.pointer("/shot/v"), |b, v| b.child(small(trf!("Version {v} · {}", "Bản {v} · {}", when_text(at(s, "/shot/capturedAt"))), MUTED)))
            .when_some(cap, |b, c| b.child(chip(c, ACCENT))).when(need && cap.is_none() && !s["shot"].is_null(), |b| b.child(chip(tr!("needs recapture", "cần chụp lại"), WARN))).child(grow())
            .when(!s["path"].is_null(), |b| b.child(no_capture(btn("open-device", if d.web { tr!("Open in browser…", "Mở trên trình duyệt…") } else { tr!("Open on device…", "Mở trên máy…") }), far).on_click(cx.listener(move |v, _, w, cx| v.ask_capture(Some(vec![one.clone()]), true, w, cx))))
                .child(no_capture(if need { main_btn("shoot", tr!("Recapture…", "Chụp lại…")) } else { btn("shoot", tr!("Recapture…", "Chụp lại…")) }.disabled(cap.is_some()), far).on_click(cx.listener(move |v, _, w, cx| v.ask_capture(Some(vec![two.clone()]), false, w, cx))))));
        if let Some(l) = s["stale"].as_array() { b = b.child(small(l.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("; "), MUTED).pt(px(4.))); }
        b = b.child(heading(trf!("TASKS ({})", "TASK ({})", notes.len())));
        for n in notes { b = b.child(self.note_card(d, n, false, cx)); }
        b = if self.draft.as_ref().is_some_and(|x| x.note.is_none() && x.region.is_none()) { b.child(self.draft_form(cx)) }
            else { let s = s.clone(); b.child(btn("add-task", tr!("+ Task for the whole screen", "+ Task cho cả màn hình")).on_click(cx.listener(move |v, _, w, cx| v.start_draft(None, None, Some(&s), None, w, cx)))) };
        let versions = s.pointer("/shot/versions").and_then(Value::as_array).cloned().unwrap_or_default();
        if versions.len() > 1 {
            let l: Vec<_> = versions.iter().enumerate().map(|(i, x)| {
                let v = x["v"].as_u64();
                let (a, z) = match versions.get(i + 1) { Some(p) => (p["v"].as_u64(), v), None => (v, s.pointer("/shot/v").and_then(Value::as_u64)) };
                let id = id.to_string();
                col().id(("ver", i)).role(Role::Button).aria_label(trf!("Compare version {}", "So bản {}", v.unwrap_or(0))).flex_none().w(px(108.)).items_center().p(px(4.)).rounded(px(5.)).cursor_pointer().hover(|s| s.bg(HOVER)).child(self.thumb(x.str("url"), 96., 130., cx))
                    .child(line(trf!("Version {}{}", "Bản {}{}", x["v"], if i == 0 { tr!(" · latest", " · mới") } else { "" }), TEXT).text_size(px(12.))).child(line(when_text(x.str("capturedAt")), MUTED).max_w_full().text_size(px(10.5))).child(small(x.pointer("/diff/ratio").and_then(Value::as_f64).map_or(tr!("first version", "bản đầu").into(), |r| trf!("{} different", "khác {}", pct(r))), MUTED).text_size(px(11.)))
                    .on_click(cx.listener(move |v, _, _, cx| v.open_compare(&id, a, z, None, cx)))
            }).collect();
            b = b.child(heading(trf!("VERSIONS ({}) · click to compare", "CÁC BẢN ẢNH ({}) · bấm để so", versions.len()))).child(div().id("versions").flex().gap(px(4.)).overflow_x_scroll().children(l));
        }
        b
    }
    fn go_link(&self, k: String, label: String, to: String, cx: &mut Context<Self>) -> Stateful<Div> { link(sid(k), label).on_click(cx.listener(move |v, _, w, cx| v.select(&to, w, cx))) }
    fn panel_path(&mut self, d: &Arc<Data>, id: &str, s: &Value, cx: &mut Context<Self>) -> Div {
        let mut b = col().child(heading(tr!("HOW TO GET HERE", "CÁCH TỚI MÀN NÀY")));
        if s["path"].is_null() { b = b.child(text(tr!("Nothing leads to this screen. Add a button that points to it, or declare a deepLink.", "Không có đường vào màn này. Thêm nút trỏ tới nó hoặc khai báo deepLink."), DANGER)); }
        let req: Vec<&str> = s["path"].arr("requires").iter().filter_map(Value::as_str).collect();
        if !req.is_empty() { b = b.child(small(trf!("Runs first: {}", "Chạy trước: {}", req.join(", ")), MUTED).pb(px(5.))); }
        for (i, x) in s["path"].arr("parts").iter().enumerate() {
            let r = row().gap(px(8.)).py(px(2.)).child(small(format!("{}.", i + 1), MUTED).w(px(20.)));
            b = b.child(match x.str("type") {
                Some("launch") => r.child(text(tr!("Open the app", "Mở app"), TEXT)), Some("deeplink") => r.child(mono(x.str("url").unwrap_or("").to_string(), TEXT)),
                Some("screen") => { let to = x.str("id").unwrap_or("").to_string(); r.child(self.go_link(format!("p{i}"), x.str("name").unwrap_or(&to).to_string(), to, cx)) }
                Some("tap") => r.child(text(trf!("tap “{}”", "bấm “{}”", x.str("label").unwrap_or("")), MUTED)),
                _ => r.child(text(format!("{} → “{}”", if truthy(x.get("steps")) { tr!("steps", "thao tác") } else { tr!("data", "dữ liệu") }, x.str("label").unwrap_or("")), STATE)),
            });
        }
        let acts = s.arr("actions");
        b = b.child(heading(trf!("BUTTONS ON THIS SCREEN ({})", "NÚT TRÊN MÀN NÀY ({})", acts.len()))).when(acts.is_empty(), |b| b.child(text(tr!("No buttons declared.", "Chưa khai báo nút nào."), MUTED)));
        for (i, a) in acts.iter().enumerate() {
            let r = row().gap(px(8.)).py(px(2.)).child(line(a.str("label").unwrap_or("").to_string(), TEXT).flex_1());
            b = b.child(match a.str("to") { Some(to) => r.child(self.go_link(format!("a{i}"), format!("→ {}", d.name(to)), to.into(), cx)), None => r.child(text(tr!("stays on this screen", "không chuyển màn"), MUTED)) });
        }
        let from = d.incoming(id);
        b = b.child(heading(trf!("REACHED FROM ({})", "ĐI VÀO TỪ ({})", from.len()))).when(from.is_empty(), |b| b.child(text(tr!("Nothing here.", "Không có."), MUTED)));
        for (f, label) in from { b = b.child(row().gap(px(8.)).py(px(2.)).child(self.go_link(format!("i{f}"), d.name(&f).to_string(), f.clone(), cx).flex_1()).child(small(trf!("tap {label}", "bấm {label}"), MUTED))); }
        b
    }
    fn panel_dev(&mut self, s: &Value, id: &str, issues: &[&Value], cx: &mut Context<Self>) -> Div {
        let mut b = col();
        if !issues.is_empty() { b = b.child(heading(tr!("WARNINGS", "CẢNH BÁO"))).children(issues.iter().map(|i| small(format!("• {}", i.str("message").unwrap_or("")), if i.str("level") == Some("error") { DANGER } else { WARN }))); }
        let facts = |l: Vec<(String, String)>| l.into_iter().map(|(k, v)| div().flex().gap(px(8.)).py(px(2.)).child(small(k, MUTED).w(px(130.)).flex_none()).child(mono(v, TEXT).flex_1().min_w_0())).collect::<Vec<_>>();
        let get = |k: &str| s.str(k).map(str::to_string);
        let req = s.arr("requires").iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", ");
        let l = [("id", Some(id.to_string())), (tr!("tag in code", "tag trong code"), get("tag")), ("deep link", get("deepLink")), (tr!("captured once visible", "chờ hiện mới chụp"), get("ready")), (tr!("runs first", "chạy trước"), (!req.is_empty()).then_some(req)), (tr!("declared in", "khai báo"), get("source"))];
        b = b.child(heading(tr!("IDENTIFIERS", "ĐỊNH DANH"))).children(facts(l.into_iter().filter_map(|(k, v)| Some((k.to_string(), v?))).collect()));
        let files: Vec<&str> = s.arr("files").iter().filter_map(Value::as_str).collect();
        b = b.child(heading(tr!("SOURCE FILES", "FILE CODE"))).when(files.is_empty(), |b| b.child(text(tr!("Not declared.", "Chưa khai báo."), MUTED))).children(files.iter().map(|f| mono(f.to_string(), TEXT).py(px(1.))));
        if !s.arr("actions").is_empty() { b = b.child(heading(tr!("BUTTON IDS", "ID CỦA NÚT"))).children(facts(s.arr("actions").iter().map(|a| (a.str("label").unwrap_or("").to_string(), a.str("id").unwrap_or("").to_string())).collect())); }
        b.child(heading(if self.client() { tr!("COMMANDS (run on the host)", "DÒNG LỆNH (chạy ở máy host)") } else { tr!("COMMANDS", "DÒNG LỆNH") })).children(["show", "open", "capture"].map(|c| self.cmd(format!("mflow {c} {id}"), cx)))
    }
    /// Dòng lệnh hoặc câu chữ kèm nút copy.
    pub fn cmd(&self, s: impl Into<String>, cx: &mut Context<Self>) -> Div {
        let s: String = s.into();
        let c = s.clone();
        div().flex().items_start().gap(px(6.)).my(px(3.)).pl(px(9.)).pr(px(4.)).py(px(3.)).rounded(px(4.)).bg(CHROME).border_1().border_color(LINE).child(mono(s.clone(), TEXT).flex_1().min_w_0().py(px(2.)))
            .child(Button::new(sid(format!("copy:{s}"))).icon(icon("copy")).small().tooltip("Copy").accessibility_label("Copy").on_click(cx.listener(move |v, _, _, cx| v.copy(c.clone(), cx))))
    }
    pub fn confirm(&mut self, text: impl Into<String>, ok: &'static str, cx: &mut Context<Self>, f: impl FnOnce(&mut Self, &mut Context<Self>) + 'static) { self.modal = Some(Modal::Confirm { text: text.into(), ok, run: Some(Box::new(f)) }); cx.notify(); }
}
pub fn fixed(n: &Value) -> Option<Div> { n.str("resolution").map(|r| small(trf!("Fixed: {r}{}", "Đã sửa: {r}{}", n.str("resolvedBy").map(|b| format!(" · {b}")).unwrap_or_default()), OK)) }
pub fn review_hint(n: &Value) -> Option<Div> {
    let r = n.get("review").filter(|r| r.is_object() && n.str("status") == Some("review"))?;
    let (more, color) = match r["regionChanged"].as_bool() { Some(true) => (tr!(" · the marked area changed", " · vùng task có thay đổi"), MUTED), Some(false) => (tr!(" · the marked area did NOT change, check carefully", " · vùng task KHÔNG đổi, kiểm tra kỹ"), WARN), None => ("", MUTED) };
    Some(small(trf!("New screenshot v{}→v{}{more}", "Ảnh mới v{}→v{}{more}", r["from"], r["to"]), color))
}
