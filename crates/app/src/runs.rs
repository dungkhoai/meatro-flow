//! Trang Lượt chụp: job đang chạy, kết quả từng màn của một lượt, và panel dưới (vấn đề, log).
use crate::app::{AppView, Bottom, Page};
use crate::data::{Data, run_name};
use crate::tasks::side_row;
use crate::ui::*;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use mflow_core::jobs::{Job, Mode};
use mflow_core::ops::{self, Op};
use mflow_core::project::NewNote;
use mflow_core::util::{Json, parse_time, truthy};
use serde_json::Value;
use std::sync::Arc;

fn kinds() -> [(&'static str, &'static str, Color); 4] { [("failed", tr!("Failed", "Lỗi"), DANGER), ("changed", tr!("Changed", "Đổi"), ACCENT), ("new", tr!("New", "Mới"), OK), ("same", tr!("Unchanged", "Giữ nguyên"), MUTED)] }
fn job_name(j: &Job) -> String { j.label.clone().unwrap_or_else(|| match j.mode { Mode::Screens => tr!("Selected screens", "Màn đã chọn"), Mode::Stale => tr!("Screens that need recapture", "Màn cần chụp lại"), Mode::All => tr!("All screens", "Tất cả màn"), Mode::Open => tr!("Open screen on device", "Mở màn trên máy") }.into()) }
fn job_state(s: &str) -> &str { match s { "queued" => tr!("waiting", "đang chờ"), "running" => tr!("running", "đang chạy"), "done" => tr!("done", "xong"), "failed" => tr!("failed", "lỗi"), "cancelled" => tr!("cancelled", "đã hủy"), s => s } }

impl AppView {
    pub fn show_run(&mut self, id: Option<String>, window: &mut Window, cx: &mut Context<Self>) { (self.run_id, self.run, self.run_filter) = (id, None, None); if self.page == Page::Runs { self.load_run(cx); } else { self.go(Page::Runs, window, cx); } cx.notify(); }
    pub fn load_run(&mut self, cx: &mut Context<Self>) {
        let (Some(e), Some(d)) = (&self.current, &self.data) else { return };
        let Some(id) = self.run_id.clone().or_else(|| d.runs.first().and_then(|r| r.str("id")).map(str::to_string)) else { self.run = None; return };
        let (e, want) = (e.clone(), id.clone());
        self.act(cx, move || ops::read_run(&e, &id), move |v, r, cx| match r {
            Ok(r) => if v.run_id.as_ref().is_none_or(|i| *i == want) { v.run = Some(Arc::new(r)); },
            Err(e) => { v.run_id = None; v.say(e.to_string(), false, cx); }
        });
    }
    pub fn job_card(&self, j: &Job, d: &Data, cx: &mut Context<Self>) -> AnyElement {
        let (id, log) = (j.id.clone(), j.id.clone());
        let p = j.progress.as_ref();
        let (done, total) = p.map_or((0, 0), |p| (count(p, "/done") + count(p, "/failed"), count(p, "/total")));
        let now: Vec<&str> = p.map_or(vec![], |p| p.arr("current").iter().filter_map(Value::as_str).map(|x| if x == "build" { tr!("building the app", "build app") } else { d.name(x) }).collect());
        let state = match j.status { "queued" => j.waiting_for.as_ref().map_or(tr!("waiting", "đang chờ").into(), |w| trf!("waiting for {w} to finish capturing", "chờ {w} chụp xong")), s => job_state(s).to_string() };
        col().p(px(12.)).mb(px(10.)).gap(px(6.)).rounded(px(6.)).bg(SURFACE).border_1().border_color(if j.status == "failed" { DANGER } else if j.active() { ACCENT } else { BORDER })
            .child(row().gap(px(8.)).child(text(format!("{} · {}", j.id, job_name(j)), STRONG).font_weight(FontWeight::SEMIBOLD)).child(small(state, MUTED)).when(j.build, |b| b.child(chip(tr!("builds first", "build trước"), MUTED))).when(j.source == "agent", |b| b.child(chip(tr!("requested by an agent", "agent xin chụp"), ACCENT))).children((!j.devices.is_empty()).then(|| mono(j.devices.join(", "), MUTED))).child(grow())
                .child(btn(sid(format!("log-{id}")), tr!("View log", "Xem log")).on_click(cx.listener(move |v, _, _, cx| { v.log_job = Some(log.clone()); v.bottom = Some(Bottom::Log); cx.notify(); })))
                .when(j.active(), |b| b.child(danger_btn(sid(format!("stop-{id}")), tr!("Cancel", "Hủy")).on_click(cx.listener(move |v, _, _, cx| v.cancel_job(&id, cx))))))
            .children(j.screens.as_ref().map(|l| small(trf!("{} screen‹s›: {}{}", "{} màn: {}{}", l.len(), l.iter().take(8).map(|x| d.name(x)).collect::<Vec<_>>().join(", "), if l.len() > 8 { "…" } else { "" }), MUTED)))
            .when(total > 0, |b| b.child(div().h(px(4.)).w_full().rounded(px(2.)).bg(LINE).child(div().h_full().rounded(px(2.)).bg(SOLID).w(relative(done as f32 / total as f32)))).child(small(trf!("{done}/{total} screens{}{}", "{done}/{total} màn{}{}", p.map(|p| count(p, "/failed")).filter(|n| *n > 0).map(|n| trf!(" · {n} failed", " · {n} lỗi")).unwrap_or_default(), if now.is_empty() || !j.active() { String::new() } else { trf!(" · now: {}", " · đang chạy: {}", now.join(", ")) }), TEXT)))
            .children(j.error.clone().map(|e| small(e, DANGER))).into_any_element()
    }
    pub fn runs_page(&mut self, d: &Arc<Data>, width: f32, cx: &mut Context<Self>) -> AnyElement {
        let bar = page_bar().child(page_title(tr!("Runs", "Lượt chụp"))).child(grow()).child(btn("r-clean", tr!("Free up space…", "Dọn dung lượng…")).on_click(cx.listener(|v, _, w, cx| v.command("clean", w, cx)))).child(self.capture_btn(d, cx));
        let body = self.runs_body(d, width, cx);
        col().flex_1().min_w_0().min_h_0().child(bar).child(body).into_any_element()
    }
    fn runs_body(&mut self, d: &Arc<Data>, width: f32, cx: &mut Context<Self>) -> AnyElement {
        let mut b = col().flex_none().px(px(14.)).pt(px(12.));
        // Job đang chạy, và job lỗi gần nhất vì có thể không tạo ra lượt chụp nào.
        let jobs: Vec<Job> = self.jobs.iter().enumerate().filter(|(i, j)| j.active() || (*i == 0 && j.status == "failed")).map(|x| x.1.clone()).collect();
        for j in &jobs { b = b.child(self.job_card(j, d, cx)); }
        if d.runs.is_empty() { return b.child(text(tr!("No runs yet.", "Chưa có lượt chụp nào."), STRONG)).child(text(tr!("Each run compares new screenshots with the previous ones and shows which screens changed and which could not be reached.", "Mỗi lượt so ảnh mới với bản trước, cho biết màn nào đổi và màn nào không vào được."), MUTED).py(px(6.))).child(no_capture(main_btn("r-first", tr!("Recapture…", "Chụp lại…")), self.client()).on_click(cx.listener(|v, _, w, cx| v.ask_capture(None, false, w, cx)))).into_any_element(); }
        let Some(r) = self.run.clone() else { return b.child(text(tr!("Loading…", "Đang đọc…"), MUTED)).into_any_element() };
        let secs = r.str("startedAt").and_then(parse_time).zip(r.str("finishedAt").and_then(parse_time)).map(|(a, b)| (b - a).num_seconds().max(1));
        let git = r.get("git").filter(|g| g.is_object()).map(|g| format!(" · {}@{}{}", g.str("branch").unwrap_or(""), g.str("commit").unwrap_or(""), if truthy(g.get("dirty")) { tr!(" · uncommitted changes", " · có sửa chưa commit") } else { "" })).unwrap_or_default();
        b = b.child(title(run_name(&r).to_string())).child(small(format!("{} · {}{git}{}", when_text(r.str("startedAt")), if truthy(r.get("cancelled")) { tr!("cancelled", "đã hủy").into() } else { secs.map_or(tr!("running", "đang chạy").into(), |s| trf!("{s} second‹s›", "{s} giây")) }, r.str("device").map(|d| format!(" · {d}")).unwrap_or_default()), MUTED).pb(px(8.)));
        let all = r.arr("results");
        let n = |k: &str| all.iter().filter(|x| x.str("status") == Some(k)).count();
        b = b.child(row().flex_wrap().gap(px(6.)).pb(px(12.)).child(pill("run-all", trf!("All {}", "Tất cả {}", all.len()), self.run_filter.is_none()).on_click(cx.listener(|v, _, _, cx| { v.run_filter = None; cx.notify(); }))).children(kinds().into_iter().filter(|k| n(k.0) > 0).map(|(k, l, _)| pill(k, format!("{l} {}", n(k)), self.run_filter == Some(k)).on_click(cx.listener(move |v, _, _, cx| { v.run_filter = Some(k); cx.notify(); }))).collect::<Vec<_>>()));
        // Lỗi và đổi lên đầu.
        let mut list: Vec<&Value> = all.iter().filter(|x| self.run_filter.is_none_or(|f| x.str("status") == Some(f))).collect();
        list.sort_by_key(|x| kinds().iter().position(|k| x.str("status") == Some(k.0)));
        let failed: Vec<(String, String, String)> = list.iter().filter_map(|x| Some((format!("runs/{}", at(x, "/failure/shot")?.split('/').map(mflow_core::graph::encode).collect::<Vec<_>>().join("/")), trf!("{} · at failure", "{} · lúc lỗi", d.name(x.str("screen")?)), x.str("error").unwrap_or("").to_string()))).collect();
        // Mỗi màn một ô, chỉ vẽ các hàng đang thấy.
        let cols = (((width - 28. + 12.) / 302.).floor() as usize).max(1);
        let ids: Vec<usize> = list.iter().filter_map(|x| all.iter().position(|y| std::ptr::eq(*x, y))).collect();
        let key = format!("{:?} {:?} {cols} {}", r.str("id"), self.run_filter, ids.len());
        self.run_rows = ids.chunks(cols).map(<[usize]>::to_vec).collect();
        if self.run_key != key { self.run_key = key; self.run_list.reset(self.run_rows.len()); }
        let (d, r) = (d.clone(), r.clone());
        let grid = gpui_kit::list(self.run_list.clone(), cx.processor(move |v: &mut Self, k: usize, _, cx| {
            let Some(l) = v.run_rows.get(k).cloned() else { return div().into_any_element() };
            let all = r.arr("results");
            let cards: Vec<_> = l.iter().filter_map(|i| all.get(*i)).map(|x| v.result_card(&d, &r, x, &failed, cx)).collect();
            // Hàng cuối thiếu ô thì chừa chỗ để các ô vẫn thẳng cột.
            div().flex().w_full().gap(px(12.)).px(px(14.)).pt(px(12.)).children(cards).children((l.len()..cols).map(|_| div().flex_1().min_w_0())).into_any_element()
        })).flex_1().min_h_0();
        col().flex_1().min_w_0().min_h_0().child(b.border_b_1().border_color(LINE)).child(grid).into_any_element()
    }
    fn result_card(&mut self, d: &Arc<Data>, run: &Arc<Value>, x: &Value, failed: &[(String, String, String)], cx: &mut Context<Self>) -> AnyElement {
        let id = x.str("screen").unwrap_or("").to_string();
        let k = |a: &str| sid(format!("{a}-{id}"));
        let status = x.str("status").unwrap_or("");
        let (_, label, color) = kinds().iter().find(|k| k.0 == status).copied().unwrap_or(("", "", MUTED));
        let s = d.screen(&id);
        let ver = |v: &Value| s.and_then(|s| s.pointer("/shot/versions")).and_then(Value::as_array).and_then(|l| l.iter().find(|y| y["v"] == *v)).and_then(|y| y.str("url")).map(str::to_string);
        let (w, h) = match (d.web, status == "changed") { (true, true) => (118., 76.), (true, false) => (240., 152.), _ => (104., 220.) };
        let to = id.clone();
        let mut left = col().w_full().gap(px(5.)).child(row().gap(px(7.)).child(chip(label, color)).child(self.link_to(k("go"), d.name(&id).to_string(), to, cx).flex_1().min_w_0().overflow_hidden().whitespace_nowrap().text_ellipsis())
            .when(status == "changed", |b| b.child(small(trf!("{} different", "khác {}", pct(x.pointer("/diff/ratio").and_then(Value::as_f64).unwrap_or(0.))), MUTED).flex_none())).when(matches!(status, "same" | "new"), |b| b.child(small(format!("v{}", x["v"]), MUTED).flex_none())))
            .when(truthy(x.get("retried")), |b| b.child(row().child(chip(if status == "failed" { tr!("failed again on retry", "lỗi cả lần chạy lại") } else { tr!("flaky: failed once, passed on retry", "chập chờn: lần đầu lỗi, chạy lại thì qua") }, WARN))));
        if status == "failed" {
            left = left.child(text(x.str("error").unwrap_or("").to_string(), DANGER)).children(at(x, "/failure/step").map(|s| mono(trf!("Failed step: {s}", "Bước lỗi: {s}"), MUTED))).children(x.str("path").map(|p| small(trf!("Path: {p}", "Đường đi: {p}"), MUTED)));
            let key = format!("{}/{id}", run.str("id").unwrap_or(""));
            let (r, y, key2) = (run.clone(), x.clone(), key.clone());
            left = left.child(row().child(match self.made.get(&key) { Some(n) => small(trf!("Created {n}", "Đã tạo {n}"), MUTED).into_any_element(), None => btn(k("mk"), tr!("Create task", "Tạo task")).on_click(cx.listener(move |v, _, _, cx| v.task_from_failure(&r, &y, key2.clone(), cx))).into_any_element() }));
        }
        let mut right = row().w_full().justify_center().gap(px(6.));
        if status == "changed" && let (Some(a), Some(b)) = (ver(&x["from"]), ver(&x["v"])) {
            let (s, va, vb) = (id.clone(), x["from"].as_u64(), x["v"].as_u64());
            right = right.child(row().id(k("cmp")).role(Role::Button).aria_label(trf!("Compare {}", "So sánh {}", d.name(&id))).gap(px(6.)).cursor_pointer().child(self.thumb(Some(&a), w, h, cx)).child(text("→", MUTED)).child(self.thumb(Some(&b), w, h, cx)).on_click(cx.listener(move |v, _, _, cx| v.open_compare(&s, va, vb, None, cx))));
        } else if status == "failed" && let Some(u) = at(x, "/failure/shot") {
            let name = trf!("{} · at failure", "{} · lúc lỗi", d.name(&id));
            let (i, l) = (failed.iter().position(|f| f.1 == name).unwrap_or(0), failed.to_vec());
            let u = format!("runs/{}", u.split('/').map(mflow_core::graph::encode).collect::<Vec<_>>().join("/"));
            right = right.child(div().id(k("img")).role(Role::Button).aria_label(tr!("View image at failure", "Xem ảnh lúc lỗi")).cursor_pointer().child(self.thumb(Some(&u), w, h, cx)).on_click(cx.listener(move |v, _, _, cx| v.show_image(l.clone(), i, cx))));
        } else if let Some(u) = ver(&x["v"]).filter(|_| status == "new") {
            let item = vec![(u.clone(), format!("{} · v{}", d.name(&id), x["v"]), String::new())];
            right = right.child(div().id(k("img")).cursor_pointer().child(self.thumb(Some(&u), w, h, cx)).on_click(cx.listener(move |v, _, _, cx| v.show_image(item.clone(), 0, cx))));
        }
        col().flex_1().min_w_0().p(px(10.)).gap(px(10.)).rounded(px(6.)).bg(SURFACE).border_1().border_color(if status == "failed" { DANGER } else { BORDER }).child(left).when(status != "same", |b| b.child(right)).into_any_element()
    }
    pub fn link_to(&self, k: ElementId, label: String, to: String, cx: &mut Context<Self>) -> Stateful<Div> { link(k, label).on_click(cx.listener(move |v, _, w, cx| v.select(&to, w, cx))) }
    /// Ghi lỗi đường đi thành task, gắn vào màn đang kẹt.
    fn task_from_failure(&mut self, run: &Value, x: &Value, key: String, cx: &mut Context<Self>) {
        let Some(d) = self.data.clone() else { return };
        let id = x.str("screen").unwrap_or("");
        let ready = at(x, "/failure/stuckAt/kind") == Some("ready");
        let place = at(x, if ready { "/failure/stuckAt/to" } else { "/failure/stuckAt/from" }).filter(|s| d.screen(s).is_some()).unwrap_or(id).to_string();
        let n = NewNote {
            screen: Some(place), kind: Some("bug".into()), element: at(x, if ready { "/failure/stuckAt/ready" } else { "/failure/stuckAt/action" }).map(str::to_string), author: self.store.str("author").map(str::to_string),
            text: trf!("Could not reach screen {} ({id}) in run {}: {}{}", "Không chạy tới được màn {} ({id}) ở lượt {}: {}{}", d.name(id), run_name(run), x.str("error").unwrap_or(""), at(x, "/failure/step").map(|s| trf!("\nFailed step: {s}", "\nBước lỗi: {s}")).unwrap_or_default()), ..Default::default()
        };
        self.change(cx, move |e| ops::run(e, Op::AddNote(n)), move |v, r, cx| match r { Ok(n) => { v.made.insert(key, n.str("id").unwrap_or("").into()); } Err(e) => v.say(e.to_string(), false, cx) });
    }
    pub fn run_side(&self, d: &Arc<Data>, cx: &mut Context<Self>) -> AnyElement {
        let cur = self.run_id.as_deref().or(d.runs.first().and_then(|r| r.str("id"))).map(str::to_string);
        div().id("run-side").flex_1().min_h_0().overflow_y_scroll().when(d.runs.is_empty(), |b| b.child(text(tr!("No runs yet.", "Chưa có lượt chụp nào."), MUTED).px(px(14.)))).children(d.runs.iter().map(|r| {
            let id = r.str("id").unwrap_or("").to_string();
            let n = |k: &str| count(r, &format!("/counts/{k}"));
            side_row(sid(format!("run-{id}")), cur.as_deref() == Some(&id)).h_auto().py(px(5.)).flex_col().items_start().gap(px(2.)).child(line(run_name(r).to_string(), STRONG).w_full()).child(line(format!("{}{}", when_text(r.str("startedAt")), at(r, "/git/branch").map(|b| format!(" · {b}")).unwrap_or_default()), MUTED).w_full().text_size(px(11.5)))
                .child(row().gap(px(4.)).children(kinds().iter().filter(|k| k.0 != "same" && n(k.0) > 0).map(|(k, l, c)| chip(format!("{} {}", n(k), l.to_lowercase()), *c))).when(n("same") > 0, |b| b.child(small(trf!("{} unchanged", "{} giữ nguyên", n("same")), MUTED).text_size(px(11.)))))
                .on_click(cx.listener(move |v, _, w, cx| v.show_run(Some(id.clone()), w, cx)))
        })).into_any_element()
    }

    // ---------- panel dưới ----------
    pub fn bottom_panel(&mut self, d: &Arc<Data>, tab_: Bottom, cx: &mut Context<Self>) -> AnyElement {
        let bad = d.problems();
        let tabs = [(Bottom::Problems, trf!("Problems ({})", "Vấn đề ({})", bad.len()), "b-problems"), (Bottom::Log, tr!("Capture log", "Log chụp").into(), "b-log")].map(|(t, l, k)| tab(k, l, tab_ == t).on_click(cx.listener(move |v, _, _, cx| { v.bottom = Some(t); cx.notify(); })));
        let body = match tab_ {
            Bottom::Problems => div().id("problems").flex_1().min_h_0().overflow_y_scroll().when(bad.is_empty(), |b| b.child(text(tr!("No problems in the screen map.", "Không có vấn đề nào trong bản đồ màn hình."), MUTED).p(px(12.)))).children(bad.into_iter().enumerate().map(|(i, (error, s, msg, from))| {
                let s = s.map(str::to_string);
                let place = s.as_ref().map(|s| format!("{} · ", d.name(s))).unwrap_or_default();
                side_row(("problem", i).into(), false).h_auto().py(px(4.)).items_start().child(icon(if error { "circle-x" } else { "triangle-alert" }).size(px(14.)).flex_none().mt(px(2.)).text_color(if error { DANGER } else { WARN })).child(text(msg, TEXT).flex_1().min_w_0()).child(small(format!("{place}{from}"), MUTED).flex_none().max_w(px(320.)))
                    .on_click(cx.listener(move |v, _, w, cx| if let Some(s) = &s { v.select(s, w, cx); }))
            })).into_any_element(),
            Bottom::Log => {
                let j = self.log_job.as_ref().and_then(|i| self.jobs.iter().find(|j| j.id == *i)).or(self.running()).or(self.jobs.first()).cloned();
                match j {
                    None => text(tr!("No runs since the app was opened. Build and capture logs appear here.", "Chưa có lượt chụp nào từ khi mở app. Log build và chụp sẽ hiện ở đây."), MUTED).p(px(12.)).into_any_element(),
                    Some(j) => {
                        let picks: Vec<_> = self.jobs.iter().take(8).map(|x| { let id = x.id.clone(); pill(sid(format!("lg-{id}")), format!("{} · {}", x.id, job_state(x.status)), x.id == j.id).on_click(cx.listener(move |v, _, _, cx| { v.log_job = Some(id.clone()); cx.notify(); })) }).collect();
                        let stop = j.id.clone();
                        // Đang chạy thì bám theo dòng cuối.
                        if j.active() { self.log_scroll.scroll_to_bottom(); }
                        col().flex_1().min_h_0().child(row().flex_none().gap(px(5.)).px(px(12.)).py(px(5.)).children(picks).child(grow()).when(j.active(), |b| b.child(danger_btn("log-stop", tr!("Cancel", "Hủy")).on_click(cx.listener(move |v, _, _, cx| v.cancel_job(&stop, cx))))))
                            .child(div().id("log").flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.log_scroll).px(px(12.)).pb(px(8.)).when(j.log.is_empty(), |b| b.child(text(tr!("No log yet.", "Chưa có log."), MUTED))).children(j.log.iter().map(|l| mono(l.clone(), TEXT).line_height(px(17.))))).into_any_element()
                    }
                }
            }
        };
        col().flex_none().h(px(self.store.f32("bottomH", 210.).clamp(90., 600.))).bg(CHROME).border_t_1().border_color(LINE).child(row().flex_none().px(px(6.)).children(tabs).child(grow()).child(icon_btn("b-close", "x", tr!("Close panel (Ctrl+J)", "Đóng panel (Ctrl+J)")).on_click(cx.listener(|v, _, _, cx| { v.bottom = None; cx.notify(); })))).child(body).into_any_element()
    }
}
