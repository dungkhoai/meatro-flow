//! Agent đọc và sửa file của bản đồ qua MCP. Dữ liệu nằm ngoài source code nên nhiều agent không được mở thẳng.
//! Chỉ các file khai báo; ảnh, lượt chụp và task có tool riêng.
use crate::project::{Project, edit_lock};
use crate::util::*;
use crate::{Result, bail, yaml};
use serde_json::{Map, Value};
use std::path::{Component, Path, PathBuf};

const PLACES: &str = "screens.yaml, screens/, subflows/, mocks/";

fn find(p: &Project, path: &str) -> Result<PathBuf> {
    let path = path.trim();
    // Nhận cả đường dẫn đầy đủ (như các tool khác in ra) lẫn đường dẫn trong thư mục dữ liệu.
    let full = if Path::new(path).is_absolute() { normalize(Path::new(path)) } else { resolve(&p.dir, path.strip_prefix(".mflow/").unwrap_or(path)) };
    let Ok(rel) = full.strip_prefix(normalize(&p.dir)) else { bail!("{path} is outside the project data ({}).", p.dir.display()) };
    let mut c = rel.components();
    let ok = match c.next() {
        None => true,
        Some(Component::Normal(x)) => x == "screens.yaml" && c.next().is_none() || ["screens", "subflows", "mocks"].iter().any(|d| x == *d),
        _ => false,
    };
    if !ok { bail!("Only these can be read and edited: {PLACES}. Tasks and images have their own tools."); }
    // Không theo link ra ngoài thư mục dữ liệu.
    if let (Some(at), Ok(top)) = (full.ancestors().find(|d| d.exists()), p.dir.canonicalize()) && !at.canonicalize()?.starts_with(top) { bail!("{path} points outside the project data."); }
    Ok(full)
}

pub fn read_file(p: &Project, path: &str) -> Result<String> {
    let f = find(p, path)?;
    if f.is_dir() {
        let mut l: Vec<String> = std::fs::read_dir(&f)?.flatten().map(|e| e.file_name().to_string_lossy().into_owned() + if e.path().is_dir() { "/" } else { "" }).collect();
        if f == normalize(&p.dir) { l.retain(|x| PLACES.contains(x.as_str())); }
        l.sort_by(|a, b| locale_cmp(a, b));
        let n = l.len();
        l.truncate(200);
        if n > 200 { l.push(format!("… {} more, use find_screens.", n - 200)); }
        return Ok(l.join("\n"));
    }
    if !f.exists() { bail!("No file {path}."); }
    Ok(std::fs::read_to_string(f)?)
}

/// Các lệnh máy sẽ chạy: `app.build` và `shell` của subflow.
fn commands(v: &Value) -> Map<String, Value> {
    let mut m = Map::new();
    if let Some(b) = v.pointer("/app/build").filter(|b| !b.is_null()) { m.insert("app.build".into(), b.clone()); }
    for (k, s) in v.get("subflows").and_then(Value::as_object).into_iter().flatten() { if let Some(c) = s.get("shell").filter(|c| !c.is_null()) { m.insert(format!("subflows.{k}.shell"), c.clone()); } }
    m
}

pub enum Change<'a> { Content(&'a str), Replace(&'a str, &'a str), Delete }

/// Ghi, thay một đoạn, hoặc xóa một file. Sai cú pháp thì không ghi.
pub fn write_file(p: &Project, path: &str, change: Change) -> Result<String> {
    let f = find(p, path)?;
    let map = f == normalize(&p.screens_file());
    let ext = f.extension().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
    if f.is_dir() || !["yaml", "yml", "json"].contains(&ext.as_str()) { bail!("Only .yaml and .json files can be written."); }
    let _g = edit_lock(&p.dir);
    let old = std::fs::read_to_string(&f).ok();
    let text = match change {
        Change::Delete => {
            if map { bail!("screens.yaml cannot be deleted."); }
            if old.is_none() { bail!("No file {path}."); }
            std::fs::remove_file(&f)?;
            return Ok(format!("Deleted {}.", p.at(&rel_path(&p.dir, &f))));
        }
        Change::Content(t) => t.to_string(),
        Change::Replace(a, b) => {
            let Some(t) = &old else { bail!("No file {path}. Send content to create it.") };
            match t.matches(a).count() { 1 if !a.is_empty() => t.replacen(a, b, 1), 0 => bail!("The `old` text was not found in {path}."), n => bail!("The `old` text appears {n} times in {path}. Send a longer piece.") }
        }
    };
    if ext == "json" { serde_json::from_str::<Value>(&text).map_err(|e| crate::anyhow!("Invalid JSON, nothing written: {e}"))?; }
    else {
        // Subflow Maestro có nhiều tài liệu YAML trong một file, Maestro tự kiểm tra.
        let v = if f.starts_with(p.dir.join("subflows")) { Value::Null } else { yaml::parse(&text).map_err(|e| crate::anyhow!("Invalid YAML, nothing written: {e}"))? };
        if map && commands(&v) != old.as_deref().and_then(|t| yaml::parse(t).ok()).map(|v| commands(&v)).unwrap_or_default() {
            bail!("app.build and shell are commands that run on the user's computer, so this tool cannot change them. Ask the user to edit them in {}.", f.display());
        }
    }
    std::fs::create_dir_all(f.parent().unwrap())?;
    let tmp = f.with_extension(format!("{ext}.tmp"));
    std::fs::write(&tmp, if text.ends_with('\n') { text } else { text + "\n" })?;
    std::fs::rename(&tmp, &f)?;
    Ok(format!("{} {}. Call validate once all screens are edited.", if old.is_some() { "Updated" } else { "Created" }, p.at(&rel_path(&p.dir, &f))))
}
