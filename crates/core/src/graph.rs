//! Gộp bản đồ màn + ảnh + ghi chú + cảnh báo thành một JSON cho giao diện.
use crate::path::{Paths, describe_path};
use crate::project::{Project, base_name, decl_hash};
use crate::util::*;
use crate::validate::validate;
use crate::versions::{Shots, list_runs, read_shots};
use crate::{Result, bail, qc};
use indexmap::IndexMap;
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Màn cần chụp lại và lý do: chưa có ảnh, lượt trước lỗi, sửa code hoặc khai báo sau lần chụp, dev báo đã sửa task.
/// Màn không có đường vào thì không tính (không chụp được).
pub fn stale_screens(p: &Project, shots: &Shots, runs: &[Value]) -> IndexMap<String, Vec<String>> {
    let last = last_results(runs);
    let paths = Paths::new(p);
    let mut out = IndexMap::new();
    for s in p.screens.values().filter(|s| paths.has(&s.id)) {
        let mut why = vec![];
        let e = shots.get(&s.id);
        if e.is_none() { why.push(tr!("no screenshot", "chưa có ảnh").to_string()); }
        if last.get(s.id.as_str()).is_some_and(|(_, x)| x.str("status") == Some("failed")) { why.push(tr!("failed last run", "lượt trước lỗi").into()); }
        if let Some(e) = e {
            let since = e.str("checkedAt").or(e.str("capturedAt")).and_then(parse_time).map_or(f64::NAN, |d| d.timestamp_millis() as f64);
            let edited: Vec<String> = s.files.iter().filter(|f| mtime_ms(&resolve(&p.root, f)).is_some_and(|t| t > since)).map(|f| base_name(f.as_ref())).collect();
            if !edited.is_empty() { why.push(trf!("code changed: {}", "sửa code: {}", edited.join(", "))); }
            // So nội dung khai báo, không so giờ sửa file.
            if e.str("decl").is_some_and(|d| d != decl_hash(s)) { why.push(trf!("declaration changed: {}", "sửa khai báo: {}", s.source)); }
            let fixed: Vec<&str> = p.notes.iter().filter(|n| n.str("screen") == Some(&s.id) && truthy(n.get("resolution")) && n.str("status") == Some("review")
                && n.str("updated").and_then(parse_time).is_some_and(|d| d.timestamp_millis() as f64 > since)).filter_map(|n| n.str("id")).collect();
            if !fixed.is_empty() { why.push(trf!("developer reported {} fixed", "dev báo đã sửa {}", fixed.join(", "))); }
        }
        if !why.is_empty() { out.insert(s.id.clone(), why); }
    }
    out
}
pub fn stale(p: &Project) -> Result<IndexMap<String, Vec<String>>> {
    Ok(stale_screens(p, &read_shots(p)?, &list_runs(p, 20)))
}

/// Kết quả gần nhất của mỗi màn: (lượt, kết quả).
fn last_results(runs: &[Value]) -> HashMap<&str, (&Value, &Value)> {
    let mut last = HashMap::new();
    for r in runs { for x in r.arr("results") { if let Some(s) = x.str("screen") { last.entry(s).or_insert((r, x)); } } }
    last
}

/// `encodeURIComponent` cho từng đoạn đường dẫn.
pub fn encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}
fn shot_url(file: &str, hash: &str) -> String {
    format!("shots/{}?v={}", file.split('/').map(encode).collect::<Vec<_>>().join("/"), take(hash, 8))
}

pub fn build_graph(p: &Project) -> Result<Value> {
    let shots = read_shots(p)?;
    let issues: Vec<Value> = validate(p, true).iter().map(|i| i.to_json()).collect();
    let runs = list_runs(p, 50);
    let last = last_results(&runs);
    let stale = stale_screens(p, &shots, &runs);
    let paths = Paths::new(p);
    let screens: Vec<Value> = p.screens.values().map(|s| {
        let mut v = s.to_json();
        v["path"] = paths.to(&s.id).map(|r| describe_path(p, &r)).unwrap_or(Value::Null);
        v["lastResult"] = last.get(s.id.as_str()).map(|(r, x)| {
            let mut m = Map::from_iter([("run".to_string(), r["id"].clone()), ("at".to_string(), r["startedAt"].clone())]);
            m.extend(x.as_object().cloned().unwrap_or_default());
            Value::Object(m)
        }).unwrap_or(Value::Null);
        v["stale"] = json!(stale.get(&s.id));
        v["shot"] = shots.get(&s.id).map(|e| json!({
            "url": shot_url(e.str("file").unwrap_or(""), e.str("hash").unwrap_or("")), "capturedAt": e["capturedAt"], "checkedAt": e["checkedAt"], "changed": e["changed"], "v": e["v"], "run": e["run"],
            "versions": e.arr("versions").iter().map(|x| json!({
                "v": x["v"], "hash": take(x.str("hash").unwrap_or(""), 8), "url": shot_url(x.str("file").unwrap_or(""), x.str("hash").unwrap_or("")),
                "capturedAt": x["capturedAt"], "run": x["run"], "commit": x["commit"], "diff": x["diff"],
            })).collect::<Vec<_>>(),
        })).unwrap_or(Value::Null);
        v
    }).collect();
    let runs: Vec<Value> = runs.iter().map(without_results).collect();
    Ok(json!({
        "app": p.app.to_json(), "subflows": p.subflows.iter().map(|(k, s)| (k.clone(), s.to_json())).collect::<Map<_, _>>(),
        "screens": screens, "notes": p.notes, "qc": qc::list_images(p)?, "issues": issues, "runs": runs,
    }))
}
pub fn without_results(r: &Value) -> Value {
    let mut m = r.as_object().cloned().unwrap_or_default();
    m.shift_remove("results");
    Value::Object(m)
}

/// Các màn bị ảnh hưởng bởi file đã sửa (so với `base`, mặc định HEAD = thay đổi chưa commit).
pub fn changed_screens(p: &Project, base: Option<&str>) -> Result<Vec<String>> {
    let r = p.root.to_string_lossy();
    let a = output("git", &["-C", &r, "diff", "--name-only", "--relative", base.unwrap_or("HEAD")]);
    let b = output("git", &["-C", &r, "ls-files", "--others", "--exclude-standard"]);
    let (Some(a), Some(b)) = (a, b) else { bail!("{}", tr!("Could not read git diff. --changed only works in a git repo.", "Không đọc được git diff. --changed chỉ dùng được trong git repo.")) };
    let changed: HashSet<&str> = a.lines().chain(b.lines()).map(str::trim).filter(|l| !l.is_empty()).collect();
    Ok(p.screens.values().filter(|s| s.files.iter().any(|f| changed.contains(f.trim_start_matches("./"))) || (!s.source.ends_with("screens.yaml") && changed.contains(s.source.as_str()))).map(|s| s.id.clone()).collect())
}

/// Dấu vết của dữ liệu trên đĩa: đổi nghĩa là có người (CLI, agent, git) vừa sửa, cần đọc lại.
pub fn stamp(dir: &Path) -> u64 {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut h = DefaultHasher::new();
    let mut add = |f: &Path| (f.to_string_lossy(), mtime_ms(f).map(f64::to_bits), std::fs::metadata(f).map(|m| m.len()).ok()).hash(&mut h);
    for f in ["screens.yaml", "notes.yaml", "shots/index.json", "qc/images.yaml"] { add(&dir.join(f)); }
    for d in ["screens", "runs"] {
        let mut l: Vec<PathBuf> = std::fs::read_dir(dir.join(d)).into_iter().flatten().flatten().map(|e| e.path()).filter(|f| f.extension().is_some_and(|x| x == "yaml" || x == "json")).collect();
        l.sort();
        for f in &l { add(f); }
    }
    h.finish()
}
