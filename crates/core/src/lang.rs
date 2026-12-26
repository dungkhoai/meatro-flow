//! Ngôn ngữ của app, CLI và thông báo lỗi. Mặc định tiếng Anh; đổi sang tiếng Việt ở app, hoặc bằng `mflow lang vi`.
//! Chữ cho người dùng viết bằng `tr!("English", "Tiếng Việt")`, có tham số thì `trf!("Added {}", "Đã thêm {}", x)`.
//! Chữ chỉ cho agent đọc (MCP, guide) và chữ ghi vào file dữ liệu thì viết thẳng tiếng Anh.
use crate::registry::config_dir;
use crate::util::Json;
use serde_json::{Value, json};
use std::sync::atomic::{AtomicU8, Ordering::Relaxed};

static NOW: AtomicU8 = AtomicU8::new(0); // 0: chưa đọc, 1: tiếng Anh, 2: tiếng Việt
fn read() -> Value { std::fs::read_to_string(config_dir().join("settings.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).filter(Value::is_object).unwrap_or_else(|| json!({})) }

/// Đang dùng tiếng Việt. Biến MFLOW_LANG được ưu tiên hơn lựa chọn đã lưu.
pub fn vi() -> bool {
    match NOW.load(Relaxed) {
        0 => {
            let v = std::env::var("MFLOW_LANG").ok().or_else(|| read().str("lang").map(str::to_string)).is_some_and(|l| l.to_lowercase().starts_with("vi"));
            NOW.store(1 + v as u8, Relaxed);
            v
        }
        n => n == 2,
    }
}
/// Đổi ngôn ngữ và nhớ cho lần sau, chung cho app và CLI.
pub fn set(vi: bool) -> crate::Result<()> {
    NOW.store(1 + vi as u8, Relaxed);
    let mut v = read();
    v["lang"] = json!(if vi { "vi" } else { "en" });
    std::fs::create_dir_all(config_dir())?;
    Ok(crate::util::write_json(&config_dir().join("settings.json"), &v)?)
}
/// Số nhiều tiếng Anh: `1 screen‹s›` → `1 screen`, `3 screen‹s›` → `3 screens`. Xét theo số đứng gần nhất phía trước.
pub fn plural(s: String) -> String {
    const MARK: &str = "‹s›";
    if !s.contains(MARK) { return s; }
    let mut out = String::with_capacity(s.len());
    let mut parts = s.split(MARK).peekable();
    while let Some(p) = parts.next() {
        out.push_str(p);
        if parts.peek().is_none() { break; }
        let end = out.trim_end_matches(|c: char| !c.is_ascii_digit());
        let n = &end[end.trim_end_matches(|c: char| c.is_ascii_digit()).len()..];
        if n != "1" { out.push('s'); }
    }
    out
}
/// Hai thứ tiếng của một chữ nằm trong hằng số.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct T(pub &'static str, pub &'static str);
impl T { pub fn s(self) -> &'static str { if vi() { self.1 } else { self.0 } } }

#[macro_export]
macro_rules! tr { ($en:literal, $vi:literal) => { if $crate::lang::vi() { $vi } else { $en } }; }
#[macro_export]
macro_rules! trf { ($en:literal, $vi:literal $($a:tt)*) => { if $crate::lang::vi() { format!($vi $($a)*) } else { $crate::lang::plural(format!($en $($a)*)) } }; }

#[cfg(test)]
mod tests {
    #[test]
    fn so_nhieu() {
        let p = |s: &str| super::plural(s.into());
        assert_eq!(p("1 screen‹s›"), "1 screen");
        assert_eq!(p("0 screen‹s› → 1 flow‹s›, 11 lane‹s›"), "0 screens → 1 flow, 11 lanes");
        assert_eq!(p("no number‹s›"), "no numbers");
    }
}
