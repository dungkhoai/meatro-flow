//! Ảnh/video QC tự thêm (chụp từ bản build đang test). Lỗi khoanh trên ảnh là task bình thường trong notes.yaml (có `image: E-1`).
//!
//! - `.mflow/qc/images.yaml`: danh sách ảnh (bản build, màn liên quan, ghi chú)
//! - `.mflow/qc/files/E-1-login.png`: file gốc
use crate::project::{Project, read_list};
use crate::util::*;
use crate::{Result, bail, yaml};
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};

pub const MEDIA: [(&str, bool, &str); 9] = [
    ("png", false, "image/png"), ("jpg", false, "image/jpeg"), ("jpeg", false, "image/jpeg"), ("webp", false, "image/webp"), ("gif", false, "image/gif"),
    ("mp4", true, "video/mp4"), ("m4v", true, "video/mp4"), ("mov", true, "video/quicktime"), ("webm", true, "video/webm"),
];
fn ext_of(name: &str) -> String {
    Path::new(name).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}
/// (là video?, kiểu MIME) theo đuôi file.
pub fn media_of(name: &str) -> Option<(bool, &'static str)> {
    let e = ext_of(name);
    MEDIA.iter().find(|m| m.0 == e).map(|m| (m.1, m.2))
}
pub const fn limit(video: bool) -> u64 {
    if video { 500 * 1024 * 1024 } else { 30 * 1024 * 1024 }
}

pub fn files_dir(p: &Project) -> PathBuf {
    p.dir.join("qc").join("files")
}
pub fn image_file(p: &Project, e: &Value) -> PathBuf {
    files_dir(p).join(Path::new(e.str("file").unwrap_or("?")).file_name().unwrap_or_default())
}
fn num_of(name: &str) -> u64 {
    name.strip_prefix("E-").map(|s| s.chars().take_while(char::is_ascii_digit).collect::<String>()).and_then(|s| s.parse().ok()).unwrap_or(0)
}

pub fn list_images(p: &Project) -> Result<Vec<Value>> {
    Ok(read_list(&p.dir.join("qc").join("images.yaml"), "images")?.iter().filter(|e| truthy(e.get("id")) && truthy(e.get("file"))).cloned().collect())
}
pub fn find_image(p: &Project, id: &str) -> Option<Value> {
    list_images(p).ok()?.into_iter().find(|e| e.str("id") == Some(id))
}
fn save(p: &Project, images: &[Value]) -> Result<()> {
    std::fs::create_dir_all(files_dir(p))?;
    let dir = p.dir.join("qc");
    if !dir.join(".gitignore").exists() {
        std::fs::write(dir.join(".gitignore"), "# Videos are usually large, so they are not committed. Remove these lines to share videos through git.\n*.mp4\n*.m4v\n*.mov\n*.webm\n*.part\n")?;
    }
    let tmp = dir.join(format!("images.yaml.{}.tmp", std::process::id()));
    std::fs::write(&tmp, format!("# EVD images. Bugs marked on them are in notes.yaml (image: E-…).\n{}", yaml::stringify_checked(&json!({ "images": images }), 0)?))?;
    Ok(std::fs::rename(tmp, dir.join("images.yaml"))?)
}

/// Trường sửa được của ảnh; giá trị null = bỏ trường.
fn clean(p: &Project, patch: &Value) -> Result<Map<String, Value>> {
    let mut out = Map::new();
    if let Some(s) = patch.get("screen") {
        let s = s.as_str().unwrap_or("");
        if !s.is_empty() && !p.screens.contains_key(s) { bail!("{}", trf!("No screen \"{s}\".", "Không có màn \"{s}\".")); }
        out.insert("screen".into(), if s.is_empty() { Value::Null } else { json!(s) });
    }
    for k in ["version", "note", "author"] {
        if let Some(v) = patch.get(k) {
            let t = if v.is_null() { String::new() } else { take(text_of(v).trim(), 500) };
            out.insert(k.into(), if t.is_empty() { Value::Null } else { json!(t) });
        }
    }
    Ok(out)
}

/// Đầu file có đúng là loại đã khai không (đổi đuôi file không qua được).
fn sniff(h: &[u8], mime: &str) -> bool {
    match mime {
        "image/png" => h.starts_with(b"\x89PNG"),
        "image/jpeg" => h.starts_with(b"\xff\xd8\xff"),
        "image/gif" => h.starts_with(b"GIF8"),
        "image/webp" => h.starts_with(b"RIFF") && h.get(8..12) == Some(b"WEBP"),
        "video/webm" => h.starts_with(b"\x1a\x45\xdf\xa3"),
        _ => h.get(4..8).is_some_and(|t| [b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip"].iter().any(|x| t == *x)),
    }
}

#[derive(Default, Debug)]
pub struct NewImage {
    pub name: String,
    /// version, screen, author, note
    pub meta: Value,
    /// Khung hình lấy từ video: (id video, giây).
    pub from: Option<(String, f64)>,
}
pub fn check_name(name: &str) -> Result<(bool, &'static str)> {
    match media_of(name) {
        Some(m) => Ok(m),
        None => { let e = ext_of(name); bail!("{}", trf!("{} files are not accepted. Use: {}", "Không nhận file {}. Dùng: {}", if e.is_empty() { tr!("without an extension", "không có đuôi").into() } else { format!(".{e}") }, MEDIA.map(|m| format!(".{}", m.0)).join(" "))) }
    }
}
/// Nơi để file đang tải lên, cùng ổ đĩa với chỗ lưu cuối để chỉ cần đổi tên.
pub fn upload_path(p: &Project) -> Result<PathBuf> {
    std::fs::create_dir_all(files_dir(p))?;
    Ok(files_dir(p).join(format!("upload.{}-{}.part", std::process::id(), chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0))))
}
/// Nhận file đã tải xong ở `part` (sẽ được chuyển đi, hoặc xóa nếu không hợp lệ).
pub fn add_image(p: &Project, part: &Path, n: NewImage) -> Result<Value> {
    let r = add_inner(p, part, n);
    if r.is_err() { let _ = std::fs::remove_file(part); }
    r
}
fn add_inner(p: &Project, part: &Path, n: NewImage) -> Result<Value> {
    let (video, mime) = check_name(&n.name)?;
    let meta = clean(p, &n.meta)?;
    let size = std::fs::metadata(part)?.len();
    if size == 0 { bail!("{}", tr!("The file is empty.", "File rỗng.")); }
    if size > limit(video) { bail!("{}", trf!("The file is too large (up to {} MB).", "File quá lớn (tối đa {} MB).", limit(video) / 1024 / 1024)); }
    let mut head = vec![];
    std::io::Read::read_to_end(&mut std::io::Read::take(std::fs::File::open(part)?, 16), &mut head)?;
    let ext = ext_of(&n.name);
    if !sniff(&head, mime) { bail!("{}", trf!("\"{}\" is not a valid {ext} file.", "\"{}\" không phải file {ext} hợp lệ.", n.name)); }
    let mut images = list_images(p)?;
    let src = match &n.from {
        Some((id, t)) => match images.iter().find(|e| e.str("id") == Some(id) && e.str("type") == Some("video")) {
            Some(e) => Some((e.clone(), *t)),
            None => bail!("{}", tr!("The video of this frame was not found.", "Không thấy video của khung hình này.")),
        },
        None => None,
    };
    // Số tiếp theo tính cả file còn trên đĩa, để không ghi đè.
    let on_disk = std::fs::read_dir(files_dir(p))?.flatten().map(|e| num_of(&e.file_name().to_string_lossy()));
    let id = format!("E-{}", images.iter().map(|e| num_of(e.str("id").unwrap_or(""))).chain(on_disk).max().unwrap_or(0) + 1);
    let name = Path::new(&n.name).file_name().unwrap_or_default().to_string_lossy().into_owned();
    let base: String = take(&strip_marks(Path::new(&name).file_stem().unwrap_or_default().to_string_lossy().as_ref()).chars().map(|c| if c.is_ascii_alphanumeric() || c == '_' { c.to_ascii_lowercase() } else { '-' })
        .collect::<String>().split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-"), 40);
    let mut item = Map::new();
    item.insert("id".into(), json!(id));
    item.insert("type".into(), json!(if video { "video" } else { "image" }));
    item.insert("file".into(), json!(format!("{id}{}{base}.{ext}", if base.is_empty() { "" } else { "-" })));
    item.insert("name".into(), json!(name));
    item.insert("size".into(), json!(size));
    item.insert("added".into(), json!(now_z()));
    for (k, v) in meta { item.insert(k, v); }
    if !truthy(item.get("author")) { item.insert("author".into(), json!(user().unwrap_or_else(|| "qc".into()))); }
    if let Some((s, t)) = src {
        for k in ["version", "screen"] { item.insert(k.into(), s.get(k).cloned().unwrap_or(Value::Null)); } // khung hình theo bản build và màn của video
        item.insert("from".into(), json!({ "image": s["id"], "t": num(js_round(t * 100.0) / 100.0) }));
    }
    let item = compact(Value::Object(item));
    std::fs::rename(part, image_file(p, &item))?;
    images.push(item.clone());
    save(p, &images)?;
    Ok(item)
}

/// Sửa bản build, màn, ghi chú của một hoặc nhiều ảnh.
pub fn update_images(p: &Project, ids: &[String], patch: &Value) -> Result<Vec<Value>> {
    let c = clean(p, patch)?;
    let mut images = list_images(p)?;
    let miss: Vec<&str> = ids.iter().filter(|id| !images.iter().any(|e| e.str("id") == Some(id))).map(String::as_str).collect();
    if ids.is_empty() || !miss.is_empty() { bail!("{}", trf!("No image {}.", "Không có ảnh {}.", miss.join(", "))); }
    let mine = |e: &Value| ids.iter().any(|i| e.str("id") == Some(i));
    for e in images.iter_mut().filter(|e| mine(e)) {
        let mut m = e.as_object().cloned().unwrap_or_default();
        m.extend(c.clone());
        *e = compact(Value::Object(m));
    }
    save(p, &images)?;
    Ok(images.into_iter().filter(mine).collect())
}

/// Như `update_images`; đổi màn của ảnh thì task khoanh trên ảnh đi theo, để agent tìm đúng file code.
pub fn set_images(p: &mut Project, ids: &[String], patch: &Value) -> Result<Vec<Value>> {
    let out = update_images(p, ids, patch)?;
    if let Some(s) = patch.get("screen") {
        let l: Vec<String> = p.notes.iter().filter(|n| n.str("image").is_some_and(|i| ids.iter().any(|x| x == i))).filter_map(|n| n.str("id").map(str::to_string)).collect();
        for n in l { crate::project::update_note(p, &n, &json!({ "screen": s }))?; }
    }
    Ok(out)
}

/// Xóa ảnh. Ảnh còn task chưa xong thì giữ, vì dev và agent cần nó để sửa.
pub fn delete_images(p: &Project, ids: &[String]) -> Result<Vec<String>> {
    let has = |v: Option<&str>| v.is_some_and(|v| ids.iter().any(|i| i == v));
    let busy: Vec<&str> = p.notes.iter().filter(|n| has(n.str("image")) && n.str("status") != Some("done")).filter_map(|n| n.str("id")).collect();
    if !busy.is_empty() { bail!("{}", trf!("Unfinished tasks on this image: {}. Close or delete them first.", "Còn task chưa xong trên ảnh: {}. Đóng hoặc xóa task trước.", busy.join(", "))); }
    let (gone, keep): (Vec<_>, Vec<_>) = list_images(p)?.into_iter().partition(|e| has(e.str("id")));
    save(p, &keep)?;
    for e in &gone { let _ = std::fs::remove_file(image_file(p, e)); }
    Ok(gone.iter().filter_map(|e| e.str("id").map(str::to_string)).collect())
}
