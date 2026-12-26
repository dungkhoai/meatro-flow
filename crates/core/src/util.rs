//! Việc vặt dùng chung. Vài hàm bắt chước đúng cách JavaScript làm tròn/xếp chữ, để dữ liệu bản Node ghi ra vẫn khớp.
use chrono::{DateTime, Local, SecondsFormat, Utc};
use serde_json::{Map, Value};
use sha1::{Digest, Sha1};
use std::cmp::Ordering;
use std::path::{Component, Path, PathBuf};
use unicode_normalization::UnicodeNormalization;

/// Đường dẫn tương đối, luôn dùng dấu `/` (kể cả Windows) để khớp với đường dẫn ghi trong dữ liệu project.
pub fn rel_path(from: &Path, file: &Path) -> String {
    let (a, b) = (normalize(from), normalize(file));
    let (a, b): (Vec<_>, Vec<_>) = (a.components().collect(), b.components().collect());
    let n = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    if n == 0 {
        return file.to_string_lossy().replace('\\', "/");
    }
    let up = std::iter::repeat_n("..".to_string(), a.len() - n);
    up.chain(b[n..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned())).collect::<Vec<_>>().join("/")
}

/// Đường dẫn để hiện và để agent mở: tương đối nếu file nằm trong `root`, tuyệt đối nếu ở ngoài.
pub fn show_path(root: &Path, file: &Path) -> String {
    let f = normalize(file);
    if f.starts_with(normalize(root)) { rel_path(root, &f) } else { f.to_string_lossy().replace('\\', "/") }
}

/// Bỏ `.` và `..` mà không đụng tới ổ đĩa (file có thể chưa tồn tại).
pub fn normalize(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            c => out.push(c),
        }
    }
    out
}

/// Như `path.resolve(base, p)`.
pub fn resolve(base: &Path, p: impl AsRef<Path>) -> PathBuf {
    normalize(&base.join(p))
}
pub fn absolute(p: impl AsRef<Path>) -> PathBuf {
    resolve(&std::env::current_dir().unwrap_or_default(), p)
}

/// Thứ tự chữ như `localeCompare` cho tên file: `_` `-` `.` đứng trước số, số trước chữ, không phân biệt hoa thường.
pub fn locale_cmp(a: &str, b: &str) -> Ordering {
    fn rank(c: char) -> (u8, u32) {
        match c {
            '_' => (0, 0),
            '-' => (0, 1),
            ',' => (0, 2),
            ';' => (0, 3),
            ':' => (0, 4),
            '!' => (0, 5),
            '?' => (0, 6),
            '.' => (0, 7),
            c if c.is_ascii_digit() => (2, c as u32),
            c if c.is_alphabetic() => (3, c.to_lowercase().next().unwrap_or(c) as u32),
            c => (1, c as u32),
        }
    }
    a.chars().map(rank).cmp(b.chars().map(rank)).then_with(|| b.cmp(a))
}

pub fn iso(d: DateTime<Utc>) -> String {
    d.to_rfc3339_opts(SecondsFormat::Millis, true)
}
pub fn now_iso() -> String {
    iso(Utc::now())
}
/// Giờ ghi trong yaml: chỉ tới giây.
pub fn now_z() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}
pub fn parse_time(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&Utc))
}
/// `20261225-091500`, dùng trong tên lượt chạy và tên file ảnh.
pub fn stamp(d: DateTime<Utc>) -> String {
    d.format("%Y%m%d-%H%M%S").to_string()
}
/// Giờ địa phương kiểu Việt: `09:15:00 25/12/2026`.
pub fn local_time(s: &str) -> String {
    match parse_time(s) {
        Some(d) => d.with_timezone(&Local).format(tr!("%b %-d, %Y %H:%M:%S", "%H:%M:%S %-d/%-m/%Y")).to_string(),
        None => "Invalid Date".into(),
    }
}
pub fn mtime_ms(p: &Path) -> Option<f64> {
    let t = std::fs::metadata(p).ok()?.modified().ok()?;
    Some(t.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs_f64() * 1000.0)
}
pub fn now_ms() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs_f64() * 1000.0).unwrap_or(0.0)
}

/// Số JSON: 1.0 ghi thành 1 như JavaScript.
pub fn num(x: f64) -> Value {
    if x.fract() == 0.0 && x.abs() < 9e15 { Value::from(x as i64) } else { Value::from(x) }
}
/// `Math.round`: .5 luôn làm tròn lên.
pub fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}
pub fn round5(x: f64) -> f64 {
    js_round(x * 100000.0) / 100000.0
}

pub fn sha1_hex(data: impl AsRef<[u8]>) -> String {
    Sha1::digest(data.as_ref()).iter().map(|b| format!("{b:02x}")).collect()
}
pub fn sha1_file(p: &Path) -> std::io::Result<String> {
    Ok(sha1_hex(std::fs::read(p)?))
}

/// Bỏ dấu tiếng Việt, giữ hoa thường.
pub fn strip_marks(s: &str) -> String {
    s.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).map(|c| match c { 'đ' => 'd', 'Đ' => 'D', c => c }).collect()
}
/// Bỏ dấu và chữ hoa để tìm kiếm: "Giỏ hàng" → "gio hang".
pub fn plain(s: &str) -> String {
    strip_marks(&s.to_lowercase())
}
/// Chữ và số giữ lại, đoạn khác thành `sep`, cắt `sep` hai đầu.
pub fn slug(s: &str, sep: char) -> String {
    let mut out = String::new();
    for c in plain(s).chars() {
        if c.is_ascii_alphanumeric() { out.push(c) } else if !out.ends_with(sep) { out.push(sep) }
    }
    out.trim_matches(sep).to_string()
}

/// Cắt chuỗi theo số ký tự (không cắt giữa chữ có dấu).
pub fn cut(s: &str, n: usize) -> String {
    if s.chars().count() > n { s.chars().take(n.saturating_sub(1)).chain(['…']).collect() } else { s.into() }
}
pub fn take(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

pub fn user() -> Option<String> {
    ["USER", "USERNAME"].iter().find_map(|k| std::env::var(k).ok()).filter(|s| !s.is_empty())
}

/// Lấy nhanh trường của JSON.
pub trait Json {
    fn str(&self, k: &str) -> Option<&str>;
    fn f64(&self, k: &str) -> Option<f64>;
    fn arr(&self, k: &str) -> &[Value];
}
impl Json for Value {
    fn str(&self, k: &str) -> Option<&str> {
        self.get(k)?.as_str()
    }
    fn f64(&self, k: &str) -> Option<f64> {
        self.get(k)?.as_f64()
    }
    fn arr(&self, k: &str) -> &[Value] {
        self.get(k).and_then(Value::as_array).map_or(&[], |v| v)
    }
}

/// Giá trị "có gì đó" theo kiểu JavaScript: null, false, 0 và chuỗi rỗng là không.
pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) | Some(Value::Bool(false)) => false,
        Some(Value::String(s)) => !s.is_empty(),
        Some(Value::Number(n)) => n.as_f64() != Some(0.0),
        _ => true,
    }
}
/// `String(v)` cho giá trị đơn.
pub fn text_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        v => v.to_string(),
    }
}
/// Bỏ các trường null khỏi object (JavaScript bỏ trường undefined khi ghi JSON).
pub fn compact(v: Value) -> Value {
    match v {
        Value::Object(m) => Value::Object(m.into_iter().filter(|(_, v)| !v.is_null()).collect::<Map<_, _>>()),
        v => v,
    }
}
pub fn to_pretty(v: &Value) -> String {
    serde_json::to_string_pretty(v).unwrap_or_default()
}
/// Ghi JSON hai khoảng trắng, có dòng trống cuối, như bản Node.
pub fn write_json(file: &Path, v: &Value) -> std::io::Result<()> {
    if let Some(d) = file.parent() {
        std::fs::create_dir_all(d)?;
    }
    std::fs::write(file, to_pretty(v) + "\n")
}
/// Mọi file bên dưới một thư mục.
pub fn walk(dir: &Path) -> Vec<PathBuf> {
    let Ok(rd) = std::fs::read_dir(dir) else { return vec![] };
    let mut list: Vec<_> = rd.flatten().collect();
    list.sort_by_key(|e| e.file_name());
    list.into_iter().flat_map(|e| if e.file_type().is_ok_and(|t| t.is_dir()) { walk(&e.path()) } else { vec![e.path()] }).collect()
}
/// Lệnh không mở cửa sổ console trên Windows.
pub fn command(program: &str) -> std::process::Command {
    #[allow(unused_mut)]
    let mut c = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c
}
/// Chạy lệnh, trả stdout nếu thành công.
pub fn output(program: &str, args: &[&str]) -> Option<String> {
    let o = command(program).args(args).stderr(std::process::Stdio::null()).stdin(std::process::Stdio::null()).output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).into_owned())
}
