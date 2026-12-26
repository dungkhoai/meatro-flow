//! Chạy lệnh ngoài (Maestro, build, seed) theo từng dòng log, dừng được cả cây tiến trình.
use crate::util::command;
use crate::{Result, anyhow};
use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::time::{Duration, Instant};

/// Cờ hủy dùng chung giữa các luồng.
#[derive(Clone, Default, Debug)]
pub struct Signal(Arc<AtomicBool>);
impl Signal {
    pub fn abort(&self) { self.0.store(true, Ordering::Relaxed) }
    pub fn aborted(&self) -> bool { self.0.load(Ordering::Relaxed) }
    /// Ngủ tới hết giờ hoặc tới khi bị hủy.
    pub fn sleep(&self, d: Duration) {
        let end = Instant::now() + d;
        while !self.aborted() && Instant::now() < end { std::thread::sleep(Duration::from_millis(20).min(end - Instant::now().min(end))); }
    }
}

/// Dừng cả nhóm: lệnh con (java của Maestro, gradle…) không bị bỏ lại chạy ngầm.
fn stop(child: &mut Child, hard: bool) {
    #[cfg(unix)]
    unsafe { libc::kill(-(child.id() as i32), if hard { libc::SIGKILL } else { libc::SIGTERM }); }
    #[cfg(windows)]
    { let _ = hard; let _ = command("taskkill").args(["/pid", &child.id().to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null()).status(); }
}

fn feed(r: impl Read, on: impl Fn(&str)) {
    let (mut r, mut buf) = (BufReader::new(r), vec![]);
    while r.read_until(b'\n', &mut buf).is_ok_and(|n| n > 0) {
        let l = String::from_utf8_lossy(&buf);
        let l = l.trim_end_matches(['\n', '\r']);
        if !l.trim().is_empty() { on(l); }
        buf.clear();
    }
}

/// Chạy tới khi xong, gọi `on` cho mỗi dòng stdout/stderr. Trả về lệnh có thành công không.
pub fn run_lines(mut cmd: Command, signal: &Signal, on: &(dyn Fn(&str) + Sync)) -> std::io::Result<bool> {
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    { use std::os::unix::process::CommandExt; cmd.process_group(0); }
    let mut child = cmd.spawn()?;
    // Luồng đọc không gắn với hàm này: lệnh có thể để lại tiến trình nền (server &) giữ ống ra mở mãi.
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    let pipes: [Box<dyn Read + Send>; 2] = [Box::new(child.stdout.take().unwrap()), Box::new(child.stderr.take().unwrap())];
    for r in pipes { let tx = tx.clone(); std::thread::spawn(move || feed(r, |l| { let _ = tx.send(l.into()); })); }
    drop(tx);
    let (mut asked, mut done): (Option<Instant>, Option<(bool, Instant)>) = (None, None);
    let mut heard = Instant::now();
    loop {
        let ended = match rx.recv_timeout(Duration::from_millis(25)) {
            Ok(l) => { on(&l); heard = Instant::now(); false }
            Err(RecvTimeoutError::Timeout) => false,
            Err(RecvTimeoutError::Disconnected) => { if done.is_none() { std::thread::sleep(Duration::from_millis(25)); } true }
        };
        // Lệnh đã thoát: lấy nốt dòng còn lại, im 0,3 giây hoặc quá 2 giây thì thôi.
        if let Some((ok, at)) = done {
            if ended || heard.max(at).elapsed() > Duration::from_millis(300) || at.elapsed() > Duration::from_secs(2) { return Ok(ok); }
            continue;
        }
        if let Some(st) = child.try_wait()? { done = Some((st.success(), Instant::now())); continue; }
        match asked {
            None if signal.aborted() => { stop(&mut child, false); asked = Some(Instant::now()); }
            Some(t) if t.elapsed() > Duration::from_secs(5) => { stop(&mut child, true); asked = Some(Instant::now()); }
            _ => {}
        }
    }
}

/// Lệnh viết dạng chuỗi trong screens.yaml (build, seed): chạy qua shell của hệ điều hành.
pub fn shell(cmd: &str, cwd: &Path) -> Command {
    let mut c = if cfg!(windows) { command("cmd") } else { command("/bin/sh") };
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.raw_arg(format!("/d /s /c \"{cmd}\"")); }
    #[cfg(not(windows))]
    c.args(["-c", cmd]);
    c.current_dir(cwd);
    c
}

pub fn maestro_missing(e: std::io::Error) -> crate::Error {
    if e.kind() == std::io::ErrorKind::NotFound { anyhow!("{}", tr!("The \"maestro\" command was not found. Install it from https://maestro.dev and try again.", "Không tìm thấy lệnh \"maestro\". Cài theo https://maestro.dev rồi thử lại.")) } else { e.into() }
}
/// Lệnh maestro. App mở từ menu không có PATH của terminal nên tìm thêm ở chỗ Maestro tự cài.
pub fn maestro() -> Result<Command> {
    let home = crate::registry::home().join(".maestro").join("bin").join(if cfg!(windows) { "maestro.bat" } else { "maestro" });
    let on_path = std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| if cfg!(windows) { d.join("maestro.bat").exists() || d.join("maestro.exe").exists() } else { d.join("maestro").exists() }));
    if !on_path && !home.exists() { return Err(maestro_missing(std::io::ErrorKind::NotFound.into())); }
    Ok(if on_path { command(if cfg!(windows) { "maestro.bat" } else { "maestro" }) } else { command(&home.to_string_lossy()) })
}
