//! Cổng MCP của app (Streamable HTTP ở /mcp): agent xem bản đồ màn, lấy task, xin chụp, hỏi người dùng.
//!
//! Không giữ phiên: mỗi request độc lập, nên tắt/mở lại app thì agent dùng tiếp được, không phải nối lại.
//! Mọi tool nhận `project` (thư mục app agent đang làm, hoặc id) vì một app quản lý nhiều project.
use crate::path::{Paths, plan_flows};
use crate::proc::Signal;
use crate::project::{NOTE_STATUSES, NOTE_TYPES, NewNote, Project, add_note, edit, load_project, set_note_status};
use crate::registry::{Entry, list_projects};
use crate::screens::{describe_screen, project_status, run_to_text, screen_to_text, status_to_text};
use crate::service::{Asked, Service, resolve_project};
use crate::task::{next_task, resolve_task, task_context, task_to_markdown};
use crate::util::*;
use crate::versions::{Img, diff_versions, find_version, list_runs, read_run, read_shots, version_path};
use crate::files::{self, Change};
use crate::{Result, bail, graph, guide, init, kit, qc, validate};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde_json::{Map, Value, json};
use std::path::Path;
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

const WAIT_DEFAULT: f64 = 50.0; // nhiều client cắt request ở 60 giây
const WAIT_MAX: f64 = 600.0;
const VERSIONS: [&str; 5] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];

// Client có thể cắt bớt phần này (Claude Code giữ khoảng 2 KB), nên chỉ ghi điều cần để bắt đầu đúng.
pub const INSTRUCTIONS: &str = r#"Meatro Flow: an app on the user's computer that keeps the screen maps of Android/iOS/web apps, captures screens with Maestro, and is where the user hands you work.

Use it when the app you are working on is in list_projects (a sign: the code calls mflowScreen) and you: create/edit/rename/delete a screen, route, dialog or bottom sheet; add or change a button that navigates; change navigation, a deep link or the conditions to enter a screen; change an API a screen uses; are asked to fix a task (N-1); need a screenshot or are asked "how do I get to screen X".

- Always pass `project` = absolute path of the app folder you are working in. All worktrees of a repo share one map.
- The map lives outside the source code (project_status prints the folder): edit it with `read_file`, `write_file`. Do not create .mflow/ in the repo.
- The first time you touch a screen in a session: call `guide` (topic overview) and follow it. The app has no project yet and the user wants to integrate: `guide` topic setup.
- Code and map must change in the same change; run `validate` when done.
- Do not read all of screens/ or mocks/: use `find_screens`, `show_screen`.
- `capture` erases the app's data on the device; the app asks the user for permission by itself. Get the result with `wait`.
- The user says "take work from the app" / "wait for work": call `wait_for_user`, when done call `notify_user` or `resolve_task`, then `wait_for_user` again. If it times out with no work, call it again.
- To ask the user something while they are in the app: `ask_user`.
- After fixing a task call `resolve_task` (moves it to review); never mark it done yourself.
- Reply to the user in the language they write in."#;

fn text(t: impl Into<String>) -> Value { json!({ "type": "text", "text": t.into() }) }
/// Ảnh gửi cho agent: PNG, thu nhỏ để không quá nặng.
fn image(file: &Path) -> Result<Value> { Ok(json!({ "type": "image", "data": B64.encode(Img::read(file)?.shrink(1200).encode()?), "mimeType": "image/png" })) }

struct Tool { name: &'static str, global: bool, notes: Value, about: String, input: Value, required: &'static [&'static str] }
static TOOLS: LazyLock<Vec<Tool>> = LazyLock::new(|| {
    let s = |d: &str| json!({ "type": "string", "description": d });
    let one = |l: &[&str]| json!({ "type": "string", "enum": l });
    let list = |d: &str| json!({ "type": "array", "items": { "type": "string" }, "description": d });
    let flag = |d: &str| json!({ "type": "boolean", "description": d });
    let secs = json!({ "type": "number", "description": format!("Seconds to wait at most (default {WAIT_DEFAULT}, up to {WAIT_MAX}). Call again when it runs out.") });
    let ro = json!({ "readOnlyHint": true });
    let t = |name, notes: &Value, about: &str, input: Value, required| Tool { name, global: matches!(name, "list_projects" | "guide" | "init_project"), notes: notes.clone(), about: about.into(), input, required };
    let topics: Vec<&str> = guide::TOPICS.iter().map(|t| t.0).collect();
    vec![
        t("list_projects", &ro, "Projects managed by the app: id, folder, number of screens, tasks.", json!({}), &[]),
        t("guide", &ro, &format!("How to work with the screen map. Read \"overview\" before editing the first screen in a session; read other topics only when needed. {}.", guide::TOPICS.map(|(k, d)| format!("{k}: {d}")).join("; ")), json!({ "topic": one(&topics) }), &[]),
        t("init_project", &json!({ "idempotentHint": true }), "Create a project for the app whose source is at root and add it to the Meatro Flow app. The data lives outside the source; if the repo already has a project, it is reused. App type and id are read from the source, so only pass them when the tool says they are missing. Only call this when the user wants the integration; read guide \"setup\" first.",
            json!({ "root": s("Absolute path of the app folder"), "platform": one(&["android", "ios", "web"]), "appId": s("applicationId / bundle id (android, ios)"), "url": s("First page to open (web), e.g. http://localhost:5173"), "name": s("App name") }), &["root"]),
        t("project_status", &ro, "Project summary: last run, tasks to review/open, screens that need recapturing, map errors.", json!({}), &[]),
        t("find_screens", &ro, "Find screens by id, name, group, source file or button id. Without a query, lists the screens.", json!({ "query": s("e.g. checkout, \"Cart\", CartScreen.kt, btn_pay") }), &[]),
        t("show_screen", &ro, "One screen or state (cart, cart@empty): declaration file, source files, path, where it is reached from, buttons, states, APIs/mocks used, tasks.",
            json!({ "screen": s("screen id"), "image": flag("Include the screenshot"), "version": s("Screenshot version, e.g. v2 (default: latest)") }), &["screen"]),
        t("read_file", &ro, "Read one file of the map (screens/cart.yaml, screens.yaml, subflows/…, mocks/…) or list a folder. Read only the file you need to edit; use find_screens to find a screen.", json!({ "path": s("Path inside the data folder, or the full path printed by show_screen") }), &["path"]),
        t("write_file", &Value::Null, "Edit a file of the map: send content to create or overwrite the file, old + new to replace one piece, delete to remove it. Nothing is written if the syntax is invalid. If you are allowed to open the data folder directly, editing the file with your own tools works too.",
            json!({ "path": s("vd screens/cart.yaml, mocks/base/GET orders.json"), "content": s("The whole new content"), "old": s("The old text, which must appear exactly once"), "new": s("The replacement text"), "delete": flag("Delete the file") }), &["path"]),
        t("validate", &ro, "Check the screen map. Call it after every edit with the screens you just changed: reports all errors, and warnings for those screens only.",
            json!({ "screens": list("The screens you just edited (empty = all)"), "code": flag("Check ids against the source code (default true)") }), &[]),
        t("capture", &json!({ "destructiveHint": true }), "Capture screens with Maestro. Android/iOS: this erases the app's data on the device, so the app asks the user first and lets them choose the device. Put every screen you need into one call. If it does not finish within the wait time, an id is returned for wait.",
            json!({
                "screens": list("The screens/states to capture"),
                "mode": { "type": "string", "enum": ["screens", "stale", "all"], "description": "stale: only screens that need recapturing (code changed since the last capture, no screenshot, failed last run). Default: screens" },
                "build": flag("Build and install the app first (app.build). Use it when you just changed the code"), "label": s("Name of the run, e.g. \"Fix N-3\""), "reason": s("Why the capture is needed, shown to the user with the request"),
                "dryRun": flag("Only show which screens would be captured, do not run"), "seconds": secs,
            }), &[]),
        t("wait", &ro, "Wait for the result of a run (J-…), or for an answer or approval (M-…).", json!({ "id": s("J-1 or M-1"), "seconds": secs }), &["id"]),
        t("get_run", &ro, "Result of a run (default: the latest). With screen, includes that screen's failure details and the image when it stopped.", json!({ "run": s("R-…"), "screen": s("screen id") }), &[]),
        t("diff_screen", &ro, "Compare two versions of a screen's screenshot (default: previous and current): how much differs, the changed area, and a diff image in red.", json!({ "screen": s("screen id"), "a": s("vd v1"), "b": s("vd v2") }), &["screen"]),
        t("list_tasks", &ro, "Tasks/notes on screens. By default, the unfinished ones.", json!({ "screen": s("screen id"), "status": one(&NOTE_STATUSES) }), &[]),
        t("get_task", &ro, "Everything needed to fix a task: text, file:line in the code, path, image of the bug area. Without an id, takes the next task to do.", json!({ "id": s("N-1") }), &[]),
        t("create_task", &Value::Null, "Record a bug or something to fix on a screen, when the user asks for it.",
            json!({ "screen": s("screen or state id"), "text": s("Text"), "element": s("button/element id"), "type": one(&NOTE_TYPES), "region": s("Area on the image, x,y,w,h as fractions 0..1") }), &["screen", "text"]),
        t("resolve_task", &Value::Null, "Report a task as fixed: moves it to review. The user is the one who closes tasks.", json!({ "id": s("N-1"), "resolution": s("What you changed, and in which files") }), &["id", "resolution"]),
        t("wait_for_user", &Value::Null, "Wait for the user to send work or a message from the app. Returns as soon as something arrives; when the time runs out, call again if the user wants you to keep waiting.", json!({ "seconds": secs }), &[]),
        t("ask_user", &Value::Null, "Ask the user in the app when you need their decision. With options they can pick one, and can still type another answer.",
            json!({ "question": s("The question, with enough context to be understood without reading the chat"), "options": list("2–5 short choices"), "screen": s("Related screen"), "seconds": secs }), &["question"]),
        t("notify_user", &Value::Null, "Tell the user in the app: work done, a result, or where you are stuck. No answer needed.", json!({ "text": s("A short message"), "screen": s("Related screen") }), &["text"]),
    ]
});
fn schema(t: &Tool) -> Value {
    let mut props = Map::new();
    if !t.global { props.insert("project".into(), json!({ "type": "string", "description": "Absolute path of the app folder you are working in (or a project id from the app)" })); }
    props.extend(t.input.as_object().unwrap().clone());
    let required: Vec<&str> = (!t.global).then_some("project").into_iter().chain(t.required.iter().copied()).collect();
    json!({ "type": "object", "properties": props, "required": required })
}

/// (tên, mô tả, tham số)
type Prompt = (&'static str, &'static str, &'static [(&'static str, &'static str)]);
const PROMPTS: [Prompt; 5] = [
    ("setup", "Integrate Meatro Flow into the app that is open", &[("app", "android|ios|web, app id or url")]),
    ("work", "Take work from the Meatro Flow app", &[]),
    ("fix", "Fix one task (N-1) or the next one", &[("task", "N-1, empty = the next task")]),
    ("capture", "Recapture the screens that need it", &[("screens", "screen ids, empty = screens that need recapturing")]),
    ("status", "Project status", &[]),
];
fn prompt_text(name: &str, a: &Value) -> String {
    let arg = |k: &str| a.str(k).filter(|s| !s.is_empty());
    match name {
        "setup" => format!("Integrate Meatro Flow into the app in the current folder{}. Call guide topic \"setup\" and follow it.", arg("app").map(|x| format!(" ({x})")).unwrap_or_default()),
        "work" => "Take work from the Meatro Flow app for the project in the current folder: call wait_for_user, do the work, report back, then wait again. Repeat until I tell you to stop.".into(),
        "fix" => format!("Fix {} of the project in the current folder: read guide topic \"tasks\", call get_task and follow it.", arg("task").map_or("the next task".into(), |t| format!("task {t}"))),
        "capture" => format!("Recapture {} of the project in the current folder with the capture tool, then summarize which screens changed, which failed and why.", arg("screens").map_or("the screens that need it (mode stale)".into(), |s| format!("the screens {s}"))),
        _ => "Call project_status for the project in the current folder and briefly summarize what needs doing.".into(),
    }
}

/// Tool và câu lệnh mẫu, cho trang Hướng dẫn trong app.
pub fn describe() -> Value {
    let tools: Vec<Value> = TOOLS.iter().map(|t| {
        let sc = schema(t);
        let params: Vec<Value> = sc["properties"].as_object().unwrap().iter().map(|(k, p)| compact(json!({ "name": k, "description": p.str("description").unwrap_or(""), "options": p.get("enum"), "required": sc.arr("required").iter().any(|r| r == k) }))).collect();
        json!({ "name": t.name, "description": t.about, "params": params })
    }).collect();
    json!({ "tools": tools, "prompts": PROMPTS.iter().map(|p| json!({ "name": p.0, "description": p.1, "params": p.2.iter().map(|a| json!({ "name": a.0, "description": a.1 })).collect::<Vec<_>>() })).collect::<Vec<_>>() })
}

/// Tên agent hiện trên app, suy từ User-Agent (mỗi request độc lập nên không giữ được clientInfo).
pub fn agent_name(ua: &str) -> &'static str {
    let ua = ua.to_lowercase();
    let l = [("claude-code", "Claude Code"), ("claude code", "Claude Code"), ("codex", "Codex"), ("cursor", "Cursor"), ("gemini", "Gemini CLI"), ("vscode", "VS Code"), ("copilot", "VS Code"), ("windsurf", "Windsurf"), ("claude", "Claude")];
    l.iter().find(|x| ua.contains(x.0)).map_or("Agent", |x| x.1)
}

struct Env<'a> { svc: &'a Arc<Service>, e: Entry, agent: &'a str, signal: &'a Signal }
impl Env<'_> {
    fn load(&self) -> Result<Project> { load_project(&self.e.root) }

    fn run_summary(&self, p: &Project, id: &str) -> Result<String> {
        let r = read_run(p, id)?;
        let c = crate::versions::counts(r.arr("results"));
        let n = |k: &str| c.f64(k).unwrap_or(0.0) as u64;
        let failed: Vec<&Value> = r.arr("results").iter().filter(|x| x.str("status") == Some("failed")).collect();
        let mut l = vec![run_to_text(&r), String::new(), format!("{}/{} screens captured · {} changed · {} new · {} unchanged · {} failed.", n("total") - n("failed"), n("total"), n("changed"), n("new"), n("same"), n("failed"))];
        let mut miss: Vec<String> = vec![];
        for m in failed.iter().flat_map(|x| x.arr("mockMisses")) { let k = format!("{} {}", m.str("method").unwrap_or(""), m.str("path").unwrap_or("")); if !miss.contains(&k) { miss.push(k); } }
        if !miss.is_empty() { l.push(format!("APIs without a mock: {} (guide \"mocks\").", miss.join(", "))); }
        if let Some(f) = failed.first() { l.push(format!("See the image when it stopped: get_run {{ run: \"{id}\", screen: \"{}\" }}. How to read failures: guide \"capture\".", f.str("screen").unwrap_or(""))); }
        if n("changed") > 0 { l.push("See what changed: diff_screen.".into()); }
        Ok(l.join("\n"))
    }
    fn wait_job(&self, id: &str, until: Instant) -> Result<String> {
        loop {
            let Some(j) = self.svc.queue(&self.e).and_then(|q| q.get(id)) else { bail!("No job {id} (the app may have restarted). Call capture again, or see project_status.") };
            if !j.active() {
                if j.status == "failed" { return Ok(format!("{id} failed: {}\n{}", j.error.unwrap_or_default(), j.log.iter().skip(j.log.len().saturating_sub(15)).cloned().collect::<Vec<_>>().join("\n"))); }
                let cancelled = j.status == "cancelled";
                let Some(run) = &j.run_id else { return Ok(format!("{id}: {}", if cancelled { "the user cancelled it.".into() } else { j.log.back().cloned().unwrap_or_else(|| "done, no screens needed capturing.".into()) })) };
                return Ok(format!("{id}: {}.\n{}", if cancelled { "the user cancelled it partway" } else { "done" }, self.run_summary(&self.load()?, run)?));
            }
            if Instant::now() >= until || self.signal.aborted() {
                let st = if j.status == "queued" { format!("waiting for its turn{}", j.waiting_for.map(|w| format!(" ({w} is capturing)")).unwrap_or_default()) }
                    else { format!("running{}", j.progress.map(|g| format!(", {}/{} screens", g.f64("done").unwrap_or(0.0) + g.f64("failed").unwrap_or(0.0), g["total"])).unwrap_or_default()) };
                return Ok(format!("{id}: {st}. Call wait {{ id: \"{id}\" }} to keep waiting."));
            }
            self.signal.sleep(Duration::from_millis(200).min(until - Instant::now().min(until)));
        }
    }
    fn wait_message(&self, id: &str, limit: Duration) -> Result<String> {
        let until = Instant::now() + limit;
        let Some(m) = self.svc.hub.wait_answer(&self.e.id, id, limit, self.signal)? else { return Ok(format!("{id}: the user has not answered yet. Call wait {{ id: \"{id}\" }} to keep waiting, or do something else first.")) };
        let (declined, answer) = (m.str("status") == Some("declined"), m.str("answer"));
        if m.str("kind") == Some("approval") {
            if declined { return Ok(format!("{id}: the user did NOT allow the capture{}. Do not capture some other way.", answer.map(|a| format!(": {a}")).unwrap_or_default())); }
            return match m.str("job") { Some(j) => self.wait_job(j, until), None => Ok(format!("{id}: approved, but the app has restarted since. Call capture again.")) };
        }
        Ok(if declined { format!("{id}: the user skipped this question. Choose something sensible or stop, and say clearly what you chose.") } else { format!("{id}: the user answered: {}", answer.unwrap_or("")) })
    }

    fn capture(&self, a: &Value, limit: Duration) -> Result<String> {
        let p = self.load()?;
        let mode = a.str("mode").unwrap_or("screens");
        let mut asked: Vec<String> = vec![];
        for s in a.arr("screens").iter().map(text_of) {
            if !p.screens.contains_key(&s) { bail!("No screen \"{s}\"."); }
            if !asked.contains(&s) { asked.push(s); }
        }
        let ids: Vec<String> = match mode {
            "all" => { let r = Paths::new(&p); p.screens.keys().filter(|s| r.has(s)).cloned().collect() }
            "stale" => graph::stale(&p)?.keys().cloned().collect(),
            _ => asked,
        };
        if ids.is_empty() { if mode == "stale" { return Ok("No screens need recapturing.".into()); } bail!("screens is required, or mode \"stale\"/\"all\"."); }
        let (flows, skipped) = plan_flows(&p, &ids);
        if truthy(a.get("dryRun")) {
            let mut l = vec![format!("{} screens → {} flows:", ids.len(), flows.len())];
            l.extend(flows.iter().map(|f| format!("  {}", f.screens.join(", "))).chain(skipped.iter().map(|s| format!("✗ {}: {}", s.screen, s.error))));
            return Ok(l.join("\n"));
        }
        if flows.is_empty() { bail!("{}", skipped.iter().map(|s| format!("{}: {}", s.screen, s.error)).collect::<Vec<_>>().join("\n")); }
        let c = json!({ "mode": mode, "screens": (mode == "screens").then_some(&ids), "build": truthy(a.get("build")), "label": a.get("label") });
        match self.svc.request_capture(&self.e, &p, c, ids.len(), a.str("reason"), self.agent)? {
            Asked::Job(j) => self.wait_job(&j, Instant::now() + limit),
            Asked::Message(m) => self.wait_message(&m, limit),
        }
    }
    fn wait_for_user(&self, limit: Duration) -> Result<Vec<Value>> {
        self.svc.hub.seen(&self.e.id, self.agent, true);
        let l = self.svc.hub.take_new(&self.e.id, limit, self.signal);
        self.svc.hub.seen(&self.e.id, self.agent, false);
        let l = l?;
        if l.is_empty() { return Ok(vec![text("No new work. If the user wants you to wait, call wait_for_user again.")]); }
        let mut out = vec![];
        for m in &l {
            let said = m.str("text").unwrap_or("");
            let Some(id) = m.str("task") else { out.push(text(format!("Message from the user{}: {said}", m.str("screen").map(|s| format!(" (about screen {s})")).unwrap_or_default()))); continue };
            let found = edit(&self.e.root, |p| { let st = p.note(id).map(|n| n.str("status") == Some("in_progress")); if st == Some(false) { set_note_status(p, id, "in_progress")?; } Ok(st.is_some()) })?;
            if !found { out.push(text(format!("The user assigned {id}, but the task has been deleted. Skip it."))); continue; }
            out.push(text(format!("The user assigned task {id}{}. Fix it following guide \"tasks\".", if said.is_empty() { String::new() } else { format!(", and added: {said}") })));
            out.extend(task_content(&self.load()?, id)?);
        }
        out.push(text("When done, report with notify_user (or resolve_task), then call wait_for_user again."));
        Ok(out)
    }

    fn run(&self, name: &str, a: &Value) -> Result<Vec<Value>> {
        let s = |k: &str| a.str(k).filter(|s| !s.is_empty());
        let limit = Duration::from_secs_f64(a.f64("seconds").unwrap_or(WAIT_DEFAULT).clamp(0.0, WAIT_MAX));
        let hub = &self.svc.hub;
        Ok(vec![text(match name {
            "project_status" => status_to_text(&project_status(&self.load()?)?),
            "find_screens" => {
                let p = self.load()?;
                let q = s("query").unwrap_or("").trim().to_lowercase();
                let has = |v: &str| v.to_lowercase().contains(&q);
                let hit: Vec<_> = p.screens.values().filter(|s| has(&s.id) || has(&s.name) || s.group.as_deref().is_some_and(has) || s.files.iter().any(|f| has(f)) || s.actions.iter().any(|x| x.id.as_deref().is_some_and(has) || x.label.as_deref().is_some_and(has))).collect();
                if hit.is_empty() { format!("No screens match \"{}\".", s("query").unwrap_or("")) } else {
                    let mut l: Vec<String> = hit.iter().take(80).map(|s| format!("{}  {}{}  {}", s.id, s.name, s.group.as_ref().map(|g| format!("  [{g}]")).unwrap_or_default(), s.source)).collect();
                    if hit.len() > 80 { l.push(format!("… {} more screens, narrow the query.", hit.len() - 80)); }
                    l.join("\n")
                }
            }
            "show_screen" => {
                let (p, id) = (self.load()?, s("screen").unwrap_or(""));
                let mut out = vec![text(screen_to_text(&describe_screen(&p, id)?))];
                if truthy(a.get("image")) || s("version").is_some() {
                    let shots = read_shots(&p)?;
                    let e = shots.get(id);
                    let file = match (e, s("version")) {
                        (e, Some(v)) => match e.and_then(|e| find_version(e, Some(v))) { Some(v) => Some(version_path(&p, v)), None => bail!("Screen \"{id}\" has no version {v}.") },
                        (Some(e), None) => e.str("file").map(|f| p.shots_dir().join(f)),
                        _ => None,
                    };
                    out.push(match file.filter(|f| f.exists()) { Some(f) => image(&f)?, None => text("The screen has no screenshot: call capture.") });
                }
                return Ok(out);
            }
            "read_file" => files::read_file(&self.load()?, s("path").unwrap_or(""))?,
            "write_file" => {
                let c = if truthy(a.get("delete")) { Change::Delete } else { match (a.str("content"), a.str("old"), a.str("new")) {
                    (Some(t), None, _) => Change::Content(t),
                    (None, Some(o), Some(n)) => Change::Replace(o, n),
                    _ => bail!("Send content, or old and new, or delete: true."),
                } };
                files::write_file(&self.load()?, s("path").unwrap_or(""), c)?
            }
            "validate" => {
                let ids: Vec<String> = a.arr("screens").iter().map(text_of).collect();
                let (issues, hidden) = validate::validate_screens(&self.load()?, &ids, a.get("code") != Some(&json!(false)))?;
                let errors = issues.iter().filter(|i| i.error).count();
                let mut l: Vec<String> = issues.iter().map(|i| format!("{} {}{}{}", if i.error { "✗ error" } else { "! warning " }, i.screen.as_ref().map(|s| format!("[{s}] ")).unwrap_or_default(), i.message, i.file.as_ref().map(|f| format!("  ({f})")).unwrap_or_default())).collect();
                l.push(format!("{errors} errors, {} warnings{}.", issues.len() - errors, if hidden > 0 { format!(" ({hidden} warnings for other screens not shown)") } else { String::new() }));
                l.join("\n")
            }
            "capture" => self.capture(a, limit)?,
            "wait" => { let id = s("id").unwrap_or(""); if id.starts_with("J-") { self.wait_job(id, Instant::now() + limit)? } else { self.wait_message(id, limit)? } }
            "get_run" => {
                let p = self.load()?;
                let Some(id) = s("run").map(str::to_string).or_else(|| list_runs(&p, 1).first().and_then(|r| r.str("id").map(str::to_string))) else { return Ok(vec![text("No runs yet.")]) };
                let Some(screen) = s("screen") else { return Ok(vec![text(self.run_summary(&p, &id)?)]) };
                let r = read_run(&p, &id)?;
                let Some(x) = r.arr("results").iter().find(|x| x.str("screen") == Some(screen)) else { bail!("Run {id} did not capture screen \"{screen}\".") };
                let mut out = vec![text(to_pretty(x))];
                if let Some(f) = x.pointer("/failure/shot").and_then(Value::as_str).map(|f| p.runs_dir().join(f)).filter(|f| f.exists()) { out.push(image(&f)?); }
                return Ok(out);
            }
            "diff_screen" => {
                let d = diff_versions(&self.load()?, s("screen").unwrap_or(""), s("a"), s("b"), true, &[])?;
                let b = &d["box"];
                let mut out = vec![text(format!("{}: v{} → v{} · {:.2}% of pixels differ{}", s("screen").unwrap_or(""), d["from"]["v"], d["to"]["v"], d.f64("ratio").unwrap_or(0.0) * 100.0,
                    if b.is_null() { String::new() } else { format!(" · changed area x={}, y={}, w={}, h={} (fractions 0..1)", b["x"], b["y"], b["w"], b["h"]) }))];
                if let Some(f) = d.str("image").map(Path::new).filter(|f| f.exists()) { out.push(image(f)?); }
                return Ok(out);
            }
            "list_tasks" => {
                let p = self.load()?;
                let l: Vec<String> = p.notes.iter().filter(|n| s("screen").is_none_or(|x| n.str("screen") == Some(x)) && s("status").map_or(n.str("status") != Some("done"), |x| n.str("status") == Some(x))).map(|n| {
                    let g = |k: &str| n.str(k).unwrap_or("");
                    format!("{} [{}] {} · {}{} · {}: {}", g("id"), g("status"), g("type"), n.str("screen").map_or_else(|| format!("EVD image {}", g("image")), str::to_string), n.str("element").map(|e| format!(" › {e}")).unwrap_or_default(), g("author"), g("text"))
                }).collect();
                if l.is_empty() { "No tasks.".into() } else { l.join("\n") }
            }
            "get_task" => {
                let p = self.load()?;
                let id = s("id").map(str::to_string).or_else(|| next_task(&p, None, None).and_then(|n| n.str("id").map(str::to_string)));
                return match id { Some(id) => task_content(&p, &id), None => Ok(vec![text("No open tasks left.")]) };
            }
            "create_task" => {
                let mut a = a.clone();
                a["author"] = json!(self.agent);
                let n = edit(&self.e.root, |p| add_note(p, NewNote::from_json(&a)))?;
                format!("Created {} for screen {}.", n.str("id").unwrap_or(""), n.str("screen").unwrap_or(""))
            }
            "resolve_task" => {
                let n = edit(&self.e.root, |p| resolve_task(p, s("id").unwrap_or(""), s("resolution").unwrap_or(""), Some(self.agent)))?;
                let id = n.str("id").unwrap_or("");
                hub.notify(&self.e.id, json!({ "text": format!("Fixed {id}: {}", n.str("resolution").unwrap_or("")), "task": id, "screen": n.get("screen"), "agent": self.agent }))?;
                format!("{id} → review.")
            }
            "wait_for_user" => return self.wait_for_user(limit),
            "ask_user" => {
                let q = s("question").unwrap_or("").trim();
                if q.is_empty() { bail!("A question is required."); }
                let opts: Vec<String> = a.arr("options").iter().take(6).map(text_of).collect();
                let m = hub.ask(&self.e.id, json!({ "kind": "question", "text": q, "options": (!opts.is_empty()).then_some(opts), "screen": s("screen"), "agent": self.agent }))?;
                self.wait_message(m.str("id").unwrap_or(""), limit)?
            }
            "notify_user" => { hub.notify(&self.e.id, json!({ "text": s("text").unwrap_or("").trim(), "screen": s("screen"), "agent": self.agent }))?; "Reported in the app.".into() }
            _ => bail!("No tool {name}."),
        })])
    }
}

fn task_content(p: &Project, id: &str) -> Result<Vec<Value>> {
    let c = task_context(p, id)?;
    let mut out = vec![text(task_to_markdown(&c, &p.root, true))];
    let file = |v: &Value, k: &str| v.str(k).map(|f| Path::new(f).to_path_buf()).filter(|f| f.exists());
    // Lỗi khoanh trên ảnh QC: gửi ảnh đó trước. JPEG/WebP gửi nguyên file nếu không quá nặng.
    let q = &c["qc"];
    if let Some(f) = file(q, "crop") {
        out.push(image(&f)?);
        if let Some(f) = file(q, "annotated") { out.push(image(&f)?); }
    } else if q.get("from").is_none_or(Value::is_null) && let Some(f) = file(q, "file") && std::fs::metadata(&f)?.len() < 3 << 20 && let Some((false, mime)) = qc::media_of(&f.to_string_lossy()) {
        out.push(json!({ "type": "image", "data": B64.encode(std::fs::read(&f)?), "mimeType": mime }));
    }
    let i = &c["images"];
    if let Some(f) = file(i, "crop") { out.push(image(&f)?); }
    if let Some(f) = file(i, "annotated").or_else(|| file(i, "screenshot")) { out.push(image(&f)?); }
    Ok(out)
}

fn global(name: &str, a: &Value) -> Result<String> {
    match name {
        "list_projects" => {
            let l = list_projects();
            if l.is_empty() { return Ok("The app has no projects yet. Call init_project with the app folder.".into()); }
            Ok(l.iter().map(|p| format!("{}  {}  {}{}", p.id, p.name, p.root.display(), if p.missing() { "  (data is gone)" } else { "" })).collect::<Vec<_>>().join("\n"))
        }
        "guide" => guide::read_guide(a.str("topic").unwrap_or("overview"), false),
        _ => {
            let root = Path::new(a.str("root").unwrap_or(""));
            if !root.is_absolute() { bail!("root must be an absolute path."); }
            let r = init::init_project(root, a.str("platform"), a.str("appId"), a.str("url"), a.str("name"))?;
            Ok(format!("Data: {}\n{}\n\nNext: {}\nThen declare the screens following guide \"setup\", and check with validate {{ code: true }}.", r.dir.display(), r.files.iter().map(|(f, new)| format!("{} {f}", if *new { "+" } else { "= unchanged" })).collect::<Vec<_>>().join("\n"), r.next[0]))
        }
    }
}
fn call(svc: &Arc<Service>, p: &Value, agent: &str, signal: &Signal) -> Result<Vec<Value>> {
    let name = p.str("name").unwrap_or("");
    let a = p.get("arguments").cloned().unwrap_or_else(|| json!({}));
    let Some(t) = TOOLS.iter().find(|t| t.name == name) else { bail!("No tool {name}.") };
    let missing: Vec<&str> = t.required.iter().copied().filter(|k| a.get(*k).is_none_or(|v| v.is_null() || v.as_str() == Some(""))).collect();
    if !missing.is_empty() { bail!("Missing parameters: {}.", missing.join(", ")); }
    if t.global { return Ok(vec![text(global(name, &a)?)]); }
    let e = resolve_project(a.str("project"))?;
    svc.hub.seen(&e.id, agent, false);
    Env { svc, e, agent, signal }.run(name, &a)
}

/// Trả lời một tin JSON-RPC. None: tin báo, không cần trả lời. Có thể chờ lâu (tool wait), gọi ở luồng riêng.
pub fn answer(svc: &Arc<Service>, m: &Value, agent: &str, signal: &Signal) -> Option<Value> {
    let id = m.get("id").filter(|i| !i.is_null())?;
    let empty = json!({});
    let p = m.get("params").unwrap_or(&empty);
    let ok = |r: Value| Some(json!({ "jsonrpc": "2.0", "id": id, "result": r }));
    let err = |code: i32, msg: String| Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": msg } }));
    match m.str("method").unwrap_or("") {
        "initialize" => {
            let v = p.str("protocolVersion").filter(|v| VERSIONS.contains(v)).unwrap_or(VERSIONS[0]);
            ok(json!({ "protocolVersion": v, "capabilities": { "tools": {}, "prompts": {} }, "serverInfo": { "name": "meatro-flow", "version": kit::VERSION }, "instructions": INSTRUCTIONS }))
        }
        "ping" => ok(json!({})),
        "tools/list" => ok(json!({ "tools": TOOLS.iter().map(|t| compact(json!({ "name": t.name, "description": t.about, "annotations": t.notes, "inputSchema": schema(t) }))).collect::<Vec<_>>() })),
        "tools/call" => {
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| call(svc, p, agent, signal))).unwrap_or_else(|_| Err(crate::anyhow!("Internal mflow error (panic).")));
            ok(match r { Ok(c) => json!({ "content": c }), Err(e) => json!({ "content": [text(e.to_string())], "isError": true }) })
        }
        "prompts/list" => ok(json!({ "prompts": PROMPTS.iter().map(|p| json!({ "name": p.0, "description": p.1, "arguments": p.2.iter().map(|a| json!({ "name": a.0, "description": a.1, "required": false })).collect::<Vec<_>>() })).collect::<Vec<_>>() })),
        "prompts/get" => {
            let name = p.str("name").unwrap_or("");
            match PROMPTS.iter().find(|x| x.0 == name) {
                Some(x) => ok(json!({ "description": x.1, "messages": [{ "role": "user", "content": text(prompt_text(name, p.get("arguments").unwrap_or(&empty))) }] })),
                None => err(-32602, format!("No prompt {name}.")),
            }
        }
        x => err(-32601, format!("Method not found: {x}")),
    }
}
