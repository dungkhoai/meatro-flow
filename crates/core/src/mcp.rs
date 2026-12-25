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
pub const INSTRUCTIONS: &str = r#"Meatro Flow: app trên máy người dùng, quản lý bản đồ màn hình của các app Android/iOS/web, chụp màn bằng Maestro, và là nơi người dùng giao việc cho bạn.

Dùng khi app bạn đang làm có trong list_projects (dấu hiệu: code gọi mflowScreen) và bạn: tạo/sửa/đổi tên/xóa màn hình, route, dialog, bottom sheet; thêm hoặc đổi nút gây chuyển màn; đổi điều hướng, deep link, điều kiện vào màn; đổi API của màn; được giao sửa task (N-1); cần ảnh màn hình hoặc hỏi "màn X vào từ đâu".

- Luôn truyền `project` = đường dẫn tuyệt đối thư mục app bạn đang làm. Mọi worktree của một repo dùng chung một bản đồ.
- Bản đồ nằm ngoài source code (project_status in ra thư mục): sửa bằng `read_file`, `write_file`. Không tạo .mflow/ trong repo.
- Lần đầu trong phiên có sửa màn hình: gọi `guide` (topic overview) rồi làm theo. App chưa có project và người dùng muốn tích hợp: `guide` topic setup.
- Code và bản đồ phải đổi trong cùng một thay đổi; sửa xong thì `validate`.
- Không đọc cả screens/ hay mocks/: dùng `find_screens`, `show_screen`.
- `capture` xóa dữ liệu app trên thiết bị; app tự xin phép người dùng. Kết quả lấy bằng `wait`.
- Người dùng bảo "nhận việc từ app" / "chờ việc": gọi `wait_for_user`, làm xong thì `notify_user` hoặc `resolve_task`, rồi gọi lại `wait_for_user`. Hết giờ mà chưa có việc thì gọi lại.
- Hỏi người dùng khi họ đang ở app: `ask_user`.
- Sửa xong task thì `resolve_task` (sang chờ kiểm tra); không tự coi là xong."#;

fn text(t: impl Into<String>) -> Value { json!({ "type": "text", "text": t.into() }) }
/// Ảnh gửi cho agent: PNG, thu nhỏ để không quá nặng.
fn image(file: &Path) -> Result<Value> { Ok(json!({ "type": "image", "data": B64.encode(Img::read(file)?.shrink(1200).encode()?), "mimeType": "image/png" })) }

struct Tool { name: &'static str, global: bool, notes: Value, about: String, input: Value, required: &'static [&'static str] }
static TOOLS: LazyLock<Vec<Tool>> = LazyLock::new(|| {
    let s = |d: &str| json!({ "type": "string", "description": d });
    let one = |l: &[&str]| json!({ "type": "string", "enum": l });
    let list = |d: &str| json!({ "type": "array", "items": { "type": "string" }, "description": d });
    let flag = |d: &str| json!({ "type": "boolean", "description": d });
    let secs = json!({ "type": "number", "description": format!("Chờ tối đa bao nhiêu giây (mặc định {WAIT_DEFAULT}, tối đa {WAIT_MAX}). Hết giờ thì gọi lại.") });
    let ro = json!({ "readOnlyHint": true });
    let t = |name, notes: &Value, about: &str, input: Value, required| Tool { name, global: matches!(name, "list_projects" | "guide" | "init_project"), notes: notes.clone(), about: about.into(), input, required };
    let topics: Vec<&str> = guide::TOPICS.iter().map(|t| t.0).collect();
    vec![
        t("list_projects", &ro, "Các project app đang quản lý: id, thư mục, số màn, task.", json!({}), &[]),
        t("guide", &ro, &format!("Hướng dẫn làm việc với bản đồ màn hình. Đọc \"overview\" trước khi sửa màn đầu tiên trong phiên; mục khác chỉ đọc khi cần. {}.", guide::TOPICS.map(|(k, d)| format!("{k}: {d}")).join("; ")), json!({ "topic": one(&topics) }), &[]),
        t("init_project", &json!({ "idempotentHint": true }), "Tạo project cho app có source ở root và thêm vào app Meatro Flow. Dữ liệu nằm ngoài source, repo đã có project thì dùng lại. Loại app và id tự đọc từ source, chỉ truyền khi tool báo thiếu. Chỉ gọi khi người dùng muốn tích hợp; đọc guide \"setup\" trước.",
            json!({ "root": s("Đường dẫn tuyệt đối thư mục app"), "platform": one(&["android", "ios", "web"]), "appId": s("applicationId / bundle id (android, ios)"), "url": s("Trang mở đầu tiên (web), vd http://localhost:5173"), "name": s("Tên app") }), &["root"]),
        t("project_status", &ro, "Tóm tắt project: lượt chụp gần nhất, task chờ kiểm tra/đang mở, màn cần chụp lại, lỗi bản đồ.", json!({}), &[]),
        t("find_screens", &ro, "Tìm màn theo id, tên, nhóm, file code hoặc id nút. Không có query thì liệt kê các màn.", json!({ "query": s("vd checkout, \"Giỏ hàng\", CartScreen.kt, btn_pay") }), &[]),
        t("show_screen", &ro, "Một màn hoặc trạng thái (cart, cart@empty): file khai báo, file code, đường đi, vào từ đâu, nút, trạng thái, API/mock đã dùng, task.",
            json!({ "screen": s("id màn"), "image": flag("Kèm ảnh chụp"), "version": s("Phiên bản ảnh, vd v2 (mặc định bản mới nhất)") }), &["screen"]),
        t("read_file", &ro, "Đọc một file của bản đồ (screens/cart.yaml, screens.yaml, subflows/…, mocks/…) hoặc liệt kê một thư mục. Đọc đúng file cần sửa; tìm màn thì dùng find_screens.", json!({ "path": s("Đường dẫn trong thư mục dữ liệu, hoặc đường dẫn đầy đủ mà show_screen in ra") }), &["path"]),
        t("write_file", &Value::Null, "Sửa file của bản đồ: gửi content để tạo hoặc ghi cả file, old + new để thay một đoạn, delete để xóa. Sai cú pháp thì không ghi. Được phép mở thẳng thư mục dữ liệu thì sửa file bằng công cụ của bạn cũng được.",
            json!({ "path": s("vd screens/cart.yaml, mocks/base/GET orders.json"), "content": s("Toàn bộ nội dung mới"), "old": s("Đoạn cũ, phải có đúng một chỗ"), "new": s("Đoạn thay vào"), "delete": flag("Xóa file") }), &["path"]),
        t("validate", &ro, "Kiểm tra bản đồ màn hình. Gọi sau mỗi lần sửa, với các màn vừa sửa: báo mọi lỗi, cảnh báo chỉ của các màn đó.",
            json!({ "screens": list("Các màn vừa sửa (bỏ trống = tất cả)"), "code": flag("Đối chiếu id trong source code (mặc định true)") }), &[]),
        t("capture", &json!({ "destructiveHint": true }), "Chụp màn bằng Maestro. Android/iOS: xóa dữ liệu app trên thiết bị nên app hỏi người dùng trước và để họ chọn máy. Gom mọi màn cần chụp vào một lần gọi. Chưa xong trong thời gian chờ thì trả về id để gọi wait.",
            json!({
                "screens": list("Các màn/trạng thái cần chụp"),
                "mode": { "type": "string", "enum": ["screens", "stale", "all"], "description": "stale: chỉ màn cần chụp lại (sửa code sau lần chụp, chưa có ảnh, lượt trước lỗi). Mặc định: screens" },
                "build": flag("Build và cài app trước (app.build). Dùng khi vừa sửa code"), "label": s("Tên lượt chụp, vd \"Sửa N-3\""), "reason": s("Vì sao cần chụp, hiện cho người dùng khi xin phép"),
                "dryRun": flag("Chỉ xem sẽ chụp màn nào, không chạy"), "seconds": secs,
            }), &[]),
        t("wait", &ro, "Chờ kết quả một lượt chụp (J-…), câu trả lời hoặc xin phép (M-…).", json!({ "id": s("J-1 hoặc M-1"), "seconds": secs }), &["id"]),
        t("get_run", &ro, "Kết quả một lượt chụp (mặc định lượt mới nhất). Có screen thì kèm chi tiết lỗi và ảnh lúc dừng của màn đó.", json!({ "run": s("R-…"), "screen": s("id màn") }), &[]),
        t("diff_screen", &ro, "So hai phiên bản ảnh của màn (mặc định bản trước với bản hiện tại): tỉ lệ khác, vùng khác, ảnh diff tô đỏ.", json!({ "screen": s("id màn"), "a": s("vd v1"), "b": s("vd v2") }), &["screen"]),
        t("list_tasks", &ro, "Task/ghi chú trên màn hình. Mặc định các task chưa xong.", json!({ "screen": s("id màn"), "status": one(&NOTE_STATUSES) }), &[]),
        t("get_task", &ro, "Ngữ cảnh đầy đủ để sửa một task: nội dung, file:dòng trong code, đường đi, ảnh vùng lỗi. Không có id thì lấy task tiếp theo cần làm.", json!({ "id": s("N-1") }), &[]),
        t("create_task", &Value::Null, "Ghi lỗi hoặc việc cần sửa lên một màn khi người dùng yêu cầu.",
            json!({ "screen": s("id màn hoặc trạng thái"), "text": s("Nội dung"), "element": s("id nút/phần tử"), "type": one(&NOTE_TYPES), "region": s("Vùng trên ảnh x,y,w,h theo tỉ lệ 0..1") }), &["screen", "text"]),
        t("resolve_task", &Value::Null, "Báo đã sửa xong task: chuyển sang chờ kiểm tra (review). Người dùng là người đóng task.", json!({ "id": s("N-1"), "resolution": s("Đã sửa gì, file nào") }), &["id", "resolution"]),
        t("wait_for_user", &Value::Null, "Chờ người dùng giao việc hoặc nhắn từ app. Trả về tin mới ngay khi có; hết giờ thì gọi lại nếu người dùng muốn bạn tiếp tục chờ.", json!({ "seconds": secs }), &[]),
        t("ask_user", &Value::Null, "Hỏi người dùng trên app khi cần họ quyết định. Có options thì họ bấm chọn, vẫn gõ được câu trả lời khác.",
            json!({ "question": s("Câu hỏi, đủ ngữ cảnh để hiểu mà không cần đọc khung chat"), "options": list("2–5 lựa chọn ngắn"), "screen": s("Màn liên quan"), "seconds": secs }), &["question"]),
        t("notify_user", &Value::Null, "Báo cho người dùng trên app: việc đã xong, kết quả, hoặc đang kẹt ở đâu. Không cần họ trả lời.", json!({ "text": s("Nội dung ngắn gọn"), "screen": s("Màn liên quan") }), &["text"]),
    ]
});
fn schema(t: &Tool) -> Value {
    let mut props = Map::new();
    if !t.global { props.insert("project".into(), json!({ "type": "string", "description": "Đường dẫn tuyệt đối thư mục app đang làm (hoặc id project trong app)" })); }
    props.extend(t.input.as_object().unwrap().clone());
    let required: Vec<&str> = (!t.global).then_some("project").into_iter().chain(t.required.iter().copied()).collect();
    json!({ "type": "object", "properties": props, "required": required })
}

/// (tên, mô tả, tham số)
type Prompt = (&'static str, &'static str, &'static [(&'static str, &'static str)]);
const PROMPTS: [Prompt; 5] = [
    ("setup", "Tích hợp Meatro Flow vào app đang mở", &[("app", "android|ios|web, app id hoặc url")]),
    ("work", "Nhận việc từ app Meatro Flow", &[]),
    ("fix", "Sửa một task (N-1) hoặc task tiếp theo", &[("task", "N-1, bỏ trống = task tiếp theo")]),
    ("capture", "Chụp lại các màn cần chụp", &[("screens", "id các màn, bỏ trống = màn cần chụp lại")]),
    ("status", "Tình hình project", &[]),
];
fn prompt_text(name: &str, a: &Value) -> String {
    let arg = |k: &str| a.str(k).filter(|s| !s.is_empty());
    match name {
        "setup" => format!("Tích hợp Meatro Flow vào app trong thư mục hiện tại{}. Gọi guide topic \"setup\" và làm theo.", arg("app").map(|x| format!(" ({x})")).unwrap_or_default()),
        "work" => "Nhận việc từ app Meatro Flow cho project trong thư mục hiện tại: gọi wait_for_user, làm việc được giao, báo lại, rồi chờ tiếp. Lặp tới khi tôi bảo dừng.".into(),
        "fix" => format!("Sửa {} của project trong thư mục hiện tại: đọc guide topic \"tasks\", gọi get_task rồi làm theo.", arg("task").map_or("task tiếp theo".into(), |t| format!("task {t}"))),
        "capture" => format!("Chụp lại {} của project trong thư mục hiện tại bằng tool capture, rồi tóm tắt màn nào đổi, màn nào lỗi và vì sao.", arg("screens").map_or("các màn cần chụp lại (mode stale)".into(), |s| format!("các màn {s}"))),
        _ => "Gọi project_status cho project trong thư mục hiện tại và tóm tắt ngắn gọn việc cần làm.".into(),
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
        let mut l = vec![run_to_text(&r), String::new(), format!("{}/{} màn chụp được · {} đổi · {} mới · {} giữ nguyên · {} lỗi.", n("total") - n("failed"), n("total"), n("changed"), n("new"), n("same"), n("failed"))];
        let mut miss: Vec<String> = vec![];
        for m in failed.iter().flat_map(|x| x.arr("mockMisses")) { let k = format!("{} {}", m.str("method").unwrap_or(""), m.str("path").unwrap_or("")); if !miss.contains(&k) { miss.push(k); } }
        if !miss.is_empty() { l.push(format!("API thiếu mock: {} (guide \"mocks\").", miss.join(", "))); }
        if let Some(f) = failed.first() { l.push(format!("Xem ảnh lúc dừng: get_run {{ run: \"{id}\", screen: \"{}\" }}. Cách đọc lỗi: guide \"capture\".", f.str("screen").unwrap_or(""))); }
        if n("changed") > 0 { l.push("Xem phần đổi: diff_screen.".into()); }
        Ok(l.join("\n"))
    }
    fn wait_job(&self, id: &str, until: Instant) -> Result<String> {
        loop {
            let Some(j) = self.svc.queue(&self.e).and_then(|q| q.get(id)) else { bail!("Không có job {id} (app có thể đã khởi động lại). Gọi capture lại, hoặc xem project_status.") };
            if !j.active() {
                if j.status == "failed" { return Ok(format!("{id} lỗi: {}\n{}", j.error.unwrap_or_default(), j.log.iter().skip(j.log.len().saturating_sub(15)).cloned().collect::<Vec<_>>().join("\n"))); }
                let cancelled = j.status == "cancelled";
                let Some(run) = &j.run_id else { return Ok(format!("{id}: {}", if cancelled { "người dùng đã hủy.".into() } else { j.log.back().cloned().unwrap_or_else(|| "xong, không có màn nào cần chụp.".into()) })) };
                return Ok(format!("{id}: {}.\n{}", if cancelled { "người dùng đã hủy giữa chừng" } else { "xong" }, self.run_summary(&self.load()?, run)?));
            }
            if Instant::now() >= until || self.signal.aborted() {
                let st = if j.status == "queued" { format!("đang chờ tới lượt{}", j.waiting_for.map(|w| format!(" ({w} đang chụp)")).unwrap_or_default()) }
                    else { format!("đang chạy{}", j.progress.map(|g| format!(", {}/{} màn", g.f64("done").unwrap_or(0.0) + g.f64("failed").unwrap_or(0.0), g["total"])).unwrap_or_default()) };
                return Ok(format!("{id}: {st}. Gọi wait {{ id: \"{id}\" }} để chờ tiếp."));
            }
            self.signal.sleep(Duration::from_millis(200).min(until - Instant::now().min(until)));
        }
    }
    fn wait_message(&self, id: &str, limit: Duration) -> Result<String> {
        let until = Instant::now() + limit;
        let Some(m) = self.svc.hub.wait_answer(&self.e.id, id, limit, self.signal)? else { return Ok(format!("{id}: người dùng chưa trả lời. Gọi wait {{ id: \"{id}\" }} để chờ tiếp, hoặc làm việc khác trước.")) };
        let (declined, answer) = (m.str("status") == Some("declined"), m.str("answer"));
        if m.str("kind") == Some("approval") {
            if declined { return Ok(format!("{id}: người dùng KHÔNG cho chụp{}. Không chụp bằng cách khác.", answer.map(|a| format!(": {a}")).unwrap_or_default())); }
            return match m.str("job") { Some(j) => self.wait_job(j, until), None => Ok(format!("{id}: đã được duyệt nhưng app đã khởi động lại. Gọi capture lại.")) };
        }
        Ok(if declined { format!("{id}: người dùng bỏ qua câu hỏi này. Tự chọn cách hợp lý hoặc dừng lại, nói rõ bạn đã chọn gì.") } else { format!("{id}: người dùng trả lời: {}", answer.unwrap_or("")) })
    }

    fn capture(&self, a: &Value, limit: Duration) -> Result<String> {
        let p = self.load()?;
        let mode = a.str("mode").unwrap_or("screens");
        let mut asked: Vec<String> = vec![];
        for s in a.arr("screens").iter().map(text_of) {
            if !p.screens.contains_key(&s) { bail!("Không có màn \"{s}\"."); }
            if !asked.contains(&s) { asked.push(s); }
        }
        let ids: Vec<String> = match mode {
            "all" => { let r = Paths::new(&p); p.screens.keys().filter(|s| r.has(s)).cloned().collect() }
            "stale" => graph::stale(&p)?.keys().cloned().collect(),
            _ => asked,
        };
        if ids.is_empty() { if mode == "stale" { return Ok("Không có màn nào cần chụp lại.".into()); } bail!("Cần screens, hoặc mode \"stale\"/\"all\"."); }
        let (flows, skipped) = plan_flows(&p, &ids);
        if truthy(a.get("dryRun")) {
            let mut l = vec![format!("{} màn → {} flow:", ids.len(), flows.len())];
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
        if l.is_empty() { return Ok(vec![text("Chưa có việc mới. Người dùng đang muốn bạn chờ thì gọi lại wait_for_user.")]); }
        let mut out = vec![];
        for m in &l {
            let said = m.str("text").unwrap_or("");
            let Some(id) = m.str("task") else { out.push(text(format!("Người dùng nhắn{}: {said}", m.str("screen").map(|s| format!(" (về màn {s})")).unwrap_or_default()))); continue };
            let found = edit(&self.e.root, |p| { let st = p.note(id).map(|n| n.str("status") == Some("in_progress")); if st == Some(false) { set_note_status(p, id, "in_progress")?; } Ok(st.is_some()) })?;
            if !found { out.push(text(format!("Người dùng giao {id} nhưng task đã bị xóa, bỏ qua."))); continue; }
            out.push(text(format!("Người dùng giao task {id}{}. Sửa theo guide \"tasks\".", if said.is_empty() { String::new() } else { format!(", dặn thêm: {said}") })));
            out.extend(task_content(&self.load()?, id)?);
        }
        out.push(text("Làm xong thì báo lại bằng notify_user (hoặc resolve_task), rồi gọi lại wait_for_user."));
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
                if hit.is_empty() { format!("Không có màn nào khớp \"{}\".", s("query").unwrap_or("")) } else {
                    let mut l: Vec<String> = hit.iter().take(80).map(|s| format!("{}  {}{}  {}", s.id, s.name, s.group.as_ref().map(|g| format!("  [{g}]")).unwrap_or_default(), s.source)).collect();
                    if hit.len() > 80 { l.push(format!("… còn {} màn, thu hẹp query.", hit.len() - 80)); }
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
                        (e, Some(v)) => match e.and_then(|e| find_version(e, Some(v))) { Some(v) => Some(version_path(&p, v)), None => bail!("Màn \"{id}\" không có phiên bản {v}.") },
                        (Some(e), None) => e.str("file").map(|f| p.shots_dir().join(f)),
                        _ => None,
                    };
                    out.push(match file.filter(|f| f.exists()) { Some(f) => image(&f)?, None => text("Màn chưa có ảnh: gọi capture.") });
                }
                return Ok(out);
            }
            "read_file" => files::read_file(&self.load()?, s("path").unwrap_or(""))?,
            "write_file" => {
                let c = if truthy(a.get("delete")) { Change::Delete } else { match (a.str("content"), a.str("old"), a.str("new")) {
                    (Some(t), None, _) => Change::Content(t),
                    (None, Some(o), Some(n)) => Change::Replace(o, n),
                    _ => bail!("Gửi content, hoặc old và new, hoặc delete: true."),
                } };
                files::write_file(&self.load()?, s("path").unwrap_or(""), c)?
            }
            "validate" => {
                let ids: Vec<String> = a.arr("screens").iter().map(text_of).collect();
                let (issues, hidden) = validate::validate_screens(&self.load()?, &ids, a.get("code") != Some(&json!(false)))?;
                let errors = issues.iter().filter(|i| i.error).count();
                let mut l: Vec<String> = issues.iter().map(|i| format!("{} {}{}{}", if i.error { "✗ lỗi" } else { "! cảnh báo" }, i.screen.as_ref().map(|s| format!("[{s}] ")).unwrap_or_default(), i.message, i.file.as_ref().map(|f| format!("  ({f})")).unwrap_or_default())).collect();
                l.push(format!("{errors} lỗi, {} cảnh báo{}.", issues.len() - errors, if hidden > 0 { format!(" ({hidden} cảnh báo của màn khác không in)") } else { String::new() }));
                l.join("\n")
            }
            "capture" => self.capture(a, limit)?,
            "wait" => { let id = s("id").unwrap_or(""); if id.starts_with("J-") { self.wait_job(id, Instant::now() + limit)? } else { self.wait_message(id, limit)? } }
            "get_run" => {
                let p = self.load()?;
                let Some(id) = s("run").map(str::to_string).or_else(|| list_runs(&p, 1).first().and_then(|r| r.str("id").map(str::to_string))) else { return Ok(vec![text("Chưa có lượt chụp nào.")]) };
                let Some(screen) = s("screen") else { return Ok(vec![text(self.run_summary(&p, &id)?)]) };
                let r = read_run(&p, &id)?;
                let Some(x) = r.arr("results").iter().find(|x| x.str("screen") == Some(screen)) else { bail!("Lượt {id} không chụp màn \"{screen}\".") };
                let mut out = vec![text(to_pretty(x))];
                if let Some(f) = x.pointer("/failure/shot").and_then(Value::as_str).map(|f| p.runs_dir().join(f)).filter(|f| f.exists()) { out.push(image(&f)?); }
                return Ok(out);
            }
            "diff_screen" => {
                let d = diff_versions(&self.load()?, s("screen").unwrap_or(""), s("a"), s("b"), true, &[])?;
                let b = &d["box"];
                let mut out = vec![text(format!("{}: v{} → v{} · {:.2}% pixel khác{}", s("screen").unwrap_or(""), d["from"]["v"], d["to"]["v"], d.f64("ratio").unwrap_or(0.0) * 100.0,
                    if b.is_null() { String::new() } else { format!(" · vùng khác x={}, y={}, w={}, h={} (tỉ lệ 0..1)", b["x"], b["y"], b["w"], b["h"]) }))];
                if let Some(f) = d.str("image").map(Path::new).filter(|f| f.exists()) { out.push(image(f)?); }
                return Ok(out);
            }
            "list_tasks" => {
                let p = self.load()?;
                let l: Vec<String> = p.notes.iter().filter(|n| s("screen").is_none_or(|x| n.str("screen") == Some(x)) && s("status").map_or(n.str("status") != Some("done"), |x| n.str("status") == Some(x))).map(|n| {
                    let g = |k: &str| n.str(k).unwrap_or("");
                    format!("{} [{}] {} · {}{} · {}: {}", g("id"), g("status"), g("type"), n.str("screen").map_or_else(|| format!("ảnh QC {}", g("image")), str::to_string), n.str("element").map(|e| format!(" › {e}")).unwrap_or_default(), g("author"), g("text"))
                }).collect();
                if l.is_empty() { "Không có task nào.".into() } else { l.join("\n") }
            }
            "get_task" => {
                let p = self.load()?;
                let id = s("id").map(str::to_string).or_else(|| next_task(&p, None, None).and_then(|n| n.str("id").map(str::to_string)));
                return match id { Some(id) => task_content(&p, &id), None => Ok(vec![text("Không còn task nào đang mở.")]) };
            }
            "create_task" => {
                let mut a = a.clone();
                a["author"] = json!(self.agent);
                let n = edit(&self.e.root, |p| add_note(p, NewNote::from_json(&a)))?;
                format!("Đã tạo {} cho màn {}.", n.str("id").unwrap_or(""), n.str("screen").unwrap_or(""))
            }
            "resolve_task" => {
                let n = edit(&self.e.root, |p| resolve_task(p, s("id").unwrap_or(""), s("resolution").unwrap_or(""), Some(self.agent)))?;
                let id = n.str("id").unwrap_or("");
                hub.notify(&self.e.id, json!({ "text": format!("Đã sửa {id}: {}", n.str("resolution").unwrap_or("")), "task": id, "screen": n.get("screen"), "agent": self.agent }))?;
                format!("{id} → chờ kiểm tra.")
            }
            "wait_for_user" => return self.wait_for_user(limit),
            "ask_user" => {
                let q = s("question").unwrap_or("").trim();
                if q.is_empty() { bail!("Cần câu hỏi."); }
                let opts: Vec<String> = a.arr("options").iter().take(6).map(text_of).collect();
                let m = hub.ask(&self.e.id, json!({ "kind": "question", "text": q, "options": (!opts.is_empty()).then_some(opts), "screen": s("screen"), "agent": self.agent }))?;
                self.wait_message(m.str("id").unwrap_or(""), limit)?
            }
            "notify_user" => { hub.notify(&self.e.id, json!({ "text": s("text").unwrap_or("").trim(), "screen": s("screen"), "agent": self.agent }))?; "Đã báo trên app.".into() }
            _ => bail!("Không có tool {name}."),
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
            if l.is_empty() { return Ok("App chưa có project nào. Gọi init_project với thư mục app.".into()); }
            Ok(l.iter().map(|p| format!("{}  {}  {}{}", p.id, p.name, p.root.display(), if p.missing() { "  (không còn dữ liệu)" } else { "" })).collect::<Vec<_>>().join("\n"))
        }
        "guide" => guide::read_guide(a.str("topic").unwrap_or("overview"), false),
        _ => {
            let root = Path::new(a.str("root").unwrap_or(""));
            if !root.is_absolute() { bail!("root phải là đường dẫn tuyệt đối."); }
            let r = init::init_project(root, a.str("platform"), a.str("appId"), a.str("url"), a.str("name"))?;
            Ok(format!("Dữ liệu: {}\n{}\n\nTiếp theo: {}\nRồi khai báo các màn theo guide \"setup\", kiểm tra bằng validate {{ code: true }}.", r.dir.display(), r.files.iter().map(|(f, new)| format!("{} {f}", if *new { "+" } else { "= giữ nguyên" })).collect::<Vec<_>>().join("\n"), r.next[0]))
        }
    }
}
fn call(svc: &Arc<Service>, p: &Value, agent: &str, signal: &Signal) -> Result<Vec<Value>> {
    let name = p.str("name").unwrap_or("");
    let a = p.get("arguments").cloned().unwrap_or_else(|| json!({}));
    let Some(t) = TOOLS.iter().find(|t| t.name == name) else { bail!("Không có tool {name}.") };
    let missing: Vec<&str> = t.required.iter().copied().filter(|k| a.get(*k).is_none_or(|v| v.is_null() || v.as_str() == Some(""))).collect();
    if !missing.is_empty() { bail!("Thiếu tham số: {}.", missing.join(", ")); }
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
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| call(svc, p, agent, signal))).unwrap_or_else(|_| Err(crate::anyhow!("Lỗi trong mflow (panic).")));
            ok(match r { Ok(c) => json!({ "content": c }), Err(e) => json!({ "content": [text(e.to_string())], "isError": true }) })
        }
        "prompts/list" => ok(json!({ "prompts": PROMPTS.iter().map(|p| json!({ "name": p.0, "description": p.1, "arguments": p.2.iter().map(|a| json!({ "name": a.0, "description": a.1, "required": false })).collect::<Vec<_>>() })).collect::<Vec<_>>() })),
        "prompts/get" => {
            let name = p.str("name").unwrap_or("");
            match PROMPTS.iter().find(|x| x.0 == name) {
                Some(x) => ok(json!({ "description": x.1, "messages": [{ "role": "user", "content": text(prompt_text(name, p.get("arguments").unwrap_or(&empty))) }] })),
                None => err(-32602, format!("Không có prompt {name}.")),
            }
        }
        x => err(-32601, format!("Method not found: {x}")),
    }
}
