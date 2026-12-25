//! Dữ liệu một project cho giao diện: đọc thư mục dữ liệu qua lõi ở luồng nền, giao diện chỉ hiển thị.
use crate::flow::Flow;
use mflow_core::util::{Json, mtime_ms, plain, truthy};
use mflow_core::{Result, graph::build_graph, project::load_project, registry::data_dir, versions::Img};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub struct Data {
    /// Thư mục dữ liệu (ảnh, lượt chụp…).
    pub dir: PathBuf,
    pub web: bool,
    pub app: Value,
    pub screens: Vec<Value>,
    pub by_id: HashMap<String, usize>,
    pub notes: Vec<Value>,
    pub runs: Vec<Value>,
    pub issues: Vec<Value>,
    pub qc: Vec<Value>,
    pub flow: Arc<Flow>,
    /// Số task chưa xong của mỗi màn.
    pub open: HashMap<String, usize>,
    words: Vec<String>,
}

pub fn group_of(s: &Value) -> &str { s.str("group").unwrap_or("Khác") }
pub fn open_note(n: &Value) -> bool { n.str("status") != Some("done") }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Filter { All, Stale, Changed, Failed, NoShot, Tasks, Orphan }
impl Filter {
    pub const ALL: [(Filter, &str); 7] = [(Filter::All, "Tất cả"), (Filter::Stale, "Cần chụp lại"), (Filter::Changed, "Đổi ở lượt gần nhất"), (Filter::Failed, "Lỗi đường đi"), (Filter::NoShot, "Chưa có ảnh"), (Filter::Tasks, "Có task mở"), (Filter::Orphan, "Không có đường vào")];
}

impl Data {
    pub fn load(root: &Path) -> Result<Arc<Self>> {
        let p = load_project(root)?;
        let mut g = build_graph(&p)?;
        let mut take = |k: &str| match g[k].take() { Value::Array(l) => l, _ => vec![] };
        let (screens, notes, runs, issues, qc) = (take("screens"), take("notes"), take("runs"), take("issues"), take("qc"));
        let mut open = HashMap::new();
        for n in notes.iter().filter(|n| open_note(n)) { if let Some(s) = n.str("screen") { *open.entry(s.to_string()).or_default() += 1; } }
        let words = screens.iter().map(|s| {
            let labels = s.arr("actions").iter().filter_map(|a| a.str("label"));
            plain(&["id", "name", "group", "stateName"].iter().filter_map(|k| s.str(k)).chain(labels).collect::<Vec<_>>().join("\n"))
        }).collect();
        let by_id: HashMap<String, usize> = screens.iter().enumerate().map(|(i, s)| (s.str("id").unwrap_or("").to_string(), i)).collect();
        let app = g["app"].take();
        let flow = Arc::new(Flow::new(&screens, &by_id, app.str("root"), p.app.is_web(), None));
        Ok(Arc::new(Self { dir: p.dir.clone(), web: p.app.is_web(), app, screens, by_id, notes, runs, issues, qc, flow, open, words }))
    }
    pub fn screen(&self, id: &str) -> Option<&Value> { self.by_id.get(id).map(|i| &self.screens[*i]) }
    pub fn image(&self, id: &str) -> Option<&Value> { self.qc.iter().find(|e| e.str("id") == Some(id)) }
    pub fn note(&self, id: &str) -> Option<&Value> { self.notes.iter().find(|n| n.str("id") == Some(id)) }
    pub fn app_name(&self) -> &str { self.app.str("name").unwrap_or("app") }
    pub fn stale(&self) -> impl Iterator<Item = &Value> { self.screens.iter().filter(|s| truthy(s.get("stale"))) }
    /// Màn có đường vào, tức là chụp được.
    pub fn reachable(&self) -> impl Iterator<Item = &Value> { self.screens.iter().filter(|s| !s["path"].is_null()) }
    /// Vấn đề của bản đồ và màn lỗi ở lượt chụp gần nhất: (là lỗi, màn, nội dung, từ đâu). Lỗi lên trước.
    pub fn problems(&self) -> Vec<(bool, Option<&str>, String, String)> {
        let bad = self.screens.iter().filter_map(|s| { let r = &s["lastResult"]; (r.str("status") == Some("failed")).then(|| (true, s.str("id"), r.str("error").unwrap_or("").to_string(), "lượt chụp gần nhất".to_string())) });
        let mut l: Vec<_> = bad.chain(self.issues.iter().map(|i| (i.str("level") == Some("error"), i.str("screen"), i.str("message").unwrap_or("").to_string(), i.str("file").unwrap_or("bản đồ màn hình").to_string()))).collect();
        l.sort_by_key(|x| !x.0);
        l
    }
    pub fn name<'a>(&'a self, id: &'a str) -> &'a str { self.screen(id).and_then(|s| s.str("name")).unwrap_or(id) }
    pub fn test(&self, s: &Value, f: Filter) -> bool {
        let last = s.pointer("/lastResult/status").and_then(Value::as_str);
        match f {
            Filter::All => true,
            Filter::Stale => truthy(s.get("stale")),
            Filter::Changed => matches!(last, Some("changed" | "new")),
            Filter::Failed => last == Some("failed"),
            Filter::NoShot => s["shot"].is_null(),
            Filter::Tasks => self.open.contains_key(s.str("id").unwrap_or("")),
            Filter::Orphan => s["path"].is_null(),
        }
    }
    pub fn count(&self, f: Filter) -> usize { self.screens.iter().filter(|s| self.test(s, f)).count() }
    pub fn find(&self, q: &str) -> Vec<usize> {
        let q = plain(q.trim());
        (0..self.screens.len()).filter(|i| self.words[*i].contains(&q)).collect()
    }
    /// Các nhóm màn và số màn (kể cả trạng thái), theo thứ tự khai báo.
    pub fn groups(&self) -> Vec<(&str, usize)> {
        let mut l: Vec<(&str, usize)> = vec![];
        for s in &self.screens { let g = group_of(s); match l.iter_mut().find(|x| x.0 == g) { Some(x) => x.1 += 1, None => l.push((g, 1)) } }
        l
    }
    /// Trạng thái không khai báo nút riêng thì dùng nút của màn cha.
    pub fn actions(&self, id: &str) -> &[Value] {
        let Some(s) = self.screen(id) else { return &[] };
        let own = s.arr("actions");
        if own.iter().any(|a| a.str("to").is_some()) { return own; }
        s.str("parent").and_then(|p| self.screen(p)).map_or(own, |p| p.arr("actions"))
    }
    fn base<'a>(&'a self, id: &'a str) -> &'a str { self.screen(id).and_then(|s| s.str("parent")).unwrap_or(id) }
    /// Nhãn trên mũi tên giữa hai màn liền nhau.
    pub fn hop(&self, a: &str, b: &str) -> Option<String> {
        if let Some(x) = self.actions(a).iter().find(|x| x.str("to") == Some(b)) { return Some(format!("“{}”", x.str("label").unwrap_or(""))); }
        (self.base(a) == self.base(b)).then(|| "đổi trạng thái".into())
    }
    pub fn next(&self, id: &str) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = vec![];
        for a in self.actions(id) {
            let Some(to) = a.str("to").filter(|t| self.by_id.contains_key(*t)) else { continue };
            if !out.iter().any(|x| x.0 == to) { out.push((to.into(), format!("“{}”", a.str("label").unwrap_or("")))); }
        }
        out
    }
    pub fn incoming(&self, id: &str) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = vec![];
        for s in &self.screens {
            for a in s.arr("actions").iter().filter(|a| a.str("to") == Some(id)) {
                let from = s.str("id").unwrap_or("");
                if !out.iter().any(|x| x.0 == from) { out.push((from.into(), format!("“{}”", a.str("label").unwrap_or("")))); }
            }
        }
        out
    }
    /// Màn gốc và mọi trạng thái của nó.
    pub fn states(&self, id: &str) -> Vec<String> {
        let base = self.base(id);
        let l = self.screen(base).map_or(&[][..], |s| s.arr("states"));
        if l.is_empty() { return vec![]; }
        std::iter::once(base.to_string()).chain(l.iter().filter_map(|x| x.as_str().map(str::to_string))).collect()
    }
    /// Chuỗi màn khi chuyển sang `id`: giữ chuỗi đang đi nếu nối được, không thì lấy đường ngắn nhất từ lúc mở app.
    pub fn trail(&self, old: &[String], at: &str, id: &str) -> Vec<String> {
        if old.iter().any(|x| x == id) { return old.to_vec(); }
        if let Some(k) = old.iter().position(|x| x == at) {
            if self.actions(at).iter().any(|a| a.str("to") == Some(id)) { return old[..=k].iter().cloned().chain([id.to_string()]).collect(); }
            if self.base(at) == self.base(id) { let mut l = old.to_vec(); l[k] = id.into(); return l; }
        }
        let l: Vec<String> = self.screen(id).and_then(|s| s.pointer("/path/parts")).and_then(Value::as_array).into_iter().flatten().filter(|x| x.str("type") == Some("screen")).filter_map(|x| x.str("id").map(str::to_string)).collect();
        if l.is_empty() { vec![id.into()] } else { l }
    }
    /// `shots/a%40b.png?v=…` → file trên đĩa.
    pub fn file(&self, url: &str) -> PathBuf {
        let path = url.split('?').next().unwrap_or("").as_bytes();
        let (mut out, mut i) = (vec![], 0);
        while i < path.len() {
            let hex = (path[i] == b'%').then(|| path.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok())).flatten();
            match hex { Some(b) => { out.push(b); i += 3; } None => { out.push(path[i]); i += 1; } }
        }
        self.dir.join(String::from_utf8_lossy(&out).as_ref())
    }
}

/// Số phiên bản lúc task được khoanh (theo hash ảnh), hoặc bản trước khi chụp lại.
pub fn reported<'a>(n: &Value, s: Option<&'a Value>) -> Option<&'a Value> {
    let l = s?.pointer("/shot/versions")?.as_array()?;
    n.str("shot").and_then(|h| l.iter().find(|v| v.str("hash") == Some(h))).or_else(|| { let f = n.pointer("/review/from")?.as_u64()?; l.iter().find(|v| v["v"].as_u64() == Some(f)) })
}
pub fn region(n: &Value) -> Option<[f32; 4]> {
    let r = n.get("region")?;
    Some([r.f64("x")? as f32, r.f64("y")? as f32, r.f64("w")? as f32, r.f64("h")? as f32])
}
pub const STATUS: [(&str, &str); 4] = [("open", "Mở"), ("in_progress", "Đang làm"), ("review", "Chờ kiểm tra"), ("done", "Xong")];
pub const TYPES: [(&str, &str); 4] = [("bug", "Lỗi"), ("design", "Thiết kế"), ("copy", "Nội dung chữ"), ("question", "Câu hỏi")];
pub fn label_of<'a>(l: &[(&str, &'a str)], k: &'a str) -> &'a str { l.iter().find(|x| x.0 == k).map_or(k, |x| x.1) }
pub fn run_name(r: &Value) -> &str { r.str("label").filter(|l| !l.is_empty()).or(r.str("id")).unwrap_or("") }
pub fn qc_url(e: &Value) -> String { format!("qc/files/{}", mflow_core::graph::encode(e.str("file").unwrap_or(""))) }
/// Câu dán vào agent: agent tự lấy ngữ cảnh và ảnh cắt qua MCP hoặc CLI.
pub fn agent_prompt(n: &Value, s: Option<&Value>) -> String {
    let id = n.str("id").unwrap_or("");
    let place = s.map_or("QC khoanh trên ảnh (chưa gắn màn)".into(), |s| format!("trên màn \"{}\" ({})", s.str("name").unwrap_or(""), s.str("id").unwrap_or("")));
    format!("Sửa task {id} {place}: {}\nLấy vị trí trong code và ảnh vùng cần sửa bằng tool get_task của MCP meatro-flow (hoặc `mflow task {id}`), sửa xong thì resolve_task (hoặc `mflow resolve {id} \"<đã sửa gì>\"`).", n.str("text").unwrap_or(""))
}

/// Dấu vết của dữ liệu trên đĩa: đổi nghĩa là có người (CLI, agent, git) vừa sửa, cần đọc lại.
pub fn stamp(root: &Path) -> u64 {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let (dir, mut h) = (data_dir(root), DefaultHasher::new());
    let mut add = |f: &Path| (f.to_string_lossy(), mtime_ms(f).map(f64::to_bits), std::fs::metadata(f).map(|m| m.len()).ok()).hash(&mut h);
    for f in ["screens.yaml", "notes.yaml", "shots/index.json", "qc/images.yaml"] { add(&dir.join(f)); }
    for d in ["screens", "runs"] {
        let mut l: Vec<PathBuf> = std::fs::read_dir(dir.join(d)).into_iter().flatten().flatten().map(|e| e.path()).filter(|f| f.extension().is_some_and(|x| x == "yaml" || x == "json")).collect();
        l.sort();
        for f in &l { add(f); }
    }
    h.finish()
}

/// Đọc ảnh, thu nhỏ còn cạnh dài `max`, đổi sang BGRA cho GPU.
pub fn picture(file: &Path, max: usize) -> Option<image::Frame> {
    let mut i = Img::read(file).ok()?.shrink(max);
    for p in i.px.as_chunks_mut::<4>().0 { p.swap(0, 2); }
    Some(image::Frame::new(image::RgbaImage::from_raw(i.w as u32, i.h as u32, i.px)?))
}
