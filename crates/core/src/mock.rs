//! Mock API: dữ liệu cố định cho từng màn / trạng thái, lưu trong repo app để ảnh chụp không lệch theo dữ liệu thật.
//!
//! `.mflow/mocks/<bộ>/<METHOD> <đường dẫn>.json`: một API (request + response), sửa tay được.
use crate::project::Project;
use crate::util::*;
use crate::{Result, anyhow, path::query_string};
use regex::Regex;
use serde_json::{Map, Value, json};
use std::path::PathBuf;

pub const MOCK_PREFIX: &str = "/_mflow/";

pub fn mocks_dir(p: &Project) -> PathBuf {
    p.dir.join("mocks")
}
pub fn set_dir(p: &Project, name: &str) -> PathBuf {
    mocks_dir(p).join(name)
}
/// Tên các bộ mock trong .mflow/mocks/.
pub fn set_names(p: &Project) -> Vec<String> {
    let mut l: Vec<String> = std::fs::read_dir(mocks_dir(p)).into_iter().flatten().flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    l.sort();
    l
}

/// Bộ nền + bộ của các subflow `mock` trên đường đi.
pub fn mock_sets(p: &Project, reqs: &[String]) -> Vec<String> {
    let Some(m) = &p.app.mock else { return vec![] };
    let mut sets = vec![];
    if set_dir(p, &m.base).exists() { sets.push(m.base.clone()); }
    for r in reqs {
        if let Some(n) = p.subflows.get(r).and_then(|s| s.mock.clone()) && !sets.contains(&n) { sets.push(n); }
    }
    sets
}
pub fn mock_key(sets: &[String]) -> String {
    if sets.is_empty() { "_".into() } else { sets.join("+") }
}

/// Tên file cho một API: "GET orders__12.json", có query thì thêm hash ngắn.
pub fn fixture_file(method: &str, api_path: &str, query: &Map<String, Value>) -> String {
    let re = Regex::new(r"[^A-Za-z0-9_.@-]+").unwrap();
    let slug = re.replace_all(api_path.trim_matches('/'), "__").into_owned();
    let q = if query.is_empty() { String::new() } else { format!("@{}", &sha1_hex(query_string(query.iter().map(|(k, v)| (k.as_str(), text_of(v)))))[..6]) };
    format!("{} {}{q}.json", method.to_uppercase(), if slug.is_empty() { "root" } else { &slug })
}

#[derive(Clone, Debug)]
pub struct Fixture {
    pub raw: Value,
    pub method: String,
    pub path: String,
    pub file: String,
    re: Regex,
}
impl Fixture {
    pub fn status(&self) -> u16 {
        self.raw.get("status").and_then(Value::as_u64).unwrap_or(200) as u16
    }
}

/// Đọc các API của một bộ. Lỗi cú pháp JSON thì báo tên file.
pub fn load_set(p: &Project, name: &str) -> Result<Vec<Fixture>> {
    let mut out = vec![];
    for f in set_files(p, name) {
        let rel = show_path(&p.root, &f);
        let raw: Value = serde_json::from_str(&std::fs::read_to_string(&f)?).map_err(|e| anyhow!("{}", trf!("Invalid JSON in mock: {rel}: {e}", "Mock lỗi JSON: {rel}: {e}")))?;
        let Some(path) = raw.get("path").filter(|v| truthy(Some(v))).map(text_of) else { continue };
        out.push(Fixture { method: raw.str("method").unwrap_or("GET").to_uppercase(), re: path_re(&path), path, file: rel, raw });
    }
    Ok(out)
}
pub fn set_files(p: &Project, name: &str) -> Vec<PathBuf> {
    let mut l: Vec<PathBuf> = std::fs::read_dir(set_dir(p, name)).into_iter().flatten().flatten().map(|e| e.path()).filter(|f| f.extension().is_some_and(|e| e == "json")).collect();
    l.sort();
    l
}

/// Mẫu đường dẫn: `/orders/:id`, `/search/*`.
fn path_re(p: &str) -> Regex {
    let src = p.split('/').map(|s| if s == "*" { ".*".into() } else if s.starts_with(':') { "[^/]+".into() } else { regex::escape(s) }).collect::<Vec<String>>().join("/");
    Regex::new(&format!("^{src}/?$")).unwrap()
}

/// API khớp: bộ sau đè bộ trước; trong một bộ, path cố định và khớp nhiều query hơn được ưu tiên.
pub fn find_fixture<'a>(list: &'a [Fixture], method: &str, api_path: &str, query: &Map<String, Value>) -> Option<&'a Fixture> {
    let mut best: Option<(&Fixture, usize)> = None;
    for (i, fx) in list.iter().enumerate() {
        if fx.method != method || !fx.re.is_match(api_path) { continue; }
        let none = Map::new();
        let q = fx.raw.get("query").and_then(Value::as_object).unwrap_or(&none);
        if !q.iter().all(|(k, v)| query.get(k).map(text_of) == Some(text_of(v))) { continue; }
        let score = i * 1000 + if fx.path.contains([':', '*']) { 0 } else { 500 } + q.len();
        if best.is_none_or(|(_, s)| score > s) { best = Some((fx, score)); }
    }
    best.map(|b| b.0)
}

/// Danh sách bộ mock và các API trong đó (lệnh `mflow mock`).
pub fn list_mocks(p: &Project) -> Result<Vec<Value>> {
    set_names(p).into_iter().map(|set| {
        let routes: Vec<Value> = load_set(p, &set)?.iter().map(|f| json!({ "method": f.method, "path": f.path, "query": f.raw.get("query"), "status": f.raw.get("status").cloned().unwrap_or(json!(200)), "file": f.file })).collect();
        let used: Vec<&String> = p.subflows.values().filter(|s| s.mock.as_deref() == Some(&set)).map(|s| &s.name).collect();
        Ok(json!({ "set": set, "routes": routes, "usedBy": used }))
    }).collect()
}
