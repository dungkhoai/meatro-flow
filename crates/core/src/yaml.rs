//! Đọc YAML thành JSON, và ghi JSON ra YAML theo đúng kiểu bản Node ghi (để git diff không đổi cả file).
use crate::{Result, anyhow};
use serde_json::{Map, Number, Value};
use std::path::Path;

/// Ký tự vô hình hay dính theo khi dán từ web/tài liệu. Bộ đọc coi chúng là xuống dòng hoặc từ chối cả file, nên lúc ghi phải viết dạng \\u….
const ODD: [char; 4] = ['\u{2028}', '\u{2029}', '\u{fffe}', '\u{ffff}'];
/// Lúc đọc file người khác ghi thẳng các ký tự đó: thay tạm bằng ký tự riêng rồi trả lại.
const STAND: [char; 4] = ['\u{f8f0}', '\u{f8f1}', '\u{f8f2}', '\u{f8f3}'];
fn odd(c: char) -> bool { c == '\u{feff}' || ODD.contains(&c) }
fn restore(v: Value) -> Value {
    let s = |s: String| -> String { s.chars().map(|c| STAND.iter().position(|x| *x == c).map_or(c, |k| ODD[k])).collect() };
    match v { Value::String(x) => Value::String(s(x)), Value::Array(l) => l.into_iter().map(restore).collect(), Value::Object(m) => m.into_iter().map(|(k, v)| (s(k), restore(v))).collect(), v => v }
}

pub fn parse(text: &str) -> Result<Value> {
    if text.contains(ODD) {
        let t: String = text.chars().map(|c| ODD.iter().position(|x| *x == c).map_or(c, |k| STAND[k])).collect();
        return Ok(restore(to_json(serde_yaml_ng::from_str(&t)?)));
    }
    Ok(to_json(serde_yaml_ng::from_str(text)?))
}
/// Ghi rồi đọc lại so: thà báo lỗi còn hơn để lại một file không mở được.
pub fn stringify_checked(v: &Value, width: usize) -> Result<String> {
    fn same(a: &Value, b: &Value) -> bool {
        match (a, b) {
            (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
            (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b)),
            (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| same(v, w))),
            _ => a == b,
        }
    }
    let t = stringify(v, width);
    match parse(&t) { Ok(back) if same(v, &back) => Ok(t), _ => Err(anyhow!("{}", tr!("The text contains a character that cannot be saved, nothing was written. Remove it and try again.", "Nội dung có ký tự không lưu được, chưa ghi gì. Xóa ký tự lạ rồi thử lại."))) }
}
/// File không có thì coi như rỗng (`{}`).
pub fn read(file: &Path) -> Result<Value> {
    if !file.exists() {
        return Ok(Value::Object(Map::new()));
    }
    let v = parse(&std::fs::read_to_string(file)?).map_err(|e| anyhow!("{}", trf!("YAML syntax error in {}: {e}", "Lỗi cú pháp YAML trong {}: {e}", file.display())))?;
    Ok(if v.is_null() { Value::Object(Map::new()) } else { v })
}

fn to_json(v: serde_yaml_ng::Value) -> Value {
    use serde_yaml_ng::Value as Y;
    match v {
        Y::Null => Value::Null,
        Y::Bool(b) => Value::Bool(b),
        Y::Number(n) => match (n.as_i64(), n.as_u64(), n.as_f64()) {
            (Some(i), ..) => Value::from(i),
            (_, Some(u), _) => Value::from(u),
            (.., Some(f)) if f.is_finite() => crate::util::num(f),
            _ => Value::Null,
        },
        Y::String(s) => Value::String(s),
        Y::Sequence(l) => Value::Array(l.into_iter().map(to_json).collect()),
        Y::Mapping(m) => Value::Object(m.into_iter().map(|(k, v)| (match to_json(k) { Value::String(s) => s, k => k.to_string() }, to_json(v))).collect()),
        Y::Tagged(t) => to_json(t.value),
    }
}

/// width: cột tối đa trước khi gập chuỗi dài (0 = không gập).
pub fn stringify(v: &Value, width: usize) -> String {
    let mut out = String::new();
    match v {
        Value::Object(m) if !m.is_empty() => map(&mut out, m, 0, width, false),
        Value::Array(l) if !l.is_empty() => seq(&mut out, l, 0, width, false),
        v => { scalar(&mut out, v, 0, 0, width); out.push('\n'); }
    }
    out
}

/// inline: dòng đầu nối tiếp ngay sau "- ".
fn map(out: &mut String, m: &Map<String, Value>, ind: usize, width: usize, inline: bool) {
    for (i, (k, v)) in m.iter().enumerate() {
        if i > 0 || !inline { out.push_str(&" ".repeat(ind)); }
        let start = out.len();
        out.push_str(&key(k));
        out.push(':');
        value(out, v, ind, width, ind + out[start..].chars().count());
    }
}
fn seq(out: &mut String, l: &[Value], ind: usize, width: usize, inline: bool) {
    for (i, v) in l.iter().enumerate() {
        if i > 0 || !inline { out.push_str(&" ".repeat(ind)); }
        out.push('-');
        match v {
            Value::Object(m) if !m.is_empty() => { out.push(' '); map(out, m, ind + 2, width, true); }
            Value::Array(a) if !a.is_empty() => { out.push(' '); seq(out, a, ind + 2, width, true); }
            v => value(out, v, ind, width, ind + 1),
        }
    }
}
fn value(out: &mut String, v: &Value, ind: usize, width: usize, col: usize) {
    match v {
        Value::Object(m) if !m.is_empty() => { out.push('\n'); map(out, m, ind + 2, width, false); }
        Value::Array(l) if !l.is_empty() => { out.push('\n'); seq(out, l, ind + 2, width, false); }
        v => { out.push(' '); scalar(out, v, ind + 2, col + 1, width); out.push('\n'); }
    }
}
fn key(k: &str) -> String {
    if plain_ok(k) && !k.contains('\n') { k.into() } else { quote(k) }
}
fn number(n: &Number) -> String {
    n.to_string()
}
fn scalar(out: &mut String, v: &Value, ind: usize, col: usize, width: usize) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number(n)),
        Value::Object(_) => out.push_str("{}"),
        Value::Array(_) => out.push_str("[]"),
        Value::String(s) => string(out, s, ind, col, width),
    }
}

fn string(out: &mut String, s: &str, ind: usize, col: usize, width: usize) {
    // Nhiều dòng: khối `|`, giữ nguyên xuống dòng.
    if s.contains('\n') && s.trim() != "" && !s.contains('\t') && !s.lines().any(|l| l.ends_with(' ')) && !s.chars().any(|c| c.is_control() && c != '\n' || odd(c)) {
        let body = s.trim_end_matches('\n');
        let tail = s.len() - body.len();
        out.push('|');
        if body.starts_with([' ', '\n']) { out.push('2'); }
        out.push_str(match tail { 0 => "-", 1 => "", _ => "+" });
        for l in body.split('\n').chain(std::iter::repeat_n("", tail.saturating_sub(1))) {
            out.push('\n');
            if !l.is_empty() { out.push_str(&" ".repeat(ind)); out.push_str(l); }
        }
        return;
    }
    let text = if plain_ok(s) { s.to_string() } else { quote(s) };
    out.push_str(&if text.starts_with('"') { fold_quoted(&text, ind, col, width) } else { fold(&text, ind, col, width) });
}

/// Gập chuỗi trơn ở khoảng trắng để không quá `width` cột, giống thư viện yaml của bản Node.
fn fold(s: &str, ind: usize, col: usize, width: usize) -> String {
    let c: Vec<char> = s.chars().collect();
    // Bản Node tối thiểu cho 20 ký tự mỗi dòng.
    let end_step = width.saturating_sub(ind).max(21);
    if width == 0 || c.len() <= end_step { return s.into(); }
    let mut folds = vec![];
    let mut end = width.saturating_sub(col.max(ind)).max(if col > ind { 0 } else { 21 });
    end = end.min(end_step);
    let mut split: Option<usize> = None;
    let mut i = 0;
    while i < c.len() {
        if c[i] == ' ' && i > 0 && c[i - 1] != ' ' && c.get(i + 1).is_some_and(|n| *n != ' ') { split = Some(i); }
        if i >= end && let Some(k) = split.take() {
            folds.push(k);
            end = k + end_step;
        }
        i += 1;
    }
    let mut out = String::new();
    let mut from = 0;
    for k in folds {
        out.extend(&c[from..k]);
        out.push('\n');
        out.push_str(&" ".repeat(ind));
        from = k + 1;
    }
    out.extend(&c[from..]);
    out
}
fn fold_quoted(s: &str, ind: usize, col: usize, width: usize) -> String {
    // Trong ngoặc kép, gập ở khoảng trắng cũng đọc lại thành đúng một khoảng trắng.
    fold(s, ind, col, width)
}

fn quote(s: &str) -> String {
    if s.contains('"') && !s.contains('\'') && !s.contains('\\') && !s.chars().any(|c| c.is_control() || odd(c)) {
        return format!("'{s}'");
    }
    let mut o = String::from('"');
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\t' => o.push_str("\\t"),
            '\r' => o.push_str("\\r"),
            c if c.is_control() || odd(c) => o.push_str(&if (c as u32) < 256 { format!("\\x{:02x}", c as u32) } else { format!("\\u{:04x}", c as u32) }),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

/// Chuỗi viết trơn được mà không bị đọc thành số, true/false, null, hay cú pháp YAML.
fn plain_ok(s: &str) -> bool {
    let Some(first) = s.chars().next() else { return false };
    if s.trim() != s || s.chars().any(|c| c.is_control() || odd(c)) || s.contains(": ") || s.contains(" #") || s.ends_with(':') { return false; }
    let mut it = s.chars();
    it.next();
    let second = it.next();
    match first {
        '-' | '?' | ':' if second.is_none_or(|c| c == ' ') => return false,
        ',' | '[' | ']' | '{' | '}' | '#' | '&' | '*' | '!' | '|' | '>' | '\'' | '"' | '%' | '@' | '`' => return false,
        _ => {}
    }
    if s.starts_with("---") || s.starts_with("...") { return false; }
    if matches!(s, "~" | "null" | "Null" | "NULL" | "true" | "True" | "TRUE" | "false" | "False" | "FALSE" | "<<" | "=") { return false; }
    let t = s.trim_start_matches(['+', '-']);
    let numeric = t.starts_with(|c: char| c.is_ascii_digit() || c == '.')
        && (t.parse::<f64>().is_ok() || (t.starts_with("0x") && t[2..].chars().all(|c| c.is_ascii_hexdigit())) || (t.starts_with("0o") && t[2..].chars().all(|c| c.is_digit(8))));
    !numeric && !matches!(t.to_lowercase().as_str(), ".inf" | ".nan")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ghi_roi_doc_lai_giong_nhau() {
        let v = json!({ "notes": [
            { "id": "N-1", "text": "Nút \"Mua\": sai màu # gấp", "region": { "x": 0.1, "y": 0, "w": 1, "h": 0.25 }, "ok": true, "s": "true", "n": "12", "e": "", "z": null },
            { "id": "N-2", "text": "dòng 1\n\ndòng 2: x\n  thụt vào", "list": ["a", ["b", { "c": [] }], {}] },
            { "text": "Một câu rất dài để chắc chắn bị gập lại ở cột tám mươi vì có quá nhiều chữ trong cùng một dòng, rồi còn thêm nữa cho đủ hai lần gập" },
            { "text": "- gạch", "t2": "@a", "t3": "a: b", "t4": "'x'", "t5": "\\d+", "t6": "xuống\n", "t7": "0x1f", "t8": "1e3", "t9": ".5" }
        ] });
        for w in [0, 80] {
            assert_eq!(parse(&stringify(&v, w)).unwrap(), v, "width {w}\n{}", stringify(&v, w));
        }
    }
    #[test]
    fn ky_tu_la_khong_lam_hong_file() {
        // Ghép ngẫu nhiên (cố định) các mảnh dễ gây lỗi, mỗi chuỗi phải đọc lại y nguyên.
        let bits = ["a", " ", "  ", "\n", "\t", "\r", ": ", " #", "'", "\"", "\\", "-", "\u{2028}", "\u{2029}", "\u{feff}", "\u{fffe}", "\u{ffff}", "\u{85}", "\u{a0}", "\u{1}", "giỏ hàng", "😀", "|", ">", "%", "1", "{", "]", "..."];
        let mut x = 7u32;
        for _ in 0..20000 {
            let mut s = String::new();
            for _ in 0..1 + x % 9 { x = x.wrapping_mul(1664525).wrapping_add(1013904223); s.push_str(bits[(x >> 8) as usize % bits.len()]); }
            let v = json!({ "notes": [{ "text": s, "l": [s.repeat(12)] }], s.as_str(): 1 });
            for w in [0, 80] { stringify_checked(&v, w).unwrap_or_else(|_| panic!("{s:?} width {w}\n{}", stringify(&v, w))); }
        }
        // File bản JS ghi thẳng ký tự này vẫn đọc được.
        assert_eq!(parse("text: a\u{2028}b\nk: \"c\u{2029}d\"\n").unwrap(), json!({ "text": "a\u{2028}b", "k": "c\u{2029}d" }));
    }
}
