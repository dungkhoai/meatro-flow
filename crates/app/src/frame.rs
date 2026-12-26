//! Khung cửa sổ kiểu VS Code: thanh tiêu đề, thanh hoạt động, thanh bên, trang, khung chi tiết, panel dưới, thanh trạng thái.
use crate::app::{AppView, Bottom, Drag, Page, Pane, Side};
use crate::data::{Data, Filter, open_note};
use crate::ui::*;
use crate::NAME;
use gpui_kit::component::input::Input;
use gpui_kit::component::{Sizable, TITLE_BAR_HEIGHT, TitleBar, WindowExt};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::util::{Json, truthy};
use std::sync::Arc;

actions!(app, [Find, Commands, ToggleSide, ToggleBottom, Reload, Cancel, PasteImage, NewTask]);
/// Phím chính: Cmd trên macOS, Ctrl ở nơi khác.
macro_rules! key { ($k:literal) => { if cfg!(target_os = "macos") { concat!("cmd-", $k) } else { concat!("ctrl-", $k) } }; }
pub fn bind_keys(cx: &mut App) {
    cx.bind_keys([
        KeyBinding::new(key!("p"), Find, None), KeyBinding::new(key!("shift-p"), Commands, None), KeyBinding::new("f1", Commands, None), KeyBinding::new(key!("b"), ToggleSide, None), KeyBinding::new(key!("j"), ToggleBottom, None),
        KeyBinding::new("f5", Reload, None), KeyBinding::new(key!("n"), NewTask, None), KeyBinding::new("escape", Cancel, Some("Meatro")), KeyBinding::new(key!("v"), PasteImage, Some("Meatro")),
    ]);
}

impl AppView {
    /// Theo chuột khi đang kéo (khoanh vùng, di chuyển sơ đồ, đổi cỡ khung).
    pub fn dragging(&self, d: Div, cx: &mut Context<Self>) -> Div {
        d.on_mouse_move(cx.listener(|v, e: &MouseMoveEvent, _, cx| {
            if v.drag.is_none() { return; }
            // Nhả chuột ngoài cửa sổ thì không có sự kiện thả.
            if e.pressed_button.is_none() { v.drag = None; cx.notify(); return; }
            let p = v.shot_point(e.position);
            match v.drag.as_mut().unwrap() {
                Drag::Region { from, to, moved, .. } => { let b = v.shot_box.get().size; *to = p; if (p.0 - from.0).abs() * f32::from(b.width) + (p.1 - from.1).abs() * f32::from(b.height) > 5. { *moved = true; } }
                Drag::Pan(last, moved) => { let d = e.position - *last; if !*moved && f32::from(d.x).abs() + f32::from(d.y).abs() < 4. { return; } (*last, *moved) = (e.position, true); v.flow_at.pan(d.x.into(), d.y.into()); }
                Drag::Resize(pane, start, was) => {
                    let at = f32::from(if *pane == Pane::Bottom { e.position.y } else { e.position.x });
                    let (key, now) = match pane { Pane::Side => ("sideW", *was + at - *start), Pane::Panel => ("panelW", *was - at + *start), Pane::Bottom => ("bottomH", *was - at + *start) };
                    v.store.set(key, now.round() as f64);
                }
                Drag::Map => v.map_to(e.position),
                Drag::Slide => v.slide(e.position, cx),
            }
            cx.notify();
        })).on_mouse_up(MouseButton::Left, cx.listener(|v, _, w, cx| { if let Some(Drag::Region { from, to, moved, .. }) = v.drag.take() { v.region_done(from, to, moved, w, cx); } cx.notify(); }))
            .on_mouse_up(MouseButton::Middle, cx.listener(|v, _, _, cx| { v.drag = None; cx.notify(); }))
    }
    fn handle(&self, pane: Pane, cx: &mut Context<Self>) -> Stateful<Div> {
        let bottom = pane == Pane::Bottom;
        div().id(match pane { Pane::Side => "h-side", Pane::Panel => "h-panel", Pane::Bottom => "h-bottom" }).flex_none().hover(|s| s.bg(ACCENT)).map(|d| if bottom { d.h(px(4.)).w_full().cursor(CursorStyle::ResizeUpDown) } else { d.w(px(4.)).h_full().cursor(CursorStyle::ResizeLeftRight) })
            .on_mouse_down(MouseButton::Left, cx.listener(move |v, e: &MouseDownEvent, _, cx| {
                let (at, was) = match pane { Pane::Side => (e.position.x, v.side_width()), Pane::Panel => (e.position.x, v.panel_width()), Pane::Bottom => (e.position.y, v.store.f32("bottomH", 210.)) };
                v.drag = Some(Drag::Resize(pane, at.into(), was));
                cx.stop_propagation();
            }))
    }
    /// Đang chụp mà đóng cửa sổ thì hỏi trước, vì thoát app sẽ ngắt lượt chụp.
    pub fn may_close(&mut self, cx: &mut Context<Self>) -> bool {
        let Some(p) = self.svc.capturing() else {
            let n = self.online();
            if n == 0 { return true; }
            self.confirm(trf!("{n} computer‹s› connected to this one. Quitting now disconnects them.", "{n} máy đang nối vào máy này. Thoát bây giờ sẽ ngắt họ."), tr!("Quit", "Thoát"), cx, |_, cx| cx.quit());
            return false;
        };
        self.confirm(trf!("Capturing {p}. Quitting now stops the run.", "Đang chụp {p}. Thoát bây giờ sẽ ngắt lượt chụp."), tr!("Quit", "Thoát"), cx, |_, cx| cx.quit());
        false
    }
    fn side_width(&self) -> f32 { self.store.f32("sideW", 250.).clamp(170., 520.) }

    fn activity(&self, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let d = self.data.as_ref();
        let tasks = d.map_or(0, |d| d.notes.iter().filter(|n| open_note(n)).count());
        let item = |p: Page, i: &str, label: &'static str, n: usize, cx: &mut Context<Self>| {
            let on = self.page == p;
            div().id(label).role(Role::Button).aria_label(label).relative().h(px(56.)).flex().flex_col().items_center().justify_center().gap(px(3.)).cursor_pointer().text_size(px(10.5)).text_color(if on { STRONG } else { MUTED }).hover(|s| s.text_color(STRONG))
                .when(on, |d| d.child(div().absolute().left_0().top_0().h_full().w(px(2.)).bg(SOLID))).when(n > 0, |d| d.child(div().absolute().right(px(8.)).top(px(4.)).px(px(4.)).rounded(px(8.)).bg(SOLID).text_color(ON).text_size(px(10.)).line_height(px(15.)).child(n.to_string())))
                .child(icon(i).size(px(21.))).child(label).on_click(cx.listener(move |v, _, w, cx| v.go(p, w, cx)))
        };
        let busy = self.jobs.iter().filter(|j| j.active()).count();
        col().flex_none().w(px(64.)).h_full().bg(CHROME).border_r_1().border_color(LINE)
            .when(self.current.is_some(), |b| b.child(item(Page::Screens, "workflow", tr!("Screens", "Màn hình"), 0, cx)).child(item(Page::Tasks, "list-todo", tr!("Tasks", "Task"), tasks, cx)).child(item(Page::Qc, "images", "EVD", 0, cx)).child(item(Page::Runs, "clock", tr!("Runs", "Lượt chụp"), busy, cx)).child(item(Page::Agent, "bot", "Agent", self.agent.pending(), cx)))
            .child(grow()).child(item(Page::Help, "circle-question-mark", tr!("Help", "Hướng dẫn"), 0, cx)).child(item(Page::Home, "folder", tr!("Projects", "Project"), 0, cx))
    }
    /// Ô tìm nằm giữa cửa sổ, đè lên thanh tiêu đề. Khung bọc không bắt chuột nên hai bên vẫn kéo được cửa sổ.
    fn finder(&self, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let name = self.current.as_ref().filter(|_| self.page != Page::Home).map_or(tr!("Find a project or command", "Tìm project, lệnh").to_string(), |e| e.name.clone());
        row().absolute().top_0().left_0().w_full().h(TITLE_BAR_HEIGHT).justify_center().child(row().id("tb-find").role(Role::Button).aria_label(tr!("Find a screen, task or command", "Tìm màn, task, lệnh")).w(px(520.)).max_w(relative(0.5)).h(px(24.)).px(px(8.)).gap(px(6.)).justify_center().rounded(px(5.)).border_1().border_color(BORDER).bg(BG).cursor_pointer().hover(|s| s.bg(HOVER)).occlude()
            .child(icon("search").size(px(13.)).text_color(MUTED)).child(line(name, MUTED).text_size(px(12.)).min_w_0()).child(small(if cfg!(target_os = "macos") { "⌘P" } else { "Ctrl+P" }, MUTED).flex_none().ml(px(6.)))
            .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation()).on_click(cx.listener(|v, _, w, cx| v.open_palette(false, w, cx))))
    }
    fn sidebar(&mut self, d: &Arc<Data>, cx: &mut Context<Self>) -> Option<AnyElement> {
        let (name, search) = match self.page { Page::Screens => (tr!("SCREENS", "MÀN HÌNH"), true), Page::Tasks => (tr!("FILTER TASKS", "LỌC TASK"), true), Page::Qc => ("EVD", true), Page::Runs => (tr!("RUNS", "LƯỢT CHỤP"), false), Page::Agent => ("AGENT", false), _ => return None };
        let body = match self.page { Page::Screens => self.tree(cx), Page::Tasks => self.task_side(d, cx), Page::Qc => self.qc_side(d, cx), Page::Runs => self.run_side(d, cx), _ => self.agent_side(cx) };
        Some(col().flex_none().w(px(self.side_width())).h_full().bg(CHROME).child(text(name, MUTED).px(px(14.)).text_size(px(11.)).line_height(px(32.))).when(search, |b| b.child(div().px(px(10.)).pb(px(8.)).child(Input::new(&self.search).small().cleanable(true)))).child(body).into_any_element())
    }
    /// Cây màn hình: nhóm, màn, trạng thái.
    fn tree(&mut self, cx: &mut Context<Self>) -> AnyElement {
        uniform_list("side", self.side.len(), cx.processor(|v: &mut Self, range: std::ops::Range<usize>, _, cx| {
            let Some(d) = v.data.clone() else { return vec![] };
            range.filter_map(|k| Some(match v.side.get(k)? {
                Side::Group(g, n, open) => { let key = format!("g:{g}"); row().id(("side", k)).w_full().h(px(24.)).px(px(8.)).gap(px(4.)).cursor_pointer().hover(|s| s.bg(HOVER)).child(icon(if *open { "chevron-down" } else { "chevron-right" }).size(px(14.)).text_color(MUTED)).child(line(g.clone(), TEXT).text_size(px(12.)).font_weight(FontWeight::SEMIBOLD).flex_1().min_w_0()).child(small(n.to_string(), MUTED)).on_click(cx.listener(move |v, _, _, cx| v.toggle(key.clone(), cx))) }
                Side::Screen(i, kids, open) => {
                    let s = &d.screens[*i];
                    let id = s.str("id").unwrap_or("").to_string();
                    let (on, state, bad) = (v.selected.as_deref() == Some(&id), s.str("parent").is_some(), at(s, "/lastResult/status") == Some("failed"));
                    let name = s.str("stateName").filter(|_| state).or(s.str("name")).unwrap_or(&id).to_string();
                    let cap = v.capturing(&id);
                    let key = id.clone();
                    row().id(("side", k)).role(Role::Button).aria_label(name.clone()).w_full().h(px(24.)).gap(px(5.)).pr(px(10.)).pl(px(if state { 38. } else { 12. })).cursor_pointer().hover(|s| s.bg(HOVER)).when(on, |d| d.bg(SELECT))
                        .when(!state, |b| b.child(div().id(("twist", k)).size(px(16.)).flex().items_center().justify_center().when(*kids, |b| b.child(icon(if *open { "chevron-down" } else { "chevron-right" }).size(px(13.)).text_color(MUTED)).on_click(cx.listener(move |v, _, _, cx| { cx.stop_propagation(); v.toggle(key.clone(), cx); })))))
                        .child(div().flex_none().size(px(6.)).rounded_full().bg(if cap.is_some() { ACCENT } else if bad { DANGER } else if truthy(s.get("stale")) { WARN } else if s["shot"].is_null() { BORDER } else { OK }))
                        .child(line(name, if on { STRONG } else if bad { DANGER } else if state { MUTED } else { TEXT }).flex_1().min_w_0()).when(cap == Some(tr!("capturing…", "đang chụp…")), |b| b.child(icon("camera").size(px(12.)).text_color(ACCENT))).when_some(d.open.get(&id), |d, n| d.child(chip(n.to_string(), ACCENT)))
                        .on_click(cx.listener(move |v, _, w, cx| v.select(&id, w, cx)))
                }
            })).collect()
        })).track_scroll(&self.side_scroll).flex_1().min_h_0().into_any_element()
    }
    fn status(&self, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let mut b = row().flex_none().h(px(24.)).gap(px(16.)).px(px(12.)).bg(CHROME).border_t_1().border_color(LINE).text_size(px(12.)).text_color(MUTED);
        if let Some(d) = self.data.as_ref().filter(|_| self.page != Page::Home) {
            let l = d.problems();
            let e = l.iter().filter(|x| x.0).count();
            let stale = d.count(Filter::Stale);
            let name = self.current.as_ref().map_or(String::new(), |e| e.name.clone());
            b = b.child(row().id("st-project").gap(px(5.)).cursor_pointer().hover(|s| s.text_color(STRONG)).child(icon("folder").size(px(13.))).child(name).on_click(cx.listener(|v, _, w, cx| v.go(Page::Home, w, cx)))).child(trf!("{} screen‹s›", "{} màn", d.screens.len())).child(row().id("st-problems").gap(px(5.)).cursor_pointer().hover(|s| s.text_color(STRONG)).child(icon("circle-x").size(px(13.))).child(e.to_string()).child(icon("triangle-alert").size(px(13.))).child((l.len() - e).to_string()).on_click(cx.listener(|v, _, _, cx| { v.bottom = if v.bottom == Some(Bottom::Problems) { None } else { Some(Bottom::Problems) }; cx.notify(); })))
                .when(stale > 0, |b| b.child(div().id("st-stale").cursor_pointer().hover(|s| s.text_color(STRONG)).child(trf!("{stale} to recapture", "{stale} cần chụp lại")).on_click(cx.listener(|v, _, w, cx| { v.go(Page::Screens, w, cx); v.filter = Filter::Stale; v.set_view(false, cx); v.refresh_rows(cx); }))));
        }
        if let Some(j) = self.running() {
            let t = j.progress.as_ref().map_or(String::new(), |p| format!(" {}/{}", count(p, "/done") + count(p, "/failed"), count(p, "/total")));
            b = b.child(row().id("st-job").gap(px(5.)).cursor_pointer().text_color(ACCENT).child(icon("camera").size(px(13.))).child(trf!("{} running{t}", "{} đang chạy{t}", j.id)).on_click(cx.listener(|v, _, _, cx| { v.bottom = if v.bottom == Some(Bottom::Log) { None } else { Some(Bottom::Log) }; cx.notify(); })));
        }
        if let Some(h) = self.current.as_ref().filter(|_| self.page != Page::Home).and_then(|e| e.host.as_ref()) {
            let (t, c) = if self.offline.is_some() { (trf!("Lost connection to {}", "Mất kết nối tới {}", h.name), DANGER) } else { (trf!("Client mode · {}", "Chế độ client · {}", h.name), ACCENT) };
            b = b.child(row().id("st-client").gap(px(5.)).text_color(c).child(icon(if self.offline.is_some() { "unplug" } else { "monitor" }).size(px(13.))).child(t));
        }
        b.child(grow()).children(self.share_chip(cx)).child(self.port.map_or(tr!("MCP not available", "MCP chưa mở được").into(), |p| format!("MCP :{p}"))).child(row().id("st-theme").gap(px(5.)).cursor_pointer().hover(|s| s.text_color(STRONG)).child(icon(if is_light() { "sun" } else { "moon" }).size(px(13.))).child(if is_light() { tr!("Light", "Sáng") } else { tr!("Dark", "Tối") }).on_click(cx.listener(|v, _, w, cx| v.command("theme", w, cx)))).child(div().id("st-lang").role(Role::Button).aria_label(tr!("Đổi sang tiếng Việt", "Switch to English")).cursor_pointer().hover(|s| s.text_color(STRONG)).child(if mflow_core::lang::vi() { "Tiếng Việt" } else { "English" }).on_click(cx.listener(|v, _, w, cx| v.command("lang", w, cx)))).child(format!("v{}", env!("CARGO_PKG_VERSION")))
    }
}

impl Render for AppView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.next_frame();
        if std::mem::take(&mut self.clear_search) { self.search.update(cx, |s, cx| s.set_value("", window, cx)); self.refresh_rows(cx); }
        if let Some(t) = self.compose.take() { self.composer.update(cx, |c, cx| c.set_value(t, window, cx)); }
        let d = self.data.clone().filter(|_| self.page != Page::Home);
        let side = d.as_ref().filter(|_| self.side_open).and_then(|d| self.sidebar(d, cx));
        let panel = d.as_ref().and_then(|d| match self.page {
            Page::Screens => { let id = self.selected.clone()?; self.screen_panel(d, &id, cx) }
            Page::Tasks if self.adding() => self.new_task_panel(d, cx),
            Page::Tasks => { let id = self.task_open.clone()?; self.task_panel(d, &id, cx) }
            Page::Qc => { let id = self.qc.open.clone()?; self.qc_panel(d, &id, window, cx) }
            _ => None,
        });
        let room = self.room.get();
        let cols = (((room - 28.) / (self.card_size().0 + 14.)).floor() as usize).max(1);
        if cols != self.cols { self.cols = cols; self.refresh_rows(cx); }
        let page = match (self.page, &d) {
            (Page::Home, _) => self.home_page(cx),
            (Page::Help, _) => self.help_page(cx),
            (_, None) => col().flex_1().p(px(20.)).child(match &self.error { Some(e) => text(trf!("Could not open the project: {e}", "Không mở được project: {e}"), DANGER), None => text(tr!("Loading…", "Đang đọc…"), MUTED) }).into_any_element(),
            (Page::Screens, Some(d)) => self.screens_page(d, window, cx),
            (Page::Tasks, Some(d)) => self.tasks_page(d, room, cx),
            (Page::Runs, Some(d)) => self.runs_page(d, room, cx),
            (Page::Qc, Some(d)) => self.qc_page(d, room, window, cx),
            (Page::Agent, Some(d)) => self.agent_page(d, window, cx),
        };
        let bottom = d.as_ref().zip(self.bottom).map(|(d, t)| self.bottom_panel(d, t, cx));
        let opened = d.as_ref().and_then(|d| self.opened_bar(d, cx));
        // Đọc lại bị lỗi (YAML đang sửa dở) thì vẫn hiện dữ liệu cũ, kèm lỗi.
        let warn = self.offline.clone().map(|e| trf!("{e} Trying to reconnect, showing the last data received.", "{e} Đang thử nối lại, dữ liệu đang hiện là bản cũ.")).or(self.error.clone().map(|e| trf!("Could not read the latest version: {e}", "Chưa đọc được bản mới: {e}"))).filter(|_| d.is_some()).map(|e| small(e, DANGER).flex_none().px(px(12.)).py(px(5.)).bg(DANGER.a(0x18)));
        let (h1, h2, h3) = (side.is_some().then(|| self.handle(Pane::Side, cx)), panel.is_some().then(|| self.handle(Pane::Panel, cx)), bottom.is_some().then(|| self.handle(Pane::Bottom, cx)));
        let (cell, me) = (self.room.clone(), cx.entity().downgrade());
        let measure = canvas(move |b, _, cx| { let w = f32::from(b.size.width); if (cell.get() - w).abs() > 0.5 { cell.set(w); cx.defer(move |cx| { me.update(cx, |_, cx| cx.notify()).ok(); }); } }, |_, _, _, _| {}).absolute().top_0().left_0().w_full().h(px(1.));
        let body = div().flex_1().min_h_0().flex().child(self.activity(cx)).children(side).children(h1).child(col().relative().flex_1().min_w_0().h_full().child(measure).children(warn).children(opened).child(page).children(h3).children(bottom)).children(h2)
            .children(panel.map(|p| div().flex_none().w(px(self.panel_width())).h_full().bg(BG).border_l_1().border_color(LINE).child(p)));
        let toast = self.toast.clone().map(|(t, ok, _)| deferred(div().absolute().bottom(px(38.)).left_0().right_0().flex().justify_center().child(row().id("toast").max_w(px(720.)).gap(px(8.)).px(px(14.)).py(px(9.)).rounded(px(6.)).bg(SURFACE).border_1().border_color(if ok { BORDER } else { DANGER }).shadow_lg().occlude().child(icon(if ok { "check" } else { "triangle-alert" }).size(px(15.)).text_color(if ok { OK } else { DANGER })).child(text(t, STRONG)).on_click(cx.listener(|v, _, _, cx| { v.toast = None; cx.notify(); })))).with_priority(20));
        let modal = self.modal_view(window, cx).map(|m| deferred(m).with_priority(10));
        self.dragging(div(), cx).key_context("Meatro").relative().size_full().flex().flex_col().bg(BG).text_color(TEXT).text_size(px(13.)).track_focus(&self.focus)
            .on_action(cx.listener(|v, _: &Find, w, cx| v.open_palette(false, w, cx))).on_action(cx.listener(|v, _: &Commands, w, cx| v.open_palette(true, w, cx))).on_action(cx.listener(|v, _: &ToggleSide, w, cx| v.command("side", w, cx))).on_action(cx.listener(|v, _: &ToggleBottom, w, cx| v.command("bottom", w, cx)))
            .on_action(cx.listener(|v, _: &Reload, _, cx| v.load(cx))).on_action(cx.listener(|v, _: &NewTask, w, cx| v.command("task-new", w, cx))).on_action(cx.listener(|v, _: &Cancel, w, cx| v.cancel(w, cx))).on_action(cx.listener(|v, _: &PasteImage, w, cx| if !w.has_focused_input(cx) { v.paste(w, cx); }))
            .on_key_down(cx.listener(|v, e: &KeyDownEvent, w, cx| {
                if w.has_focused_input(cx) || e.keystroke.modifiers.modified() { return; }
                match e.keystroke.key.as_str() { "left" => v.step(-1, w, cx), "right" => v.step(1, w, cx), "f" if v.page == Page::Screens && v.modal.is_none() => v.fit_flow(cx), _ => {} }
            }))
            .child(TitleBar::new().on_close_window(cx.listener(|v, _, w, cx| if v.may_close(cx) { w.remove_window(); })).child(row().gap(px(8.)).child(icon("workflow").size(px(15.)).text_color(ACCENT)).child(text(NAME, STRONG).font_weight(FontWeight::SEMIBOLD)))
                .when(d.is_some(), |b| b.child(row().gap(px(2.)).pr(px(6.)).child(icon_btn("tb-side", "panel-left", tr!("Toggle sidebar (Ctrl+B)", "Ẩn/hiện thanh bên (Ctrl+B)")).on_click(cx.listener(|v, _, w, cx| v.command("side", w, cx)))).child(icon_btn("tb-bottom", "panel-bottom", tr!("Toggle bottom panel (Ctrl+J)", "Ẩn/hiện panel dưới (Ctrl+J)")).on_click(cx.listener(|v, _, w, cx| v.command("bottom", w, cx)))))))
            .child(self.finder(cx))
            .child(body).child(self.status(cx)).children(toast).children(modal)
    }
}
