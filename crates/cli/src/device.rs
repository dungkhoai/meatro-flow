//! Các lệnh chạm vào thiết bị hoặc chạy lâu: capture, open, mock serve/record, serve.
use crate::{Args, NOISE, s};
use mflow_core::capture::{OnLog, OpenOpts, Opts, Src, capture, open_screen};
use mflow_core::http::Server;
use mflow_core::mock_server::{MockHost, MockServer};
use mflow_core::proc::Signal;
use mflow_core::project::{MockConfig, Project};
use mflow_core::service::{Options, Service};
use mflow_core::util::*;
use mflow_core::{Result, bail, devices, registry};
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

/// Ctrl+C lần đầu: dừng êm, ghi lại kết quả. Lần hai: thoát ngay.
fn on_ctrl_c(say: &'static str) -> Signal {
    let sig = Signal::default();
    let s = sig.clone();
    let _ = ctrlc::set_handler(move || { if s.aborted() { std::process::exit(130); } if !say.is_empty() { eprintln!("\n{say}"); } s.abort(); });
    sig
}
fn wait(sig: &Signal) { while !sig.aborted() { sig.sleep(Duration::from_secs(3600)); } }

pub fn run_capture(a: &Args, mut p: Project, ids: Vec<String>) -> Result<u8> {
    let json = a.on("json");
    let print = move |l: &str| if json { eprintln!("{l}") } else { println!("{l}") };
    let trigger = format!("capture {}", if a.on("all") { "--all".into() } else if a.on("stale") { "--stale".into() } else if a.on("changed") { format!("--changed{}", a.get("base").map(|b| format!(" --base {b}")).unwrap_or_default()) } else { ids.join(" ") });
    let devs: Vec<String> = match (a.get("devices"), a.get("device")) {
        (Some("auto"), _) => { let d = devices::detect(&p.app.platform); print(&trf!("Devices: {}", "Thiết bị: {}", if d.is_empty() { tr!("none found, using the default device", "không thấy, dùng máy mặc định").into() } else { d.join(", ") })); d }
        (Some(l), _) => l.split(',').map(str::to_string).collect(),
        (_, d) => d.map(str::to_string).into_iter().collect(),
    };
    let (many, web, verbose) = (devs.len() > 1, p.app.is_web(), a.on("verbose"));
    // Mặc định chỉ in kết quả từng màn; log Maestro/build chỉ in dòng báo lỗi. Log đầy đủ của màn lỗi vẫn nằm trong runs/<lượt>/.
    let on_log: OnLog = Arc::new(move |l, lane, src| {
        if src != Src::Mflow && !verbose && !NOISE.is_match(l) { return; }
        match lane { Some(t) if many || web || t == "build" => print(&format!("[{t}] {l}")), _ => print(l) }
    });
    let o = Opts { label: a.get("label").map(str::to_string), trigger: Some(trigger), build: a.on("build"), devices: devs, workers: a.number("workers").map(|n| n as usize), signal: on_ctrl_c(tr!("Cancelling…", "Đang hủy…")), on_log: Some(on_log), ..Default::default() };
    let r = capture(&mut p, &ids, &o)?;
    let failed: Vec<&str> = r.failed().iter().map(|x| s(x, "screen")).collect();
    let v = r.to_json();
    if json {
        let mut out = json!({ "ok": failed.is_empty() });
        for (k, x) in v.as_object().unwrap() { out[k] = x.clone(); }
        println!("{}", to_pretty(&out));
        return Ok(!failed.is_empty() as u8);
    }
    let c = |k: &str| v["counts"].f64(k).unwrap_or(0.0) as u64;
    println!("{}", trf!("\nRun {}: {}/{} screens captured ({} flow‹s›) · {} changed · {} new · {} unchanged{}.", "\nLượt {}: {}/{} màn chụp được ({} flow) · {} đổi · {} mới · {} giữ nguyên{}.", r.id, c("total") - c("failed"), c("total"), v["plan"]["flows"], c("changed"), c("new"), c("same"),
        if failed.is_empty() { String::new() } else { trf!(" · {} failed ({})", " · {} lỗi ({})", c("failed"), failed.join(", ")) }));
    let flaky: Vec<&str> = r.results.iter().filter(|x| truthy(x.get("retried")) && s(x, "status") != "failed").map(|x| s(x, "screen")).collect();
    if !flaky.is_empty() { println!("{}", trf!("↻ Flaky (failed once, passed on retry): {}. Check the APIs of these screens or raise the timeout.", "↻ Chập chờn (lần đầu lỗi, chạy lại thì qua): {}. Xem API của các màn này hoặc tăng timeout.", flaky.join(", "))); }
    println!("{}", trf!("See: mflow runs {}", "Xem: mflow runs {}", r.id));
    Ok(!failed.is_empty() as u8)
}

pub fn open(a: &Args) -> Result<u8> {
    let p = a.project()?;
    let id = a.need(0, tr!("A screen is required: mflow open <screen>", "Cần tên màn hình: mflow open <màn>"))?;
    let sig = on_ctrl_c("");
    let get = |k: &str| a.get(k).map(str::to_string);
    let o = open_screen(&p, id, &OpenOpts { device: get("device"), record: get("record"), target: get("target"), signal: sig.clone(), terminal: true }, Arc::new(|l, _, _| println!("{l}")))?;
    if let Some(m) = &o.mock {
        println!("{}", tr!("Ctrl+C to stop.", "Ctrl+C để dừng."));
        wait(&sig);
        if let Some(set) = &o.record { println!("{}", trf!("\nRecorded {} API‹s› into {}.", "\nĐã ghi {} API vào {}.", m.server.traffic().recorded.len(), p.at(&format!("mocks/{set}/")))); }
    }
    Ok(0)
}

pub fn mock_run(a: &Args, args: &[String]) -> Result<u8> {
    let p = a.project()?;
    let set = match args[0].as_str() {
        "serve" => None,
        "record" => Some(args.get(1).ok_or_else(|| mflow_core::anyhow!("{}", tr!("A set name is required: mflow mock record <set>", "Cần tên bộ: mflow mock record <bộ>")))?),
        _ => bail!("{}", tr!("Usage: mflow mock [list] | mock serve | mock record <set>", "Dùng: mflow mock [list] | mock serve | mock record <bộ>")),
    };
    let m = p.app.mock.clone().unwrap_or(MockConfig { arg: "api".into(), port: 4010, base: "base".into(), target: None, passthrough: false, host: None });
    let target = a.get("target").map(str::to_string).or(m.target.clone());
    if set.is_some() && target.is_none() { bail!("{}", tr!("The real API address is required: app.mock.target in screens.yaml or --target <url>.", "Cần địa chỉ API thật: app.mock.target trong screens.yaml hoặc --target <url>.")); }
    let sig = on_ctrl_c("");
    let server = MockServer::start(&p, a.number("port").map_or(m.port, |n| n as u16), target.clone(), m.passthrough, Arc::new(|l| println!("{l}")))?;
    let mut devs: Vec<Option<String>> = match a.get("device") { Some(d) => vec![Some(d.into())], None if p.app.platform == "android" => devices::detect("android").into_iter().map(Some).collect(), None => vec![] };
    if devs.is_empty() { devs.push(None); }
    let host = MockHost::new(&p, server.port, &devs);
    let url = server.url(&host.host, &set.map_or(m.base.clone(), |s| format!("rec~{s}")));
    println!("{}", match set { Some(x) => trf!("● Recording into {}, forwarding to {}", "● Ghi vào {}, chuyển tiếp tới {}", p.at(&format!("mocks/{x}/")), target.unwrap_or_default()), None => tr!("Mock server running (sets are read on every request, so edits apply at once).", "Server mock đang chạy (bộ đọc lại mỗi request, sửa file là có tác dụng ngay).").into() });
    println!("{}", trf!("  API address for the app: {url}", "  Cho app dùng địa chỉ API: {url}"));
    println!("  (launch argument \"{}\"{})", m.arg, if p.app.is_web() { trf!(", or open {}?mflow=1&{}", ", hoặc mở {}?mflow=1&{}", p.app.url.as_deref().unwrap_or(tr!("the page", "trang")), mflow_core::path::query_string([(m.arg.as_str(), url.clone())])) } else { String::new() });
    if set.is_none() { println!("{}", trf!("  Combine sets: {url}+<other set>", "  Gộp bộ: {url}+<bộ khác>")); }
    println!("{}", tr!("Ctrl+C to stop.", "Ctrl+C để dừng."));
    wait(&sig);
    if let Some(x) = set { println!("{}", trf!("\nRecorded {} API‹s› into {}.", "\nĐã ghi {} API vào {}.", server.traffic().recorded.len(), p.at(&format!("mocks/{x}/")))); }
    Ok(0)
}

pub fn serve(a: &Args) -> Result<u8> {
    // Ngoài thư mục app vẫn mở được: chỉ có trang chọn project.
    let root = registry::locate(&absolute(a.get("dir").unwrap_or("."))).map(|p| p.root);
    if root.is_none() && let Some(d) = a.get("dir") { bail!("{}", trf!("{d} does not belong to a project.", "{d} chưa thuộc project nào.")); }
    let first = root.map(|r| registry::add_project(&r)).transpose()?;
    let (port, host) = (a.number("port").map_or(4600, |n| n as u16), a.get("host").unwrap_or("127.0.0.1"));
    let auto = a.get("devices") == Some("auto");
    let devs: Option<Vec<String>> = if auto { None } else { a.get("devices").map(|l| l.split(',').map(str::to_string).collect()).or_else(|| a.get("device").map(|d| vec![d.into()])) };
    let (jobs, watch) = (a.on("jobs") || a.on("watch"), a.on("watch"));
    let sig = on_ctrl_c("");
    // Tin nhắn với agent để riêng: app đang mở giữ bản của nó, ghi chung sẽ đè nhau.
    let agent_dir = Some(registry::config_dir().join(format!("agent-{port}")));
    let svc = Service::new(Options { agent_dir, jobs, watch, devices: devs.clone(), auto_devices: auto, workers: a.number("workers").map(|n| n as usize), ..Default::default() });
    let server = match Server::start(svc.clone(), host, port) {
        Ok(s) => s,
        // Đã có viewer chạy ở cổng này: thêm project vào đó thay vì mở server thứ hai.
        Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
            let url = format!("http://127.0.0.1:{port}");
            let ok = mflow_core::http::post_project(&url, first.as_ref().map(|f| f.root.as_path()));
            if !ok { bail!("{}", trf!("Port {port} is in use. Use another --port.", "Cổng {port} đang bận. Dùng --port khác.")); }
            println!("{}", trf!("The viewer is already running on port {port}. Open: http://localhost:{port}/{}", "Viewer đã chạy ở cổng {port}. Mở: http://localhost:{port}/{}", first.map(|f| format!("p/{}/", f.id)).unwrap_or_default()));
            return Ok(0);
        }
        Err(e) => return Err(e.into()),
    };
    let base = format!("http://{}:{}", if host == "0.0.0.0" { "localhost" } else { host }, server.port);
    println!("{}", trf!("Meatro Flow viewer: {base}/  (choose a project)", "Meatro Flow viewer: {base}/  (chọn project)"));
    println!("{}", trf!("MCP for agents: http://127.0.0.1:{}/mcp", "MCP cho agent: http://127.0.0.1:{}/mcp", server.port));
    if let Some(f) = &first { println!("Project {}: {base}/p/{}/", f.name, f.id); }
    println!("{}", trf!("{} project‹s› in the list · Ctrl+C to stop", "{} project trong danh sách · Ctrl+C để dừng", registry::list_projects().len()));
    if jobs {
        println!("{}", trf!("Capture jobs: ON{}{}. Every capture erases the app's data on the device.", "Job chụp ảnh: BẬT{}{}. Mỗi lần chụp sẽ xóa dữ liệu app trên thiết bị.", if watch { tr!(" · captures when code changes", " · tự chụp khi sửa code") } else { "" }, if auto { tr!(" · devices: auto", " · thiết bị: auto").into() } else { devs.map(|d| trf!(" · devices: {}", " · thiết bị: {}", d.join(", "))).unwrap_or_default() }));
        if host == "0.0.0.0" { println!("{}", tr!("Note: anyone on the LAN who can open the viewer can start a capture.", "Lưu ý: mọi máy trong mạng LAN mở được viewer đều bấm chụp được.")); }
        if watch && let Some(p) = first.and_then(|f| mflow_core::project::load_project(&f.root).ok()) && p.app.build.is_none() && !p.app.is_web() { println!("{}", tr!("Note: app.build is not declared, so --watch captures the installed app (without your latest changes).", "Lưu ý: chưa khai báo app.build, --watch sẽ chụp bản app đang cài (chưa có code vừa sửa).")); }
    }
    wait(&sig);
    // Hủy job đang chạy và chờ Maestro dừng hẳn, để không bỏ lại tiến trình chạy ngầm.
    let entries = registry::list_projects();
    svc.close();
    for _ in 0..70 { if svc.capturing().is_none() { break; } std::thread::sleep(Duration::from_millis(100)); }
    drop((server, entries));
    Ok(0)
}
