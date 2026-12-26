//! Dung lượng dữ liệu project và dọn bớt. Luôn tính trước (plan) rồi mới xóa (clean), chỉ xóa đúng các mục được chọn.
use crate::project::{Project, try_capture_lock, write_snapshots};
use crate::util::*;
use crate::versions::{bulky_logs, drop_twins, gzip_file, needed_by_task, old_pngs, pngs_to_webp, read_shots, run_dirs, twin_of};
use crate::{Result, bail, qc};
use serde_json::{Map, Value, json};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const FRESH_MS: f64 = 10.0 * 60.0 * 1000.0; // file tạm vừa ghi có thể đang được dùng
pub fn items() -> [(&'static str, &'static str); 8] { [
    ("twins", tr!("Duplicates of the latest screenshots", "Bản trùng của ảnh mới nhất")), ("webp", tr!("PNG images to convert to WebP", "Ảnh PNG đổi được sang WebP")), ("pack", tr!("Uncompressed failure logs", "Log lỗi chưa nén")), ("versions", tr!("Old versions", "Bản ảnh cũ")), ("logs", tr!("Logs of failed screens", "Log của màn chụp lỗi")), ("temp", tr!("Temporary files", "Tệp tạm")), ("qc", tr!("Finished EVD images", "Ảnh EVD đã xong")), ("unused", tr!("Unused images", "Ảnh không còn dùng")),
] }

#[derive(Clone, Debug)]
struct Item { id: Option<String>, v: Option<u64>, file: PathBuf, size: u64 }
pub struct Plan {
    pub keep: usize,
    pub runs: usize,
    pub total: u64,
    pub parts: Value,
    items: Vec<(&'static str, Vec<Item>)>,
}
impl Plan {
    /// (mục, nhãn, số file, dung lượng)
    pub fn summary(&self) -> Vec<(&'static str, &'static str, usize, u64)> {
        self.items.iter().map(|(k, l)| (*k, items().iter().find(|i| i.0 == *k).unwrap().1, l.len(), l.iter().map(|x| x.size).sum())).collect()
    }
    pub fn to_json(&self) -> Value {
        json!({ "keep": self.keep, "runs": self.runs, "total": self.total, "parts": self.parts, "items": self.summary().into_iter().map(|(k, _, n, b)| (k.to_string(), json!({ "count": n, "bytes": b }))).collect::<Map<_, _>>() })
    }
    fn list(&self, k: &str) -> &[Item] {
        self.items.iter().find(|i| i.0 == k).map_or(&[], |i| &i.1)
    }
}

fn size_of(f: &Path) -> u64 {
    std::fs::symlink_metadata(f).map_or(0, |m| m.len())
}
fn dir_size(d: &Path) -> u64 {
    walk(d).iter().map(|f| size_of(f)).sum()
}
fn old_enough(f: &Path) -> bool {
    mtime_ms(f).is_some_and(|t| t < now_ms() - FRESH_MS)
}

/// keep: số bản ảnh giữ lại mỗi màn; runs: số lượt giữ log lỗi.
pub fn plan(p: &Project, keep: Option<f64>, runs: Option<f64>) -> Result<Plan> {
    let keep = keep.filter(|k| k.trunc() != 0.0 && k.is_finite()).map_or(3, |k| k.max(1.0) as usize);
    let runs = runs.filter(|r| *r >= 0.0).map_or(3, |r| r as usize);
    let shots = read_shots(p)?;
    let at = |f: &str| p.shots_dir().join(f);
    let open = |n: &&Value| n.str("status") != Some("done");
    let (mut old, mut twins, mut unused) = (vec![], vec![], vec![]);
    let mut used: HashSet<PathBuf> = HashSet::from([at("index.json")]);
    for (id, e) in &shots {
        let known = p.screens.contains_key(id);
        let cur = e.str("file").unwrap_or("?");
        used.insert(at(cur));
        let item = |f: &str, v: Option<u64>| Item { id: Some(id.clone()), v, file: at(f), size: size_of(&at(f)) };
        for (i, v) in e.arr("versions").iter().enumerate() {
            let f = v.str("file").unwrap_or("?");
            used.insert(at(f));
            if known && i >= keep && f != cur && !needed_by_task(p, id, v) { old.push(item(f, v["v"].as_u64())); }
        }
        if let Some(f) = twin_of(p, e).filter(|_| known) { twins.push(item(&f, None)); }
        if !known && !p.notes.iter().filter(open).any(|n| n.str("screen") == Some(id)) {
            let mut l = vec![cur];
            for v in e.arr("versions") { if let Some(f) = v.str("file") && !l.contains(&f) { l.push(f); } }
            unused.extend(l.into_iter().filter(|f| at(f).exists()).map(|f| item(f, None)));
        }
    }
    let loose = |f: PathBuf| Item { id: None, v: None, size: size_of(&f), file: f };
    // Không đọc được danh sách ảnh thì không kết luận file nào là thừa.
    if !shots.is_empty() { unused.extend(walk(&p.shots_dir()).into_iter().filter(|f| !used.contains(f) && old_enough(f)).map(loose)); }
    // WebP không mất nét nhẹ hơn khoảng 40%. Bản trùng sẽ bị bỏ nên không tính.
    let webp = old_pngs(p, &shots).iter().map(|f| at(f)).filter(|f| !twins.iter().any(|t: &Item| t.file == *f)).map(|f| Item { id: None, v: None, size: size_of(&f) / 10 * 4, file: f }).collect();
    // Nén chứ không xóa: phần giảm được ước theo tỉ lệ nén 1/10.
    let pack = run_dirs(p).into_iter().take(runs).flat_map(|d| bulky_logs(&p.runs_dir().join(d))).map(|f| Item { id: None, v: None, size: size_of(&f) / 10 * 9, file: f }).collect();
    let logs = run_dirs(p).into_iter().skip(runs).map(|d| { let f = p.runs_dir().join(d); Item { id: None, v: None, size: dir_size(&f), file: f } }).collect();
    let temp = walk(&p.generated_dir()).into_iter().filter(|f| old_enough(f) && f.extension().is_none_or(|e| e != "lock")).map(loose).collect();
    let images = qc::list_images(p)?;
    let done = images.iter().filter(|e| {
        let id = e.str("id");
        let mine: Vec<&Value> = p.notes.iter().filter(|n| n.str("image") == id).collect();
        let frames: Vec<&str> = images.iter().filter(|x| x.pointer("/from/image").and_then(Value::as_str) == id).filter_map(|x| x.str("id")).collect();
        let framed: Vec<&Value> = p.notes.iter().filter(|n| n.str("image").is_some_and(|i| frames.contains(&i))).collect();
        (!mine.is_empty() || !framed.is_empty()) && !mine.iter().chain(&framed).any(|n| open(n))
    }).map(|e| { let f = qc::image_file(p, e); Item { id: e.str("id").map(str::to_string), v: None, size: size_of(&f), file: f } }).collect();
    Ok(Plan {
        keep, runs, total: dir_size(&p.dir),
        parts: json!({ "shots": dir_size(&p.shots_dir()), "runs": dir_size(&p.runs_dir()), "temp": dir_size(&p.generated_dir()), "qc": dir_size(&p.dir.join("qc")) }),
        items: vec![("twins", twins), ("webp", webp), ("pack", pack), ("versions", old), ("logs", logs), ("temp", temp), ("qc", done), ("unused", unused)],
    })
}

/// Dọn các mục được chọn. Trả về (đã giảm, còn lại). Đang có lượt chụp thì không dọn, vì lượt đó đang ghi vào cùng thư mục.
pub fn clean(p: &Project, items: &[String], keep: Option<f64>, runs: Option<f64>) -> Result<(u64, u64)> {
    let Some(_busy) = try_capture_lock(&p.dir) else { bail!("{}", tr!("This project is being captured. Clean it when the run is done.", "Đang có lượt chụp của project này. Chờ chụp xong rồi dọn.")) };
    let pl = plan(p, keep, runs)?;
    if items.is_empty() || items.iter().any(|k| !self::items().iter().any(|i| i.0 == k)) { bail!("{}", trf!("Choose what to clean: {}.", "Chọn mục cần dọn: {}.", self::items().map(|i| i.0).join(", "))); }
    let has = |k: &str| items.iter().any(|i| i == k);
    let mut shots = read_shots(p)?;
    let mut remove: Vec<PathBuf> = vec![];
    if has("twins") { drop_twins(p, &mut shots)?; }
    if has("pack") { for x in pl.list("pack") { gzip_file(&x.file)?; } }
    if has("versions") {
        for x in pl.list("versions") {
            if let Some(l) = shots[x.id.as_deref().unwrap()]["versions"].as_array_mut() { l.retain(|v| v["v"].as_u64() != x.v); }
            remove.push(x.file.clone());
        }
    }
    if has("unused") {
        for x in pl.list("unused") {
            if let Some(id) = &x.id { shots.shift_remove(id); }
            remove.push(x.file.clone());
        }
    }
    // Ghi danh sách trước khi xóa file: dừng giữa chừng thì chỉ thừa file, không mất ảnh đang được trỏ tới.
    if !remove.is_empty() { write_snapshots(p, &shots)?; }
    for k in ["logs", "temp"] { if has(k) { remove.extend(pl.list(k).iter().map(|x| x.file.clone())); } }
    for f in remove { let _ = if f.is_dir() { std::fs::remove_dir_all(&f) } else { std::fs::remove_file(&f) }; }
    if has("webp") { pngs_to_webp(p, &mut shots)?; }
    if has("qc") && !pl.list("qc").is_empty() { qc::delete_images(p, &pl.list("qc").iter().filter_map(|x| x.id.clone()).collect::<Vec<_>>())?; }
    let after = dir_size(&p.dir);
    Ok((pl.total.saturating_sub(after), after))
}

/// Ghi giới hạn vào screens.yaml để các lần chụp sau tự dọn. Chỉ sửa đúng hai dòng, comment và phần khác giữ nguyên.
pub fn remember_limits(p: &Project, keep: f64, runs: f64) -> Result<()> {
    let mut text = std::fs::read_to_string(p.screens_file())?;
    for (k, v) in [("keepVersions", keep.max(1.0) as u64), ("keepRunArtifacts", runs.max(0.0) as u64)] { text = set_app_key(&text, k, &v.to_string()); }
    // Bản sửa phải đọc lại ra đúng số; không thì thôi, giữ file cũ.
    let v = crate::yaml::parse(&text)?;
    if v.pointer("/app/keepVersions").and_then(Value::as_f64) != Some(keep.max(1.0).trunc()) { bail!("{}", tr!("Could not write the limits to screens.yaml. Add app.keepVersions by hand.", "Không ghi được giới hạn vào screens.yaml, thêm app.keepVersions bằng tay.")); }
    Ok(std::fs::write(p.screens_file(), text)?)
}
fn set_app_key(text: &str, key: &str, value: &str) -> String {
    let mut lines: Vec<String> = text.split('\n').map(str::to_string).collect();
    let Some(app) = lines.iter().position(|l| l.trim_end() == "app:" || l.starts_with("app: #") || l.starts_with("app:  ")) else { return text.into() };
    let mut last = app;
    let mut ind = "  ".to_string();
    for i in app + 1..lines.len() {
        let l = &lines[i];
        if l.trim().is_empty() || l.trim_start().starts_with('#') { continue; }
        let n = l.len() - l.trim_start().len();
        if n == 0 { break; }
        if last == app { ind = l[..n].to_string(); }
        if n == ind.len() && l.trim_start().starts_with(&format!("{key}:")) {
            let note = l.find(" #").map(|k| l[k..].to_string()).unwrap_or_default();
            lines[i] = format!("{ind}{key}: {value}{note}");
            return lines.join("\n");
        }
        last = i;
    }
    lines.insert(last + 1, format!("{ind}{key}: {value}"));
    lines.join("\n")
}

pub fn fmt_bytes(n: u64) -> String {
    let mb = n as f64 / 1048576.0;
    if n >= 10485760 { format!("{} MB", js_round(mb)) } else if n >= 1048576 { format!("{mb:.1} MB") } else { format!("{} KB", n.div_ceil(1024)) }
}

/// Chạy trước mỗi lượt chụp: bỏ thứ chắc chắn thừa mà không mất thông tin nào (ảnh lưu trùng, ảnh PNG, log chưa nén).
pub fn tidy(p: &Project, shots: &mut crate::versions::Shots) -> Result<()> {
    drop_twins(p, shots)?;
    pngs_to_webp(p, shots)?;
    for d in run_dirs(p) { for f in bulky_logs(&p.runs_dir().join(d)) { gzip_file(&f)?; } }
    Ok(())
}
