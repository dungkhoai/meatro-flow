//! Dữ liệu một project cho giao diện: đọc qua lõi (thư mục dữ liệu, hoặc máy host) ở luồng nền, giao diện chỉ hiển thị.
use crate::flow::Flow;
use mflow_core::util::{Json, plain, truthy};
use mflow_core::{Result, ops, registry::Entry, versions::Img};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

pub struct Data {
    pub entry: Entry,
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
    /// Chỉ có ở project của máy host: dấu của bản này, tin nhắn và agent đang nối bên đó.
    pub stamp: Option<String>,
    pub agent: Value,
}

pub fn group_of(s: &Value) -> &str { s.str("group").unwrap_or(tr!("Other", "Khác")) }
pub fn open_note(n: &Value) -> bool { n.str("status") != Some("done") }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Filter { All, Stale, Changed, Failed, NoShot, Tasks, Orphan }
impl Filter {
    pub fn all() -> [(Filter, &'static str); 7] { [(Filter::All, tr!("All", "Tất cả")), (Filter::Stale, tr!("Needs recapture", "Cần chụp lại")), (Filter::Changed, tr!("Changed in the last run", "Đổi ở lượt gần nhất")), (Filter::Failed, tr!("Path errors", "Lỗi đường đi")), (Filter::NoShot, tr!("No screenshot yet", "Chưa có ảnh")), (Filter::Tasks, tr!("Open tasks", "Có task mở")), (Filter::Orphan, tr!("Unreachable", "Không có đường vào"))] }
}

impl Data {
    pub fn load(entry: &Entry) -> Result<Arc<Self>> {
        let mut g = ops::graph(entry)?;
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
        let web = app.str("platform") == Some("web");
        let flow = Arc::new(Flow::new(&screens, &by_id, app.str("root"), web, None));
        Ok(Arc::new(Self { entry: entry.clone(), stamp: g.str("stamp").map(str::to_string), agent: g["agent"].take(), web, app, screens, by_id, notes, runs, issues, qc, flow, open, words }))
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
        let bad = self.screens.iter().filter_map(|s| { let r = &s["lastResult"]; (r.str("status") == Some("failed")).then(|| (true, s.str("id"), r.str("error").unwrap_or("").to_string(), tr!("last run", "lượt chụp gần nhất").to_string())) });
        let mut l: Vec<_> = bad.chain(self.issues.iter().map(|i| (i.str("level") == Some("error"), i.str("screen"), i.str("message").unwrap_or("").to_string(), i.str("file").unwrap_or(tr!("screen map", "bản đồ màn hình")).to_string()))).collect();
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
        (self.base(a) == self.base(b)).then(|| tr!("change state", "đổi trạng thái").into())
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
pub fn status() -> [(&'static str, &'static str); 4] { [("open", tr!("Open", "Mở")), ("in_progress", tr!("In progress", "Đang làm")), ("review", tr!("In review", "Chờ kiểm tra")), ("done", tr!("Done", "Xong"))] }
pub fn types() -> [(&'static str, &'static str); 4] { [("bug", tr!("Bug", "Lỗi")), ("design", tr!("Design", "Thiết kế")), ("copy", tr!("Copy", "Nội dung chữ")), ("question", tr!("Question", "Câu hỏi"))] }
pub fn label_of<'a>(l: &[(&str, &'a str)], k: &'a str) -> &'a str { l.iter().find(|x| x.0 == k).map_or(k, |x| x.1) }
pub fn run_name(r: &Value) -> &str { r.str("label").filter(|l| !l.is_empty()).or(r.str("id")).unwrap_or("") }
/// `v`: xóa ảnh rồi thêm ảnh khác có thể trùng tên, giờ thêm thì khác.
pub fn qc_url(e: &Value) -> String { format!("qc/files/{}?v={}", mflow_core::graph::encode(e.str("file").unwrap_or("")), mflow_core::graph::encode(e.str("added").unwrap_or(""))) }
/// Câu dán vào agent: agent tự lấy ngữ cảnh và ảnh cắt qua MCP hoặc CLI.
pub fn agent_prompt(n: &Value, s: Option<&Value>) -> String {
    let id = n.str("id").unwrap_or("");
    let place = s.map_or(tr!("marked on an EVD image (no screen linked)", "QC khoanh trên ảnh (chưa gắn màn)").into(), |s| trf!("on screen \"{}\" ({})", "trên màn \"{}\" ({})", s.str("name").unwrap_or(""), s.str("id").unwrap_or("")));
    trf!("Fix task {id} {place}: {}\nGet its place in the code and the image of the area to fix with the get_task tool of the meatro-flow MCP server (or `mflow task {id}`). When done, call resolve_task (or `mflow resolve {id} \"<what you changed>\"`).", "Sửa task {id} {place}: {}\nLấy vị trí trong code và ảnh vùng cần sửa bằng tool get_task của MCP meatro-flow (hoặc `mflow task {id}`), sửa xong thì resolve_task (hoặc `mflow resolve {id} \"<đã sửa gì>\"`).", n.str("text").unwrap_or(""))
}

/// Đọc ảnh, thu nhỏ còn cạnh dài `max`, đổi sang BGRA cho GPU.
pub fn picture(file: &Path, max: usize) -> Option<image::Frame> {
    let mut i = Img::read(file).ok()?.shrink(max);
    for p in i.px.as_chunks_mut::<4>().0 { p.swap(0, 2); }
    Some(image::Frame::new(image::RgbaImage::from_raw(i.w as u32, i.h as u32, i.px)?))
}
