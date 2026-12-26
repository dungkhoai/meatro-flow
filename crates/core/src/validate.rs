//! Kiểm tra bản đồ màn hình (và tùy chọn: đối chiếu với source code).
use crate::mock::{load_set, set_dir, set_files, set_names};
use crate::path::Paths;
use crate::project::{ID_RE, NOTE_STATUSES, NOTE_TYPES, Project, parse_region, screen_tag};
use crate::util::*;
use crate::{Result, bail};
use regex::Regex;
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Clone, Debug, PartialEq)]
pub struct Issue {
    pub error: bool,
    pub screen: Option<String>,
    pub message: String,
    pub file: Option<String>,
}
impl Issue {
    pub fn to_json(&self) -> Value {
        let mut v = json!({ "level": if self.error { "error" } else { "warn" }, "screen": self.screen, "message": self.message });
        if let Some(f) = &self.file { v["file"] = json!(f); }
        v
    }
}
struct Out(Vec<Issue>);
impl Out {
    fn add(&mut self, error: bool, screen: Option<&str>, message: String) {
        self.0.push(Issue { error, screen: screen.map(str::to_string), message, file: None });
    }
    fn err(&mut self, m: impl Into<String>) { self.add(true, None, m.into()) }
    fn warn(&mut self, m: impl Into<String>) { self.add(false, None, m.into()) }
}

pub fn validate(p: &Project, code: bool) -> Vec<Issue> {
    let mut o = Out(vec![]);
    let (app, screens, subflows) = (&p.app, &p.screens, &p.subflows);
    for (s, m) in &p.load_issues { o.add(true, Some(s), m.clone()); }

    if app.is_web() {
        match &app.url {
            None => o.err(tr!("A web app needs app.url (the first page to open).", "App web cần app.url (trang mở đầu tiên).")),
            Some(u) if url::Url::parse(u).is_err() => o.err(trf!("app.url \"{u}\" is not a full URL (e.g. http://localhost:5173).", "app.url \"{u}\" không phải URL đầy đủ (vd http://localhost:5173).")),
            _ => {}
        }
    } else if app.id.is_none() { o.err(tr!("app.id is missing (Android applicationId or iOS bundle id).", "Thiếu app.id (applicationId của Android hoặc bundle id của iOS).")); }
    if !["android", "ios", "web"].contains(&app.platform.as_str()) { o.err(trf!("app.platform must be android, ios or web, but is \"{}\".", "app.platform phải là android, ios hoặc web, đang là \"{}\".", app.platform)); }
    match &app.root {
        None => o.err(tr!("app.root is missing (the first screen shown after the app opens).", "Thiếu app.root (màn hình hiện ra đầu tiên sau khi mở app).")),
        Some(r) if !screens.contains_key(r) => o.err(trf!("app.root = \"{r}\" is not in screens.", "app.root = \"{r}\" không có trong screens.")),
        _ => {}
    }

    for (name, sf) in subflows {
        if let Some(f) = &sf.file && !resolve(&p.dir, f).exists() { o.err(trf!("subflows.{name}: file {f} not found.", "subflows.{name}: không thấy file {f}.")); }
        if sf.file.is_none() && sf.seed.is_none() && sf.shell.is_none() && sf.mock.is_none() {
            o.err(trf!("subflows.{name} needs file (a Maestro flow), seed (loaded by the app through the SDK), mock (an API mock set) or shell (a command run once).", "subflows.{name} cần file (flow Maestro), seed (app tự nạp qua SDK), mock (bộ mock API) hoặc shell (lệnh chạy một lần)."));
        }
        if let Some(m) = &sf.mock {
            if app.mock.is_none() { o.err(trf!("subflows.{name}: mock needs app.mock enabled in screens.yaml.", "subflows.{name}: mock cần bật app.mock trong screens.yaml.")); }
            else if !set_dir(p, m).exists() { o.warn(trf!("subflows.{name}: mock set {} does not exist yet (write the JSON files from the code that calls the API, or run mflow mock record {m}).", "subflows.{name}: chưa có bộ mock {} (viết file JSON theo code gọi API, hoặc mflow mock record {m}).", p.at(&format!("mocks/{m}/")))); }
        }
        if sf.keep && (sf.seed.is_some() || sf.shell.is_some()) { o.warn(trf!("subflows.{name}: keep only applies to subflows that run a file.", "subflows.{name}: keep chỉ có tác dụng với subflow chạy bằng file.")); }
        if sf.seed.is_some() && sf.shell.is_some() { o.warn(trf!("subflows.{name}: has both seed and shell, only shell is used.", "subflows.{name}: có cả seed và shell, chỉ dùng shell.")); }
    }

    if let Some(m) = &app.mock {
        for set in set_names(p) {
            match load_set(p, &set) {
                Err(e) => o.err(e.to_string()),
                Ok(l) => {
                    for fx in l {
                        if !fx.path.starts_with('/') { o.err(trf!("{}: path must start with / (the API path, without the host).", "{}: path phải bắt đầu bằng / (đường dẫn API, không gồm host).", fx.file)); }
                        if fx.raw.get("status").is_some_and(|s| !s.is_i64() && !s.is_u64()) { o.err(trf!("{}: status must be a number.", "{}: status phải là số.", fx.file)); }
                    }
                    for f in set_files(p, &set) {
                        let v: Option<Value> = std::fs::read_to_string(&f).ok().and_then(|t| serde_json::from_str(&t).ok());
                        if v.is_some_and(|v| !truthy(v.get("path"))) { o.err(trf!("{}: path is missing.", "{}: thiếu path.", show_path(&p.root, &f))); }
                    }
                }
            }
        }
        if !set_dir(p, &m.base).exists() { o.warn(trf!("No base mock set {} yet: every API will be reported as missing a mock when capturing.", "Chưa có bộ mock nền {}: lúc chụp API nào cũng báo thiếu mock.", p.at(&format!("mocks/{}/", m.base)))); }
    }

    let paths = Paths::new(p);
    let url_like = Regex::new(r"(?i)^[a-z][a-z0-9+.-]*://").unwrap();
    for s in screens.values() {
        let id = Some(s.id.as_str());
        if let Some(parent) = &s.parent {
            let state = s.state.as_deref().unwrap_or("");
            if !ID_RE.is_match(state) { o.add(true, id, trf!("State name \"{state}\" must be lowercase snake_case.", "Tên trạng thái \"{state}\" phải là snake_case chữ thường.")); }
            if let Some(f) = &s.from && !screens.contains_key(&format!("{parent}@{f}")) { o.add(true, id, trf!("State from: \"{f}\" is not in the states of screen {parent}.", "Trạng thái from: \"{f}\" không có trong states của màn {parent}.")); }
            if s.requires.is_empty() && s.steps_len() == 0 && s.from.is_none() {
                o.add(false, id, tr!("The state is identical to the default screen: add requires (different data, e.g. an empty-cart seed) or steps (actions on the screen, e.g. opening a filter).", "Trạng thái giống hệt màn mặc định: thêm requires (dữ liệu khác, vd. seed giỏ trống) hoặc steps (thao tác trên màn, vd. mở bộ lọc).").into());
            }
        } else if !ID_RE.is_match(&s.id) { o.add(true, id, trf!("Screen id \"{}\" must be lowercase snake_case.", "Id màn hình \"{}\" phải là snake_case chữ thường.", s.id)); }
        for r in &s.requires { if !subflows.contains_key(r) { o.add(true, id, trf!("requires \"{r}\" is not declared in subflows.", "requires \"{r}\" chưa khai báo trong subflows.")); } }
        if let Some(d) = s.deep_link.as_deref().filter(|d| !d.is_empty()) && !(app.is_web() && d.starts_with('/')) && !url_like.is_match(d) {
            o.add(false, id, trf!("deepLink \"{d}\" does not look like a URL{}.", "deepLink \"{d}\" không giống một URL{}.", if app.is_web() { tr!(" or a /... path", " hay đường dẫn /...") } else { "" }));
        }
        let mut seen = HashSet::new();
        for a in &s.actions {
            let Some(aid) = a.id.as_deref().filter(|i| !i.is_empty()) else { o.add(true, id, tr!("An action has no id.", "Có action thiếu id.").into()); continue };
            let custom = truthy(a.steps.as_ref());
            if !ID_RE.is_match(aid) { o.add(true, id, trf!("Button id \"{aid}\" must be lowercase snake_case.", "Id nút \"{aid}\" phải là snake_case chữ thường.")); }
            if !seen.insert(aid) && !custom { o.add(true, id, trf!("Button \"{aid}\" is declared twice without its own steps.", "Nút \"{aid}\" khai báo hai lần mà không có steps riêng.")); }
            if let Some(t) = a.to.as_deref().filter(|t| !t.is_empty()) && !screens.contains_key(t) { o.add(true, id, trf!("Button \"{aid}\" points to screen \"{t}\", which does not exist.", "Nút \"{aid}\" trỏ tới màn \"{t}\" không tồn tại.")); }
            if custom && !a.steps.as_ref().unwrap().is_array() { o.add(true, id, trf!("Button \"{aid}\": steps must be a list of Maestro commands.", "Nút \"{aid}\": steps phải là danh sách lệnh Maestro.")); }
        }
        let root = app.root.as_deref().unwrap_or("");
        let parent_lost = s.parent.as_deref().is_some_and(|q| screens.contains_key(q) && !paths.has(q));
        if s.id != root && screens.contains_key(root) && !parent_lost && !paths.has(&s.id) { o.add(false, id, tr!("Unreachable: no screen points to it and it has no deepLink.", "Không có đường vào: không màn nào trỏ tới và không có deepLink.").into()); }
        if s.files.is_empty() && s.parent.is_none() { o.add(false, id, tr!("files is not declared (the screen's source files).", "Chưa khai báo files (file code của màn hình).").into()); }
    }

    for n in &p.notes {
        let (nid, screen) = (n.str("id").unwrap_or("undefined"), n.str("screen"));
        if !screen.is_some_and(|s| screens.contains_key(s)) && !(truthy(n.get("image")) && screen.is_none()) { o.err(trf!("Note {nid} is linked to screen \"{}\", which does not exist.", "Ghi chú {nid} gắn với màn \"{}\" không tồn tại.", screen.unwrap_or("undefined"))); }
        if let Some(s) = n.str("status") && !NOTE_STATUSES.contains(&s) { o.add(true, screen, trf!("Note {nid}: status \"{s}\" is not valid.", "Ghi chú {nid}: status \"{s}\" không hợp lệ.")); }
        if let Some(t) = n.str("type") && !NOTE_TYPES.contains(&t) { o.add(true, screen, trf!("Note {nid}: type \"{t}\" is not valid.", "Ghi chú {nid}: type \"{t}\" không hợp lệ.")); }
        if let Err(e) = parse_region(n.get("region")) { o.add(true, screen, trf!("Note {nid}: {e}", "Ghi chú {nid}: {e}")); }
    }

    if code { check_code(p, &mut o); }
    // Kèm tên file khai báo để sửa đúng chỗ, không phải đọc cả bản đồ.
    for i in &mut o.0 { i.file = i.screen.as_ref().and_then(|s| screens.get(s)).map(|s| s.source.clone()); }
    o.0
}

/// `needle` đứng riêng thành một từ trong `text` (như \b…\b).
pub fn has_word(text: &str, needle: &str) -> bool {
    let word = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let (first, last) = (needle.starts_with(word), needle.ends_with(word));
    text.match_indices(needle).any(|(i, m)| {
        let before = text[..i].chars().next_back().is_some_and(word);
        let after = text[i + m.len()..].chars().next().is_some_and(word);
        !m.is_empty() && before != first && after != last
    })
}

/// Đối chiếu id trong bản đồ với code: màn hình có gắn screen_<id>, nút có gắn id.
fn check_code(p: &Project, o: &mut Out) {
    let marker = Regex::new(r#"mflowScreen\(\s*["'`]([^"'`]*)["'`]\s*[,)]"#).unwrap();
    for s in p.screens.values().filter(|s| !s.files.is_empty()) {
        let id = Some(s.id.as_str());
        let mut src = String::new();
        for f in &s.files {
            match std::fs::read(resolve(&p.root, f)) {
                Ok(t) => { src += &String::from_utf8_lossy(&t); src.push('\n'); }
                Err(_) => o.add(true, id, trf!("File {f} does not exist.", "File {f} không tồn tại.")),
            }
        }
        if src.is_empty() { continue; }
        if s.parent.is_none() && !has_word(&src, &screen_tag(&s.id)) && !marker.captures_iter(&src).any(|c| c[1] == s.id) {
            o.add(true, id, trf!("The code has no screen id: add mflowScreen(\"{}\") or the id {} to the root view.", "Code chưa gắn id màn hình: thêm mflowScreen(\"{}\") hoặc id {} vào view gốc.", s.id, screen_tag(&s.id)));
        }
        if let Some(r) = &s.ready && !has_word(&src, r) {
            o.add(false, id, trf!("The ready id \"{r}\" was not found in the screen's files. {}", "Không thấy id ready \"{r}\" trong files của màn. {}", if s.parent.is_some() { tr!("Attach it to an element that only exists in this state (e.g. an \"Empty cart\" label).", "Gắn id đó vào phần tử chỉ có ở trạng thái này (vd. ô \"Giỏ hàng trống\").") } else { tr!("Attach it to an element that only shows once the data has loaded.", "Gắn id đó vào phần tử chỉ hiện khi dữ liệu đã tải.") }));
        }
        for a in &s.actions {
            if let Some(i) = a.id.as_deref().filter(|i| !i.is_empty()) && !truthy(a.steps.as_ref()) && !has_word(&src, i) {
                o.add(false, id, trf!("The button id \"{i}\" was not found in the screen's files. Attach mflowAction(\"{i}\") or add the file that contains the button to files.", "Không thấy id nút \"{i}\" trong files của màn. Gắn mflowAction(\"{i}\") hoặc thêm file chứa nút vào files."));
            }
        }
    }
}

/// Gọn cho app lớn: có `ids` thì vẫn báo mọi LỖI, còn cảnh báo chỉ của các màn này. Trả về (vấn đề, số cảnh báo không in).
pub fn validate_screens(p: &Project, ids: &[String], code: bool) -> Result<(Vec<Issue>, usize)> {
    let all = validate(p, code);
    if ids.is_empty() { return Ok((all, 0)); }
    if let Some(id) = ids.iter().find(|i| !p.screens.contains_key(*i)) { bail!("{}", trf!("No screen \"{id}\".", "Không có màn \"{id}\".")); }
    let base = |id: &str| p.screens.get(id).and_then(|s| s.parent.clone()).unwrap_or_else(|| id.to_string());
    let want: HashSet<String> = ids.iter().map(|i| base(i)).collect();
    let n = all.len();
    let issues: Vec<Issue> = all.into_iter().filter(|i| i.error || i.screen.as_deref().is_some_and(|s| want.contains(&base(s)))).collect();
    let hidden = n - issues.len();
    Ok((issues, hidden))
}
