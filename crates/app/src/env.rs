//! App mở từ menu của hệ điều hành không có PATH/JAVA_HOME như trong terminal, nên không thấy adb, maestro, git.
//! Lấy môi trường từ shell đăng nhập của người dùng, thêm các chỗ cài mặc định.
use std::io::IsTerminal;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::{Duration, Instant};

const MARK: &str = "__MFLOW_ENV__";
fn shell_env() -> Vec<(String, String)> {
    if cfg!(windows) || std::io::stdin().is_terminal() { return vec![]; }
    let shell = std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/bin/sh".into());
    // -i để đọc cả .bashrc/.zshrc (nhiều máy đặt ANDROID_HOME ở đó); quá 5 giây thì bỏ qua.
    let Ok(mut c) = std::process::Command::new(shell).args(["-ilc", &format!("echo {MARK}; env -0; echo {MARK}")]).env("DISABLE_AUTO_UPDATE", "true").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else { return vec![] };
    let mut out = c.stdout.take().unwrap();
    let read = std::thread::spawn(move || { let mut b = vec![]; let _ = std::io::Read::read_to_end(&mut out, &mut b); String::from_utf8_lossy(&b).into_owned() });
    let end = Instant::now() + Duration::from_secs(5);
    while !read.is_finished() { if Instant::now() > end { let _ = c.kill(); let _ = c.wait(); return vec![]; } std::thread::sleep(Duration::from_millis(15)); }
    let _ = c.wait();
    let text = read.join().unwrap_or_default();
    text.split(MARK).nth(1).unwrap_or("").trim_start_matches('\n').split('\0').filter_map(|l| l.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect()
}

/// Gọi đầu tiên trong `main`, trước khi có luồng nào khác.
pub fn setup() {
    let shell = shell_env();
    // SAFETY: mới vào main, chưa có luồng nào khác đọc biến môi trường.
    let set = |k: &str, v: &std::ffi::OsStr| unsafe { std::env::set_var(k, v) };
    for k in ["PATH", "JAVA_HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT", "LANG"] { if let Some((_, v)) = shell.iter().find(|x| x.0 == k && !x.1.is_empty()) { set(k, v.as_ref()); } }
    let home = mflow_core::registry::home();
    let dir = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    let mut extra = vec![home.join(".maestro/bin")];
    extra.extend(dir("ANDROID_HOME").or(dir("ANDROID_SDK_ROOT")).map(|d| d.join("platform-tools")));
    extra.extend([home.join("Android/Sdk/platform-tools"), home.join("Library/Android/sdk/platform-tools")]);
    extra.extend(dir("LOCALAPPDATA").map(|d| d.join("Android/Sdk/platform-tools")));
    if !cfg!(windows) { extra.extend(["/opt/homebrew/bin".into(), "/usr/local/bin".into()]); }
    let mut all: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    for d in extra { if !all.contains(&d) && d.exists() { all.push(d); } }
    if let Ok(p) = std::env::join_paths(all) { set("PATH", &p); }
    // `mflow` nằm cạnh app: trang Hướng dẫn và MCP chỉ cho agent file này.
    let cli = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join(if cfg!(windows) { "mflow.exe" } else { "mflow" }))).filter(|p| p.exists());
    if let Some(c) = cli.filter(|_| std::env::var_os("MFLOW_CLI").is_none()) { set("MFLOW_CLI", c.as_os_str()); }
}
