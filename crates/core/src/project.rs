//! Đọc và ghi thư mục dữ liệu của một app (ở đâu: xem `registry`).
use crate::registry::{data_dir, locate};
use crate::util::*;
use crate::{Result, bail, yaml};
use indexmap::IndexMap;
use regex::Regex;
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

pub static ID_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[a-z][a-z0-9_]*$").unwrap());
pub const NOTE_STATUSES: [&str; 4] = ["open", "in_progress", "review", "done"];
pub const NOTE_TYPES: [&str; 4] = ["bug", "design", "copy", "question"];

pub fn screen_tag(id: &str) -> String {
    format!("screen_{id}")
}
/// Id của trạng thái trong màn: `<màn>@<trạng thái>`, vd `cart@empty`.
pub fn state_id(screen: &str, state: &str) -> String {
    format!("{screen}@{state}")
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Action {
    pub id: Option<String>,
    pub label: Option<String>,
    pub to: Option<String>,
    /// Lệnh Maestro riêng thay cho bấm nút.
    pub steps: Option<Value>,
    /// Cạnh ẩn từ màn tới trạng thái của nó.
    pub state: bool,
}
impl Action {
    pub fn id(&self) -> &str {
        self.id.as_deref().unwrap_or("undefined")
    }
    pub fn label(&self) -> &str {
        self.label.as_deref().unwrap_or("undefined")
    }
    pub fn steps_len(&self) -> usize {
        self.steps.as_ref().and_then(Value::as_array).map_or(0, Vec::len)
    }
}

/// Một màn, hoặc một trạng thái của màn (khi `parent` có giá trị).
#[derive(Clone, Debug, Default)]
pub struct Screen {
    pub id: String,
    pub name: String,
    pub state_name: Option<String>,
    pub group: Option<String>,
    pub description: Option<String>,
    /// File khai báo màn (và các trạng thái của nó).
    pub source: String,
    pub files: Vec<String>,
    pub requires: Vec<String>,
    pub deep_link: Option<String>,
    pub shot_ignore: Vec<Value>,
    /// Phần tử chỉ hiện khi dữ liệu đã tải xong.
    pub ready: Option<String>,
    pub timeout: Option<f64>,
    pub actions: Vec<Action>,
    pub tag: String,
    pub default_state: Option<String>,
    pub parent: Option<String>,
    pub state: Option<String>,
    pub from: Option<String>,
    /// Bước vào trạng thái (chỉ trạng thái mới có).
    pub steps: Option<Value>,
    pub states: Vec<String>,
}
impl Screen {
    pub fn steps_len(&self) -> usize {
        self.steps.as_ref().and_then(Value::as_array).map_or(0, Vec::len)
    }
    pub fn to_json(&self) -> Value {
        let actions: Vec<Value> = self.actions.iter().map(|a| {
            let mut m = Map::new();
            for (k, v) in [("id", &a.id), ("label", &a.label)] {
                if let Some(v) = v { m.insert(k.into(), json!(v)); }
            }
            m.insert("to".into(), json!(a.to));
            m.insert("steps".into(), json!(a.steps));
            Value::Object(m)
        }).collect();
        let timeout = self.timeout.map(num);
        if self.parent.is_none() {
            json!({
                "id": self.id, "name": self.name, "group": self.group, "description": self.description, "source": self.source, "files": self.files,
                "requires": self.requires, "deepLink": self.deep_link, "shotIgnore": self.shot_ignore, "ready": self.ready, "timeout": timeout,
                "actions": actions, "tag": self.tag, "defaultState": self.default_state, "parent": null, "state": null, "states": self.states,
            })
        } else {
            json!({
                "id": self.id, "name": self.name, "stateName": self.state_name, "group": self.group, "description": self.description, "source": self.source,
                "files": self.files, "requires": self.requires, "deepLink": null, "shotIgnore": self.shot_ignore, "ready": self.ready, "timeout": timeout,
                "actions": actions, "tag": self.tag, "parent": self.parent, "state": self.state, "from": self.from, "steps": self.steps, "states": [],
            })
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Subflow {
    pub name: String,
    pub file: Option<String>,
    pub description: Option<String>,
    /// Trạng thái còn sau khi mở lại app (đăng nhập): mỗi máy chỉ chạy lần đầu của lượt.
    pub keep: bool,
    /// App tự nạp dữ liệu qua launch argument mflow_seed, không bấm giao diện.
    pub seed: Option<String>,
    /// Lệnh chạy một lần mỗi lượt chụp trên máy chạy mflow.
    pub shell: Option<String>,
    /// Bộ mock API dùng khi màn cần dữ liệu này.
    pub mock: Option<String>,
}
impl Subflow {
    pub fn to_json(&self) -> Value {
        json!({ "name": self.name, "file": self.file, "description": self.description, "keep": self.keep, "seed": self.seed, "shell": self.shell, "mock": self.mock })
    }
}

#[derive(Clone, Debug)]
pub struct MockConfig {
    pub arg: String,
    pub port: u16,
    pub base: String,
    pub target: Option<String>,
    pub passthrough: bool,
    pub host: Option<String>,
}
impl Default for MockConfig {
    fn default() -> Self {
        Self { arg: "api".into(), port: 4010, base: "base".into(), target: None, passthrough: false, host: None }
    }
}
impl MockConfig {
    fn parse(v: Option<&Value>) -> Option<Self> {
        if !truthy(v) { return None; }
        let o = v.unwrap();
        let s = |k: &str| o.str(k).filter(|s| !s.is_empty()).map(str::to_string);
        let d = Self::default();
        Some(Self {
            arg: s("arg").unwrap_or(d.arg),
            port: o.get("port").and_then(Value::as_u64).filter(|p| (1..=65535).contains(p)).map_or(d.port, |p| p as u16),
            base: s("base").unwrap_or(d.base),
            target: s("target"),
            passthrough: o.get("passthrough") == Some(&Value::Bool(true)),
            host: s("host"),
        })
    }
    pub fn to_json(&self) -> Value {
        json!({ "arg": self.arg, "port": self.port, "base": self.base, "target": self.target, "passthrough": self.passthrough, "host": self.host })
    }
}

#[derive(Clone, Debug, Default)]
pub struct App {
    pub id: Option<String>,
    pub name: String,
    pub platform: String,
    pub root: Option<String>,
    pub clear_state: Value,
    pub shot_ignore: Option<Value>,
    pub shot_threshold: Option<f64>,
    pub keep_versions: Option<f64>,
    pub keep_run_artifacts: Option<u64>,
    pub keep_runs: Option<u64>,
    pub build: Option<String>,
    pub url: Option<String>,
    pub timeout: Option<f64>,
    pub retries: u64,
    pub launch_args: Option<Map<String, Value>>,
    pub screen_size: Option<String>,
    pub mock: Option<MockConfig>,
}
impl App {
    pub fn is_web(&self) -> bool {
        self.platform == "web"
    }
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.id, "name": self.name, "platform": self.platform, "root": self.root, "clearState": self.clear_state, "shotIgnore": self.shot_ignore,
            "shotThreshold": self.shot_threshold.map(num), "keepVersions": self.keep_versions.map(num), "keepRunArtifacts": self.keep_run_artifacts,
            "keepRuns": self.keep_runs, "build": self.build, "url": self.url, "timeout": self.timeout.map(num), "retries": self.retries,
            "launchArgs": self.launch_args, "screenSize": self.screen_size, "mock": self.mock.as_ref().map(MockConfig::to_json),
        })
    }
}

#[derive(Clone, Debug, Default)]
pub struct Project {
    pub root: PathBuf,
    pub dir: PathBuf,
    pub app: App,
    pub subflows: IndexMap<String, Subflow>,
    pub screens: IndexMap<String, Screen>,
    /// Ghi chú và task, giữ nguyên mọi trường (kể cả trường lạ) khi ghi lại.
    pub notes: Vec<Value>,
    pub load_issues: Vec<(String, String)>,
}
impl Project {
    /// Đường dẫn một file/thư mục dữ liệu, để ghi vào thông báo.
    pub fn at(&self, sub: &str) -> String { let s = show_path(&self.root, &self.dir.join(sub)); if sub.ends_with('/') { s + "/" } else { s } }
    pub fn screens_file(&self) -> PathBuf { self.dir.join("screens.yaml") }
    pub fn screens_dir(&self) -> PathBuf { self.dir.join("screens") }
    pub fn notes_file(&self) -> PathBuf { self.dir.join("notes.yaml") }
    pub fn shots_dir(&self) -> PathBuf { self.dir.join("shots") }
    pub fn generated_dir(&self) -> PathBuf { self.dir.join("generated") }
    pub fn runs_dir(&self) -> PathBuf { self.dir.join("runs") }
    pub fn note(&self, id: &str) -> Option<&Value> {
        self.notes.iter().find(|n| n.str("id") == Some(id))
    }
}

/// Dấu vân tay phần khai báo ảnh hưởng tới ảnh chụp của một màn. Phải ra đúng chuỗi bản Node đã ghi trong index.json,
/// nếu không mọi màn sẽ thành "cần chụp lại".
pub fn decl_hash(s: &Screen) -> String {
    let actions: Vec<Value> = s.actions.iter().map(|a| json!([a.id, a.to, a.steps])).collect();
    let pick = json!({
        "requires": s.requires, "deepLink": s.deep_link, "ready": s.ready, "timeout": s.timeout.map(num), "shotIgnore": s.shot_ignore,
        "from": s.from, "steps": s.steps, "actions": actions,
    });
    sha1_hex(pick.to_string())[..12].to_string()
}

pub fn require_project(dir: Option<&str>) -> Result<Project> {
    match locate(Path::new(dir.unwrap_or("."))) {
        Some(p) => load_from(&p.root, &p.dir),
        None => bail!("{}", tr!("This folder does not belong to a project. Run \"mflow init\" at the root of the app's source, or add it in the Meatro Flow app.", "Thư mục này chưa thuộc project nào. Chạy \"mflow init\" ở gốc source code của app, hoặc thêm trong app Meatro Flow.")),
    }
}

struct Def {
    def: Value,
    source: String,
    folder: Option<String>,
}

/// Mỗi màn một file `screens/<id>.yaml` (chia thư mục con theo nhóm được), hoặc khối `screens:` trong screens.yaml.
fn read_defs(root: &Path, dir: &Path, raw: &Value) -> Result<(IndexMap<String, Def>, Vec<(String, String)>)> {
    let mut defs = IndexMap::new();
    let mut issues = vec![];
    if let Some(m) = raw.get("screens").and_then(Value::as_object) {
        for (id, def) in m {
            defs.insert(id.clone(), Def { def: def.clone(), source: show_path(root, &dir.join("screens.yaml")), folder: None });
        }
    }
    fn walk(root: &Path, d: &Path, folder: Option<String>, defs: &mut IndexMap<String, Def>, issues: &mut Vec<(String, String)>) -> Result<()> {
        let Ok(rd) = std::fs::read_dir(d) else { return Ok(()) };
        let mut entries: Vec<_> = rd.flatten().map(|e| (e.file_name().to_string_lossy().into_owned(), e.path())).collect();
        entries.sort_by(|a, b| locale_cmp(&a.0, &b.0));
        for (name, full) in entries {
            if full.is_dir() {
                walk(root, &full, Some(folder.as_ref().map_or(name.clone(), |f| format!("{f}/{name}"))), defs, issues)?;
                continue;
            }
            let Some(id) = name.strip_suffix(".yaml").or(name.strip_suffix(".yml")) else { continue };
            let mut def = yaml::read(&full)?;
            // Lỡ bọc thêm một tầng `<id>:` như trong screens.yaml cũ: bỏ tầng đó.
            if let Some(m) = def.as_object() && m.len() == 1 && m.get(id).is_some_and(|v| v.is_object() || v.is_array()) {
                def = m[id].clone();
            }
            let source = show_path(root, &full);
            if let Some(d) = defs.get(id) {
                issues.push((id.to_string(), trf!("Screen \"{id}\" is declared twice: {} and {source}.", "Màn \"{id}\" khai báo hai lần: {} và {source}.", d.source)));
                continue;
            }
            defs.insert(id.to_string(), Def { def, source, folder: folder.clone() });
        }
        Ok(())
    }
    walk(root, &dir.join("screens"), None, &mut defs, &mut issues)?;
    Ok((defs, issues))
}

fn opt_text(v: Option<&Value>) -> Option<String> {
    v.filter(|v| !v.is_null()).map(text_of)
}
fn non_empty(v: Option<&Value>) -> Option<String> {
    v.and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string)
}
fn texts(v: Option<&Value>) -> Vec<String> {
    match v {
        Some(Value::Array(l)) => l.iter().map(text_of).collect(),
        Some(Value::String(s)) => vec![s.clone()],
        _ => vec![],
    }
}
fn list(v: Option<&Value>) -> Vec<Value> {
    v.and_then(Value::as_array).cloned().unwrap_or_default()
}
fn positive(v: Option<&Value>) -> Option<f64> {
    let n = match v? {
        Value::String(s) => s.trim().parse().ok()?,
        v => v.as_f64()?,
    };
    (n > 0.0).then_some(n)
}
fn actions_of(v: Option<&Value>) -> Vec<Action> {
    list(v).iter().map(|a| Action {
        id: opt_text(a.get("id")),
        label: opt_text(a.get("label")).or_else(|| opt_text(a.get("id"))),
        to: opt_text(a.get("to")),
        steps: a.get("steps").filter(|s| !s.is_null()).cloned(),
        state: false,
    }).collect()
}

/// Đọc project có source ở `root`.
pub fn load_project(root: &Path) -> Result<Project> { load_from(root, &data_dir(root)) }
pub fn load_from(root: &Path, dir: &Path) -> Result<Project> {
    let dir = dir.to_path_buf();
    let raw = yaml::read(&dir.join("screens.yaml"))?;
    let empty = json!({});
    let app = raw.get("app").filter(|v| !v.is_null()).unwrap_or(&empty);

    let mut subflows = IndexMap::new();
    for (name, value) in raw.get("subflows").and_then(Value::as_object).into_iter().flatten() {
        let def = if let Value::String(f) = value { json!({ "file": f }) } else { value.clone() };
        // true = cùng tên subflow; chuỗi = tên khác.
        let named = |k: &str| if def.get(k) == Some(&Value::Bool(true)) { Some(name.clone()) } else { non_empty(def.get(k)) };
        subflows.insert(name.clone(), Subflow {
            name: name.clone(), file: opt_text(def.get("file")), description: opt_text(def.get("description")),
            keep: def.get("keep") == Some(&Value::Bool(true)), seed: named("seed"), shell: non_empty(def.get("shell")), mock: named("mock"),
        });
    }

    let (defs, load_issues) = read_defs(root, &dir, &raw)?;
    let mut screens = IndexMap::new();
    for (id, Def { def, source, folder }) in defs {
        let no_states = Map::new();
        let states = def.get("states").and_then(Value::as_object).unwrap_or(&no_states);
        let parent = Screen {
            name: opt_text(def.get("name")).unwrap_or_else(|| id.clone()),
            group: opt_text(def.get("group")).or(folder), // file trong thư mục con: tên thư mục là nhóm mặc định
            description: opt_text(def.get("description")),
            source,
            files: texts(def.get("files")),
            requires: texts(def.get("requires")),
            deep_link: opt_text(def.get("deepLink")),
            shot_ignore: list(def.get("shotIgnore")),
            ready: non_empty(def.get("ready")),
            timeout: positive(def.get("timeout")),
            actions: actions_of(def.get("actions")),
            tag: screen_tag(&id),
            default_state: non_empty(def.get("defaultState")),
            states: states.keys().map(|k| state_id(&id, k)).collect(),
            id: id.clone(),
            ..Default::default()
        };
        let mut extra = vec![];
        for (k, st) in states {
            let mut files = parent.files.clone();
            for f in texts(st.get("files")) { if !files.contains(&f) { files.push(f) } }
            let state_name = opt_text(st.get("name")).unwrap_or_else(|| k.clone());
            extra.push(Screen {
                id: state_id(&id, k),
                name: format!("{} · {state_name}", parent.name),
                state_name: Some(state_name),
                group: parent.group.clone(),
                description: opt_text(st.get("description")),
                source: parent.source.clone(),
                files,
                requires: texts(st.get("requires")),
                shot_ignore: parent.shot_ignore.iter().cloned().chain(list(st.get("shotIgnore"))).collect(),
                // ready KHÔNG kế thừa: trạng thái trống không có ô danh sách mà màn cha chờ.
                ready: non_empty(st.get("ready")),
                timeout: positive(st.get("timeout")).or(parent.timeout),
                actions: actions_of(st.get("actions")),
                tag: parent.tag.clone(),
                parent: Some(id.clone()),
                state: Some(k.clone()),
                from: non_empty(st.get("from")),
                steps: Some(Value::Array(list(st.get("steps")))),
                ..Default::default()
            });
        }
        screens.insert(id, parent);
        for s in extra { screens.insert(s.id.clone(), s); }
    }

    let uint = |k: &str| app.get(k).and_then(Value::as_u64);
    let size = Regex::new(r"^\d+x\d+$").unwrap();
    let id = opt_text(app.get("id"));
    Ok(Project {
        root: root.to_path_buf(),
        app: App {
            name: opt_text(app.get("name")).or_else(|| id.clone()).unwrap_or_else(|| base_name(root)),
            id,
            platform: opt_text(app.get("platform")).unwrap_or_else(|| "android".into()),
            root: opt_text(app.get("root")),
            clear_state: app.get("clearState").filter(|v| !v.is_null()).cloned().unwrap_or(Value::Bool(true)),
            shot_ignore: app.get("shotIgnore").filter(|v| !v.is_null()).cloned(),
            shot_threshold: app.f64("shotThreshold"),
            keep_versions: app.f64("keepVersions"),
            keep_run_artifacts: uint("keepRunArtifacts"),
            keep_runs: uint("keepRuns").filter(|n| *n > 0),
            build: opt_text(app.get("build")),
            url: opt_text(app.get("url")),
            timeout: positive(app.get("timeout")),
            retries: uint("retries").unwrap_or(1),
            launch_args: app.get("launchArgs").and_then(Value::as_object).cloned(),
            screen_size: non_empty(app.get("screenSize")).filter(|s| size.is_match(s)),
            mock: MockConfig::parse(app.get("mock")),
        },
        subflows,
        screens,
        notes: read_list(&dir.join("notes.yaml"), "notes")?,
        load_issues,
        dir,
    })
}
pub fn base_name(p: &Path) -> String {
    p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

// ---------- ghi chú / task ----------
/// Danh sách trong file YAML (`notes:`, `images:`). File có nội dung mà không đúng dạng thì báo lỗi: coi là rỗng thì lần ghi sau sẽ xóa sạch.
pub(crate) fn read_list(file: &Path, key: &str) -> Result<Vec<Value>> {
    let v = yaml::read(file)?;
    match v.get(key) {
        Some(Value::Array(l)) => Ok(l.clone()),
        Some(Value::Null) => Ok(vec![]),
        None if v.as_object().is_some_and(Map::is_empty) => Ok(vec![]),
        _ => bail!("{}", trf!("{} has the wrong shape: a list is expected under \"{key}:\".", "{} sai dạng: cần danh sách nằm dưới khóa \"{key}:\".", file.display())),
    }
}
/// Mở file để khóa. Phải có quyền đọc: Windows không khóa được file chỉ mở để ghi nối.
pub(crate) fn open_lock(f: &Path) -> Option<std::fs::File> { std::fs::File::options().create(true).read(true).append(true).open(f).ok() }
/// File khóa của một thư mục dữ liệu, để trong `generated/` (không commit, tạo lại được). App, CLI và `mflow serve` cùng dùng.
fn lock_file(dir: &Path, kind: &str) -> Option<std::fs::File> {
    if !dir.is_dir() { return None; }
    let d = dir.join("generated");
    std::fs::create_dir_all(&d).ok()?;
    open_lock(&d.join(format!(".{kind}.lock")))
}
pub(crate) struct EditLock { _file: Option<std::fs::File>, _here: std::sync::MutexGuard<'static, ()> }
/// Mọi thao tác ghi dữ liệu project đi lần lượt, giữa các luồng lẫn giữa các chương trình.
pub(crate) fn edit_lock(dir: &Path) -> EditLock {
    static HERE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let here = HERE.lock().unwrap_or_else(|e| e.into_inner());
    // Máy không cho tạo file khóa (ổ chỉ đọc…) thì vẫn còn khóa trong tiến trình.
    EditLock { _file: lock_file(dir, "edit").filter(|f| f.lock().is_ok()), _here: here }
}
/// Giữ suốt một lượt chụp hoặc một lần dọn. None: chương trình khác đang giữ.
pub(crate) fn try_capture_lock(dir: &Path) -> Option<Option<std::fs::File>> {
    let Some(f) = lock_file(dir, "capture") else { return Some(None) };
    match f.try_lock() { Ok(()) => Some(Some(f)), Err(std::fs::TryLockError::WouldBlock) => None, Err(_) => Some(None) }
}
/// Đọc project mới nhất rồi sửa, không bị luồng khác chen giữa.
pub fn edit<T>(root: &Path, f: impl FnOnce(&mut Project) -> Result<T>) -> Result<T> {
    let _g = edit_lock(&data_dir(root));
    f(&mut load_project(root)?)
}

pub fn save_notes(p: &Project) -> Result<()> {
    let head = format!(
        "# Notes and tasks per screen. Edit by hand, with \"mflow note\", or in the viewer.\n# status: {} · type: {}\n",
        NOTE_STATUSES.join(" | "), NOTE_TYPES.join(" | "),
    );
    let tmp = p.dir.join(format!("notes.yaml.{}.tmp", std::process::id()));
    std::fs::write(&tmp, head + &yaml::stringify_checked(&json!({ "notes": p.notes }), 80)?)?;
    std::fs::rename(tmp, p.notes_file())?;
    Ok(())
}
fn next_note_id(notes: &[Value]) -> String {
    let max = notes.iter().filter_map(|n| n.str("id")?.strip_prefix("N-")?.parse::<u64>().ok()).max().unwrap_or(0);
    format!("N-{}", max + 1)
}

/// Vùng khoanh trên ảnh theo tỉ lệ 0..1, để không phụ thuộc độ phân giải máy. Nhận object {x,y,w,h} hoặc chuỗi "x,y,w,h".
pub fn parse_region(input: Option<&Value>) -> Result<Option<Value>> {
    let parts: Vec<f64> = match input {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(s)) if s.is_empty() => return Ok(None),
        Some(Value::String(s)) => s.split(',').map(|x| x.trim().parse().unwrap_or(f64::NAN)).collect(),
        Some(v) => ["x", "y", "w", "h"].iter().map(|k| v.f64(k).unwrap_or(f64::NAN)).collect(),
    };
    let ok = parts.len() == 4 && parts.iter().all(|v| v.is_finite()) && parts[0] >= 0.0 && parts[1] >= 0.0 && parts[2] > 0.0 && parts[3] > 0.0
        && parts[0] + parts[2] <= 1.0001 && parts[1] + parts[3] <= 1.0001;
    if !ok { bail!("{}", tr!("region must be x,y,w,h between 0 and 1, for example 0.1,0.6,0.8,0.1", "region phải là x,y,w,h trong khoảng 0..1, ví dụ 0.1,0.6,0.8,0.1")); }
    let r = |v: f64| num(js_round(v * 10000.0) / 10000.0);
    Ok(Some(json!({ "x": r(parts[0]), "y": r(parts[1]), "w": r(parts[2]), "h": r(parts[3]) })))
}

#[derive(Default, Clone, Debug)]
pub struct NewNote {
    pub screen: Option<String>,
    pub text: String,
    pub element: Option<String>,
    pub kind: Option<String>,
    pub author: Option<String>,
    pub region: Option<Value>,
    /// Ảnh EVD mà vùng được khoanh trên đó; khi đó `screen` bỏ trống được.
    pub image: Option<String>,
    pub build: Option<String>,
}
impl NewNote {
    pub fn to_json(&self) -> Value { compact(json!({ "screen": self.screen, "text": self.text, "element": self.element, "type": self.kind, "author": self.author, "region": self.region, "image": self.image, "build": self.build })) }
    pub fn from_json(v: &Value) -> Self {
        let s = |k: &str| v.get(k).filter(|x| truthy(Some(x))).map(text_of);
        Self { screen: s("screen"), text: s("text").unwrap_or_default(), element: s("element"), kind: s("type"), author: s("author"), region: v.get("region").cloned(), image: s("image"), build: s("build") }
    }
}

fn check_type(t: &str) -> Result<()> {
    if !NOTE_TYPES.contains(&t) { bail!("{}", trf!("type must be one of: {}", "type phải là một trong: {}", NOTE_TYPES.join(", "))); }
    Ok(())
}
fn check_status(s: &str) -> Result<()> {
    if !NOTE_STATUSES.contains(&s) { bail!("{}", trf!("status must be one of: {}", "status phải là một trong: {}", NOTE_STATUSES.join(", "))); }
    Ok(())
}
/// 8 ký tự đầu hash của ảnh hiện tại: để biết vùng được khoanh trên bản ảnh nào.
fn shot_ref(p: &Project, screen: &str) -> Option<String> {
    read_snapshots(p).ok()?.get(screen)?.str("hash").map(|h| take(h, 8))
}

pub fn add_note(p: &mut Project, n: NewNote) -> Result<Value> {
    match &n.screen {
        Some(s) if !p.screens.contains_key(s) => bail!("{}", trf!("No screen \"{s}\" in screens.yaml.", "Không có màn hình \"{s}\" trong screens.yaml.")),
        None if n.image.is_none() => bail!("{}", tr!("No screen \"undefined\" in screens.yaml.", "Không có màn hình \"undefined\" trong screens.yaml.")),
        _ => {}
    }
    if n.text.trim().is_empty() { bail!("{}", tr!("The note needs some text.", "Ghi chú cần có nội dung.")); }
    let kind = n.kind.unwrap_or_else(|| "bug".into());
    check_type(&kind)?;
    let region = parse_region(n.region.as_ref())?;
    let mut m = Map::new();
    m.insert("id".into(), json!(next_note_id(&p.notes)));
    if let Some(s) = &n.screen { m.insert("screen".into(), json!(s)); }
    if let Some(i) = &n.image { m.insert("image".into(), json!(i)); }
    if let Some(b) = &n.build { m.insert("build".into(), json!(b)); }
    if let Some(e) = &n.element { m.insert("element".into(), json!(e)); }
    if let Some(r) = region {
        m.insert("region".into(), r);
        if n.image.is_none() && let Some(h) = n.screen.as_deref().and_then(|s| shot_ref(p, s)) { m.insert("shot".into(), json!(h)); }
    }
    m.insert("type".into(), json!(kind));
    m.insert("status".into(), json!("open"));
    m.insert("text".into(), json!(n.text.trim()));
    m.insert("author".into(), json!(n.author.or_else(user).unwrap_or_else(|| "unknown".into())));
    m.insert("created".into(), json!(now_z()));
    let note = Value::Object(m);
    p.notes.push(note.clone());
    save_notes(p)?;
    Ok(note)
}

/// Sửa một task; trường không có trong `patch` thì giữ nguyên, region null = bỏ vùng.
pub fn update_note(p: &mut Project, id: &str, patch: &Value) -> Result<Value> {
    let Some(k) = p.notes.iter().position(|n| n.str("id") == Some(id)) else { bail!("{}", trf!("No note {id}.", "Không có ghi chú {id}.")) };
    let mut n = p.notes[k].as_object().cloned().unwrap_or_default();
    let has_image = truthy(n.get("image"));
    if let Some(t) = patch.get("text") {
        let t = text_of(t);
        if t.trim().is_empty() || patch["text"].is_null() { bail!("{}", tr!("The note needs some text.", "Ghi chú cần có nội dung.")); }
        n.insert("text".into(), json!(t.trim()));
    }
    if let Some(t) = patch.get("type") {
        check_type(t.as_str().unwrap_or(""))?;
        n.insert("type".into(), t.clone());
    }
    if let Some(s) = patch.get("status") {
        check_status(s.as_str().unwrap_or(""))?;
        n.insert("status".into(), s.clone());
    }
    if let Some(s) = patch.get("screen") {
        let s = s.as_str().unwrap_or("");
        if if s.is_empty() { !has_image } else { !p.screens.contains_key(s) } { bail!("{}", trf!("No screen \"{s}\".", "Không có màn hình \"{s}\".")); }
        if s.is_empty() { n.shift_remove("screen"); } else { n.insert("screen".into(), json!(s)); }
    }
    if let Some(e) = patch.get("element") {
        if truthy(Some(e)) { n.insert("element".into(), e.clone()); } else { n.shift_remove("element"); }
    }
    if patch.get("region").is_some() {
        n.shift_remove("shot");
        match parse_region(patch.get("region"))? {
            Some(r) => {
                n.insert("region".into(), r);
                if !has_image && let Some(h) = n.get("screen").and_then(Value::as_str).and_then(|s| shot_ref(p, s)) { n.insert("shot".into(), json!(h)); }
            }
            None => { n.shift_remove("region"); }
        }
    }
    n.insert("updated".into(), json!(now_z()));
    p.notes[k] = Value::Object(n);
    save_notes(p)?;
    Ok(p.notes[k].clone())
}

pub fn delete_note(p: &mut Project, id: &str) -> Result<Value> {
    let Some(k) = p.notes.iter().position(|n| n.str("id") == Some(id)) else { bail!("{}", trf!("No note {id}.", "Không có ghi chú {id}.")) };
    let n = p.notes.remove(k);
    save_notes(p)?;
    Ok(n)
}
pub fn set_note_status(p: &mut Project, id: &str, status: &str) -> Result<Value> {
    check_status(status)?;
    update_note(p, id, &json!({ "status": status }))
}

pub fn read_snapshots(p: &Project) -> Result<Map<String, Value>> {
    let f = p.shots_dir().join("index.json");
    if !f.exists() { return Ok(Map::new()); }
    Ok(serde_json::from_str(&std::fs::read_to_string(f)?)?)
}
/// Ghi qua file tạm: dừng giữa chừng không làm mất danh sách ảnh.
pub fn write_snapshots(p: &Project, data: &Map<String, Value>) -> Result<()> {
    let f = p.shots_dir().join("index.json");
    let tmp = p.shots_dir().join(format!("index.json.{}.tmp", std::process::id()));
    write_json(&tmp, &Value::Object(data.clone()))?;
    std::fs::rename(tmp, f)?;
    Ok(())
}
