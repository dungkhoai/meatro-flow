//! Máy đang nối: Android qua adb, iOS simulator đang bật. App web chạy trình duyệt ẩn nên không cần máy.
use crate::util::{Json, command, output};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

/// adb trong PATH, hoặc trong Android SDK (app mở từ menu thường không có PATH của terminal).
pub fn adb() -> String {
    let exe = if cfg!(windows) { "adb.exe" } else { "adb" };
    if std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join(exe).exists())) { return "adb".into(); }
    let home = crate::registry::home();
    let sdk = ["ANDROID_HOME", "ANDROID_SDK_ROOT"].iter().filter_map(std::env::var_os).map(std::path::PathBuf::from)
        .chain([home.join("Android/Sdk"), home.join("Library/Android/sdk"), home.join("AppData/Local/Android/Sdk")]);
    sdk.map(|d| d.join("platform-tools").join(exe)).find(|f| Path::new(f).exists()).map_or("adb".into(), |f| f.to_string_lossy().into_owned())
}
fn simulators() -> Vec<(String, String)> {
    let Some(d) = output("xcrun", &["simctl", "list", "devices", "booted", "-j"]).and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { return vec![] };
    d["devices"].as_object().into_iter().flat_map(|m| m.values()).filter_map(Value::as_array).flatten().filter_map(|x| Some((x.str("udid")?.into(), x.str("name").unwrap_or("").into()))).collect()
}
pub fn detect(platform: &str) -> Vec<String> {
    match platform {
        "ios" => simulators().into_iter().map(|x| x.0).collect(),
        "android" => output(&adb(), &["devices"]).unwrap_or_default().lines().skip(1).filter_map(|l| { let mut w = l.split_whitespace(); let id = w.next()?; (w.next() == Some("device")).then(|| id.to_string()) }).collect(),
        _ => vec![],
    }
}
/// Tên dễ nhận ra (`Máy thật · Pixel 7`), để không chọn nhầm máy.
pub fn names(platform: &str) -> HashMap<String, String> {
    match platform {
        "ios" => simulators().into_iter().map(|(id, n)| (id, trf!("Virtual · {n}", "Máy ảo · {n}"))).collect(),
        "android" => output(&adb(), &["devices", "-l"]).unwrap_or_default().lines().skip(1).filter(|l| l.contains(" device ")).filter_map(|l| {
            let id = l.split_whitespace().next()?;
            let model = l.split_whitespace().find_map(|w| w.strip_prefix("model:")).map(|m| format!(" · {}", m.replace('_', " "))).unwrap_or_default();
            Some((id.to_string(), format!("{}{model}", if id.starts_with("emulator-") { tr!("Virtual", "Máy ảo") } else { tr!("Physical", "Máy thật") })))
        }).collect(),
        _ => HashMap::new(),
    }
}
/// Nối cổng trên máy Android về máy này để app gọi được server mock qua localhost.
pub fn reverse(device: Option<&str>, port: u16, on: bool) -> bool {
    let (p, mut c) = (format!("tcp:{port}"), command(&adb()));
    if let Some(d) = device { c.args(["-s", d]); }
    c.arg("reverse");
    if on { c.args([&p, &p]) } else { c.args(["--remove", &p]) };
    c.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success())
}
