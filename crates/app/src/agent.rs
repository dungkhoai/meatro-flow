//! Trang Agent: nhắn việc, trả lời câu hỏi, duyệt chụp, và cách nối agent vào app qua MCP.
use crate::app::{AppView, Page};
use crate::data::Data;
use crate::tasks::side_row;
use crate::ui::*;
use gpui_kit::component::button::Button;
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputEvent, InputState, Textarea};
use gpui_kit::component::radio::Radio;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::{devices, ops};
use mflow_core::util::{Json, truthy};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

#[derive(Default)]
pub struct Agent { pub messages: Vec<Value>, pub clients: Vec<Value>, allowed: Option<String>, replies: HashMap<String, Entity<InputState>>, device: HashMap<String, String>, remember: HashSet<String>, names: Option<HashMap<String, String>>, help: bool, via: usize, scroll: ScrollHandle, seen: Option<String>, sending: bool }
impl Agent {
    pub fn reset(&mut self) { *self = Self::default(); }
    pub fn pending(&self) -> usize { self.messages.iter().filter(|m| m.str("status") == Some("pending")).count() }
}
/// Một dòng tóm tắt tin của agent.
pub fn brief(m: &Value) -> String {
    let t = m.str("text").unwrap_or("");
    match m.str("kind") { Some("approval") => trf!("Asks to capture {} screen‹s›{}", "Xin chụp {} màn{}", m["count"], if t.is_empty() { String::new() } else { format!(": {t}") }), Some("task") => trf!("Send {}", "Giao {}", m.str("task").unwrap_or("")), _ => t.to_string() }
}

impl AppView {
    /// Lấy tin và agent đang nối từ lõi; có tin mới thì cuộn xuống cuối.
    pub fn agent_tick(&mut self, cx: &mut Context<Self>) {
        let Some(e) = &self.current else { return };
        let (m, c, a) = if e.host.is_some() {
            let Some(d) = &self.data else { return };
            (d.agent.arr("messages").to_vec(), d.agent.arr("clients").to_vec(), None)
        } else { (self.svc.hub.list(&e.id), self.svc.hub.clients(&e.id), self.svc.hub.allowed(&e.id)) };
        let last = m.last().and_then(|m| m.str("id")).map(str::to_string);
        let g = &mut self.agent;
        if g.seen != last { g.seen = last; g.scroll.scroll_to_bottom(); }
        if g.messages != m || g.clients != c || g.allowed != a { (g.messages, g.clients, g.allowed) = (m, c, a); cx.notify(); }
    }
    pub fn send_message(&mut self, cx: &mut Context<Self>) {
        let t = self.composer.read(cx).value().trim().to_string();
        if t.is_empty() || self.agent.sending { return; }
        self.agent.sending = true;
        let (svc, sent) = (self.svc.clone(), t.clone());
        self.change(cx, move |e| ops::tell_agent(&svc, e, &t, None, None), move |v, r, cx| {
            v.agent.sending = false;
            // Đã gõ tiếp trong lúc gửi thì giữ chữ mới.
            match r { Ok(_) => if v.composer.read(cx).value().trim() == sent { v.compose = Some(String::new()); }, Err(e) => v.say(e.to_string(), false, cx) }
            v.agent_tick(cx);
        });
    }
    fn answer(&mut self, id: &str, answer: String, decline: bool, cx: &mut Context<Self>) {
        let (svc, id, remember) = (self.svc.clone(), id.to_string(), self.agent.remember.contains(id));
        self.change(cx, move |e| ops::answer_agent(&svc, e, &id, &answer, decline, remember), |v, r, cx| { if let Err(e) = r { v.say(e.to_string(), false, cx); } v.agent_tick(cx); v.refresh_jobs(cx); });
    }
    /// Nút giao một task cho agent.
    pub fn assign_button(&self, n: &Value, cx: &mut Context<Self>) -> Button {
        let id = n.str("id").unwrap_or("").to_string();
        let sent = self.agent.messages.iter().any(|m| m.str("kind") == Some("task") && m.str("task") == Some(&id) && m.str("status") == Some("new"));
        let (text, screen) = (n.str("text").unwrap_or("").to_string(), n.str("screen").map(str::to_string));
        btn(sid(format!("as-{id}")), if sent { tr!("Sent, waiting for an agent", "Đã giao, chờ nhận") } else { tr!("Send to agent", "Giao cho agent") }).disabled(sent).tooltip(tr!("The next waiting agent will take this task", "Agent đang chờ việc sẽ nhận task này")).on_click(cx.listener(move |v, _, _, cx| {
            cx.stop_propagation();
            let (svc, id, text, screen) = (v.svc.clone(), id.clone(), text.clone(), screen.clone());
            let of = id.clone();
            v.change(cx, move |e| ops::tell_agent(&svc, e, &text, Some(&of), screen.as_deref()), move |v, r, cx| { match r { Ok(_) => { let wait = v.agent.clients.iter().any(|c| truthy(c.get("waiting"))); v.say(if wait { trf!("Sent {id}", "Đã giao {id}") } else { trf!("Sent {id}. No agent is waiting for work: see the Agent page.", "Đã giao {id}. Chưa có agent nào chờ việc: xem trang Agent.") }, true, cx) } Err(e) => v.say(e.to_string(), false, cx) }
            v.agent_tick(cx); });
        }))
    }
    fn mcp(&self) -> String { self.port.map_or(tr!("(the MCP port is not open)", "(chưa mở được cổng MCP)").into(), |p| format!("http://127.0.0.1:{p}/mcp")) }
    /// Cách nối từng loại agent.
    pub fn connect_help(&self, cx: &mut Context<Self>) -> Div {
        let (url, via) = (self.mcp(), self.agent.via);
        let json = format!("{{\n  \"mcpServers\": {{\n    \"meatro-flow\": {{ \"url\": \"{url}\" }}\n  }}\n}}");
        let mut b = col().gap(px(4.)).child(row().gap(px(5.)).children(["Claude Code", "Codex", "Cursor", tr!("Other", "Khác")].into_iter().enumerate().map(|(i, l)| pill(l, l, via == i).on_click(cx.listener(move |v, _, _, cx| { v.agent.via = i; cx.notify(); }))).collect::<Vec<_>>()));
        b = match via {
            0 => b.child(self.cmd(format!("claude mcp add --transport http --scope user meatro-flow {url}"), cx)), 1 => b.child(self.cmd(format!("codex mcp add meatro-flow --url {url}"), cx)),
            2 => b.child(small(tr!("Add to ~/.cursor/mcp.json:", "Thêm vào ~/.cursor/mcp.json:"), MUTED)).child(self.cmd(json, cx)),
            _ => b.child(small(tr!("Agents that support MCP over HTTP:", "Agent hỗ trợ MCP qua HTTP:"), MUTED)).child(self.cmd(url.clone(), cx)).child(small(tr!("Agents that only run MCP from a command (stdio):", "Agent chỉ chạy được MCP bằng lệnh (stdio):"), MUTED)).child(self.cmd(format!("npx -y mcp-remote {url}"), cx)),
        };
        if self.port.is_some_and(|p| p != crate::PORT) { b = b.child(small(trf!("Port {} is used by another app (usually the Electron version), so this one is using port {} for now. Quit that app and reopen this one to go back to the usual port.", "Cổng {} đang có app khác dùng (thường là bản Electron), nên bản này tạm dùng cổng {}. Tắt app kia rồi mở lại để về cổng cũ.", crate::PORT, self.port.unwrap()), WARN)); }
        b.child(small(trf!("Run once for all projects. Then open the agent in {} and say:", "Chạy một lần cho mọi project. Sau đó mở agent trong {} và nhắn:", self.current.as_ref().filter(|e| e.host.is_none()).map_or(tr!("the app folder", "thư mục app").into(), |e| e.root.display().to_string())), MUTED)).child(self.cmd(tr!("Take work from the Meatro Flow app", "Nhận việc từ app Meatro Flow"), cx))
    }

    pub fn agent_page(&mut self, d: &Arc<Data>, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        if self.agent.names.is_none() && !d.web && self.agent.pending() > 0 {
            self.agent.names = Some(HashMap::new());
            let p = d.app.str("platform").unwrap_or("android").to_string();
            self.act(cx, move || Ok(devices::names(&p)), |v, r, _| v.agent.names = r.ok());
        }
        let waiting = self.agent.clients.iter().find(|c| truthy(c.get("waiting"))).and_then(|c| c.str("name"));
        let state = match waiting { Some(n) => trf!("{n} is waiting for work.", "{n} đang chờ việc."), None if !self.agent.clients.is_empty() => tr!("The agent is working. Your message is kept until it picks it up.", "Agent đang làm việc, tin nhắn được giữ tới khi agent nhận.").into(), None => tr!("No agent has been active in the last 10 minutes.", "Chưa có agent nào hoạt động trong 10 phút qua.").into() };
        let unread = waiting.is_none() && self.agent.messages.iter().any(|m| m.str("from") == Some("user") && m.str("status") == Some("new"));
        let far = self.client();
        // Agent của project này nối vào app ở máy host, không phải app này.
        let help = !far && (self.agent.help || (self.agent.clients.is_empty() && self.agent.messages.is_empty()));
        let bar = page_bar().child(page_title("Agent")).child(text(state, MUTED)).child(grow())
            .when_some(self.agent.allowed.clone(), |b, a| b.child(small(trf!("May capture on {a} without asking", "Được chụp trên {a} không cần hỏi"), TEXT)).child(btn("ag-revoke", tr!("Revoke", "Thu hồi")).on_click(cx.listener(|v, _, _, cx| { if let Some(e) = &v.current { v.svc.hub.allow(&e.id, None); } v.agent_tick(cx); }))))
            .when(!far, |b| b.child(btn("ag-help", if help { tr!("Hide connection steps", "Ẩn cách kết nối") } else { tr!("How to connect", "Cách kết nối") }).on_click(cx.listener(|v, _, _, cx| { v.agent.help = !v.agent.help; cx.notify(); }))));
        let msgs = self.agent.messages.clone();
        let list: Vec<_> = msgs.iter().map(|m| self.message(d, m, window, cx)).collect();
        col().flex_1().min_w_0().min_h_0().child(bar).when(help, |b| b.child(div().flex_none().p(px(12.)).border_b_1().border_color(LINE).child(self.connect_help(cx))))
            .child(div().id("msgs").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.agent.scroll).p(px(14.)).when(msgs.is_empty(), |b| b.child(text(tr!("Send a message below, or press \"Send to agent\" on a task. Questions and capture requests from agents also appear here.", "Nhắn việc ở ô dưới, hoặc bấm \"Giao cho agent\" ở một task. Câu hỏi và yêu cầu chụp của agent cũng hiện ở đây."), MUTED))).children(list))
            .child(col().flex_none().gap(px(6.)).p(px(12.)).border_t_1().border_color(LINE).when(unread, |b| b.child(small(if far { tr!("No agent on the host is waiting, so the message has not been read. It is kept until an agent picks it up.", "Agent ở máy host chưa chờ việc nên chưa nhận tin. Tin được giữ tới khi agent nhận.") } else { tr!("No agent is waiting, so the message has not been read. Open an agent in the app folder and say: Take work from the Meatro Flow app.", "Agent chưa chờ việc nên chưa nhận tin. Mở agent trong thư mục app và nhắn: Nhận việc từ app Meatro Flow.") }, WARN)))
                .child(div().flex().items_end().gap(px(8.)).child(div().flex_1().child(Textarea::new(&self.composer))).child(main_btn("ag-send", tr!("Send", "Gửi")).loading(self.agent.sending).on_click(cx.listener(|v, _, _, cx| v.send_message(cx)))))).into_any_element()
    }
    fn message(&mut self, d: &Arc<Data>, m: &Value, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let id = m.str("id").unwrap_or("").to_string();
        let k = |a: &str| sid(format!("{a}-{id}"));
        let (mine, status, kind) = (m.str("from") == Some("user"), m.str("status").unwrap_or(""), m.str("kind").unwrap_or(""));
        let note = m.str("task").and_then(|t| d.note(t));
        let screen = m.str("screen").or(note.and_then(|n| n.str("screen"))).filter(|s| d.screen(s).is_some());
        let mut b = col().max_w(px(640.)).when(status == "pending", |b| b.min_w(px(380.))).mb(px(10.)).p(px(10.)).gap(px(5.)).rounded(px(6.)).border_1().border_color(if status == "pending" { WARN } else { BORDER }).bg(if mine { SOLID.a(0x30) } else { SURFACE.a(0xff) })
            .child(row().gap(px(6.)).child(small(if mine { tr!("You", "Bạn").into() } else { m.str("agent").unwrap_or("Agent").to_string() }, STRONG).font_weight(FontWeight::SEMIBOLD)).child(small(when_text(m.str("at")), MUTED)).when_some(screen, |b, s| b.child(self.link_to(k("ms"), d.name(s).to_string(), s.into(), cx).text_size(px(12.)))));
        if status == "pending" && kind == "approval" {
            let l: Vec<String> = m.arr("devices").iter().filter_map(|x| x.as_str().map(str::to_string)).collect();
            let cur = self.agent.device.get(&id).cloned().or_else(|| (l.len() == 1).then(|| l[0].clone()));
            let names = self.agent.names.clone().unwrap_or_default();
            b = b.child(text(trf!("Asks to capture {} screen‹s›{}. The app's data on the selected device will be erased.", "Xin chụp {} màn{}. Dữ liệu của app trên máy được chọn sẽ bị xóa.", m["count"], if truthy(m.pointer("/capture/build")) { tr!(", building and installing the app first", ", build và cài app trước") } else { "" }), STRONG)).children(m.str("text").filter(|t| !t.is_empty()).map(|t| text(t.to_string(), TEXT)));
            let s = m.pointer("/capture/screens").and_then(Value::as_array).map(|l| l.iter().filter_map(Value::as_str).map(|s| d.name(s)).collect::<Vec<_>>().join(", "));
            b = b.children(s.map(|s| small(s, MUTED)));
            let far = self.client();
            for (i, x) in l.iter().enumerate().filter(|_| !far) { let (of, dev) = (id.clone(), x.clone()); b = b.child(Radio::new(sid(format!("dv-{id}-{i}"))).label(names.get(x).filter(|n| *n != x).map_or(x.clone(), |n| format!("{n} ({x})"))).checked(cur.as_ref() == Some(x)).on_click(cx.listener(move |v, _, _, cx| { v.agent.device.insert(of.clone(), dev.clone()); cx.notify(); }))); }
            let (r, y, n, dev) = (id.clone(), id.clone(), id.clone(), cur.clone());
            b = b.when(!far, |b| b.child(Checkbox::new(k("rm")).label(tr!("Don't ask again for this device until the app quits", "Không hỏi lại cho máy này tới khi tắt app")).checked(self.agent.remember.contains(&id)).on_click(cx.listener(move |v, on: &bool, _, cx| { if *on { v.agent.remember.insert(r.clone()); } else { v.agent.remember.remove(&r); } cx.notify(); }))))
                .child(row().gap(px(8.)).child(no_capture(main_btn(k("yes"), tr!("Allow capture", "Cho phép chụp")).disabled(cur.is_none()), far).on_click(cx.listener(move |v, _, _, cx| if let Some(dev) = &dev { v.answer(&y, dev.clone(), false, cx); }))).child(btn(k("no"), tr!("Decline", "Từ chối")).on_click(cx.listener(move |v, _, _, cx| v.answer(&n, String::new(), true, cx)))));
        } else if status == "pending" {
            let i = match self.agent.replies.get(&id) { Some(i) => i.clone(), None => {
                let i = cx.new(|cx| InputState::new(window, cx).placeholder(tr!("Reply…", "Trả lời…")));
                let of = id.clone();
                cx.subscribe(&i, move |v: &mut Self, i, e: &InputEvent, cx| if matches!(e, InputEvent::PressEnter { .. }) { let t = i.read(cx).value().to_string(); if !t.trim().is_empty() { v.answer(&of, t, false, cx); } }).detach();
                self.agent.replies.insert(id.clone(), i.clone());
                i
            } };
            let (r, n, s) = (i.clone(), id.clone(), id.clone());
            b = b.child(text(m.str("text").unwrap_or("").to_string(), STRONG)).child(row().flex_wrap().gap(px(6.)).children(m.arr("options").iter().filter_map(Value::as_str).enumerate().map(|(i, o)| { let (of, o2) = (id.clone(), o.to_string()); btn(sid(format!("op-{id}-{i}")), o.to_string()).on_click(cx.listener(move |v, _, _, cx| v.answer(&of, o2.clone(), false, cx))) }).collect::<Vec<_>>()))
                .child(row().gap(px(6.)).child(div().flex_1().child(Input::new(&i).small())).child(main_btn(k("rp"), tr!("Send", "Gửi")).on_click(cx.listener(move |v, _, _, cx| { let t = r.read(cx).value().to_string(); if !t.trim().is_empty() { v.answer(&s, t, false, cx); } }))).child(btn(k("sk"), tr!("Skip", "Bỏ qua")).on_click(cx.listener(move |v, _, _, cx| v.answer(&n, String::new(), true, cx)))));
        } else {
            let main = match kind { "approval" => brief(m), "task" => trf!("Sent {}: {}", "Giao {}: {}", m.str("task").unwrap_or(""), note.map_or(tr!("(task deleted)", "(task đã xóa)"), |n| n.str("text").unwrap_or(""))), _ => m.str("text").unwrap_or("").to_string() };
            b = b.child(text(main, TEXT));
            let job = m.str("job").map(|j| format!(" · {j}{}", self.jobs.iter().find(|x| x.id == j).map(|x| match x.status { "queued" => tr!(": waiting", ": đang chờ"), "running" => tr!(": capturing", ": đang chụp"), "done" => tr!(": done", ": xong"), "failed" => tr!(": failed", ": lỗi"), _ => tr!(": cancelled", ": đã hủy") }).unwrap_or(""))).unwrap_or_default();
            b = b.children(match (status, kind) { ("answered", "approval") => Some(small(trf!("Allowed on {}{job}", "Đã cho phép trên {}{job}", m.str("answer").unwrap_or("")), OK)), ("answered", _) => Some(small(trf!("You replied: {}", "Bạn trả lời: {}", m.str("answer").unwrap_or("")), OK)), ("declined", "approval") => Some(small(tr!("You declined.", "Bạn đã từ chối."), MUTED)), ("declined", _) => Some(small(tr!("You skipped this.", "Bạn đã bỏ qua."), MUTED)), ("new", _) => Some(small(tr!("Waiting for an agent", "Chờ agent nhận"), MUTED)), ("delivered", _) => Some(small(tr!("Picked up by the agent", "Agent đã nhận"), MUTED)), ("withdrawn", _) => Some(small(tr!("Withdrawn", "Đã thu hồi"), MUTED)), _ => None });
            if mine && status == "new" { let of = id.clone(); b = b.child(div().flex().child(link(k("wd"), tr!("Revoke", "Thu hồi")).text_size(px(12.)).on_click(cx.listener(move |v, _, _, cx| { let (svc, of) = (v.svc.clone(), of.clone()); v.change(cx, move |e| ops::withdraw(&svc, e, &of), |v, r, cx| { if let Err(e) = r { v.say(e.to_string(), false, cx); } v.agent_tick(cx); }); })))); }
        }
        div().flex().when(mine, |d| d.justify_end()).child(b).into_any_element()
    }
    pub fn agent_side(&self, cx: &mut Context<Self>) -> AnyElement {
        let g = &self.agent;
        let mut b = div().id("agent-side").flex_1().min_h_0().overflow_y_scroll().child(heading(format!("AGENT ({})", g.clients.len())).px(px(14.)));
        if g.clients.is_empty() { b = b.child(small(tr!("No agent has been active in the last 10 minutes.", "Chưa có agent nào hoạt động trong 10 phút qua."), MUTED).px(px(14.))); }
        for c in &g.clients { let w = truthy(c.get("waiting")); b = b.child(row().px(px(14.)).h(px(24.)).gap(px(6.)).child(div().size(px(7.)).rounded_full().bg(if w { OK } else { ACCENT })).child(line(c.str("name").unwrap_or("").to_string(), TEXT).flex_1()).child(small(if w { tr!("waiting for work", "đang chờ việc") } else { tr!("working", "đang làm") }, MUTED))); }
        for (label, l) in [(tr!("WAITING FOR YOU", "ĐANG CHỜ BẠN"), g.messages.iter().filter(|m| m.str("status") == Some("pending")).collect::<Vec<_>>()), (tr!("WAITING FOR AN AGENT", "CHỜ AGENT NHẬN"), g.messages.iter().filter(|m| m.str("from") == Some("user") && m.str("status") == Some("new")).collect())] {
            b = b.child(heading(format!("{label} ({})", l.len())).px(px(14.))).when(l.is_empty(), |b| b.child(small(tr!("Nothing here.", "Không có."), MUTED).px(px(14.))));
            for m in l { b = b.child(side_row(sid(format!("sg-{}", m.str("id").unwrap_or(""))), false).child(small(m.str("id").unwrap_or("").to_string(), MUTED)).child(line(brief(m), TEXT).flex_1().min_w_0()).on_click(cx.listener(|v, _, w, cx| v.go(Page::Agent, w, cx)))); }
        }
        b.into_any_element()
    }
}
