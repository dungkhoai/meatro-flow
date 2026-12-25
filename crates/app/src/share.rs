//! Làm việc giữa hai máy: nối tới máy host (chế độ client) và cho máy khác nối vào máy này (chế độ host).
use crate::app::{AppView, Page, away};
use crate::modal::Modal;
use crate::ui::*;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::*;
use mflow_core::registry::Entry;
use mflow_core::remote::{self, Host, connect, forget, list_hosts};
use mflow_core::share::{Status, Via, install_help, installed};
use mflow_core::util::Json;
use serde_json::Value;
use std::sync::Arc;

/// Một máy host đã lưu và các project nó đang chia sẻ.
pub struct Remote { pub host: Arc<Host>, pub list: Vec<(Entry, Value)>, pub error: Option<String>, pub seen: bool, busy: bool }
impl Remote {
    fn new(host: Arc<Host>) -> Self { Self { host, list: vec![], error: None, seen: false, busy: false } }
    pub fn all() -> Vec<Self> { list_hosts().into_iter().map(Self::new).collect() }
}
/// Hộp thoại nối tới máy host.
pub struct Connect { link: Entity<InputState>, token: Entity<InputState>, pub error: Option<String>, pub busy: bool }
/// Hộp thoại cho máy khác kết nối.
pub struct Panel { name: Entity<InputState>, log: Vec<Value> }

const WAYS: [(Via, &str, &str, &str); 3] = [
    (Via::Lan, "Mạng nội bộ", "via-lan", "Hai máy cùng Wi-Fi hoặc VPN. Nhanh nhất. Dữ liệu đi trong mạng không mã hóa, nên chỉ dùng ở mạng tin được."),
    (Via::Cloudflare, "Cloudflare", "via-cf", "Máy ở đâu cũng nối được, không cần tài khoản. Địa chỉ đổi mỗi lần bật nên phải gửi lại link. File tối đa 100 MB."),
    (Via::Ngrok, "ngrok", "via-ngrok", "Máy ở đâu cũng nối được, địa chỉ giữ nguyên. Cần tài khoản ngrok; bản miễn phí giới hạn 1 GB mỗi tháng."),
];

impl AppView {
    // ---------- client ----------
    /// Hỏi từng máy host xem đang chia sẻ project nào.
    pub fn refresh_hosts(&mut self, cx: &mut Context<Self>) {
        self.hosts_at = Some(std::time::Instant::now());
        // Máy host có thể vừa được thêm hay bỏ trên bản web.
        let mut old = std::mem::take(&mut self.hosts);
        self.hosts = list_hosts().into_iter().map(|h| old.iter().position(|r| r.host == h).map(|k| old.swap_remove(k)).unwrap_or_else(|| Remote::new(h))).collect();
        if !old.is_empty() { self.refresh_projects(cx); }
        for r in &mut self.hosts {
            if std::mem::replace(&mut r.busy, true) { continue; }
            let (h, h2) = (r.host.clone(), r.host.clone());
            let job = away(move || h.projects().map_err(|e| e.to_string()));
            cx.spawn(async move |this, cx| {
                let r = job.await.unwrap_or_else(|| Err("Lỗi kết nối.".into()));
                this.update(cx, |v, cx| v.host_answered(&h2, r, cx)).ok();
            }).detach();
        }
    }
    fn host_answered(&mut self, h: &Arc<Host>, r: Result<Vec<Value>, String>, cx: &mut Context<Self>) {
        let Some(x) = self.hosts.iter_mut().find(|x| x.host == *h) else { return };
        x.busy = false;
        match r {
            Ok(l) => (x.list, x.error, x.seen) = (l.into_iter().filter_map(|v| Some((Entry::remote(h, &v)?, v))).collect(), None, true),
            Err(e) => x.error = Some(e), // giữ danh sách cũ để còn thấy
        }
        let gone = self.current.clone().filter(|c| c.host.as_ref() == Some(h) && self.hosts.iter().any(|x| x.host == *h && x.error.is_none() && !x.list.iter().any(|l| l.0.id == c.id)));
        self.refresh_projects(cx);
        if let Some(e) = gone { self.say(format!("Máy host không còn chia sẻ {}", e.name), false, cx); }
        // Lần trước đang mở project của máy này: mở lại, trừ khi đã sang việc khác.
        if let Some(e) = self.reopen.as_ref().filter(|_| self.current.is_none() && self.page == Page::Home && self.modal.is_none()).and_then(|id| self.projects.iter().find(|p| p.id == *id)).cloned() { self.open_project(e, cx); }
    }
    pub fn ask_connect(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let link = cx.new(|cx| InputState::new(window, cx).placeholder("https://…/#token"));
        let token = cx.new(|cx| InputState::new(window, cx).placeholder("Chỉ điền khi token được gửi riêng"));
        for i in [&link, &token] { cx.subscribe(i, |v: &mut Self, _, e: &InputEvent, cx| if matches!(e, InputEvent::PressEnter { .. }) { v.connect_host(cx); }).detach(); }
        link.update(cx, |s, cx| s.focus(window, cx));
        self.modal = Some(Modal::Connect(Connect { link, token, error: None, busy: false }));
        cx.notify();
    }
    fn connect_host(&mut self, cx: &mut Context<Self>) {
        let Some(Modal::Connect(c)) = &mut self.modal else { return };
        if c.busy { return; }
        (c.busy, c.error) = (true, None);
        let (link, token) = (c.link.read(cx).value().to_string(), c.token.read(cx).value().to_string());
        self.act(cx, move || connect(&link, &token), |v, r, cx| match r {
            Ok(h) => {
                if matches!(v.modal, Some(Modal::Connect(_))) { v.modal = None; }
                v.say(format!("Đã nối tới {}", h.name), true, cx);
                // Link mới của máy đã có: thay kết nối cũ.
                if v.current.as_ref().is_some_and(|c| c.host.as_ref().is_some_and(|x| x.id == h.id)) { v.go_home(cx); }
                match v.hosts.iter_mut().find(|x| x.host.id == h.id) { Some(x) => *x = Remote::new(h), None => v.hosts.push(Remote::new(h)) }
                v.refresh_hosts(cx);
            }
            Err(e) => v.modal_error(e.to_string(), cx),
        });
        cx.notify();
    }
    pub fn connect_view(&mut self, cx: &mut Context<Self>) -> Div {
        let head = self.modal_head("Nối tới máy host", cx);
        let Some(Modal::Connect(c)) = &self.modal else { return div() };
        let field = |l: &'static str, i: &Entity<InputState>| row().gap(px(8.)).child(small(l, MUTED).w(px(60.)).flex_none()).child(div().flex_1().min_w_0().child(Input::new(i).small()));
        col().gap(px(10.)).child(head).child(small("Dán link mà người ở máy host gửi. Bạn xem và sửa được các project họ chia sẻ; dữ liệu vẫn nằm ở máy đó. Ở chế độ client không chụp lại được.", MUTED))
            .child(field("Link", &c.link)).child(field("Token", &c.token)).children(c.error.clone().map(|e| text(e, DANGER)))
            .child(row().gap(px(8.)).justify_end().child(btn("n-no", "Hủy").on_click(cx.listener(|v, _, w, cx| v.modal_cancel(w, cx)))).child(main_btn("cn-go", "Kết nối").loading(c.busy).disabled(c.busy).on_click(cx.listener(|v, _, _, cx| v.connect_host(cx)))))
    }
    /// Phần "máy host" của trang Project.
    pub fn hosts_view(&self, cx: &mut Context<Self>) -> Vec<Div> {
        self.hosts.iter().map(|x| {
            let h = &x.host;
            let (id, name) = (h.id.clone(), h.name.clone());
            let state = match &x.error { Some(_) => chip("mất kết nối", DANGER), None if x.seen => chip("đang nối", OK), None => chip("đang gọi…", MUTED) };
            let mut b = col().pt(px(22.)).child(row().gap(px(8.)).pb(px(6.)).child(icon("monitor").size(px(16.)).text_color(MUTED)).child(line(h.name.clone(), STRONG).text_size(px(15.)).font_weight(FontWeight::SEMIBOLD).min_w_0()).child(state).child(grow())
                .child(icon_btn(sid(format!("hr-{id}")), "refresh-cw", "Gọi lại").loading(x.busy).on_click(cx.listener(|v, _, _, cx| { v.refresh_hosts(cx); cx.notify(); })))
                .child(icon_btn(sid(format!("hx-{id}")), "x", "Bỏ máy host này").on_click(cx.listener(move |v, _, _, cx| { let id = id.clone(); v.confirm(format!("Bỏ máy host \"{name}\"? Dữ liệu ở máy đó giữ nguyên. Muốn nối lại thì cần link."), "Bỏ", cx, move |v, cx| v.drop_host(&id, cx)); }))));
            b = b.children(x.error.clone().map(|e| small(e, DANGER).pb(px(4.))));
            if x.seen && x.list.is_empty() { b = b.child(small("Máy host chưa chọn project nào để chia sẻ.", MUTED)); }
            for (e, s) in &x.list {
                let (open, clean) = (e.clone(), e.clone());
                b = b.child(row().gap(px(8.)).py(px(8.)).border_t_1().border_color(LINE).child(col().id(sid(format!("proj-{}", e.id))).role(Role::Button).aria_label(e.name.clone()).flex_1().min_w_0().gap(px(2.)).cursor_pointer().on_click(cx.listener(move |v, _, _, cx| v.open_project(open.clone(), cx)))
                        .child(row().gap(px(8.)).child(text(e.name.clone(), ACCENT).font_weight(FontWeight::SEMIBOLD)).child(small(platform_name(s), MUTED)))
                        .child(match s.str("error") { Some(x) => small(x.to_string(), DANGER), None => project_facts(s) }))
                    .child(btn(sid(format!("cl-{}", e.id)), "Dọn dung lượng…").on_click(cx.listener(move |v, _, _, cx| v.ask_clean(clean.clone(), cx)))));
            }
            b
        }).collect()
    }
    fn drop_host(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Err(e) = forget(id) { return self.say(e.to_string(), false, cx); }
        self.hosts.retain(|h| h.host.id != id);
        self.refresh_projects(cx);
    }

    // ---------- host ----------
    /// Host đổi trạng thái, hoặc client vừa làm gì.
    pub fn share_changed(&mut self, said: Option<String>, cx: &mut Context<Self>) {
        if let Some(s) = said { self.say(s, true, cx); }
        if let Some(Modal::Share(p)) = &mut self.modal { p.log = self.share.history(8); }
        cx.notify();
    }
    pub fn open_share(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let name = cx.new(|cx| InputState::new(window, cx).placeholder("Tên người hoặc máy, ví dụ Lan"));
        cx.subscribe_in(&name, window, |v: &mut Self, _, e: &InputEvent, w, cx| if matches!(e, InputEvent::PressEnter { .. }) { v.invite(w, cx); }).detach();
        // Đang mở project nào mà chưa chia sẻ gì thì chọn sẵn project đó.
        if self.share.projects().is_empty() && let Some(e) = self.current.as_ref().filter(|e| e.host.is_none()) && let Err(e) = self.share.set_project(&e.id, true) { self.say(e.to_string(), false, cx); }
        self.modal = Some(Modal::Share(Panel { name, log: self.share.history(8) }));
        cx.notify();
    }
    fn invite(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(Modal::Share(p)) = &self.modal else { return };
        let name = p.name.clone();
        let r = self.share.invite(&name.read(cx).value());
        if r.is_ok() { name.update(cx, |s, cx| s.set_value("", window, cx)); }
        match r {
            Ok(g) => match self.share.link(&g) {
                Some(l) => { cx.write_to_clipboard(ClipboardItem::new_string(l)); self.say(format!("Đã copy link cho {}. Gửi link này cho họ.", g.name), true, cx); }
                None => self.say(format!("Đã thêm {}. Bật host rồi bấm Copy link.", g.name), true, cx),
            },
            Err(e) => self.say(e.to_string(), false, cx),
        }
    }
    /// Bật hoặc tắt host. Dừng tunnel phải chờ nên chạy nền.
    fn turn(&mut self, via: Option<Via>, cx: &mut Context<Self>) {
        let s = self.share.clone();
        self.act(cx, move || { match via { Some(v) => s.start(v), None => s.stop() } Ok(()) }, |_, _, _| {});
    }
    pub fn share_view(&mut self, height: f32, cx: &mut Context<Self>) -> Div {
        let head = self.modal_head("Cho máy khác kết nối", cx);
        let Some(Modal::Share(p)) = &self.modal else { return div() };
        let (status, via, shared, guests) = (self.share.status(), self.share.via(), self.share.projects(), self.share.guests());
        let on = !matches!(status, Status::Off | Status::Failed(_));
        let mut b = col().gap(px(6.)).child(small("Người có link mở được các project bạn chọn và làm mọi việc trên đó: sửa và xóa task, EVD, dọn dung lượng, nhắn agent (agent sửa code trên máy này). Chỉ không chụp lại được. Chỉ gửi link cho người bạn tin.", MUTED));

        // Đường nối và công tắc.
        b = b.child(heading("ĐƯỜNG KẾT NỐI")).child(row().gap(px(6.)).children(WAYS.map(|(v, l, k, _)| pill(k, l, v == via).on_click(cx.listener(move |t, _, _, cx| {
            // Đang bật mà đổi đường thì mở lại theo đường mới.
            if t.share.via() != v { if matches!(t.share.status(), Status::Off | Status::Failed(_)) { t.share.choose(v); } else { t.turn(Some(v), cx); } }
            cx.notify();
        })))).child(grow()).child(if on { danger_btn("sh-off", "Tắt host").on_click(cx.listener(|v, _, _, cx| v.turn(None, cx))) } else { main_btn("sh-on", "Bật host").disabled(!installed(via)).on_click(cx.listener(move |v, _, _, cx| v.turn(Some(via), cx))) }));
        b = b.children(WAYS.iter().find(|w| w.0 == via).map(|w| small(w.3, MUTED)));
        if !installed(via) && !on {
            let (cmd, page) = install_help(via);
            b = b.child(small(format!("Máy này chưa cài {}. Cài xong thì mở lại app.", if via == Via::Ngrok { "ngrok" } else { "cloudflared" }), WARN)).children(cmd.map(|c| self.cmd(c, cx))).child(link("sh-get", "Mở trang tải").text_size(px(12.)).on_click(move |_, _, cx| cx.open_url(page)));
        }
        b = b.children(match &status {
            Status::Off => None,
            Status::Starting => Some(text("Đang mở đường kết nối…", ACCENT)),
            Status::On(u) => Some(row().gap(px(6.)).child(div().size(px(7.)).rounded_full().bg(OK)).child(small("Đang mở tại", TEXT)).child(mono(u.clone(), STRONG))),
            Status::Failed(e) => Some(text(e.clone(), DANGER)),
        });

        // Project.
        b = b.child(heading("PROJECT CHIA SẺ"));
        let mine: Vec<&Entry> = self.projects.iter().filter(|e| e.host.is_none() && !e.missing()).collect();
        if mine.is_empty() { b = b.child(small("Máy này chưa có project nào.", MUTED)); }
        for e in &mine {
            let id = e.id.clone();
            b = b.child(Checkbox::new(sid(format!("sp-{id}"))).label(e.name.clone()).checked(shared.contains(&id)).on_click(cx.listener(move |v, on: &bool, _, cx| if let Err(e) = v.share.set_project(&id, *on) { v.say(e.to_string(), false, cx); })));
        }
        if !mine.is_empty() && !mine.iter().any(|e| shared.contains(&e.id)) { b = b.child(small("Chưa chọn project nào, máy khác nối vào sẽ không thấy gì.", WARN)); }

        // Người được vào.
        b = b.child(heading("AI ĐƯỢC KẾT NỐI"));
        for g in guests {
            let (live, link, rm) = (self.share.online(&g.id), self.share.link(&g), g.clone());
            b = b.child(row().gap(px(8.)).child(div().flex_none().size(px(7.)).rounded_full().bg(if live { OK } else { BORDER })).child(line(g.name.clone(), STRONG).min_w_0()).child(small(if live { "đang nối".into() } else { format!("tạo {}", when_text(Some(&g.created))) }, MUTED)).child(grow())
                .child(btn(sid(format!("sl-{}", g.id)), "Copy link").disabled(link.is_none()).on_click(cx.listener(move |v, _, _, cx| if let Some(l) = &link { v.copy(l.clone(), cx); })))
                .child(btn(sid(format!("sr-{}", g.id)), "Thu hồi").tooltip("Ngắt ngay và link cũ không dùng được nữa").on_click(cx.listener(move |v, _, _, cx| if let Err(e) = v.share.revoke(&rm.id) { v.say(e.to_string(), false, cx); }))));
        }
        b = b.child(row().gap(px(8.)).child(div().flex_1().child(Input::new(&p.name).small())).child(btn("sh-add", "Tạo link").on_click(cx.listener(|v, _, w, cx| v.invite(w, cx))))).child(small("Mỗi người một link, để thu hồi riêng được.", MUTED));
        if !p.log.is_empty() {
            b = b.child(heading("GẦN ĐÂY")).children(p.log.iter().map(|x| row().gap(px(8.)).child(small(when_text(x.str("at")), MUTED).flex_none()).child(line(format!("{} {} · {}", x.str("name").unwrap_or(""), x.str("what").unwrap_or(""), x.str("project").unwrap_or("")), TEXT).text_size(px(12.)).min_w_0())));
        }
        col().child(head).child(div().id("share").max_h(px(height - 80.)).overflow_y_scroll().child(b.pr(px(8.))))
    }
    /// Ô trên thanh trạng thái: đang mở host, mấy máy đang nối.
    pub fn share_chip(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        let (t, color) = match self.share.status() {
            Status::Off => return None,
            Status::Starting => ("Đang mở host…".to_string(), ACCENT),
            Status::On(_) => (match self.online() { 0 => "Đang mở host".into(), n => format!("Đang mở host · {n} máy") }, OK),
            Status::Failed(_) => ("Host bị lỗi".into(), DANGER),
        };
        Some(row().id("st-share").role(Role::Button).aria_label("Chế độ host").gap(px(5.)).cursor_pointer().text_color(color).child(icon("radio").size(px(13.))).child(t).on_click(cx.listener(|v, _, w, cx| v.open_share(w, cx))).into_any_element())
    }
    /// Số client đang nối vào máy này.
    pub fn online(&self) -> usize { self.share.guests().iter().filter(|g| self.share.online(&g.id)).count() }
}
pub fn platform_name(s: &Value) -> &'static str { match s.str("platform") { Some("android") => "Android", Some("ios") => "iOS", Some("web") => "Web", _ => "" } }
/// Dòng tóm tắt dưới tên project.
pub fn project_facts(s: &Value) -> Div {
    row().gap(px(12.)).child(small(format!("{} màn", count(s, "/screens")), TEXT)).child(small(format!("{} task mở", count(s, "/open")), TEXT)).child(small(at(s, "/lastRun/startedAt").map_or("chưa chụp lần nào".into(), |t| format!("chụp {}", when_text(Some(t)))), MUTED))
}
/// Bỏ ảnh giữ tạm quá mức, chạy nền lúc mở app.
pub fn trim() { std::thread::spawn(remote::trim_cache); }
