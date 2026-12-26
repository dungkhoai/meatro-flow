//! Bảng Task: bốn cột theo trạng thái, kéo thẻ để đổi trạng thái, lọc ở thanh bên.
use crate::app::{AppView, Page};
use crate::data::{Data, group_of, status, types, agent_prompt, label_of, qc_url, region, reported};
use crate::panel::{Opt, Pick, Shot, fixed, pick_state, review_hint, status_color};
use crate::ui::*;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::searchable_list::SearchableVec;
use gpui_kit::component::select::{Select, SelectEvent};
use gpui_kit::component::menu::{DropdownMenu, PopupMenuItem};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::util::{Json, plain};
use serde_json::{Value, json};
use std::sync::Arc;

/// Thẻ đang kéo.
#[derive(Clone)]
struct DragTask(String);
struct Ghost(String);
impl Render for Ghost { fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement { div().px(px(10.)).py(px(5.)).rounded(px(5.)).bg(SOLID).text_color(ON).text_size(px(13.)).child(self.0.clone()) } }

pub fn facets() -> [(&'static str, &'static str); 4] { [("type", tr!("Type", "Loại")), ("author", tr!("Reported by", "Người báo")), ("build", tr!("Build", "Bản build")), ("screen", tr!("Screen", "Màn hình"))] }

impl AppView {
    fn tasks(&self, d: &Data, cx: &App) -> Vec<usize> {
        let q = plain(self.query(cx).trim());
        (0..d.notes.len()).filter(|i| {
            let n = &d.notes[*i];
            self.task_filter.iter().all(|(k, v)| n.str(k) == Some(v)) && (q.is_empty() || plain(&format!("{} {} {} {} {}", n.str("id").unwrap_or(""), n.str("text").unwrap_or(""), n.str("screen").unwrap_or(""), n.str("screen").map_or("", |s| d.name(s)), n.str("element").unwrap_or(""))).contains(&q))
        }).collect()
    }
    /// Task chờ kiểm tra khớp bộ lọc, theo thứ tự trên bảng.
    pub fn review_ids(&self, cx: &App) -> Vec<String> {
        let Some(d) = &self.data else { return vec![] };
        let l = if self.page == Page::Tasks { self.tasks(d, cx) } else { (0..d.notes.len()).collect() };
        l.into_iter().map(|i| &d.notes[i]).filter(|n| n.str("status") == Some("review") && (n.str("screen").is_some_and(|s| d.screen(s).is_some()) || n.str("image").is_some_and(|i| d.image(i).is_some()))).filter_map(|n| n.str("id").map(str::to_string)).collect()
    }
    // ---------- thêm task ----------
    /// Đang mở form thêm task của trang Task.
    pub fn adding(&self) -> bool { self.page == Page::Tasks && self.task_form.is_some() && self.draft.as_ref().is_some_and(|d| d.note.is_none()) }
    pub fn new_task(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        self.go(Page::Tasks, window, cx);
        if self.adding() { return; }
        // Đang lọc theo màn, bản build thì điền sẵn.
        let screen = self.task_filter.get("screen").and_then(|s| d.screen(s));
        self.start_draft(None, None, screen, None, window, cx);
        let of = screen.and_then(|s| s.str("id")).unwrap_or("").to_string();
        let l = d.screens.iter().map(|s| Opt::new(s.str("id").unwrap_or(""), format!("{} · {}", s.str("name").unwrap_or(""), group_of(s)))).collect();
        let pick = pick_state(l, &of, window, cx);
        let sub = cx.subscribe_in(&pick, window, |v: &mut Self, _, e: &SelectEvent<SearchableVec<Opt>>, w, cx| { let SelectEvent::Confirm(s) = e; if v.adding() { v.draft_screen(s.clone(), w, cx); } });
        let build = self.task_filter.get("build").cloned().unwrap_or_default();
        let build = cx.new(|cx| InputState::new(window, cx).placeholder(tr!("For example 1.4.2 (optional)", "Ví dụ 1.4.2 (không bắt buộc)")).default_value(build));
        self.task_form = Some(TaskForm { screen: pick, build, _sub: sub });
        self.panel_scroll.set_offset(point(px(0.), px(0.)));
        cx.notify();
    }
    pub fn new_task_panel(&mut self, d: &Arc<Data>, cx: &mut Context<Self>) -> Option<AnyElement> {
        let f = self.task_form.as_ref()?;
        let field = |l: &'static str, x: AnyElement| row().gap(px(8.)).py(px(4.)).child(small(l, MUTED).w(px(74.)).flex_none()).child(div().flex_1().min_w_0().child(x));
        let mut b = col().pt(px(10.)).child(field(tr!("Screen", "Màn hình"), Select::new(&f.screen).small().placeholder(tr!("Choose a screen", "Chọn màn hình")).search_placeholder(tr!("Find a screen by name, group or id", "Tìm màn theo tên, nhóm hoặc id")).into_any_element())).child(field(tr!("Build", "Bản build"), Input::new(&f.build).small().into_any_element()));
        let w = self.panel_width() - 30.;
        b = b.child(div().pt(px(8.)).child(self.draft_form(cx)));
        if let Some(s) = self.draft.as_ref().and_then(|x| x.screen.clone()).and_then(|s| d.screen(&s)) {
            b = b.child(div().pt(px(12.)).child(match at(s, "/shot/url") { Some(u) => self.shot(&Shot { url: u, lock: false }, &[], w, 560., cx), None => small(tr!("This screen has no screenshot yet, so there is nothing to mark.", "Màn này chưa có ảnh nên chưa khoanh vùng được."), MUTED).into_any_element() }));
        }
        let head = row().flex_none().px(px(12.)).py(px(9.)).border_b_1().border_color(LINE).child(text(tr!("Add task", "Thêm task"), STRONG).font_weight(FontWeight::SEMIBOLD).flex_1()).child(icon_btn("n-close", "x", tr!("Close (Esc)", "Đóng (Esc)")).on_click(cx.listener(|v, _, _, cx| { (v.task_form, v.draft) = (None, None); cx.notify(); })));
        Some(col().size_full().child(head).child(div().id("new-task").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.panel_scroll).px(px(14.)).pb(px(24.)).child(b)).into_any_element())
    }

    // ---------- khung chi tiết ----------
    pub fn open_task(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) {
        self.go(Page::Tasks, window, cx);
        if self.task_open.as_deref() != Some(id) { self.draft = None; self.panel_scroll.set_offset(point(px(0.), px(0.))); }
        self.task_open = Some(id.into());
        if let Some(k) = self.task_at() { self.task_scroll.scroll_to_item(k, ScrollStrategy::Nearest); }
        window.focus(&self.focus, cx);
        cx.notify();
    }
    /// Vị trí của task đang mở trong các task đang hiện.
    fn task_at(&self) -> Option<usize> { let d = self.data.as_ref()?; self.task_rows.iter().position(|i| d.notes.get(*i).and_then(|n| n.str("id")) == self.task_open.as_deref()) }
    pub fn task_step(&mut self, by: isize, window: &mut Window, cx: &mut Context<Self>) {
        let to = self.task_at().and_then(|k| k.checked_add_signed(by)).and_then(|k| self.data.as_ref()?.notes.get(*self.task_rows.get(k)?)?.str("id").map(str::to_string));
        if let Some(id) = to { self.open_task(&id, window, cx); }
    }
    pub fn task_panel(&mut self, d: &Arc<Data>, id: &str, cx: &mut Context<Self>) -> Option<AnyElement> {
        let n = d.note(id)?;
        let (s, image) = (n.str("screen").and_then(|s| d.screen(s)), n.str("image").and_then(|i| d.image(i)));
        let (k, total, w) = (self.task_at(), self.task_rows.len(), self.panel_width() - 30.);
        let (to, qc) = (n.str("screen").filter(|_| s.is_some()).map(str::to_string), n.str("image").filter(|_| image.is_some()).map(str::to_string));
        let head = row().flex_none().gap(px(6.)).px(px(12.)).py(px(9.)).border_b_1().border_color(LINE)
            .child(icon_btn("t-prev", "chevron-left", tr!("Previous task (←)", "Task trước (←)")).disabled(k.is_none_or(|k| k == 0)).on_click(cx.listener(|v, _, w, cx| v.task_step(-1, w, cx)))).children(k.map(|k| small(format!("{}/{total}", k + 1), MUTED)))
            .child(icon_btn("t-next", "chevron-right", tr!("Next task (→)", "Task sau (→)")).disabled(k.is_none_or(|k| k + 1 >= total)).on_click(cx.listener(|v, _, w, cx| v.task_step(1, w, cx))))
            .child(text(id.to_string(), STRONG).flex_none().font_weight(FontWeight::SEMIBOLD)).child(line(n.str("text").unwrap_or("").lines().next().unwrap_or("").to_string(), MUTED).flex_1().min_w_0())
            .child(icon_btn("t-close", "x", tr!("Close (Esc)", "Đóng (Esc)")).on_click(cx.listener(|v, _, _, cx| { (v.task_open, v.draft) = (None, None); cx.notify(); })));
        let mut b = col().pt(px(10.));
        if to.is_some() || qc.is_some() {
            b = b.child(row().flex_wrap().gap(px(6.)).pb(px(10.))
                .children(qc.map(|i| btn("t-image", tr!("Open EVD image", "Mở ảnh EVD")).icon(icon("images")).on_click(cx.listener(move |v, _, w, cx| v.open_image(Some(i.clone()), w, cx)))))
                .children(to.map(|i| btn("t-screen", tr!("Show screen on the map", "Mở màn trên sơ đồ")).icon(icon("workflow")).on_click(cx.listener(move |v, _, w, cx| { v.tab = crate::app::Tab::Task; v.set_view(true, cx); v.select(&i, w, cx); })))));
        }
        // Ảnh lúc báo lỗi. Màn đã chụp lại sau đó thì chỉ xem, vì vùng khoanh thuộc về ảnh cũ.
        let now = s.and_then(|s| at(s, "/shot/url"));
        let (url, lock) = match image { Some(e) => ((e.str("type") != Some("video")).then(|| qc_url(e)), false), None => { let u = reported(n, s).and_then(|v| v.str("url")).or(now); (u.map(str::to_string), u != now) } };
        let editing = self.draft.as_ref().is_some_and(|x| x.note.as_deref() == Some(id) && x.region.is_some());
        b = match &url {
            Some(u) => b.child(self.shot(&Shot { url: u, lock }, &[n], w, 560., cx)).when(lock, |b| b.child(small(tr!("The image when the bug was reported. The screen has been recaptured since: press Before / after to compare.", "Ảnh lúc báo lỗi. Màn đã được chụp lại sau đó, bấm Trước / sau để so."), MUTED).pt(px(5.)).text_center())),
            None if editing => b.child(self.draft_form(cx)),
            None => b,
        };
        b = b.child(div().pt(px(12.)).child(self.note_card(d, n, n.str("image").is_some(), cx)));
        let facts = [(tr!("Screen", "Màn hình"), n.str("screen").map(|x| d.name(x).to_string())), (tr!("Build", "Bản build"), n.str("build").map(str::to_string)), (tr!("Reported by", "Người báo"), n.str("author").map(str::to_string)), (tr!("Created", "Tạo lúc"), n.str("created").map(|t| when_text(Some(t)))), (tr!("Updated", "Cập nhật"), n.str("updated").map(|t| when_text(Some(t))))];
        b = b.child(heading(tr!("DETAILS", "THÔNG TIN"))).children(facts.into_iter().filter_map(|(l, v)| Some(row().items_start().gap(px(8.)).py(px(2.)).child(small(l, MUTED).w(px(84.)).flex_none()).child(text(v?, TEXT).flex_1().min_w_0()))));
        Some(col().size_full().child(head).child(div().id("task-panel").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.panel_scroll).px(px(14.)).pb(px(24.)).child(b)).into_any_element())
    }

    pub fn tasks_page(&mut self, d: &Arc<Data>, width: f32, cx: &mut Context<Self>) -> AnyElement {
        if d.notes.is_empty() {
            return col().flex_1().items_center().justify_center().gap(px(10.)).child(title(tr!("No tasks yet", "Chưa có task nào"))).child(text(tr!("Open a screen, drag on the image to mark what is wrong, then write what needs fixing.", "Mở một màn, kéo trên ảnh để khoanh chỗ sai rồi ghi cần sửa gì."), MUTED))
                .child(row().gap(px(8.)).child(main_btn("t-new", tr!("Add task", "Thêm task")).on_click(cx.listener(|v, _, w, cx| v.new_task(w, cx)))).child(btn("t-map", tr!("Mark on a captured screen", "Khoanh trên màn đã chụp")).on_click(cx.listener(|v, _, w, cx| v.go(Page::Screens, w, cx)))).child(btn("t-qc", tr!("Add EVD images", "Thêm ảnh EVD")).on_click(cx.listener(|v, _, w, cx| v.go(Page::Qc, w, cx))))).into_any_element();
        }
        let l = self.tasks(d, cx);
        let review = self.review_ids(cx);
        let md = l.iter().map(|i| &d.notes[*i]).filter(|n| n.str("status") != Some("done")).map(|n| {
            let g = |k: &str| n.str(k).unwrap_or("");
            let place = n.str("screen").map_or(trf!("EVD image {}", "ảnh EVD {}", g("image")), |s| trf!("screen {} (`{s}`)", "màn {} (`{s}`)", d.name(s)));
            trf!("- [{}] **{}** · {} · {place}\n  {}\n  Context: `mflow task {}`", "- [{}] **{}** · {} · {place}\n  {}\n  Ngữ cảnh: `mflow task {}`", label_of(&status(), g("status")), g("id"), label_of(&types(), g("type")), g("text"), g("id"))
        }).collect::<Vec<_>>().join("\n");
        let bar = page_bar().child(page_title(tr!("Tasks", "Task")))
            .child(seg([("tasks-board", tr!("Board", "Bảng"), !self.task_list), ("tasks-list", tr!("List", "Danh sách"), self.task_list)].map(|(k, l, on)| (k, l, on, cx.listener(move |v: &mut Self, _: &ClickEvent, _, cx| { v.task_list = k == "tasks-list"; v.store.set("tasks", if v.task_list { "list" } else { "board" }); cx.notify(); }))))).child(if review.is_empty() { text(if l.len() == d.notes.len() { format!("{} task", l.len()) } else { trf!("{}/{} tasks match the filter", "{}/{} task khớp bộ lọc", l.len(), d.notes.len()) }, MUTED).into_any_element() } else { main_btn("review-all", trf!("Review all ({})", "Kiểm tra lần lượt ({})", review.len())).on_click(cx.listener(move |v, _, w, cx| v.open_review(review.clone(), w, cx))).into_any_element() })
            .child(grow()).child(btn("copy-md", tr!("Copy list (Markdown)", "Copy danh sách (Markdown)")).on_click(cx.listener(move |v, _, _, cx| v.copy(md.clone(), cx)))).child(main_btn("t-add", tr!("Add task", "Thêm task")).tooltip("Ctrl+N").on_click(cx.listener(|v, _, w, cx| v.new_task(w, cx))));
        if self.task_list { let list = self.task_table(d, l, width, cx); return col().flex_1().min_w_0().min_h_0().child(bar).child(list).into_any_element(); }
        self.task_rows = status().iter().flat_map(|s| l.iter().rev().filter(|i| d.notes[**i].str("status") == Some(s.0))).copied().collect();
        let cols: Vec<_> = status().into_iter().map(|(k, label)| {
            let mine: Vec<&Value> = l.iter().map(|i| &d.notes[*i]).filter(|n| n.str("status") == Some(k)).collect();
            let n = mine.len();
            // Cột Xong chỉ dài thêm mãi: hiện 60 task mới nhất.
            let cards: Vec<_> = mine.into_iter().rev().take(if k == "done" { 60 } else { 400 }).map(|n| self.task_card(d, n, cx)).collect();
            col().id(sid(format!("col-{k}"))).flex_1().min_w(px(150.)).h_full().bg(CHROME).rounded(px(6.)).border_1().border_color(CHROME)
                .drag_over::<DragTask>(|s, _, _, _| s.border_color(ACCENT))
                .on_drop(cx.listener(move |v, t: &DragTask, _, cx| { let s = k; if v.data.as_ref().and_then(|d| d.note(&t.0)).is_some_and(|n| n.str("status") != Some(s)) { v.patch_note(&t.0, json!({ "status": s }), cx); } }))
                .child(row().flex_none().gap(px(6.)).p(px(10.)).child(div().size(px(8.)).rounded_full().bg(status_color(Some(k)))).child(text(label, STRONG).font_weight(FontWeight::SEMIBOLD)).child(text(n.to_string(), MUTED)))
                .child(div().id(sid(format!("list-{k}"))).flex_1().min_h_0().overflow_y_scroll().px(px(8.)).children(cards).when(n == 0, |b| b.child(small(tr!("Empty", "Trống"), MUTED).p(px(6.)))))
        }).collect();
        col().flex_1().min_w_0().min_h_0().child(bar).child(div().flex_1().min_h_0().flex().gap(px(8.)).px(px(10.)).pb(px(10.)).children(cols)).into_any_element()
    }
    // ---------- danh sách ----------
    fn task_table(&mut self, d: &Arc<Data>, mut l: Vec<usize>, width: f32, cx: &mut Context<Self>) -> AnyElement {
        // Mặc định: việc chưa xong lên trước theo trạng thái, trong đó mới sửa lên trước.
        let state = |n: &Value| status().iter().position(|s| Some(s.0) == n.str("status")).unwrap_or(0);
        let time = |n: &Value| n.str("updated").or(n.str("created")).unwrap_or("").to_string();
        l.sort_by(|a, b| { let (a, b) = (&d.notes[*a], &d.notes[*b]); state(a).cmp(&state(b)).then_with(|| time(b).cmp(&time(a))) });
        if let Some((key, down)) = self.task_sort {
            let of = |n: &Value| match key {
                "id" => (n.str("id").and_then(|i| i.rsplit('-').next()?.parse().ok()).unwrap_or(0), String::new()), "status" => (state(n), String::new()), "updated" => (0, time(n)),
                "type" => (0, plain(label_of(&types(), n.str("type").unwrap_or("bug")))), "screen" => (0, plain(n.str("screen").map_or("", |s| d.name(s)))), k => (0, plain(n.str(k).unwrap_or(""))),
            };
            l.sort_by_cached_key(|i| of(&d.notes[*i]));
            if down { l.reverse(); }
        }
        self.task_rows = l;
        if self.task_rows.is_empty() { return text(tr!("No tasks match.", "Không có task nào khớp."), MUTED).p(px(16.)).into_any_element(); }
        let cols = columns(width);
        let head = row().flex_none().h(px(30.)).px(px(14.)).gap(px(12.)).border_b_1().border_color(LINE).text_size(px(12.)).children(cols.iter().map(|(key, label, w)| {
            let (key, on) = (*key, self.task_sort.filter(|s| s.0 == *key));
            cell(*w).when(!label.is_empty(), |b| b.child(row().id(sid(format!("th-{key}"))).role(Role::Button).aria_label(trf!("Sort by {label}", "Sắp theo {label}")).gap(px(3.)).cursor_pointer().text_color(if on.is_some() { STRONG } else { MUTED }).hover(|s| s.text_color(STRONG)).child(*label)
                .children(on.map(|s| icon(if s.1 { "chevron-down" } else { "chevron-up" }).size(px(12.))))
                // Bấm lần lượt: tăng dần, giảm dần, về mặc định.
                .on_click(cx.listener(move |v, _, _, cx| { v.task_sort = match v.task_sort { Some((k, false)) if k == key => Some((key, true)), Some((k, true)) if k == key => None, _ => Some((key, false)) }; cx.notify(); }))))
        }));
        let list = uniform_list("task-rows", self.task_rows.len(), cx.processor(move |v: &mut Self, r: std::ops::Range<usize>, _, cx| {
            let Some(d) = v.data.clone() else { return vec![] };
            let ids: Vec<usize> = r.filter_map(|k| v.task_rows.get(k).copied()).collect();
            ids.into_iter().filter_map(|i| d.notes.get(i)).map(|n| v.task_row(&d, n, &cols, cx)).collect()
        })).track_scroll(&self.task_scroll).flex_1().min_h_0();
        col().flex_1().min_w_0().min_h_0().child(head).child(list).into_any_element()
    }
    fn task_row(&mut self, d: &Arc<Data>, n: &Value, cols: &[Column], cx: &mut Context<Self>) -> AnyElement {
        let id = n.str("id").unwrap_or("").to_string();
        let k = |a: &str| sid(format!("{a}-{id}"));
        let (s, image) = (n.str("screen").and_then(|s| d.screen(s)), n.str("image").and_then(|i| d.image(i)));
        let status = n.str("status").unwrap_or("open").to_string();
        let done = status == "done";
        let cells: Vec<_> = cols.iter().map(|(key, _, w)| cell(*w).child(match *key {
            "shot" => {
                let url = image.map(qc_url).or_else(|| reported(n, s).and_then(|v| v.str("url")).or(s.and_then(|s| at(s, "/shot/url"))).map(str::to_string));
                match region(n).zip(url).and_then(|(r, u)| Some((self.pic(&u, 480, cx)?, r))) { Some((p, r)) => div().flex().justify_center().child(crop(p, r, 56., 34.)), None => div() }.into_any_element()
            }
            "id" => text(id.clone(), STRONG).font_weight(FontWeight::SEMIBOLD).into_any_element(),
            "status" => {
                let (me, now, of) = (cx.entity().downgrade(), status.clone(), id.clone());
                // Chặn chuột để bấm trạng thái không mở luôn task.
                row().on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation()).gap(px(4.)).child(div().flex_none().size(px(8.)).rounded_full().bg(status_color(Some(&status))))
                    .child(Button::new(k("st")).label(label_of(&crate::data::status(), &status).to_string()).ghost().small().dropdown_caret(true).dropdown_menu(move |menu, _, _| crate::data::status().into_iter().fold(menu, |m, (s, label)| {
                        let (me, of) = (me.clone(), of.clone());
                        m.item(PopupMenuItem::new(label).checked(now == s).on_click(move |_, _, cx| { me.update(cx, |v, cx| if v.data.as_ref().and_then(|d| d.note(&of)).is_some_and(|n| n.str("status") != Some(s)) { v.patch_note(&of, json!({ "status": s }), cx); }).ok(); }))
                    }))).into_any_element()
            }
            "type" => line(label_of(&types(), n.str("type").unwrap_or("bug")).to_string(), MUTED).into_any_element(),
            "text" => row().gap(px(8.)).child(line(n.str("text").unwrap_or("").lines().filter(|l| !l.trim().is_empty()).collect::<Vec<_>>().join(" · "), if done { MUTED } else { TEXT }).flex_shrink_1().min_w_0())
                .when(status == "review" && n.pointer("/review/regionChanged").and_then(Value::as_bool) == Some(false), |b| b.child(chip(tr!("area unchanged", "vùng không đổi"), WARN))).into_any_element(),
            "screen" => line(s.map_or_else(|| n.str("screen").map_or(if image.is_some() { "EVD" } else { tr!("No screen linked", "Chưa gắn màn") }, |x| x).to_string(), |s| s.str("name").unwrap_or("").to_string()), if s.is_some() { ACCENT } else { MUTED }).into_any_element(),
            "updated" => line(when_text(n.str("updated").or(n.str("created"))), MUTED).text_size(px(12.)).into_any_element(),
            "act" => {
                let (r, prompt) = (id.clone(), agent_prompt(n, s));
                let place = s.is_some() || image.is_some();
                row().justify_end().gap(px(4.)).on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation()).when(place && status == "review", |b| b.child(main_btn(k("trv"), tr!("Review", "Kiểm tra")).on_click(cx.listener(move |v, _, w, cx| v.open_review(vec![r.clone()], w, cx)))))
                    .when(place && matches!(status.as_str(), "open" | "in_progress"), |b| b.child(self.assign_button(n, cx)).child(icon_btn(k("tcp"), "copy", tr!("Copy a message to paste into an agent", "Copy lời nhắn để dán vào agent")).on_click(cx.listener(move |v, _, _, cx| v.copy(prompt.clone(), cx))))).into_any_element()
            }
            key => line(n.str(key).unwrap_or("").to_string(), MUTED).into_any_element(),
        })).collect();
        let open = id.clone();
        row().id(k("row")).role(Role::Button).aria_label(trf!("Open {id}", "Mở {id}")).w_full().h(px(44.)).px(px(14.)).gap(px(12.)).border_b_1().border_color(LINE).cursor_pointer().hover(|s| s.bg(HOVER)).when(self.task_open.as_deref() == Some(&id), |b| b.bg(SELECT)).children(cells)
            .on_click(cx.listener(move |v, _, w, cx| v.open_task(&open, w, cx))).into_any_element()
    }
    fn task_card(&mut self, d: &Arc<Data>, n: &Value, cx: &mut Context<Self>) -> AnyElement {
        let id = n.str("id").unwrap_or("").to_string();
        let k = |a: &str| sid(format!("{a}-{id}"));
        let s = n.str("screen").and_then(|s| d.screen(s));
        let image = n.str("image").and_then(|i| d.image(i));
        let status = n.str("status").unwrap_or("open");
        let before = reported(n, s);
        let crop = region(n).and_then(|r| {
            let url = image.map(qc_url).or_else(|| before.and_then(|v| v.str("url")).or(s.and_then(|s| at(s, "/shot/url"))).map(str::to_string))?;
            Some((self.pic(&url, 1000, cx)?, r))
        }).map(|(p, r)| crop(p, r, 200., 64.));
        let place = s.map_or_else(|| n.str("screen").unwrap_or(tr!("No screen linked", "Chưa gắn màn")).to_string(), |s| s.str("name").unwrap_or("").to_string());
        let extra = n.str("image").map(|_| trf!(" · EVD image{}", " · ảnh EVD{}", n.str("build").map(|b| trf!(", build {b}", ", bản {b}")).unwrap_or_default())).unwrap_or_default();
        let active = matches!(status, "open" | "in_progress");
        let (a, r, g) = (id.clone(), id.clone(), id.clone());
        let prompt = agent_prompt(n, s);
        div().id(k("task")).role(Role::Button).aria_label(trf!("Open {id}", "Mở {id}")).mb(px(8.)).p(px(9.)).flex().flex_col().gap(px(4.)).rounded(px(5.)).bg(SURFACE).border_1().border_color(if self.task_open.as_deref() == Some(&id) { ACCENT } else { BORDER }).cursor_pointer().hover(|s| s.border_color(ACCENT))
            .on_drag(DragTask(id.clone()), move |_, _, _, cx| cx.new(|_| Ghost(g.clone())))
            .on_click(cx.listener(move |v, _, w, cx| v.open_task(&a, w, cx)))
            .child(row().gap(px(6.)).child(text(id.clone(), STRONG).font_weight(FontWeight::SEMIBOLD)).child(small(label_of(&types(), n.str("type").unwrap_or("bug")).to_string(), MUTED)).child(grow()).child(line(n.str("author").unwrap_or("").to_string(), MUTED).text_size(px(12.))))
            .child(text(n.str("text").unwrap_or("").to_string(), TEXT).max_h(px(105.)).overflow_hidden()).children(crop).child(line(format!("{place}{extra}"), ACCENT).text_size(px(12.))).children(review_hint(n)).children(fixed(n))
            .child(row().flex_wrap().gap(px(5.)).when(status == "review" && (s.is_some() || image.is_some()), |b| b.child(main_btn(k("trv"), tr!("Review", "Kiểm tra")).on_click(cx.listener(move |v, _, w, cx| { cx.stop_propagation(); v.open_review(vec![r.clone()], w, cx); }))))
                .when(active && (s.is_some() || image.is_some()), |b| b.child(self.assign_button(n, cx)).child(icon_btn(k("tcp"), "copy", tr!("Copy a message to paste into an agent", "Copy lời nhắn để dán vào agent")).on_click(cx.listener(move |v, _, _, cx| { cx.stop_propagation(); v.copy(prompt.clone(), cx); })))))
            .child(small(when_text(n.str("updated").or(n.str("created"))), MUTED).text_size(px(11.))).into_any_element()
    }
    /// Bộ lọc ở thanh bên: bấm để chọn, bấm lại để bỏ.
    pub fn task_side(&self, d: &Arc<Data>, cx: &mut Context<Self>) -> AnyElement {
        let mut b = div().id("task-side").flex_1().min_h_0().overflow_y_scroll().pb(px(10.));
        if !self.task_filter.is_empty() { b = b.child(link("clear", tr!("Clear all filters", "Bỏ mọi bộ lọc")).px(px(14.)).py(px(4.)).on_click(cx.listener(|v, _, _, cx| { v.task_filter.clear(); cx.notify(); }))); }
        for (key, label) in facets() {
            let mut l: Vec<(String, usize)> = vec![];
            for v in d.notes.iter().filter_map(|n| n.str(key)) { match l.iter_mut().find(|x| x.0 == v) { Some(x) => x.1 += 1, None => l.push((v.into(), 1)) } }
            if l.is_empty() { continue; }
            l.sort_by_key(|x| std::cmp::Reverse(x.1));
            b = b.child(heading(label.to_uppercase()).px(px(14.))).children(l.into_iter().map(|(v, n)| {
                let on = self.task_filter.get(key) == Some(&v);
                let name = match key { "type" => label_of(&types(), &v).to_string(), "screen" => d.name(&v).to_string(), _ => v.clone() };
                side_row(sid(format!("f-{key}-{v}")), on).child(line(name, if on { STRONG } else { TEXT }).flex_1().min_w_0()).child(small(n.to_string(), MUTED))
                    .on_click(cx.listener(move |t, _, _, cx| { if on { t.task_filter.remove(key); } else { t.task_filter.insert(key, v.clone()); } cx.notify(); }))
            }));
        }
        b.into_any_element()
    }
}
/// Phần của form thêm task mà form khoanh trên ảnh không có.
pub struct TaskForm { screen: Pick, pub build: Entity<InputState>, _sub: Subscription }
/// Cột của danh sách task: khóa, tiêu đề, bề rộng (None: lấy phần còn lại).
type Column = (&'static str, &'static str, Option<f32>);
/// Trang hẹp thì bỏ bớt cột phụ để nội dung task luôn đủ chỗ.
fn columns(width: f32) -> Vec<Column> {
    [(0., ("shot", "", Some(58.))), (0., ("id", tr!("ID", "Mã"), Some(48.))), (0., ("status", tr!("Status", "Trạng thái"), Some(132.))), (980., ("type", tr!("Type", "Loại"), Some(92.))), (0., ("text", tr!("Text", "Nội dung"), None)), (620., ("screen", tr!("Screen", "Màn hình"), Some(180.))),
     (1120., ("author", tr!("Reported by", "Người báo"), Some(90.))), (1240., ("build", tr!("Build", "Bản build"), Some(80.))), (860., ("updated", tr!("Updated", "Cập nhật"), Some(130.))), (0., ("act", "", Some(156.)))].into_iter().filter(|(min, _)| width >= *min).map(|x| x.1).collect()
}
fn cell(w: Option<f32>) -> Div { div().overflow_hidden().map(|b| match w { Some(w) => b.flex_none().w(px(w)), None => b.flex_1().min_w_0() }) }
/// Một dòng bấm được ở thanh bên.
pub fn side_row(id: ElementId, on: bool) -> Stateful<Div> { row().id(id).role(Role::Button).w_full().h(px(24.)).px(px(14.)).gap(px(6.)).cursor_pointer().hover(|s| s.bg(HOVER)).when(on, |d| d.bg(SELECT)) }
/// Phần ảnh quanh vùng khoanh, thêm lề để nhận ra chỗ nào trên màn.
fn crop(p: Arc<RenderImage>, r: [f32; 4], max_w: f32, max_h: f32) -> Div {
    let s = p.size(0);
    let (iw, ih) = (i32::from(s.width) as f32, i32::from(s.height) as f32);
    let (x, y) = ((r[0] - 0.03).max(0.), (r[1] - 0.015).max(0.));
    let (w, h) = (((r[0] + r[2] + 0.03).min(1.) - x) * iw, ((r[1] + r[3] + 0.015).min(1.) - y) * ih);
    let z = (max_w / w).min(max_h / h).min(2.);
    div().relative().flex_none().w(px(w * z)).h(px(h * z)).overflow_hidden().rounded(px(3.)).border_1().border_color(BORDER).child(img(p).absolute().left(px(-x * iw * z)).top(px(-y * ih * z)).w(px(iw * z)).h(px(ih * z)))
}
