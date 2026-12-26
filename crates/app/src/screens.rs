//! Trang Màn hình: sơ đồ (kéo, phóng to), lưới ảnh, và chuỗi màn liên quan ở dưới.
use crate::app::{AppView, Drag, Row};
use crate::data::{Data, Filter, group_of};
use crate::flow::{Flow, GAP};
use crate::modal::Modal;
use crate::panel::{Opt, Pick, pick_state};
use crate::ui::*;
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::searchable_list::SearchableVec;
use gpui_kit::component::select::{Select, SelectEvent};
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::util::{Json, truthy};
use serde_json::Value;
use std::cell::Cell;
use std::collections::HashSet;
use std::rc::Rc;
use std::sync::Arc;

/// Dropdown chọn nhóm, dựng lại khi danh sách nhóm hoặc nhóm đang chọn đổi.
pub struct GroupPick { key: String, state: Pick, _sub: Subscription }
/// Vị trí bản đồ thu nhỏ trên màn hình, lề trái, lề trên và tỉ lệ.
pub type MapAt = (Bounds<Pixels>, f32, f32, f32);

/// Chỗ đang nhìn trên sơ đồ.
pub struct FlowAt { x: f32, y: f32, zoom: f32, fitted: bool, /// Màn cần đưa vào tầm nhìn, số lần vẽ còn phải canh (khung chi tiết vừa mở làm sơ đồ hẹp lại), luôn đưa vào giữa hay không.
    reveal: Option<(String, u8, bool)>, pub bounds: Rc<Cell<Bounds<Pixels>>> }
impl Default for FlowAt { fn default() -> Self { Self { x: 0., y: 0., zoom: 1., fitted: false, reveal: None, bounds: Rc::default() } } }
impl FlowAt {
    fn size(&self) -> (f32, f32) { let b = self.bounds.get(); (b.size.width.into(), b.size.height.into()) }
    pub fn pan(&mut self, dx: f32, dy: f32) { self.x += dx; self.y += dy; self.reveal = None; }
    fn zoom_at(&mut self, p: (f32, f32), by: f32) {
        let z = (self.zoom * by).clamp(0.04, 2.5);
        (self.x, self.y) = (p.0 - (p.0 - self.x) * z / self.zoom, p.1 - (p.1 - self.y) * z / self.zoom);
        (self.zoom, self.reveal) = (z, None);
    }
    fn fit(&mut self, size: (f32, f32)) {
        let (w, h) = self.size();
        if w < 50. || h < 50. { return; }
        self.zoom = ((w - 60.) / size.0.max(1.)).min((h - 60.) / size.1.max(1.)).clamp(0.04, 1.);
        (self.x, self.y) = ((w - size.0 * self.zoom) / 2., (h - size.1 * self.zoom) / 2.);
        self.fitted = true;
    }
}

struct Curve { from: Point<Pixels>, to: Point<Pixels>, back: bool, color: Rgba, width: f32 }

pub fn state_tags(s: &Value) -> Vec<Div> {
    let mut l = vec![];
    match at(s, "/lastResult/status") { Some("failed") => l.push(chip(tr!("failed", "lỗi"), DANGER)), Some("changed") => l.push(chip(tr!("changed", "đổi"), ACCENT)), Some("new") => l.push(chip(tr!("new", "mới"), OK)), _ => {} }
    if truthy(s.get("stale")) { l.push(chip(tr!("recapture", "chụp lại"), WARN)); }
    if s["path"].is_null() { l.push(chip(tr!("unreachable", "không có đường vào"), DANGER)); }
    l
}

impl AppView {
    // ---------- nhóm màn ----------
    pub fn set_group(&mut self, g: Option<String>, cx: &mut Context<Self>) {
        if self.group == g { return; }
        self.group = g;
        // Màn đang chọn không thuộc nhóm mới thì bỏ chọn.
        if let (Some(d), Some(g), Some(s)) = (&self.data, &self.group, &self.anchor) && d.screen(s).is_some_and(|s| group_of(s) != g) { self.unselect(cx); }
        self.refresh_group();
        self.flow_at.fitted = false;
        self.refresh_rows(cx);
    }
    /// Tính lại sơ đồ của nhóm đang chọn (đổi nhóm hoặc dữ liệu đổi).
    pub fn refresh_group(&mut self) {
        let Some(d) = &self.data else { return };
        if self.group.as_ref().is_some_and(|g| !d.screens.iter().any(|s| group_of(s) == g)) { self.group = None; }
        self.group_flow = self.group.as_deref().map(|g| Arc::new(Flow::new(&d.screens, &d.by_id, d.app.str("root"), d.web, Some(g))));
    }
    pub fn flow(&self, d: &Data) -> Arc<Flow> { self.group_flow.as_ref().unwrap_or(&d.flow).clone() }
    fn group_select(&mut self, d: &Data, window: &mut Window, cx: &mut Context<Self>) -> Option<AnyElement> {
        let l = d.groups();
        if l.len() < 2 { return None; }
        let key = format!("{:?}{l:?}", self.group);
        if self.group_pick.as_ref().is_none_or(|p| p.key != key) {
            let mut o = vec![Opt::new("", trf!("All groups ({} screen‹s›)", "Mọi nhóm ({} màn)", d.screens.len()))];
            o.extend(l.iter().map(|(g, n)| Opt::new(g, format!("{g} ({n})"))));
            let state = pick_state(o, self.group.as_deref().unwrap_or(""), window, cx);
            let sub = cx.subscribe(&state, |v: &mut Self, _, e: &SelectEvent<SearchableVec<Opt>>, cx| { let SelectEvent::Confirm(g) = e; v.set_group(g.clone().filter(|g| !g.is_empty()), cx); });
            self.group_pick = Some(GroupPick { key, state, _sub: sub });
        }
        Some(div().w(px(210.)).child(Select::new(&self.group_pick.as_ref()?.state).small().search_placeholder(tr!("Find a group", "Tìm nhóm"))).into_any_element())
    }

    pub fn screens_page(&mut self, d: &Arc<Data>, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let flow = self.flow_view;
        let bar = page_bar().child(seg([("view-flow", tr!("Map", "Sơ đồ"), flow), ("view-grid", tr!("Grid", "Lưới"), !flow)].map(|(k, l, on)| (k, l, on, cx.listener(move |v: &mut Self, _: &ClickEvent, _, cx| v.set_view(k == "view-flow", cx))))))
            .children(self.group_select(d, window, cx))
            .when(flow && (self.only_tasks || !d.open.is_empty()), |b| b.child(Checkbox::new("only-tasks").small().label(tr!("Has tasks", "Có task")).checked(self.only_tasks).on_click(cx.listener(|v, on: &bool, _, cx| { v.only_tasks = *on; cx.notify(); }))))
            .when(flow, |b| b.child(Checkbox::new("show-back").small().label(tr!("Back links", "Đường quay về")).tooltip(tr!("Also show the links that go back to a previous screen", "Hiện cả các đường quay lại màn trước")).checked(self.show_back).on_click(cx.listener(|v, on: &bool, _, cx| { v.show_back = *on; cx.notify(); }))))
            .when(flow, |b| b.child(Checkbox::new("fade").small().label(tr!("Dim unrelated screens", "Làm mờ màn không liên quan")).tooltip(tr!("When a screen is selected, keep only the screens linked to it and the path to it bright", "Khi chọn một màn, chỉ giữ rõ các màn nối với nó và chuỗi màn dẫn tới nó")).checked(self.fade).on_click(cx.listener(|v, on: &bool, _, cx| { v.fade = *on; v.store.set("fade", if *on { "on" } else { "off" }); cx.notify(); }))))
            .child(grow()).child(self.capture_btn(d, cx));
        let body = if d.screens.is_empty() { text(tr!("The map has no screens yet. Connect an agent (Projects page), then ask it to \"integrate Meatro Flow into this app\": it reads the code and declares the screens.", "Bản đồ chưa có màn nào. Nối agent (trang Project) rồi nhờ \"tích hợp Meatro Flow vào app này\": agent đọc code và khai báo các màn."), MUTED).p(px(16.)).flex_1().into_any_element() }
            else if flow { self.flow_page(d, cx) }
            else { self.grid_page(d, cx) };
        let at = self.anchor.clone().filter(|s| self.flow_view && d.screen(s).is_some());
        col().flex_1().min_w_0().min_h_0().child(bar).child(body).children(at.map(|a| self.strip(d, &a, cx))).into_any_element()
    }
    pub fn capture_btn(&self, d: &Data, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let stale = d.count(Filter::Stale);
        no_capture(if stale > 0 { main_btn("capture", trf!("Recapture ({stale})…", "Chụp lại ({stale})…")) } else { btn("capture", tr!("Recapture…", "Chụp lại…")) }, self.client()).on_click(cx.listener(|v, _, w, cx| v.ask_capture(None, false, w, cx)))
    }
    /// Lưới ảnh, có bộ lọc riêng theo tình trạng ảnh.
    fn grid_page(&mut self, d: &Arc<Data>, cx: &mut Context<Self>) -> AnyElement {
        let mine: Vec<&Value> = d.screens.iter().filter(|s| self.group.as_deref().is_none_or(|g| group_of(s) == g)).collect();
        let chips: Vec<_> = Filter::all().map(|(f, label)| (f, label, mine.iter().filter(|s| d.test(s, f)).count())).into_iter().filter(|(f, _, n)| *n > 0 || *f == Filter::All || *f == self.filter)
            .map(|(f, label, n)| pill(label, format!("{label} {n}"), self.filter == f).on_click(cx.listener(move |v, _, _, cx| { v.filter = if v.filter == f { Filter::All } else { f }; v.refresh_rows(cx); }))).collect();
        // Đang lọc thì chụp được đúng các màn đang hiện.
        let ids: Vec<String> = if self.filter == Filter::All && self.query(cx).trim().is_empty() { vec![] } else {
            self.rows.iter().filter_map(|r| if let Row::Cards(l) = r { Some(l) } else { None }).flatten().map(|i| &d.screens[*i]).filter(|s| !s["path"].is_null()).filter_map(|s| s.str("id").map(str::to_string)).collect() };
        let head = row().flex_none().flex_wrap().gap(px(6.)).px(px(14.)).py(px(12.)).border_b_1().border_color(LINE).children(chips).child(grow())
            .when(!ids.is_empty(), |b| b.child(no_capture(btn("capture-these", trf!("Recapture these {} screen‹s›…", "Chụp lại {} màn này…", ids.len())), self.client()).on_click(cx.listener(move |v, _, w, cx| v.ask_capture(Some(ids.clone()), false, w, cx)))));
        let list = if self.rows.is_empty() { text(tr!("No screens match.", "Không có màn nào khớp."), MUTED).p(px(16.)).into_any_element() } else { list(self.grid.clone(), cx.processor(|v: &mut Self, k: usize, _, cx| v.grid_row(k, cx))).flex_1().min_h_0().into_any_element() };
        col().flex_1().min_h_0().child(head).child(list).into_any_element()
    }
    pub fn set_view(&mut self, flow: bool, cx: &mut Context<Self>) { self.flow_view = flow; self.store.set("view", if flow { "flow" } else { "grid" }); cx.notify(); }
    pub fn fit_flow(&mut self, cx: &mut Context<Self>) { if let Some(d) = &self.data { let size = self.flow(d).size; self.flow_at.fit(size); self.flow_at.reveal = None; cx.notify(); } }

    // ---------- lưới ----------
    pub fn card_size(&self) -> (f32, f32) { if self.data.as_ref().is_some_and(|d| d.web) { (250., 158.) } else { (150., 250.) } }
    fn grid_row(&mut self, k: usize, cx: &mut Context<Self>) -> AnyElement {
        let Some(d) = self.data.clone() else { return div().into_any_element() };
        let (w, h) = self.card_size();
        let ids = match self.rows.get(k) {
            None => return div().into_any_element(),
            Some(Row::Group(g, n)) => return row().gap(px(8.)).px(px(14.)).pt(px(12.)).pb(px(8.)).child(text(g.clone(), STRONG).font_weight(FontWeight::SEMIBOLD)).child(text(n.to_string(), MUTED)).into_any_element(),
            Some(Row::Cards(l)) => l.clone(),
        };
        div().flex().gap(px(12.)).px(px(14.)).pb(px(14.)).children(ids.into_iter().map(|i| {
            let s = &d.screens[i];
            let id = s.str("id").unwrap_or("").to_string();
            let on = self.selected.as_deref() == Some(&id);
            let mut tags = state_tags(s);
            tags.truncate(2);
            if let Some(c) = self.capturing(&id) { tags = vec![chip(c, ACCENT)]; }
            if s.str("parent").is_some() && tags.len() < 2 { tags.push(chip(tr!("state", "trạng thái"), STATE)); }
            div().id(("card", i)).role(Role::Button).aria_label(s.str("name").unwrap_or("").to_string()).flex_none().w(px(w + 2.)).rounded(px(6.)).overflow_hidden().border_1().border_color(if on { ACCENT } else { BORDER }).bg(SURFACE).cursor_pointer().hover(|s| s.border_color(ACCENT))
                .child(self.thumb(at(s, "/shot/url"), w, h, cx).relative().when_some(d.open.get(&id), |b, n| b.child(badge(*n).absolute().right(px(5.)).top(px(5.)))))
                .child(col().p(px(8.)).gap(px(3.)).child(line(s.str("name").unwrap_or("").to_string(), STRONG)).child(line(id.clone(), MUTED).text_size(px(11.))).child(div().flex().gap(px(4.)).h(px(17.)).overflow_hidden().children(tags)))
                .on_click(cx.listener(move |v, _, w, cx| v.select(&id, w, cx)))
        }).collect::<Vec<_>>()).into_any_element()
    }

    // ---------- sơ đồ ----------
    pub fn flow_reveal(&mut self, d: &Data, id: &str) { if d.by_id.contains_key(id) { self.flow_at.reveal = Some((id.into(), 2, false)); } }
    pub fn flow_center(&mut self, d: &Data, id: &str) { if d.by_id.contains_key(id) { self.flow_at.reveal = Some((id.into(), 2, true)); } }
    fn flow_page(&mut self, d: &Arc<Data>, cx: &mut Context<Self>) -> AnyElement {
        let f = &*self.flow(d);
        if !self.flow_at.fitted { self.flow_at.fit(f.size); }
        let (w, h) = self.flow_at.size();
        if let Some((id, n, center)) = self.flow_at.reveal.take() {
            if let Some((x, y)) = d.by_id.get(&id).and_then(|i| f.place(*i)) {
                let v = &mut self.flow_at;
                if v.zoom < 0.3 { v.zoom = 0.5; }
                let (l, t, r, b) = (v.x + x * v.zoom, v.y + y * v.zoom, v.x + (x + f.card.0) * v.zoom, v.y + (y + f.card.1) * v.zoom);
                if center || l < 10. || t < 10. || r > w - 10. || b > h - 10. { (v.x, v.y) = (w / 2. - (x + f.card.0 / 2.) * v.zoom, h / 2. - (y + f.card.1 / 2.) * v.zoom); }
            }
            if n > 1 { self.flow_at.reveal = Some((id, n - 1, center)); }
        }
        let (ox, oy, z) = (self.flow_at.x, self.flow_at.y, self.flow_at.zoom);
        let (cw, ch) = (f.card.0 * z, f.card.1 * z);
        let seen = |x: f32, y: f32, ww: f32, hh: f32| x < w && y < h && x + ww > 0. && y + hh > 0.;
        let found: Option<HashSet<usize>> = (self.only_tasks || !self.query(cx).trim().is_empty()).then(|| d.find(&self.query(cx)).into_iter().filter(|i| !self.only_tasks || d.test(&d.screens[*i], Filter::Tasks)).collect());
        let sel = self.anchor.as_ref().and_then(|s| d.by_id.get(s)).copied();
        let seen_now = self.selected.as_ref().and_then(|s| d.by_id.get(s)).copied();
        let sel_node = sel.and_then(|i| f.of.get(&i)).copied();
        let trail: Vec<usize> = self.trail.iter().filter_map(|s| f.of.get(d.by_id.get(s)?)).copied().collect();
        let on_trail = |a: usize, b: usize| trail.windows(2).any(|w| w[0] == a && w[1] == b);
        // Bật "Làm mờ" và đang chọn một màn: giữ rõ màn đó, chuỗi màn dẫn tới nó và các màn nối trực tiếp; phần còn lại làm mờ.
        let lit: Option<HashSet<usize>> = sel_node.filter(|_| self.fade).map(|s| f.edges.iter().filter_map(|e| if e.from == s { Some(e.to) } else if e.to == s { Some(e.from) } else { None }).chain(trail.iter().copied()).chain([s]).collect());
        let faded = |k: usize| lit.as_ref().is_some_and(|l| !l.contains(&k));

        let (mut curves, mut labels) = (vec![], vec![]);
        for e in &f.edges {
            let (a, b) = (&f.nodes[e.from], &f.nodes[e.to]);
            let mine = sel_node.is_some_and(|s| s == e.from || s == e.to) || on_trail(e.from, e.to);
            let fade = lit.is_some() && !mine;
            if e.back && !mine && !self.show_back { continue; }
            let (p, q) = if e.back { ((a.x + a.w * 0.32, a.y + f.card.1), (b.x + b.w * 0.68, b.y + f.card.1)) } else { ((a.x + a.w, a.y + f.card.1 * e.slot), (b.x, b.y + f.card.1 * 0.42)) };
            let (p, q) = ((ox + p.0 * z, oy + p.1 * z), (ox + q.0 * z, oy + q.1 * z));
            if !seen(p.0.min(q.0), p.1.min(q.1), (p.0 - q.0).abs() + 1., (p.1 - q.1).abs() + 120. * z) { continue; }
            curves.push((mine, Curve { from: point(px(p.0), px(p.1)), to: point(px(q.0), px(q.1)), back: e.back, color: if mine { ACCENT.a(0xff) } else { MUTED.a(if fade { 0x16 } else { 0x70 }) }, width: if mine { 2. } else { 1.2 } }));
            // Nhãn nút nằm trên mũi tên, ngay chỗ rời khỏi thẻ. Các mũi tên sát nhau quá thì bỏ nhãn.
            if z > 0.4 && !fade && (mine || e.room * ch > 15.) && seen(p.0, p.1 - 10., 180. * z, 20.) {
                let (lx, ly) = if e.back { (p.0 + 4., p.1 + 6.) } else { (p.0 + 7., p.1 - 9.) };
                labels.push(div().absolute().left(px(lx)).top(px(ly)).max_w(px(165. * z.max(0.6))).child(line(e.label.clone(), if mine { ACCENT } else { MUTED }).text_size(px((12. * z).clamp(9., 13.))).px(px(3.)).rounded(px(3.)).bg(BG)));
            }
        }
        curves.sort_by_key(|c| c.0); // nét của màn đang chọn vẽ sau cùng để nằm trên

        let mut cards: Vec<AnyElement> = vec![];
        for (node, n) in f.nodes.iter().enumerate() {
            let (nx, ny) = (ox + n.x * z, oy + n.y * z);
            if !seen(nx - 8., ny - 24., n.w * z + 16., ch + 32.) { continue; }
            if n.members.len() > 1 {
                cards.push(div().absolute().left(px(nx - 6. * z)).top(px(ny - 6. * z)).w(px(n.w * z + 12. * z)).h(px(ch + 12. * z)).rounded(px(8.)).border_1().border_color(STATE.a(0x80)).bg(STATE.a(0x10)).when(faded(node), |b| b.opacity(0.22)).into_any_element());
                if z > 0.35 { cards.push(div().absolute().left(px(nx)).top(px(ny - 6. * z - 17.)).max_w(px(n.w * z)).child(line(trf!("{} · {} state‹s›", "{} · {} trạng thái", d.screens[n.members[0]].str("name").unwrap_or(""), n.members.len()), STATE).text_size(px(11.))).when(faded(node), |b| b.opacity(0.22)).into_any_element()); }
            }
            for (k, i) in n.members.iter().enumerate() {
                let x = nx + k as f32 * (f.card.0 + GAP) * z;
                if !seen(x, ny, cw, ch) { continue; }
                let dim = faded(node) || found.as_ref().is_some_and(|l| !l.contains(i));
                cards.push(self.flow_card(d, *i, (x, ny, cw, ch, z), (seen_now == Some(*i), sel == Some(*i)), dim, cx));
            }
        }

        let (cell, me) = (self.flow_at.bounds.clone(), cx.entity().downgrade());
        div().id("flow").flex_1().min_h_0().relative().overflow_hidden().bg(BG).cursor(if matches!(self.drag, Some(Drag::Pan(..))) { CursorStyle::ClosedHand } else { CursorStyle::Arrow })
            .child(canvas(move |b, _, cx| if cell.get() != b { cell.set(b); cx.defer(move |cx| { me.update(cx, |_, cx| cx.notify()).ok(); }); }, move |b, _, window, _| for (_, c) in curves { c.paint(b.origin, window); }).absolute().size_full())
            .children(labels).children(cards)
            .child(row().absolute().right(px(10.)).bottom(px(10.)).gap(px(2.)).p(px(3.)).rounded(px(5.)).bg(SURFACE).border_1().border_color(BORDER)
                .child(icon_btn("zoom-out", "minus", tr!("Zoom out", "Thu nhỏ")).on_click(cx.listener(|v, _, _, cx| v.zoom_mid(1. / 1.25, cx)))).child(small(format!("{:.0}%", z * 100.), MUTED).w(px(38.)).text_center()).child(icon_btn("zoom-in", "plus", tr!("Zoom in", "Phóng to")).on_click(cx.listener(|v, _, _, cx| v.zoom_mid(1.25, cx)))).child(icon_btn("fit", "maximize", tr!("Fit to window (F)", "Thu vừa khung (F)")).on_click(cx.listener(|v, _, _, cx| v.fit_flow(cx)))).occlude())
            .child(self.legend(d)).children(self.minimap(d, f, (w, h), cx))
            // Bấm vào chỗ trống thì bỏ chọn màn.
            .on_click(cx.listener(|v, _, _, cx| if !std::mem::take(&mut v.hit) && !matches!(v.drag, Some(Drag::Pan(_, true))) && v.selected.is_some() { v.unselect(cx); }))
            .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, w, cx| { v.drag = Some(Drag::Pan(e.position, false)); w.focus(&v.focus, cx); }))
            .on_mouse_down(MouseButton::Middle, cx.listener(|v, e: &MouseDownEvent, _, _| v.drag = Some(Drag::Pan(e.position, false))))
            .on_scroll(cx.listener(|v, e: &ScrollEvent, _, cx| {
                let o = v.flow_at.bounds.get().origin;
                let p = (f32::from(e.position.x - o.x), f32::from(e.position.y - o.y));
                match e.delta {
                    ScrollDelta::Lines(l) => v.flow_at.zoom_at(p, 1.15_f32.powf(l.y.clamp(-4., 4.))),
                    ScrollDelta::Pixels(l) if e.modifiers.control || e.modifiers.platform => v.flow_at.zoom_at(p, (f32::from(l.y) * 0.005).exp()),
                    ScrollDelta::Pixels(l) => v.flow_at.pan(l.x.into(), l.y.into()),
                }
                cx.notify();
            })).into_any_element()
    }
    fn legend(&self, d: &Data) -> Div {
        let sign = |mark: Div, label: &'static str| row().gap(px(5.)).child(mark).child(label);
        let line = |c: Color| div().w(px(16.)).h(px(2.)).bg(c);
        row().absolute().left(px(10.)).bottom(px(10.)).gap(px(12.)).px(px(9.)).py(px(4.)).rounded(px(5.)).bg(SURFACE).border_1().border_color(BORDER).text_size(px(11.)).text_color(MUTED).child(sign(line(MUTED), tr!("opens", "chuyển màn")))
            .when(self.show_back, |b| b.child(sign(div().w(px(16.)).border_t_1().border_dashed().border_color(MUTED), tr!("goes back", "quay về")))).when(!d.open.is_empty(), |b| b.child(sign(div().size(px(8.)).rounded_full().bg(RED), tr!("open task", "task mở"))))
            .when(d.screens.iter().any(|s| s.str("parent").is_some()), |b| b.child(sign(div().size(px(9.)).rounded(px(2.)).border_1().border_color(STATE), tr!("screen state", "trạng thái của màn"))))
    }
    /// Bản đồ thu nhỏ ở góc: thấy cả sơ đồ và khung đang nhìn, bấm hoặc kéo để đi tới chỗ khác.
    fn minimap(&mut self, d: &Data, f: &Flow, (w, h): (f32, f32), cx: &mut Context<Self>) -> Option<AnyElement> {
        if w < 520. || h < 260. || f.nodes.len() < 2 { return None; }
        let (mw, mh) = (190_f32, 120_f32);
        let k = ((mw - 12.) / f.size.0.max(1.)).min((mh - 12.) / f.size.1.max(1.));
        let (ox, oy) = ((mw - f.size.0 * k) / 2., (mh - f.size.1 * k) / 2.);
        let sel = self.anchor.as_ref().and_then(|s| f.of.get(d.by_id.get(s)?)).copied();
        let now = self.selected.as_ref().and_then(|s| f.of.get(d.by_id.get(s)?)).copied();
        let boxes: Vec<(f32, f32, f32, f32, Rgba)> = f.nodes.iter().enumerate().map(|(i, n)| {
            let task = n.members.iter().any(|m| d.open.contains_key(d.screens[*m].str("id").unwrap_or("")));
            let color = if sel == Some(i) { ACCENT.a(0xff) } else if now == Some(i) { PICK.a(0xff) } else if task { DANGER.a(0xd0) } else if d.screens[n.members[0]]["path"].is_null() { WARN.a(0xc0) } else { MUTED.a(0x80) };
            (ox + n.x * k, oy + n.y * k, (n.w * k).max(1.5), (f.card.1 * k).max(1.5), color)
        }).collect();
        let at = &self.flow_at;
        // Khung đang nhìn, cắt theo mép bản đồ.
        let (l, t) = ((ox - at.x / at.zoom * k).clamp(0., mw), (oy - at.y / at.zoom * k).clamp(0., mh));
        let (r, b) = ((ox + (w - at.x) / at.zoom * k).clamp(0., mw), (oy + (h - at.y) / at.zoom * k).clamp(0., mh));
        let place = self.map_at.clone();
        Some(div().id("minimap").absolute().right(px(10.)).top(px(10.)).w(px(mw)).h(px(mh)).rounded(px(5.)).overflow_hidden().bg(SURFACE).border_1().border_color(BORDER).occlude().cursor_pointer()
            .child(canvas(move |b, _, _| place.set((b, ox, oy, k)), move |b, _, window, _| for (x, y, w, h, c) in boxes { window.paint_quad(fill(Bounds::new(b.origin + point(px(x), px(y)), size(px(w), px(h))), c)); }).absolute().size_full())
            .child(div().absolute().left(px(l)).top(px(t)).w(px((r - l).max(2.))).h(px((b - t).max(2.))).border_1().border_color(ACCENT).bg(ACCENT.a(0x18)))
            .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, _, cx| { v.drag = Some(Drag::Map); v.map_to(e.position); cx.stop_propagation(); cx.notify(); })).into_any_element())
    }
    /// Đưa chỗ đang trỏ trên bản đồ thu nhỏ vào giữa sơ đồ.
    pub fn map_to(&mut self, p: Point<Pixels>) {
        let (b, ox, oy, k) = self.map_at.get();
        let (w, h) = self.flow_at.size();
        let (x, y) = ((f32::from(p.x - b.origin.x) - ox) / k, (f32::from(p.y - b.origin.y) - oy) / k);
        let v = &mut self.flow_at;
        (v.x, v.y, v.reveal) = (w / 2. - x * v.zoom, h / 2. - y * v.zoom, None);
    }
    fn zoom_mid(&mut self, by: f32, cx: &mut Context<Self>) { let (w, h) = self.flow_at.size(); self.flow_at.zoom_at((w / 2., h / 2.), by); cx.notify(); }
    fn flow_card(&mut self, d: &Arc<Data>, i: usize, (x, y, w, h, z): (f32, f32, f32, f32, f32), (on, anchor): (bool, bool), dim: bool, cx: &mut Context<Self>) -> AnyElement {
        let s = &d.screens[i];
        let id = s.str("id").unwrap_or("").to_string();
        let name = if s.str("parent").is_some() { s.str("stateName") } else { s.str("name") }.unwrap_or(&id).to_string();
        // Ảnh nhỏ hẳn khi nhìn cả sơ đồ, để hàng trăm màn không ngốn bộ nhớ.
        let size = if h < 170. { 160 } else if h < 520. { 480 } else { 1000 };
        let url = at(s, "/shot/url").map(str::to_string);
        let pic = url.as_ref().and_then(|u| self.pic(u, size, cx).or_else(|| self.pic(u, 160, cx)));
        let bad = at(s, "/lastResult/status") == Some("failed");
        let cap = self.capturing(&id);
        let words = z > 0.35;
        let pick = on && !anchor;
        let edge = if pick { PICK } else if anchor { ACCENT } else if bad { DANGER } else if truthy(s.get("stale")) { WARN } else { BORDER };
        div().id(("node", i)).role(Role::Button).aria_label(name.clone()).absolute().left(px(x)).top(px(y)).w(px(w)).h(px(h)).flex().flex_col().rounded(px((6. * z).max(2.))).overflow_hidden().bg(SURFACE).border_color(edge).map(|d| if pick { d.border_3() } else if anchor { d.border_2() } else { d.border_1() }).when(dim, |d| d.opacity(0.22))
            .cursor_pointer().hover(|s| s.border_color(ACCENT))
            .child(div().flex_1().min_h_0().bg(CHROME).flex().items_center().justify_center().map(|b| match pic { Some(p) => b.child(img(p).size_full().object_fit(ObjectFit::Contain)), None if url.is_none() && words => b.child(text(tr!("No screenshot yet", "Chưa có ảnh"), MUTED).text_size(px((12. * z).max(9.)))), None => b }))
            .when(words, |b| b.child(col().flex_none().px(px(7. * z)).py(px(5. * z)).gap(px(1.)).child(line(name, STRONG).text_size(px(13. * z)).line_height(px(17. * z)))
                .child(line(cap.map(str::to_string).or_else(|| bad.then(|| tr!("path error", "lỗi đường đi").into())).or_else(|| truthy(s.get("stale")).then(|| tr!("needs recapture", "cần chụp lại").into())).unwrap_or_else(|| id.clone()), if cap.is_some() { ACCENT } else if bad { DANGER } else if truthy(s.get("stale")) { WARN } else { MUTED }).text_size(px(11. * z)).line_height(px(14. * z)))))
            .when_some(d.open.get(&id).filter(|_| words), |b, n| b.child(badge(*n).absolute().right(px(5.)).top(px(5.))))
            .on_click(cx.listener(move |v, _, w, cx| { v.hit = true; if !matches!(v.drag, Some(Drag::Pan(_, true))) { v.select(&id, w, cx); } })).into_any_element()
    }

    // ---------- chuỗi màn ----------
    pub fn mini(&mut self, d: &Arc<Data>, key: String, id: &str, title: String, sub: String, mark: Option<Color>, peek: bool, cx: &mut Context<Self>) -> Stateful<Div> {
        let (w, h) = if d.web { (150_f32, 95_f32) } else { (72., 130.) };
        let url = d.screen(id).and_then(|s| at(s, "/shot/url")).map(str::to_string);
        let id = id.to_string();
        div().id(sid(key)).role(Role::Button).aria_label(title.clone()).flex_none().w(px(w.max(96.))).flex().flex_col().items_center().p(px(4.)).rounded(px(5.)).border_1().border_color(mark.map_or(rgba(0), |c| c.a(0xff))).when_some(mark, |b, c| b.bg(c.a(0x28))).cursor_pointer().hover(|s| s.bg(HOVER))
            .child(self.thumb(url.as_deref(), w - 10., h, cx)).child(line(title, if mark.is_some() { STRONG } else { TEXT }).max_w_full().text_size(px(12.))).child(line(sub, MUTED).max_w_full().text_size(px(11.)))
            .on_click(cx.listener(move |v, e: &ClickEvent, w, cx| if peek && e.click_count() < 2 { v.peek(&id, w, cx) } else { v.select(&id, w, cx) }))
    }
    /// Chuỗi màn dẫn tới màn đang theo và các màn đi tiếp được. Bấm để xem lướt, bấm đúp để chuyển luồng sang màn đó.
    fn strip(&mut self, d: &Arc<Data>, at: &str, cx: &mut Context<Self>) -> AnyElement {
        let (trail, now) = (self.trail.clone(), self.selected.clone().unwrap_or_default());
        let mark = |id: &str| if id == at { Some(ACCENT) } else if id == now { Some(PICK) } else { None };
        let mut chain: Vec<AnyElement> = vec![];
        for (i, id) in trail.iter().enumerate() {
            let sub = match i { 0 if d.app.str("root") == Some(id) => tr!("opens app", "mở app").into(), 0 => if d.screen(id).is_some_and(|s| s["path"].is_null()) { tr!("unreachable", "chưa có đường vào").into() } else { tr!("opens deep link", "mở deep link").into() }, _ => d.hop(&trail[i - 1], id).unwrap_or_default() };
            if i > 0 { chain.push(text("→", MUTED).into_any_element()); }
            chain.push(self.mini(d, format!("t{i}"), id, d.name(id).into(), sub, mark(id), true, cx).into_any_element());
        }
        let part = |title: String, l: Vec<AnyElement>, k: &'static str| col().flex_shrink_1().min_w(px(120.)).h_full().px(px(12.)).border_r_1().border_color(LINE).child(line(title, MUTED).text_size(px(11.)).line_height(px(26.))).child(div().id(k).flex().items_center().gap(px(6.)).overflow_x_scroll().children(l));
        let near = |v: &mut Self, l: Vec<(String, String)>, k: &str, cx: &mut Context<Self>| -> Vec<AnyElement> { l.into_iter().filter(|x| !trail.contains(&x.0)).take(40).map(|(id, sub)| v.mini(d, format!("{k}{id}"), &id, d.name(&id).into(), sub, mark(&id), true, cx).into_any_element()).collect() };
        let next = near(self, d.next(at), "n", cx);
        let from = near(self, d.incoming(at), "f", cx);
        div().flex_none().h(px(if d.web { 178. } else { 212. })).w_full().flex().bg(CHROME).border_t_1().border_color(LINE)
            .child(part(tr!("Path (← → keys, double-click to follow that screen instead)", "Chuỗi màn (phím ← →, bấm đúp để theo luồng của màn đó)").into(), chain, "chain"))
            .when(!next.is_empty(), |v| v.child(part(trf!("Next ({})", "Đi tiếp ({})", next.len()), next, "next")))
            .when(!from.is_empty(), |v| v.child(part(trf!("Also reached from ({})", "Cũng vào từ ({})", from.len()), from, "from"))).into_any_element()
    }
    /// Thanh báo server dữ liệu mẫu còn chạy sau khi mở màn trên máy.
    pub fn opened_bar(&self, d: &Data, cx: &mut Context<Self>) -> Option<AnyElement> {
        let id = self.opened.as_ref()?;
        Some(row().flex_none().gap(px(8.)).px(px(12.)).py(px(6.)).bg(ACCENT.a(0x18)).child(small(trf!("{} is open on the device with sample data.", "Màn {} đang mở trên máy với dữ liệu mẫu.", d.name(id)), TEXT)).child(grow())
            .child(btn("stop-mock", tr!("Stop sample data", "Dừng dữ liệu mẫu")).disabled(false).on_click(cx.listener(|v, _, _, cx| { if let Some(q) = v.current.as_ref().and_then(|e| v.svc.queue(e)) { v.act(cx, move || { q.close_opened(); Ok(()) }, |v, _, cx| v.refresh_jobs(cx)); } }))).into_any_element())
    }
    pub fn show_image(&mut self, items: Vec<(String, String, String)>, at: usize, cx: &mut Context<Self>) { self.modal = Some(Modal::Image { items, at }); cx.notify(); }
}

pub fn badge(n: usize) -> Div { div().px(px(6.)).rounded(px(9.)).bg(RED).text_color(ON).text_size(px(11.)).line_height(px(17.)).child(n.to_string()) }

impl Curve {
    fn paint(self, o: Point<Pixels>, window: &mut Window) {
        let (a, b) = (self.from + o, self.to + o);
        let (c1, c2) = if self.back { let y = a.y.max(b.y) + px(60.); (point(a.x, y), point(b.x, y)) } else { let d = ((b.x - a.x) / 2.).max(px(24.)); (point(a.x + d, a.y), point(b.x - d, b.y)) };
        let mut p = PathBuilder::stroke(px(self.width));
        if self.back { p = p.dash_array(&[px(6.), px(4.)]); }
        p.move_to(a);
        p.cubic_bezier_to(b, c1, c2);
        if let Ok(p) = p.build() { window.paint_path(p, self.color); }
        // Mũi tên ở đầu đến.
        let mut t = PathBuilder::fill();
        let (l, r) = if self.back { (point(b.x - px(4.), b.y + px(8.)), point(b.x + px(4.), b.y + px(8.))) } else { (point(b.x - px(8.), b.y - px(4.)), point(b.x - px(8.), b.y + px(4.))) };
        t.add_polygon(&[b, l, r], true);
        if let Ok(t) = t.build() { window.paint_path(t, self.color); }
    }
}
