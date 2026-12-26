//! Thao tác của giao diện trên một project. Project ở máy này thì đọc ghi thẳng, project của máy host thì gửi qua mạng.
use crate::project::{NewNote, add_note, delete_note, edit, load_project, update_note};
use crate::registry::Entry;
use crate::service::Service;
use crate::util::*;
use crate::{Result, anyhow, bail, graph, qc, storage, versions};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

pub enum Op {
    AddNote(NewNote),
    UpdateNote(String, Value),
    DeleteNote(String),
    UpdateImages(Vec<String>, Value),
    DeleteImages(Vec<String>),
    /// Thêm ảnh hoặc video từ đĩa. `meta`: version, screen, author. `from`: khung hình lấy từ video nào, giây thứ mấy.
    AddFile { file: PathBuf, name: String, meta: Value, from: Option<(String, f64)> },
}
pub fn run(e: &Entry, op: Op) -> Result<Value> {
    if let Some((h, id)) = e.far() {
        let at = |s: &str| format!("/p/{id}/api/{s}");
        return match op {
            Op::AddNote(n) => h.json("POST", &at("notes"), Some(&n.to_json())),
            Op::UpdateNote(n, patch) => h.json("PATCH", &at(&format!("notes/{n}")), Some(&patch)),
            Op::DeleteNote(n) => h.json("DELETE", &at(&format!("notes/{n}")), None),
            Op::UpdateImages(ids, mut patch) => { patch["ids"] = json!(ids); h.json("PATCH", &at("qc"), Some(&patch)) }
            Op::DeleteImages(ids) => h.json("DELETE", &at("qc"), Some(&json!({ "ids": ids }))),
            Op::AddFile { file, name, meta, from } => {
                let (video, _) = qc::check_name(&name)?;
                if std::fs::metadata(&file)?.len() > qc::limit(video) { bail!("{}", trf!("The file is too large (up to {} MB).", "File quá lớn (tối đa {} MB).", qc::limit(video) >> 20)); }
                let g = |k: &str| meta.str(k).unwrap_or("").to_string();
                let (of, t) = from.map_or_else(Default::default, |(i, t)| (i, t.to_string()));
                h.upload(id, &file, &[("name", name), ("version", g("version")), ("screen", g("screen")), ("author", g("author")), ("from", of), ("t", t)])
            }
        };
    }
    edit(&e.root, |p| Ok(match op {
        Op::AddNote(n) => add_note(p, n)?,
        Op::UpdateNote(n, patch) => update_note(p, &n, &patch)?,
        Op::DeleteNote(n) => delete_note(p, &n)?,
        Op::UpdateImages(ids, patch) => json!(qc::set_images(p, &ids, &patch)?),
        Op::DeleteImages(ids) => json!(qc::delete_images(p, &ids)?),
        Op::AddFile { file, name, meta, from } => {
            qc::check_name(&name)?;
            let part = qc::upload_path(p)?;
            std::fs::copy(file, &part)?;
            qc::add_image(p, &part, qc::NewImage { name, meta, from })?
        }
    }))
}

pub fn graph(e: &Entry) -> Result<Value> { match e.far() { Some((h, id)) => h.json("GET", &format!("/p/{id}/api/graph"), None), None => graph::build_graph(&load_project(&e.root)?) } }
pub fn read_run(e: &Entry, run: &str) -> Result<Value> { match e.far() { Some((h, id)) => h.json("GET", &format!("/p/{id}/api/runs/{run}"), None), None => versions::read_run(&load_project(&e.root)?, run) } }
/// File trên đĩa của một `url` trong dữ liệu project (ảnh, video, log). Project của máy host thì tải về trước.
pub fn fetch(e: &Entry, url: &str) -> Result<PathBuf> {
    match e.far() { Some((h, id)) => h.fetch(id, url), None => Ok(e.dir().join(http_decode(url.split('?').next().unwrap_or("")))) }
}
fn http_decode(s: &str) -> String { url::form_urlencoded::parse(format!("x={}", s.replace('+', "%2B")).as_bytes()).next().map(|x| x.1.into_owned()).unwrap_or_default() }

/// So hai phiên bản ảnh. `url` trong kết quả là ảnh tô chỗ khác, mở bằng `fetch`.
pub fn diff(e: &Entry, screen: &str, a: u64, b: u64) -> Result<Value> {
    if let Some((h, id)) = e.far() {
        let q = format!("screen={}&a={a}&b={b}", graph::encode(screen));
        let mut v = h.json("GET", &format!("/p/{id}/api/diff?{q}"), None)?;
        v["url"] = json!(format!("api/diff.png?{q}"));
        return Ok(v);
    }
    let mut v = versions::diff_versions(&load_project(&e.root)?, screen, Some(&a.to_string()), Some(&b.to_string()), true, &[])?;
    v["url"] = json!(v.str("image").and_then(|f| Path::new(f).file_name()).map(|f| format!("generated/diffs/{}", graph::encode(&f.to_string_lossy()))));
    Ok(v)
}

/// Lấy một khung hình của video thành ảnh EVD (cần ffmpeg ở máy đang ngồi).
pub fn grab_frame(e: &Entry, video: &str, url: &str, t: f64) -> Result<Value> {
    let src = fetch(e, url)?;
    if !src.exists() { bail!("{}", trf!("No video {video}.", "Không có video {video}.")); }
    let part = std::env::temp_dir().join(format!("mflow-frame-{}.png", crate::remote::random(9)));
    let r = command("ffmpeg").args(["-v", "error", "-y", "-ss", &t.max(0.).to_string(), "-i"]).arg(src).args(["-frames:v", "1"]).arg(&part).stdin(std::process::Stdio::null()).output();
    let out = match r {
        Err(_) => Err(anyhow!("{}", tr!("ffmpeg is needed to extract frames. Or take a screenshot of the player and paste it here with Ctrl+V.", "Cần cài ffmpeg để lấy khung hình. Hoặc chụp màn hình trình phát rồi dán vào đây bằng Ctrl+V."))),
        Ok(o) if !o.status.success() || !part.exists() => Err(anyhow!("{}", trf!("Could not extract the frame at second {t}: {}", "Không lấy được khung hình ở giây {t}: {}", String::from_utf8_lossy(&o.stderr).trim()))),
        Ok(_) => run(e, Op::AddFile { file: part.clone(), name: format!("frame-{t:.1}s.png"), meta: json!({}), from: Some((video.into(), t)) }),
    };
    let _ = std::fs::remove_file(part);
    out
}

/// Tổng dung lượng và từng mục dọn được: (mục, số file, dung lượng).
pub fn storage_plan(e: &Entry, keep: u32, runs: u32) -> Result<(u64, Vec<(String, usize, u64)>)> {
    let v = match e.far() { Some((h, id)) => h.json("GET", &format!("/p/{id}/api/storage?keep={keep}&runs={runs}"), None)?, None => storage::plan(&load_project(&e.root)?, Some(keep as f64), Some(runs as f64))?.to_json() };
    let n = |v: &Value| v.as_u64().unwrap_or(0);
    Ok((n(&v["total"]), v["items"].as_object().into_iter().flatten().map(|(k, x)| (k.clone(), n(&x["count"]) as usize, n(&x["bytes"]))).collect()))
}
/// Dọn rồi trả (đã giảm, còn lại). `remember`: từ nay tự giữ mức này sau mỗi lần chụp.
pub fn storage_clean(e: &Entry, items: &[String], keep: u32, runs: u32, remember: bool) -> Result<(u64, u64)> {
    if let Some((h, id)) = e.far() {
        let v = h.json("POST", &format!("/p/{id}/api/storage"), Some(&json!({ "items": items, "keep": keep, "runs": runs, "remember": remember })))?;
        return Ok((v["freed"].as_u64().unwrap_or(0), v["total"].as_u64().unwrap_or(0)));
    }
    let (keep, runs) = (keep as f64, runs as f64);
    edit(&e.root, |p| { let r = storage::clean(p, items, Some(keep), Some(runs))?; if remember { storage::remember_limits(p, keep, runs)?; } Ok(r) })
}

// ---------- agent ----------
pub fn tell_agent(svc: &Service, e: &Entry, text: &str, task: Option<&str>, screen: Option<&str>) -> Result<Value> {
    match e.far() { Some((h, id)) => h.json("POST", &format!("/p/{id}/api/agent/messages"), Some(&json!({ "text": text, "task": task, "screen": screen }))), None => svc.hub.send(&e.id, text, task, screen) }
}
pub fn answer_agent(svc: &Service, e: &Entry, m: &str, answer: &str, decline: bool, remember: bool) -> Result<Value> {
    match e.far() { Some((h, id)) => h.json("POST", &format!("/p/{id}/api/agent/messages/{m}"), Some(&json!({ "answer": answer, "decline": decline }))), None => svc.answer(e, m, answer, decline, remember) }
}
pub fn withdraw(svc: &Service, e: &Entry, m: &str) -> Result<Value> {
    match e.far() { Some((h, id)) => h.json("DELETE", &format!("/p/{id}/api/agent/messages/{m}"), None), None => svc.hub.withdraw(&e.id, m) }
}
