//! Trang đầu (mọi project, việc đang chờ) và trang Hướng dẫn.
use crate::app::{AppView, Page};
use crate::data::run_name;
use crate::ui::*;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::init::{detect, drop_old, move_out, open_folder};
use mflow_core::registry::{Entry, projects_dir, remove_project, tilde};
use mflow_core::storage::fmt_bytes;
use mflow_core::util::{Json, plain, truthy};
use serde_json::Value;
use std::path::PathBuf;

pub struct Help { search: Entity<InputState>, tab: usize, data: Value }
impl Help {
    pub fn new(window: &mut Window, cx: &mut Context<AppView>) -> Self {
        let search = cx.new(|cx| InputState::new(window, cx).placeholder(tr!("Find a command, shortcut or task", "Tìm lệnh, phím tắt, việc cần làm")));
        cx.subscribe(&search, |_, _, e: &InputEvent, cx| if matches!(e, InputEvent::Change) { cx.notify(); }).detach();
        Self { search, tab: 0, data: mflow_core::http::help(true, mflow_core::lang::vi()) }
    }
}
type Rows = Vec<(&'static str, Vec<(&'static str, &'static str)>)>;
fn keys() -> Rows { vec![
    (tr!("Everywhere", "Mọi nơi"), vec![("Ctrl+P", tr!("Find screens, tasks, EVD images and projects", "Tìm màn, task, ảnh EVD, project")), ("Ctrl+Shift+P, F1", tr!("Run an app command", "Chạy lệnh của app")), ("Ctrl+B", tr!("Toggle sidebar", "Ẩn/hiện thanh bên")), ("Ctrl+J", tr!("Toggle the bottom panel (Problems, Capture log)", "Ẩn/hiện panel dưới (Vấn đề, Log chụp)")), ("F5", tr!("Reload data", "Đọc lại dữ liệu")), ("Esc", tr!("Close the dialog or deselect the screen", "Đóng hộp thoại hoặc bỏ chọn màn"))]),
    (tr!("Map", "Sơ đồ"), vec![("← →", tr!("Step back/forward along the path", "Lùi/tiến theo chuỗi màn")), (tr!("Click in the path strip", "Bấm trong chuỗi màn"), tr!("Show that screen's details and move the map to it, keeping the current path", "Xem chi tiết và đưa sơ đồ tới màn đó, luồng giữ nguyên")), (tr!("Double-click in the path strip", "Bấm đúp trong chuỗi màn"), tr!("Follow the path of that screen instead", "Chuyển sang theo luồng của màn đó")), (tr!("Mouse wheel", "Lăn chuột"), tr!("Zoom in and out around the pointer", "Phóng to, thu nhỏ quanh con trỏ")), (tr!("Drag the background", "Kéo nền"), tr!("Move the map", "Di chuyển sơ đồ")), ("F", tr!("Fit the map to the window", "Thu sơ đồ vừa khung"))]),
    ("EVD", vec![("Ctrl+V", tr!("Paste a screenshot you just took", "Dán ảnh vừa chụp")), ("← →", tr!("Previous/next image", "Ảnh trước/sau"))]),
    (tr!("Tasks", "Task"), vec![("Ctrl+N", tr!("Add task", "Thêm task")), ("Ctrl+Enter", tr!("Save the task being written", "Lưu task đang viết")), ("Esc", tr!("Cancel", "Hủy")), ("← →", tr!("Previous/next task, also in the details panel and during review", "Task trước/sau, cả ở khung chi tiết và khi kiểm tra lần lượt"))]),
    (tr!("Message the agent", "Nhắn agent"), vec![("Enter", tr!("Send", "Gửi")), ("Shift+Enter", tr!("New line", "Xuống dòng"))]),
] }
fn todo() -> Rows { vec![
    (tr!("Projects", "Project"), vec![(tr!("Create project", "Tạo project"), tr!("Projects page: drop the source folder there, or press Choose source folder. The data stays outside the source.", "Trang Project: kéo thư mục source code vào, hoặc bấm Chọn thư mục source code. Dữ liệu nằm ngoài source.")), (tr!("Several worktrees of one repo", "Nhiều worktree của một repo"), tr!("They share one set of data, no need to add each one. Builds come from the worktree the agent is working in.", "Dùng chung một bộ dữ liệu, không cần thêm từng cái. Agent làm ở worktree nào thì build từ worktree đó.")), (tr!("Move an old project out of the source", "Chuyển project cũ ra ngoài source"), tr!("Projects page, press Move out of source. The old copy stays until you press Delete old copy in source.", "Trang Project, bấm Chuyển ra ngoài source. Bản cũ giữ nguyên tới khi bạn bấm Xóa bản cũ trong source."))]),
    (tr!("Screens", "Màn hình"), vec![(tr!("Find the way to a screen", "Tìm đường tới một màn"), tr!("Click the screen on the Map. The strip below shows the screens leading to it and where it goes next.", "Bấm màn trên Sơ đồ. Dải bên dưới hiện chuỗi màn dẫn tới nó và các màn đi tiếp.")), (tr!("Report a bug on a screen", "Ghi lỗi lên màn"), tr!("Select the screen, drag on the image in the right panel to mark the area, then describe it.", "Chọn màn, kéo trên ảnh ở khung bên phải để khoanh vùng rồi viết nội dung.")), (tr!("Compare old and new screenshots", "So ảnh cũ và mới"), tr!("Select the screen, then click an older version in the right panel.", "Chọn màn, bấm một bản ảnh cũ ở khung bên phải.")), (tr!("Recapture", "Chụp lại"), tr!("The Recapture button at the top right. Android/iOS: the app's data on the selected device is erased.", "Nút Chụp lại ở góc phải. Android/iOS: dữ liệu app trên máy được chọn sẽ bị xóa.")), (tr!("Open screen on device", "Mở màn trên máy"), tr!("Select the screen and press Open on device: the app goes straight to that screen with sample data, without capturing.", "Chọn màn, bấm Mở trên máy: app chạy tới đúng màn đó với dữ liệu mẫu, không chụp ảnh."))]),
    ("EVD", vec![(tr!("Add images and videos", "Thêm ảnh, video"), tr!("Drop, paste, or press Add images or videos. Fill in the build so images are grouped by it.", "Kéo thả, dán hoặc bấm Thêm ảnh/video. Điền bản build để ảnh gom theo bản.")), (tr!("Report a bug", "Ghi lỗi"), tr!("Open the image and drag on it to mark the area. For a video, extract the frame where the bug shows.", "Bấm ảnh, kéo trên ảnh để khoanh. Video thì lấy khung hình ở giây bị lỗi.")), (tr!("See reported bugs", "Xem lỗi đã ghi"), tr!("Bugs on EVD images are listed on the Tasks page and can be filtered by build.", "Lỗi trên ảnh EVD nằm chung ở trang Task, lọc được theo bản build."))]),
    (tr!("Tasks", "Task"), vec![(tr!("Review a fixed task", "Kiểm tra task đã sửa"), tr!("Tasks page, press Review all: look at the before and after images, then choose Pass or Fail.", "Trang Task, bấm Kiểm tra lần lượt: xem ảnh trước và sau, chọn Đạt hoặc Chưa đạt.")), (tr!("Change status", "Đổi trạng thái"), tr!("Board: drag the card to another column. List: click the status cell. In the details panel, click the status on the card.", "Dạng Bảng: kéo thẻ sang cột khác. Dạng Danh sách: bấm ô trạng thái. Ở khung chi tiết cũng bấm được trạng thái trên thẻ.")), (tr!("Send to agent", "Giao cho agent"), tr!("Connect the agent once, tell it \"Take work from the Meatro Flow app\", then press Send to agent on a task.", "Nối agent một lần, nhắn agent \"Nhận việc từ app Meatro Flow\", rồi bấm Giao cho agent ở task."))]),
    (tr!("Two computers: host and client", "Hai máy: host và client"), vec![(tr!("Work together from another computer", "Cho máy khác làm việc cùng"), tr!("Projects page, press Let others connect: choose a connection, start hosting, select projects, then Create link for each person.", "Trang Project, bấm Cho máy khác kết nối: chọn đường kết nối, bật host, chọn project, rồi Tạo link cho từng người.")), (tr!("Connect to a host", "Nối tới máy host"), tr!("Projects page, press Connect to a host and paste the link. You can connect to several hosts; each one gets its own section.", "Trang Project, bấm Nối tới máy host rồi dán link. Nối được nhiều máy; project của mỗi máy hiện thành một mục riêng.")), (tr!("What client mode can do", "Chế độ client làm được gì"), tr!("Everything on the shared projects except recapturing and opening screens on a device, where the buttons are disabled. The data stays on the host.", "Mọi việc trên project được chia sẻ, trừ chụp lại và mở màn trên thiết bị: các nút đó bị tắt. Dữ liệu vẫn nằm ở máy host.")), (tr!("Disconnect someone", "Ngắt một người"), tr!("In the Let others connect dialog, press Revoke: they are disconnected at once and the old link stops working.", "Trong hộp thoại Cho máy khác kết nối, bấm Thu hồi: ngắt ngay và link cũ hết dùng được."))]),
    (tr!("Runs", "Lượt chụp"), vec![(tr!("Why a screen failed", "Vì sao màn lỗi"), tr!("Open the run. Failed screens are at the top with the step that failed. Click the image to enlarge it.", "Mở lượt chụp, màn lỗi nằm trên cùng kèm bước lỗi. Bấm ảnh để xem lớn.")), (tr!("Use less space", "Giảm dung lượng"), tr!("Ctrl+Shift+P, Free up space: see what will be deleted first.", "Ctrl+Shift+P, Dọn dung lượng: xem trước rồi mới xóa."))]),
] }
fn say() -> [(&'static str, &'static str); 4] { [(tr!("Take work from the Meatro Flow app", "Nhận việc từ app Meatro Flow"), tr!("the agent waits for and does the work you send from the app", "agent chờ và làm việc bạn giao trong app")), (tr!("Fix task N-1", "Sửa task N-1"), tr!("the agent reads the task, fixes the code and reports back for your review", "agent đọc task, sửa code, báo lại để bạn kiểm tra")), (tr!("Integrate Meatro Flow into this app", "Tích hợp Meatro Flow vào app này"), tr!("for an app that has no project yet", "cho app chưa có .mflow/")), (tr!("Recapture the screens that need it", "Chụp lại các màn cần chụp"), tr!("the agent asks in the app before touching a device", "agent xin phép trên app trước khi chạm vào máy"))] }

impl AppView {
    pub fn help_page(&self, cx: &mut Context<Self>) -> AnyElement {
        let q = plain(&self.help.search.read(cx).value());
        let words: Vec<&str> = q.split_whitespace().collect();
        let hit = |parts: &str| { let t = plain(parts); words.iter().all(|w| t.contains(w)) };
        let find = !words.is_empty();
        let show = |k: usize| find || self.help.tab == k;
        let screen = self.selected.clone().or_else(|| self.data.as_ref()?.screens.first()?.str("id").map(str::to_string)).unwrap_or_else(|| tr!("<screen>", "<màn>").into());
        let d = &self.help.data;
        let mut b = col().gap(px(4.)).max_w(px(860.)).pb(px(30.));
        let sec = |s: &str| heading(s.to_uppercase());
        let pair = |k: String, v: String| div().flex().gap(px(12.)).py(px(2.)).child(mono(k, STRONG).w(px(190.)).flex_none()).child(text(v, TEXT).flex_1().min_w_0());
        if show(0) {
            if !find {
                let file = at(d, "/cli/file").unwrap_or("mflow");
                b = b.child(text(tr!("Run these in a terminal, in the app folder. If the mflow command is not found, run this line first:", "Chạy trong terminal, ở thư mục app. Nếu máy báo không có lệnh mflow, chạy dòng này trước:"), MUTED)).child(self.cmd(if cfg!(windows) { format!("function mflow {{ & \"{file}\" @args }}") } else { format!("alias mflow='{file}'") }, cx));
                for x in d.arr("common") { b = b.child(pair(x[0].as_str().unwrap_or("").into(), x[1].as_str().unwrap_or("").into())); }
            }
            for g in d.arr("commands") {
                let name = g.str("title").unwrap_or("");
                let l: Vec<&Value> = g.arr("items").iter().filter(|c| hit(&format!("{name} mflow {c}"))).collect();
                if l.is_empty() { continue; }
                b = b.child(sec(name));
                for c in l {
                    b = b.child(col().py(px(6.)).child(mono(format!("mflow {}", c.str("usage").unwrap_or("")), STRONG)).child(text(c.str("about").unwrap_or("").to_string(), TEXT)).children(c.str("warn").map(|w| text(w.to_string(), WARN)))
                        .children(c.arr("opts").iter().map(|o| pair(o[0].as_str().unwrap_or("").into(), o[1].as_str().unwrap_or("").into()))).children(c.arr("ex").iter().map(|e| col().child(self.cmd(e[0].as_str().unwrap_or("").replace("{screen}", &screen), cx)).children(e[1].as_str().map(|n| small(n.to_string(), MUTED))))));
                }
            }
        }
        if show(1) {
            if !find { b = b.child(sec(tr!("Connect an agent to the app", "Nối agent vào app"))).child(self.connect_help(cx)); }
            let say: Vec<_> = say().into_iter().filter(|x| hit(&format!("{} {}", x.0, x.1))).collect();
            if !say.is_empty() { b = b.child(sec(tr!("What to say to the agent", "Câu nhắn cho agent"))).children(say.into_iter().map(|(s, v)| col().child(self.cmd(s, cx)).child(small(v, MUTED)))); }
            let l: Vec<&Value> = d.arr("prompts").iter().filter(|p| hit(&p.to_string())).collect();
            if !l.is_empty() { b = b.child(sec(tr!("Slash commands in Claude Code", "Lệnh gõ tắt trong Claude Code"))).children(l.into_iter().map(|p| col().child(self.cmd(format!("/mcp__meatro-flow__{}", p.str("name").unwrap_or("")), cx)).child(small(p.str("description").unwrap_or("").to_string(), MUTED)))); }
            let l: Vec<&Value> = d.arr("tools").iter().filter(|p| hit(&p.to_string())).collect();
            if !l.is_empty() { b = b.child(sec(tr!("Tools for agents", "Tool agent dùng"))).child(small(tr!("The agent calls these by itself. You do not type them.", "Agent tự gọi, bạn không phải gõ."), MUTED)).children(l.into_iter().map(|t| pair(t.str("name").unwrap_or("").into(), t.str("description").unwrap_or("").into()))); }
        }
        for (k, rows) in [(2, keys()), (3, todo())] { if show(k) { for (name, l) in rows { let l: Vec<_> = l.iter().filter(|x| hit(&format!("{name} {} {}", x.0, x.1))).collect(); if !l.is_empty() { b = b.child(sec(name)).children(l.into_iter().map(|(a, c)| div().flex().gap(px(12.)).py(px(3.)).child(text(*a, STRONG).w(px(190.)).flex_none()).child(text(*c, TEXT).flex_1().min_w_0()))); } } } }
        let tabs = [tr!("mflow commands", "Lệnh mflow"), "Agent (MCP)", tr!("Shortcuts", "Phím tắt"), tr!("In the app", "Trong app")].into_iter().enumerate().map(|(i, l)| tab(l, l, !find && self.help.tab == i).on_click(cx.listener(move |v, _, w, cx| { v.help.tab = i; v.help.search.update(cx, |s, cx| s.set_value("", w, cx)); cx.notify(); }))).collect::<Vec<_>>();
        col().flex_1().min_w_0().min_h_0().child(row().flex_none().gap(px(12.)).px(px(16.)).pt(px(10.)).border_b_1().border_color(LINE).child(div().w(px(280.)).pb(px(8.)).child(Input::new(&self.help.search).small().cleanable(true))).children(tabs)).child(div().id("help").flex_1().min_h_0().overflow_y_scroll().p(px(16.)).child(b)).into_any_element()
    }

    // ---------- trang đầu ----------
    /// Chọn thư mục source code: mở project của repo đó, chưa có thì tạo.
    pub fn pick_project(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions { files: false, directories: true, multiple: false, prompt: Some(tr!("Choose a source folder", "Chọn thư mục source code").into()) });
        cx.spawn_in(window, async move |this, cx| if let Ok(Ok(Some(l))) = rx.await && let Some(dir) = l.into_iter().next() { this.update_in(cx, |v, w, cx| v.add_folder(dir, w, cx)).ok(); }).detach();
    }
    pub fn add_folder(&mut self, dir: PathBuf, window: &mut Window, cx: &mut Context<Self>) {
        let dir = if dir.is_dir() { dir } else { dir.parent().map(Into::into).unwrap_or(dir) };
        let d = dir.clone();
        let job = cx.background_spawn(async move {
            let seen = detect(&d);
            // Thiếu loại app hoặc id mà repo cũng chưa có project: hỏi thay vì báo lỗi.
            match open_folder(&d) { Ok(r) => Ok(r), Err(_) if seen.platform.is_none() || seen.app.is_none() => Err((None, seen)), Err(e) => Err((Some(e.to_string()), seen)) }
        });
        cx.spawn_in(window, async move |this, cx| {
            let r = job.await;
            this.update_in(cx, |v, w, cx| match r {
                Ok((e, new)) => v.project_added(e, new, cx),
                Err((None, seen)) => v.ask_new(dir, seen, w, cx),
                Err((Some(e), _)) => v.say(e, false, cx),
            }).ok();
        }).detach();
    }
    pub fn project_added(&mut self, e: Entry, new: bool, cx: &mut Context<Self>) {
        self.refresh_projects(cx);
        self.say(if new { trf!("Created {}. Ask an agent to \"integrate Meatro Flow into this app\" to declare its screens.", "Đã tạo {}. Nhờ agent \"tích hợp Meatro Flow vào app này\" để khai báo các màn.", e.name) } else { trf!("Opened {}", "Đã mở {}", e.name) }, true, cx);
        self.open_project(e, cx);
    }
    /// Chép dữ liệu cũ trong source ra thư mục chung.
    fn ask_move(&mut self, e: Entry, cx: &mut Context<Self>) {
        if self.svc.jobs(&e.id).iter().any(|j| j.active()) { return self.say(tr!("This project is being captured. Move it when the run is done.", "Project đang chụp. Chụp xong rồi chuyển."), false, cx); }
        self.confirm(trf!("Copy the data of \"{}\" to {}? All worktrees and clones of this repo will share that copy. The one in the source stays as it is, so you can check it and delete it later.", "Chép dữ liệu của \"{}\" ra {}? Các worktree và bản clone của repo này sẽ dùng chung bản đó. Bản trong source vẫn giữ nguyên để bạn kiểm tra, xóa sau.", e.name, tilde(&projects_dir().join(&e.id))), tr!("Move", "Chuyển"), cx, move |v, cx| {
            v.say(tr!("Copying and checking every file…", "Đang chép và so lại từng file…"), true, cx);
            v.act(cx, move || move_out(&e), |v, r, cx| match r {
                Ok(m) => {
                    if v.current.as_ref().is_some_and(|c| c.id == m.entry.id) { v.current = Some(m.entry.clone()); v.load(cx); }
                    v.refresh_projects(cx);
                    v.say(trf!("Moved {} file‹s› ({}).", "Đã chuyển {} file ({}).", m.files, fmt_bytes(m.bytes)), true, cx);
                }
                Err(e) => v.say(e.to_string(), false, cx),
            });
        });
    }
    fn ask_drop(&mut self, e: Entry, cx: &mut Context<Self>) {
        self.confirm(trf!("Delete {}/.mflow? The app uses the copy in {}. If this folder was ever committed, git will report the files as deleted; commit that change.", "Xóa {}/.mflow? App đang dùng bản ở {}. Nếu thư mục này từng được commit thì git sẽ báo các file đã xóa, bạn commit phần đó.", tilde(&e.root), tilde(&e.dir())), tr!("Delete old copy", "Xóa bản cũ"), cx, move |v, cx| {
            v.act(cx, move || drop_old(&e), |v, r, cx| { match r { Ok(n) => v.say(trf!("Old copy deleted, {} freed.", "Đã xóa bản cũ, giảm {}.", fmt_bytes(n)), true, cx), Err(e) => v.say(e.to_string(), false, cx) } v.refresh_projects(cx); });
        });
    }
    pub fn home_page(&self, cx: &mut Context<Self>) -> AnyElement {
        let mut list: Vec<Entry> = self.projects.iter().filter(|e| e.host.is_none()).cloned().collect();
        list.sort_by(|a, b| b.to_json().str("openedAt").cmp(&a.to_json().str("openedAt")));
        let (mut left, mut inbox) = (col().flex_1().min_w_0(), vec![]);
        left = left.child(title(tr!("Projects", "Project")).pb(px(8.)));
        if list.is_empty() { left = left.child(text(tr!("No projects yet. Drop your app's source folder here, or press the button below.", "Chưa có project nào. Kéo thư mục source code của app vào đây, hoặc bấm nút bên dưới."), MUTED)); }
        // Việc đang chờ của mọi project, kể cả ở máy host.
        for e in list.iter().chain(self.projects.iter().filter(|e| e.host.is_some())) {
            let s = self.summaries.get(&e.id).cloned().unwrap_or(Value::Null);
            let go = |page: Page, tag: &'static str, color: Color, t: String, key: String, cx: &mut Context<Self>| { let e2 = e.clone(); row().id(sid(key)).gap(px(8.)).py(px(5.)).px(px(6.)).rounded(px(4.)).cursor_pointer().hover(|s| s.bg(HOVER)).child(chip(tag, color)).child(text(e.name.clone(), STRONG).flex_none()).child(line(t, TEXT).flex_1().min_w_0()).on_click(cx.listener(move |v, _, w, cx| { v.open_project(e2.clone(), cx); v.go(page, w, cx); })) };
            for m in if e.host.is_some() { s.arr("pending").to_vec() } else { self.svc.hub.pending(&e.id) } { inbox.push(go(Page::Agent, if m.str("kind") == Some("approval") { tr!("Capture request", "Xin chụp") } else { tr!("Agent has a question", "Agent hỏi") }, WARN, crate::agent::brief(&m), format!("in-{}-{}", e.id, m.str("id").unwrap_or("")), cx)); }
            if count(&s, "/review") > 0 { inbox.push(go(Page::Tasks, tr!("In review", "Chờ kiểm tra"), ACCENT, trf!("{} fixed task‹s› to review", "{} task dev báo đã sửa", count(&s, "/review")), format!("in-{}-review", e.id), cx)); }
            if count(&s, "/lastRun/counts/failed") > 0 { inbox.push(go(Page::Runs, tr!("Capture failed", "Chụp lỗi"), DANGER, trf!("{} screen‹s› failed in run {}", "{} màn lỗi ở lượt {}", count(&s, "/lastRun/counts/failed"), run_name(&s["lastRun"])), format!("in-{}-run", e.id), cx)); }
        }
        for e in list {
            let s = self.summaries.get(&e.id).cloned().unwrap_or(Value::Null);
            let bad = if e.missing() { Some(trf!("The data in {} is gone.", "Không còn thấy dữ liệu ở {}.", tilde(&e.dir()))) } else if !e.root.is_dir() { Some(tr!("This source folder is gone. Add it from its new place to keep using the same data.", "Không còn thấy thư mục source này. Thêm lại từ chỗ mới là dùng tiếp dữ liệu cũ.").into()) } else { s.str("error").map(str::to_string) };
            let job = self.svc.jobs(&e.id).into_iter().find(|j| j.active());
            let agents: Vec<_> = self.svc.hub.clients(&e.id).iter().map(|a| small(format!("{} {}", a.str("name").unwrap_or(""), if truthy(a.get("waiting")) { tr!("waiting for work", "đang chờ việc") } else { tr!("working", "đang làm") }), OK)).collect();
            let (open, clean, rm) = (e.clone(), e.clone(), e.clone());
            let ok = bad.is_none();
            left = left.child(row().gap(px(8.)).py(px(8.)).border_t_1().border_color(LINE).child(col().id(sid(format!("proj-{}", e.id))).role(Role::Button).aria_label(e.name.clone()).flex_1().min_w_0().gap(px(2.)).when(ok, |b| b.cursor_pointer().on_click(cx.listener(move |v, _, _, cx| v.open_project(open.clone(), cx))))
                    .child(row().gap(px(8.)).child(text(e.name.clone(), if ok { ACCENT } else { MUTED }).font_weight(FontWeight::SEMIBOLD)).child(small(crate::share::platform_name(&s), MUTED))).child(line(tilde(&e.root), MUTED).text_size(px(12.)))
                    .child(match bad { Some(x) => small(x, DANGER), None => row().gap(px(12.)).child(small(trf!("{} screen‹s›", "{} màn", count(&s, "/screens")), TEXT)).child(small(trf!("{} open task‹s›", "{} task mở", count(&s, "/open")), TEXT)).children(job.map(|j| small(if j.status == "queued" { tr!("waiting to capture", "chờ tới lượt chụp") } else { tr!("capturing", "đang chụp") }, ACCENT))).children(agents).child(small(at(&s, "/lastRun/startedAt").map_or(tr!("never captured", "chưa chụp lần nào").into(), |t| trf!("captured {}", "chụp {}", when_text(Some(t)))), MUTED)) }))
                .when(ok && e.data.is_none(), |b| { let e = e.clone(); b.child(btn(sid(format!("mv-{}", e.id)), tr!("Move out of source…", "Chuyển ra ngoài source…")).tooltip(tr!("The data is in .mflow/ inside the source code", "Dữ liệu đang nằm trong .mflow/ của source code")).on_click(cx.listener(move |v, _, _, cx| v.ask_move(e.clone(), cx)))) })
                .when(e.leftover().is_some(), |b| { let e = e.clone(); b.child(btn(sid(format!("old-{}", e.id)), tr!("Delete old copy in source…", "Xóa bản cũ trong source…")).on_click(cx.listener(move |v, _, _, cx| v.ask_drop(e.clone(), cx)))) })
                .when(ok, |b| b.child(btn(sid(format!("cl-{}", e.id)), tr!("Free up space…", "Dọn dung lượng…")).on_click(cx.listener(move |v, _, _, cx| v.ask_clean(clean.clone(), cx)))))
                .child(icon_btn(sid(format!("rm-{}", e.id)), "x", tr!("Remove from the list", "Bỏ khỏi danh sách")).on_click(cx.listener(move |v, _, _, cx| { let e = rm.clone(); v.confirm(trf!("Remove \"{}\" from the list? The data in {} is kept. Add the source folder again to get it back.", "Bỏ \"{}\" khỏi danh sách? Dữ liệu ở {} vẫn giữ nguyên, thêm lại thư mục source là thấy.", e.name, tilde(&e.dir())), tr!("Remove", "Bỏ"), cx, move |v, cx| { let svc = v.svc.clone(); v.act(cx, move || { remove_project(&e.id)?; svc.close_project(&e.id); Ok(()) }, |v, r, cx| { if let Err(x) = r { v.say(x.to_string(), false, cx); } v.refresh_projects(cx); }); }); }))));
        }
        left = left.child(div().pt(px(12.)).flex().items_center().gap(px(10.)).child(main_btn("p-add", tr!("Choose a source folder…", "Chọn thư mục source code…")).on_click(cx.listener(|v, _, w, cx| v.pick_project(w, cx)))).child(small(tr!("or drop a folder here", "hoặc kéo thư mục vào đây"), MUTED)));
        left = left.children(self.hosts_view(cx)).child(div().pt(px(26.)).child(title(tr!("Working between two computers", "Làm việc giữa hai máy")).pb(px(6.))).child(small(tr!("Connect to a computer that is hosting to work on its projects, or start hosting so others can connect to this one.", "Nối tới máy đang mở host để làm việc trên project của máy đó, hoặc mở host để máy khác nối vào máy này."), MUTED)).child(row().pt(px(10.)).gap(px(10.)).child(btn("p-connect", tr!("Connect to a host…", "Nối tới máy host…")).on_click(cx.listener(|v, _, w, cx| v.ask_connect(w, cx)))).child(btn("p-share", tr!("Let others connect…", "Cho máy khác kết nối…")).on_click(cx.listener(|v, _, w, cx| v.open_share(w, cx))))));
        let none = inbox.is_empty();
        let right = col().flex_1().min_w_0().child(title(tr!("Waiting for you", "Đang chờ bạn")).pb(px(8.))).when(none, |b| b.child(text(tr!("Nothing is waiting.", "Không có việc nào đang chờ."), MUTED))).children(inbox).child(title(tr!("Connect an agent", "Kết nối agent")).pt(px(22.)).pb(px(8.))).child(self.connect_help(cx));
        div().id("home").border_2().border_color(rgba(0)).drag_over::<ExternalPaths>(|s, _, _, _| s.border_color(ACCENT)).on_drop(cx.listener(|v, p: &ExternalPaths, w, cx| if let Some(d) = p.paths().first() { v.add_folder(d.clone(), w, cx); })).flex_1().min_w_0().min_h_0().overflow_y_scroll().child(div().flex().gap(px(40.)).p(px(28.)).max_w(px(1200.)).child(left).child(right)).into_any_element()
    }
}
