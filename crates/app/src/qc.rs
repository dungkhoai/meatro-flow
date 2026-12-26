//! Trang EVD: lưới ảnh/video QC thêm vào, gom nhóm; bấm ảnh để mở chi tiết và khoanh lỗi. Lỗi là task trên bảng chung.
use crate::app::{AppView, Page};
use crate::data::{Data, open_note, qc_url, region};
use crate::panel::{Opt, Pick, Shot, frame, pick_state, status_color};
use crate::tasks::side_row;
use crate::ui::*;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::select::{Select, SelectEvent};
use gpui_kit::component::searchable_list::SearchableVec;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::ops::{self, Op};
use mflow_core::qc::media_of;
use mflow_core::util::{Json, plain};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::Arc;

fn groups() -> [(&'static str, &'static str); 5] { [("version", tr!("Build", "Bản build")), ("screen", tr!("Screen", "Màn hình")), ("state", tr!("Status", "Tình trạng")), ("day", tr!("Date added", "Ngày thêm")), ("author", tr!("Added by", "Người thêm"))] }
fn states() -> [&'static str; 4] { [tr!("Has open bugs", "Còn lỗi"), tr!("In review", "Chờ kiểm tra"), tr!("Done", "Đã xong"), tr!("No bugs yet", "Chưa có lỗi")] }

/// Ô thông tin của ảnh đang mở.
struct Fields { id: String, version: Entity<InputState>, note: Entity<InputState>, screen: Pick, second: Entity<InputState>, _subs: Vec<Subscription> }
pub struct Qc { by: &'static str, pick: Option<String>, pub open: Option<String>, build: Option<Entity<InputState>>, rename: Option<(String, Entity<InputState>)>, fields: Option<Fields>, list: ListState, order: Vec<String> }
impl Qc {
    /// Đổi ngôn ngữ: tạo lại các ô nhập để chữ gợi ý theo ngôn ngữ mới.
    pub fn relabel(&mut self) { (self.build, self.rename, self.fields) = (None, None, None); }
    pub fn new(by: Option<&str>) -> Self { Self { by: groups().iter().find(|g| Some(g.0) == by).map_or("version", |g| g.0), pick: None, open: None, build: None, rename: None, fields: None, list: ListState::new(0, ListAlignment::Top, px(600.)), order: vec![] } }
    pub fn reset(&mut self) { (self.pick, self.open, self.fields, self.rename) = (None, None, None, None); }
}
struct Group { key: String, label: String, items: Vec<usize>, last: String }
enum Line { Title(usize), Cards(Vec<usize>) }

fn state_of(d: &Data, id: &str) -> usize {
    let l: Vec<&str> = d.notes.iter().filter(|n| n.str("image") == Some(id)).filter_map(|n| n.str("status")).collect();
    if l.is_empty() { 3 } else if l.iter().any(|s| matches!(*s, "open" | "in_progress")) { 0 } else if l.contains(&"review") { 1 } else { 2 }
}

impl AppView {
    /// Nhóm có ảnh mới nhất lên đầu; ảnh trong nhóm theo thứ tự thêm.
    fn qc_groups(&self, d: &Data, cx: &App) -> Vec<Group> {
        let q = plain(self.query(cx).trim());
        let mut l: Vec<Group> = vec![];
        for (i, e) in d.qc.iter().enumerate() {
            let id = e.str("id").unwrap_or("");
            let g = |k: &str| e.str(k).unwrap_or("");
            if !q.is_empty() {
                let bugs = d.notes.iter().filter(|n| n.str("image") == Some(id)).filter_map(|n| n.str("text")).collect::<Vec<_>>().join(" ");
                if !plain(&format!("{id} {} {} {} {} {bugs}", g("name"), g("note"), g("version"), e.str("screen").map_or("", |s| d.name(s)))).contains(&q) { continue; }
            }
            let (key, label) = match self.qc.by {
                "version" => (g("version").to_string(), if g("version").is_empty() { tr!("No build set", "Chưa ghi bản build").into() } else { g("version").to_string() }),
                "screen" => (g("screen").to_string(), if g("screen").is_empty() { tr!("No screen linked", "Chưa gắn màn").into() } else { d.name(g("screen")).to_string() }),
                "state" => { let s = state_of(d, id); (s.to_string(), states()[s].into()) }
                "day" => { let t = when_text(e.str("added")); let day = t.split(' ').next_back().unwrap_or("").to_string(); (day.clone(), day) }
                _ => (g("author").to_string(), if g("author").is_empty() { tr!("Unknown", "Không rõ").into() } else { g("author").to_string() }),
            };
            let last = g("added").to_string();
            match l.iter_mut().find(|x| x.key == key) { Some(x) => { x.items.push(i); x.last = x.last.clone().max(last); } None => l.push(Group { key, label, items: vec![i], last }) }
        }
        if self.qc.by == "state" { l.sort_by(|a, b| a.key.cmp(&b.key)); } else { l.sort_by(|a, b| b.last.cmp(&a.last)); }
        l
    }
    pub fn open_image(&mut self, id: Option<String>, window: &mut Window, cx: &mut Context<Self>) {
        self.go(Page::Qc, window, cx);
        self.save_fields(cx);
        if self.qc.open != id { self.draft = None; self.panel_scroll.set_offset(point(px(0.), px(0.))); }
        (self.qc.open, self.qc.fields) = (id, None);
        cx.notify();
    }
    pub fn qc_step(&mut self, by: isize, window: &mut Window, cx: &mut Context<Self>) {
        if self.draft.is_some() { return; }
        let Some(k) = self.qc.open.as_ref().and_then(|o| self.qc.order.iter().position(|x| x == o)) else { return };
        if let Some(id) = k.checked_add_signed(by).and_then(|k| self.qc.order.get(k)).cloned() { self.open_image(Some(id), window, cx); }
    }
    pub fn pick_files(&mut self, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions { files: true, directories: false, multiple: true, prompt: Some(tr!("Add", "Thêm").into()) });
        cx.spawn(async move |this, cx| if let Ok(Ok(Some(l))) = rx.await { this.update(cx, |v, cx| v.add_files(l, cx)).ok(); }).detach();
    }
    pub fn add_files(&mut self, files: Vec<PathBuf>, cx: &mut Context<Self>) {
        let version = self.qc.build.as_ref().map(|b| b.read(cx).value().trim().to_string()).unwrap_or_default();
        let author = self.store.str("author").unwrap_or("").to_string();
        let n = files.len();
        self.say(trf!("Adding {n} file‹s›…", "Đang thêm {n} file…"), true, cx);
        // File nào hỏng thì báo, các file khác vẫn thêm.
        self.change(cx, move |e| {
            let (mut ok, mut bad) = (vec![], vec![]);
            for f in &files {
                let name = f.file_name().unwrap_or_default().to_string_lossy().into_owned();
                let r = ops::run(e, Op::AddFile { file: f.clone(), name: name.clone(), meta: json!({ "version": version, "author": author }), from: None });
                // Ảnh dán được ghi tạm ra đĩa: thêm xong thì bỏ.
                if name.starts_with("pasted-") && f.parent() == Some(std::env::temp_dir().as_path()) { let _ = std::fs::remove_file(f); }
                match r { Ok(e) => ok.push(e.str("id").unwrap_or("").to_string()), Err(e) => bad.push(format!("{name}: {e}")) }
            }
            Ok((ok, bad))
        }, |v, r, cx| match r {
            Ok((ok, bad)) => { let done = trf!("Added {} file‹s›", "Đã thêm {} file", ok.len()); if bad.is_empty() { v.say(done, true, cx); } else { v.say(format!("{done}. {}", bad.join(" · ")), false, cx); } }
            Err(e) => v.say(e.to_string(), false, cx),
        });
    }
    /// Dán ảnh vừa chụp từ clipboard.
    pub fn paste(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.current.is_none() { return; }
        let mut files = vec![];
        for e in cx.read_from_clipboard().map(|c| c.entries().to_vec()).unwrap_or_default() {
            match e {
                ClipboardEntry::ExternalPaths(p) => files.extend(p.paths().iter().filter(|f| media_of(&f.to_string_lossy()).is_some()).cloned()),
                ClipboardEntry::Image(i) => {
                    let ext = match i.format { ImageFormat::Png => "png", ImageFormat::Jpeg => "jpg", ImageFormat::Webp => "webp", ImageFormat::Gif => "gif", _ => continue };
                    let f = std::env::temp_dir().join(format!("pasted-{}.{ext}", mflow_core::util::stamp(std::time::SystemTime::now().into())));
                    if std::fs::write(&f, &i.bytes).is_ok() { files.push(f); }
                }
                _ => {}
            }
        }
        if files.is_empty() { return; }
        self.go(Page::Qc, window, cx);
        self.add_files(files, cx);
    }

    pub fn qc_page(&mut self, d: &Arc<Data>, width: f32, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let build = self.qc.build.get_or_insert_with(|| cx.new(|cx| InputState::new(window, cx).placeholder(tr!("Add to build, for example 1.4.2", "Thêm vào bản, ví dụ 1.4.2")))).clone();
        let drop = |b: Div, cx: &mut Context<Self>| b.id("qc-drop").border_2().border_color(rgba(0)).drag_over::<ExternalPaths>(|s, _, _, _| s.border_color(ACCENT)).on_drop(cx.listener(|v, p: &ExternalPaths, _, cx| v.add_files(p.paths().to_vec(), cx)));
        if d.qc.is_empty() {
            return drop(col(), cx).flex_1().items_center().justify_center().gap(px(10.)).child(title(tr!("Add images from the build under test", "Thêm ảnh từ bản build đang test"))).child(text(tr!("Drop images or videos here, or paste with Ctrl+V. Then open each image and mark the bugs. They go straight to the task board.", "Kéo thả nhiều ảnh hoặc video vào đây, hay dán bằng Ctrl+V. Sau đó bấm từng ảnh để khoanh lỗi. Lỗi vào thẳng bảng Task."), MUTED))
                .child(row().gap(px(8.)).child(Input::new(&build).small().w(px(220.))).child(main_btn("qc-add", tr!("Choose images or videos", "Chọn ảnh/video")).on_click(cx.listener(|v, _, _, cx| v.pick_files(cx))))).into_any_element();
        }
        let all = self.qc_groups(d, cx);
        let shown: Vec<Group> = all.into_iter().filter(|g| self.qc.pick.as_ref().is_none_or(|p| *p == g.key)).collect();
        self.qc.order = shown.iter().flat_map(|g| g.items.iter().filter_map(|i| d.qc[*i].str("id").map(str::to_string))).collect();
        let cols = (((width - 24.) / 184.).floor() as usize).max(1);
        let mut lines = vec![];
        for (k, g) in shown.iter().enumerate() { lines.push(Line::Title(k)); lines.extend(g.items.chunks(cols).map(|c| Line::Cards(c.to_vec()))); }
        if self.qc.list.item_count() != lines.len() { self.qc.list.reset(lines.len()); }
        let groups = row().gap(px(4.)).children(groups().map(|(k, l)| pill(k, l, self.qc.by == k).on_click(cx.listener(move |v, _, _, cx| { (v.qc.by, v.qc.pick) = (k, None); v.store.set("qcBy", k); cx.notify(); }))));
        let bar = page_bar().child(page_title("EVD")).child(small(tr!("Group by", "Gom theo"), MUTED)).child(groups).child(grow()).child(Input::new(&build).small().w(px(190.))).child(main_btn("qc-add", tr!("Add images or videos", "Thêm ảnh/video")).on_click(cx.listener(|v, _, _, cx| v.pick_files(cx))));
        let empty = lines.is_empty();
        let list = list(self.qc.list.clone(), cx.processor(move |v: &mut Self, k: usize, w, cx| match lines.get(k) { Some(Line::Title(g)) => v.qc_title(&shown[*g], w, cx), Some(Line::Cards(l)) => v.qc_cards(l, cx), None => div().into_any_element() })).flex_1().min_h_0();
        drop(col(), cx).flex_1().min_w_0().min_h_0().child(bar).when(empty, |b| b.child(text(tr!("No images match.", "Không có ảnh nào khớp."), MUTED).p(px(14.)))).child(list).into_any_element()
    }
    fn qc_title(&mut self, g: &Group, _: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        if let Some((k, i)) = &self.qc.rename && *k == g.key { return row().gap(px(6.)).p(px(12.)).child(Input::new(i).small().w(px(240.))).child(main_btn("rn-ok", tr!("Save", "Lưu")).on_click(cx.listener(|v, _, _, cx| v.rename_group(cx)))).child(btn("rn-no", tr!("Cancel", "Hủy")).on_click(cx.listener(|v, _, _, cx| { v.qc.rename = None; cx.notify(); }))).into_any_element(); }
        let key = g.key.clone();
        row().gap(px(8.)).px(px(12.)).pt(px(12.)).pb(px(7.)).child(text(g.label.clone(), STRONG).font_weight(FontWeight::SEMIBOLD)).child(small(trf!("{} image‹s› · {}", "{} ảnh · {}", g.items.len(), when_text(Some(&g.last))), MUTED))
            .when(self.qc.by == "version", |b| b.child(link(sid(format!("rn-{}", g.key)), if g.key.is_empty() { tr!("Set build", "Ghi bản build") } else { tr!("Rename", "Đổi tên") }).text_size(px(12.)).on_click(cx.listener(move |v, _, w, cx| {
                let i = cx.new(|cx| InputState::new(w, cx).placeholder(tr!("For example 1.4.2", "Ví dụ 1.4.2")).default_value(key.clone()));
                i.update(cx, |i, cx| i.focus(w, cx));
                cx.subscribe(&i, |v: &mut Self, _, e: &InputEvent, cx| if matches!(e, InputEvent::PressEnter { .. }) { v.rename_group(cx); }).detach();
                v.qc.rename = Some((key.clone(), i));
                cx.notify();
            })))).into_any_element()
    }
    fn rename_group(&mut self, cx: &mut Context<Self>) {
        let (Some((key, i)), Some(d)) = (self.qc.rename.take(), self.data.clone()) else { return };
        let to = i.read(cx).value().trim().to_string();
        let ids: Vec<String> = d.qc.iter().filter(|e| e.str("version").unwrap_or("") == key).filter_map(|e| e.str("id").map(str::to_string)).collect();
        self.change(cx, move |e| ops::run(e, Op::UpdateImages(ids, json!({ "version": to }))), |v, r, cx| if let Err(e) = r { v.say(e.to_string(), false, cx); });
    }
    fn qc_cards(&mut self, l: &[usize], cx: &mut Context<Self>) -> AnyElement {
        let Some(d) = self.data.clone() else { return div().into_any_element() };
        div().flex().gap(px(10.)).px(px(12.)).pb(px(12.)).children(l.iter().filter_map(|i| d.qc.get(*i)).map(|e| {
            let id = e.str("id").unwrap_or("").to_string();
            let on = self.qc.open.as_deref() == Some(&id);
            let (video, url) = (e.str("type") == Some("video"), qc_url(e));
            let marks: Vec<Div> = d.notes.iter().filter(|n| n.str("image") == Some(&id) && open_note(n)).filter_map(|n| region(n).map(|r| frame(&r, status_color(n.str("status")), None))).collect();
            let open = marks.len().max(d.notes.iter().filter(|n| n.str("image") == Some(&id) && open_note(n)).count());
            // Ảnh vừa khung 170×220, giữ tỉ lệ để khung lỗi nằm đúng chỗ.
            let pic = if video { None } else { self.pic(&url, 480, cx) };
            let shot = match pic {
                Some(p) => { let s = p.size(0); let r = i32::from(s.width) as f32 / i32::from(s.height).max(1) as f32; let (w, h) = if 170. / r > 220. { (220. * r, 220.) } else { (170., 170. / r) }; div().relative().w(px(w)).h(px(h)).child(img(p).size_full()).children(marks) }
                None => col().items_center().gap(px(6.)).when(video, |b| b.child(icon("circle-play").size(px(34.)).text_color(MUTED)).child(small("Video", MUTED))).when(!video && self.pic_failed(&url, 480), |b| b.child(small(tr!("Image file missing", "Thiếu file ảnh"), MUTED))),
            };
            let main = e.str("note").map(str::to_string).or_else(|| e.str("screen").filter(|_| self.qc.by != "screen").map(|s| d.name(s).to_string())).unwrap_or_else(|| e.str("name").unwrap_or(&id).to_string());
            let s = state_of(&d, &id);
            div().id(sid(format!("qc-{id}"))).role(Role::Button).aria_label(id.clone()).flex_none().w(px(174.)).rounded(px(6.)).overflow_hidden().border_1().border_color(if on { ACCENT } else { BORDER }).bg(SURFACE).cursor_pointer().hover(|s| s.border_color(ACCENT))
                .child(div().h(px(220.)).w_full().bg(CHROME).flex().items_center().justify_center().child(shot))
                .child(col().p(px(7.)).gap(px(2.)).child(line(main, STRONG)).child(small(if s < 2 { trf!("{open} bug‹s›{}", "{open} lỗi{}", if s == 1 { tr!(" in review", " chờ kiểm tra") } else { "" }) } else if video { "Video".into() } else { states()[s].into() }, [DANGER, STATE, OK, MUTED][s])))
                .on_click(cx.listener(move |v, _, w, cx| v.open_image(Some(id.clone()), w, cx)))
        }).collect::<Vec<_>>()).into_any_element()
    }
    pub fn qc_side(&self, d: &Arc<Data>, cx: &mut Context<Self>) -> AnyElement {
        let l = self.qc_groups(d, cx);
        let total: usize = l.iter().map(|g| g.items.len()).sum();
        let mut b = div().id("qc-side").flex_1().min_h_0().overflow_y_scroll().child(side_row("qc-all".into(), self.qc.pick.is_none()).child(text(tr!("All", "Tất cả"), TEXT).flex_1()).child(small(total.to_string(), MUTED)).on_click(cx.listener(|v, _, _, cx| { v.qc.pick = None; cx.notify(); })));
        for g in l {
            let on = self.qc.pick.as_ref() == Some(&g.key);
            let bad = d.notes.iter().filter(|n| open_note(n) && n.str("image").is_some_and(|i| g.items.iter().any(|k| d.qc[*k].str("id") == Some(i)))).count();
            b = b.child(side_row(sid(format!("qg-{}", g.key)), on).child(line(g.label, TEXT).flex_1().min_w_0()).when(bad > 0, |b| b.child(small(trf!("{bad} bug‹s›", "{bad} lỗi"), DANGER))).child(small(g.items.len().to_string(), MUTED)).on_click(cx.listener(move |v, _, _, cx| { v.qc.pick = (!on).then(|| g.key.clone()); cx.notify(); })));
        }
        b.into_any_element()
    }

    // ---------- chi tiết một ảnh ----------
    /// Lưu chữ đang gõ dở trong ô của ảnh: nút ‹ › × không lấy focus nên ô không tự lưu.
    pub fn save_fields(&mut self, cx: &mut Context<Self>) {
        let (Some(f), Some(d)) = (&self.qc.fields, &self.data) else { return };
        let Some(e) = d.image(&f.id) else { return };
        let mut patch = json!({});
        for (k, i) in [("version", &f.version), ("note", &f.note)] { let new = i.read(cx).value().trim().to_string(); if new != e.str(k).unwrap_or("") { patch[k] = json!(new); } }
        if patch.as_object().is_some_and(|p| !p.is_empty()) { let id = f.id.clone(); self.patch_image(id, patch, cx); }
    }
    fn patch_image(&mut self, id: String, patch: Value, cx: &mut Context<Self>) {
        self.change(cx, move |e| ops::run(e, Op::UpdateImages(vec![id], patch)), |v, r, cx| if let Err(e) = r { v.say(e.to_string(), false, cx); });
    }
    fn qc_fields(&mut self, d: &Arc<Data>, e: &Value, window: &mut Window, cx: &mut Context<Self>) {
        let id = e.str("id").unwrap_or("").to_string();
        if self.qc.fields.as_ref().is_some_and(|f| f.id == id) { return; }
        let mut subs = vec![];
        let mut field = |key: &'static str, hint: &'static str, cx: &mut Context<Self>| {
            let cur = e.str(key).unwrap_or("").to_string();
            let i = cx.new(|cx| InputState::new(window, cx).placeholder(hint).default_value(cur));
            let id = id.clone();
            subs.push(cx.subscribe(&i, move |v: &mut Self, i, ev: &InputEvent, cx| if matches!(ev, InputEvent::Blur | InputEvent::PressEnter { .. }) {
                let new = i.read(cx).value().trim().to_string();
                if v.data.as_ref().and_then(|d| d.image(&id)).is_some_and(|e| e.str(key).unwrap_or("") != new) { v.patch_image(id.clone(), json!({ key: new }), cx); }
            }));
            i
        };
        let (version, note) = (field("version", tr!("For example 1.4.2", "Ví dụ 1.4.2"), cx), field("note", tr!("Device, account, steps to reproduce…", "Máy, tài khoản, bước tái hiện…"), cx));
        let mut l = vec![Opt::new("", tr!("Not linked (the agent finds it from the image)", "Chưa gắn (agent tự tìm theo ảnh)").into())];
        l.extend(d.screens.iter().map(|s| Opt::new(s.str("id").unwrap_or(""), format!("{}{}", s.str("name").unwrap_or(""), s.str("group").map(|g| format!(" · {g}")).unwrap_or_default()))));
        let screen = pick_state(l, e.str("screen").unwrap_or(""), window, cx);
        let of = id.clone();
        subs.push(cx.subscribe(&screen, move |v: &mut Self, _, e: &SelectEvent<SearchableVec<Opt>>, cx| { let SelectEvent::Confirm(s) = e; v.patch_image(of.clone(), json!({ "screen": s.clone().filter(|s| !s.is_empty()) }), cx); }));
        let second = cx.new(|cx| InputState::new(window, cx).default_value("0"));
        self.qc.fields = Some(Fields { id, version, note, screen, second, _subs: subs });
    }
    pub fn qc_panel(&mut self, d: &Arc<Data>, id: &str, window: &mut Window, cx: &mut Context<Self>) -> Option<AnyElement> {
        let e = d.image(id)?.clone();
        self.qc_fields(d, &e, window, cx);
        let k = self.qc.order.iter().position(|x| x == id).unwrap_or(0);
        let n = self.qc.order.len();
        let video = e.str("type") == Some("video");
        let w = self.panel_width() - 30.;
        let screen = e.str("screen").and_then(|s| d.screen(s)).cloned();
        let head = row().flex_none().gap(px(6.)).px(px(12.)).py(px(9.)).border_b_1().border_color(LINE).child(icon_btn("q-prev", "chevron-left", tr!("Previous image (←)", "Ảnh trước (←)")).disabled(k == 0).on_click(cx.listener(|v, _, w, cx| v.qc_step(-1, w, cx)))).child(small(format!("{}/{n}", k + 1), MUTED)).child(icon_btn("q-next", "chevron-right", tr!("Next image (→)", "Ảnh sau (→)")).disabled(k + 1 >= n).on_click(cx.listener(|v, _, w, cx| v.qc_step(1, w, cx))))
            .child(line(e.str("name").unwrap_or(id).to_string(), STRONG).flex_1().min_w_0()).child(icon_btn("q-close", "x", tr!("Close (Esc)", "Đóng (Esc)")).on_click(cx.listener(|v, _, w, cx| v.open_image(None, w, cx))));
        let mut b = col().pt(px(10.));
        if video {
            let (url, grab) = (qc_url(&e), id.to_string());
            let second = self.qc.fields.as_ref().unwrap().second.clone();
            b = b.child(col().gap(px(8.)).p(px(12.)).rounded(px(6.)).bg(CHROME).child(row().gap(px(8.)).child(icon("circle-play").size(px(22.)).text_color(MUTED)).child(btn("v-open", tr!("Open in video player", "Mở bằng trình phát video")).on_click(cx.listener(move |v, _, _, cx| v.open_file(url.clone(), cx)))))
                .child(small(tr!("Find the second where the bug shows in the player, then enter it here to extract that frame and mark it.", "Tìm giây bị lỗi trong trình phát, điền vào đây để lấy khung hình ra rồi khoanh."), MUTED)).child(row().gap(px(6.)).child(small(tr!("At second", "Giây thứ"), MUTED)).child(Input::new(&second).small().w(px(80.))).child(main_btn("v-grab", tr!("Extract frame", "Lấy khung hình")).on_click(cx.listener(move |v, _, _, cx| v.grab_frame(grab.clone(), cx))))));
        } else {
            let notes: Vec<&Value> = d.notes.iter().filter(|n| n.str("image") == Some(id)).collect();
            b = b.child(self.shot(&Shot { url: &qc_url(&e), lock: false }, &notes, w, 620., cx));
            if let Some(v) = at(&e, "/from/image") { let v = v.to_string(); b = b.child(row().gap(px(5.)).pt(px(5.)).child(small(trf!("From second {} of", "Lấy từ giây {} của", e["from"]["t"]), MUTED)).child(link("q-src", format!("video {v}")).text_size(px(12.)).on_click(cx.listener(move |t, _, w, cx| t.open_image(Some(v.clone()), w, cx))))); }
            b = b.child(heading(trf!("BUGS ON THIS IMAGE ({})", "LỖI TRÊN ẢNH ({})", notes.len())));
            if notes.is_empty() && self.draft.is_none() { b = b.child(small(tr!("No bugs marked yet.", "Chưa khoanh lỗi nào."), MUTED)); }
            for n in notes { b = b.child(self.note_card(d, n, true, cx)); }
        }
        let f = self.qc.fields.as_ref().unwrap();
        let field = |l: &'static str, x: AnyElement| row().gap(px(8.)).py(px(3.)).child(small(l, MUTED).w(px(74.)).flex_none()).child(div().flex_1().min_w_0().child(x));
        b = b.child(heading(tr!("DETAILS", "THÔNG TIN"))).child(field(tr!("Build", "Bản build"), Input::new(&f.version).small().into_any_element())).child(field(tr!("Screen", "Màn hình"), Select::new(&f.screen).small().search_placeholder(tr!("Find a screen by name, group or id", "Tìm màn theo tên, nhóm hoặc id")).into_any_element())).child(field(tr!("Notes", "Ghi chú"), Input::new(&f.note).small().into_any_element()));
        if let Some(s) = &screen { let to = s.str("id").unwrap_or("").to_string(); b = b.child(div().pt(px(5.)).child(self.link_to("q-screen".into(), trf!("Show {} on the map", "Xem màn {} trên sơ đồ", s.str("name").unwrap_or("")), to, cx))); }
        let del = id.to_string();
        b = b.child(row().pt(px(16.)).child(small(trf!("{} added {}", "{} thêm {}", e.str("author").unwrap_or(""), when_text(e.str("added"))), MUTED).flex_1()).child(danger_btn("q-del", if video { tr!("Delete video", "Xóa video") } else { tr!("Delete image", "Xóa ảnh") }).on_click(cx.listener(move |v, _, _, cx| {
            let id = del.clone();
            v.confirm(trf!("Delete {id}? This cannot be undone.", "Xóa {id}? Không hoàn tác được."), tr!("Delete", "Xóa"), cx, move |v, cx| v.change(cx, move |e| ops::run(e, Op::DeleteImages(vec![id])), |v, r, cx| match r { Ok(_) => { v.qc.reset(); } Err(e) => v.say(e.to_string(), false, cx) }));
        }))));
        Some(col().size_full().child(head).child(div().id("panel").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.panel_scroll).px(px(14.)).pb(px(24.)).child(b)).into_any_element())
    }
    /// Mở file bằng chương trình của hệ điều hành; của máy host thì tải về trước.
    fn open_file(&mut self, url: String, cx: &mut Context<Self>) {
        let Some(e) = self.current.clone() else { return };
        if self.client() { self.say(tr!("Loading the video from the host…", "Đang tải video từ máy host…"), true, cx); }
        self.act(cx, move || ops::fetch(&e, &url), |v, r, cx| match r { Ok(f) => cx.open_with_system(&f), Err(e) => v.say(e.to_string(), false, cx) });
    }
    /// Lấy một khung hình của video thành ảnh EVD để khoanh lỗi (cần ffmpeg).
    fn grab_frame(&mut self, id: String, cx: &mut Context<Self>) {
        let t = self.qc.fields.as_ref().map(|f| f.second.read(cx).value().trim().replace(',', ".")).unwrap_or_default();
        let Ok(t) = t.parse::<f64>() else { self.say(tr!("Seconds must be a number, for example 12.5", "Giây phải là số, ví dụ 12.5"), false, cx); return };
        let Some(url) = self.data.as_ref().and_then(|d| d.image(&id)).map(qc_url) else { return };
        self.change(cx, move |e| ops::grab_frame(e, &id, &url, t), |v, r, cx| match r { Ok(e) => { let id = e.str("id").unwrap_or("").to_string(); v.say(trf!("Extracted frame {id}", "Đã lấy khung hình {id}"), true, cx); (v.qc.open, v.qc.fields) = (Some(id), None); } Err(e) => v.say(e.to_string(), false, cx) });
    }
}
