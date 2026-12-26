//! Chụp ảnh với Maestro giả: phiên bản ảnh, chạy lại, giữ phiên, seed, mock, hàng đợi.
use mflow_core::capture::{Call, Opts, Runner, capture, lane_flows, order_for_sessions, shot_name};
use mflow_core::jobs::{Config, Lock, Mode, Queue, Request};
use mflow_core::mock::{fixture_file, list_mocks};
use mflow_core::mock_server::MockServer;
use mflow_core::path::{FlowOpts, build_flow, requires_on_path};
use mflow_core::project::{Project, Subflow, add_note, decl_hash, load_project, NewNote};
use mflow_core::util::*;
use mflow_core::versions::{Img, Run, diff_versions, list_runs, read_shots};
use mflow_core::{graph, mock_server::Log};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn examples(n: &str) -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples").join(n) }
fn copy_dir(a: &Path, b: &Path) {
    for f in walk(a) { let t = b.join(f.strip_prefix(a).unwrap()); std::fs::create_dir_all(t.parent().unwrap()).unwrap(); std::fs::copy(f, t).unwrap(); }
}
fn copy(example: &str, name: &str) -> (Tmp, Project) {
    let root = std::env::temp_dir().join(format!("mflow-cap-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    copy_dir(&examples(example).join(".mflow"), &root.join(".mflow"));
    for d in ["shots", "runs", "generated"] { let _ = std::fs::remove_dir_all(root.join(".mflow").join(d)); }
    let p = load_project(&root).unwrap();
    (Tmp(root), p)
}
fn shot(c: &Call, target: &str, screen: &str, data: &[u8]) { std::fs::write(c.output_dir.join(format!("{}.png", shot_name(target, screen))), data).unwrap(); }
fn stuck(c: &Call, target: &str, command: Value) {
    std::fs::write(c.output_dir.join(format!("commands-(mflow-{target}).json")), json!([{ "command": command, "metadata": { "status": "FAILED" } }]).to_string()).unwrap();
}
fn visible(id: &str) -> Value { json!({ "assertConditionCommand": { "condition": { "visible": { "idRegex": id } } } }) }
fn home() -> Vec<u8> { Img { w: 10, h: 20, px: vec![200; 800] }.encode().unwrap() }
fn opts(r: Runner) -> Opts { Opts { runner: Some(r), trigger: Some("test".into()), ..Default::default() } }
fn by<'a>(r: &'a Run, s: &str) -> &'a Value { r.results.iter().find(|x| x["screen"] == s).unwrap_or_else(|| panic!("thiếu {s}")) }
fn ids(l: &[&str]) -> Vec<String> { l.iter().map(|s| s.to_string()).collect() }

#[test]
fn luu_phien_ban_theo_luot_va_bo_qua_thanh_trang_thai() {
    let (_t, mut p) = copy("shop", "versions");
    // Ảnh 100x200: nền trắng, "thanh trạng thái" 4px trên cùng, một khối màu ở giữa.
    let png = |status: [u8; 3], block: [u8; 3]| {
        let mut i = Img { w: 100, h: 200, px: vec![255; 80000] };
        for y in 0..200 { for x in 0..100 { let c = if y < 4 { status } else if (80..100).contains(&y) && (10..90).contains(&x) { block } else { continue }; i.put(x, y, [c[0], c[1], c[2], 255]); } }
        i.encode().unwrap()
    };
    let run = |p: &mut Project, l: &[&str], frame: Vec<(&'static str, Vec<u8>)>| capture(p, &ids(l), &opts(Arc::new(move |c| {
        let mut ok = true;
        for f in c.flows { for s in &f.screens {
            let Some(x) = frame.iter().find(|x| x.0 == s) else { ok = false; stuck(c, &f.target, json!({ "tapOnElement": { "description": "Tap on id: tab_cart" } })); break };
            shot(c, &f.target, s, &x.1);
        } }
        Ok(ok)
    }))).unwrap();
    let r1 = run(&mut p, &["home", "cart"], vec![("home", png([0; 3], [0, 0, 255]))]);
    let r2 = run(&mut p, &["home", "cart"], vec![("home", png([90; 3], [0, 0, 255])), ("cart", png([0; 3], [0; 3]))]);
    add_note(&mut p, NewNote::from_json(&json!({ "screen": "home", "text": "Sai màu", "region": "0.1,0.4,0.8,0.1" }))).unwrap();
    let r3 = run(&mut p, &["home"], vec![("home", png([0; 3], [255, 0, 0]))]);
    assert_eq!((by(&r1, "home")["status"].as_str(), by(&r1, "cart")["status"].as_str()), (Some("new"), Some("failed")));
    assert_eq!(by(&r1, "cart").pointer("/failure/stuckAt/action"), Some(&json!("tab_cart")));
    assert_eq!((by(&r2, "home")["status"].as_str(), by(&r2, "cart")["status"].as_str()), (Some("same"), Some("new")));
    assert_eq!(by(&r3, "home")["status"], "changed");
    // Task đang mở của màn chuyển sang chờ kiểm tra, biết vùng khoanh có đổi hay không.
    let n = load_project(&p.root).unwrap().notes.into_iter().find(|n| n["text"] == "Sai màu").unwrap();
    assert_eq!((n["status"].as_str(), n["review"]["regionChanged"].as_bool()), (Some("review"), Some(true)));
    let shots = read_shots(&p).unwrap();
    let v = shots["home"]["versions"].as_array().unwrap();
    assert_eq!(v.iter().map(|v| v["v"].as_u64().unwrap()).collect::<Vec<_>>(), [2, 1]);
    assert_eq!((v[0]["run"].as_str(), v[0]["file"].as_str()), (Some(&*r3.id), Some("home.webp")));
    assert_eq!(shots["home"]["decl"], json!(decl_hash(&p.screens["home"])));
    assert_eq!(list_runs(&p, 10).len(), 3);
    let d = diff_versions(&p, "home", Some("v1"), Some("v2"), true, &[]).unwrap();
    assert_eq!((d["changedPixels"].as_u64(), &d["box"]), (Some(80 * 20), &json!({ "x": 0.1, "y": 0.4, "w": 0.8, "h": 0.1 })));
}

#[test]
fn giu_phien_dang_nhap_va_seed_chay_mot_lan() {
    let p = load_project(&examples("shop")).unwrap();
    let (mut lane, _) = lane_flows(&p, &p.screens.keys().cloned().collect::<Vec<_>>());
    let reused = order_for_sessions(&p, &mut lane);
    let login: Vec<usize> = (0..lane.len()).filter(|i| requires_on_path(&p, &lane[*i].route) == ["login"]).collect();
    assert!(login.len() >= 2);
    assert_eq!(reused, login.len() - 1);
    assert_eq!(login[login.len() - 1] - login[0], login.len() - 1);
    let flow = |i: usize| build_flow(&p, &lane[i].route, &FlowOpts { continue_session: lane[i].continue_session, ..Default::default() }).unwrap();
    assert!(flow(login[0]).contains("clearState: true") && flow(login[0]).contains("login.yaml"));
    assert!(!flow(login[1]).contains("clearState") && !flow(login[1]).contains("login.yaml"));
    assert!(!lane.iter().find(|f| f.screens.contains(&"checkout".into())).unwrap().continue_session); // cần seed → luôn clearState

    let (_t, mut p) = copy("shop", "seed");
    let sh = |name: &str, cmd: &str| Subflow { name: name.into(), shell: Some(cmd.into()), ..Default::default() };
    p.subflows.insert("orders".into(), sh("orders", "echo seeded>> seed.log"));
    p.subflows.insert("broken".into(), sh("broken", "exit 3"));
    p.screens.get_mut("order_history").unwrap().requires = ids(&["login", "orders"]);
    p.screens.get_mut("settings").unwrap().requires = ids(&["login", "broken"]);
    let seen = Arc::new(Mutex::new(vec![]));
    let s2 = seen.clone();
    let r = capture(&mut p, &ids(&["order_history", "settings", "home"]), &opts(Arc::new(move |c| {
        s2.lock().unwrap().extend(c.files.iter().map(|f| f.file_name().unwrap().to_string_lossy().into_owned()));
        for f in c.flows { for s in &f.screens { shot(c, &f.target, s, &home()); } }
        Ok(true)
    }))).unwrap();
    assert_eq!(std::fs::read_to_string(p.root.join("seed.log")).unwrap().trim(), "seeded"); // một dòng = chạy đúng một lần
    assert!(by(&r, "settings")["error"].as_str().unwrap().contains("subflows.broken failed"));
    assert_eq!(by(&r, "order_history")["status"], "new");
    for (i, f) in seen.lock().unwrap().iter().enumerate() { assert!(f.starts_with(&format!("{:02}-", i + 1)), "{f}"); }
}

#[test]
fn chay_lai_flow_chap_chon_va_bao_du_lieu_chua_tai() {
    let (_t, mut p) = copy("shop", "retry");
    let calls = Arc::new(AtomicUsize::new(0));
    let n = calls.clone();
    // Lần 1: cart lỗi (API chậm); order_history luôn kẹt chờ cell_order. Lần 2: cart qua.
    let r = capture(&mut p, &ids(&["cart", "order_history"]), &opts(Arc::new(move |c| {
        let k = n.fetch_add(1, Ordering::SeqCst);
        for f in c.flows { for s in &f.screens {
            if s == "order_history" || s == "cart" && k == 0 { stuck(c, &f.target, visible(if s == "cart" { "screen_cart" } else { "cell_order" })); break; }
            shot(c, &f.target, s, &home());
        } }
        Ok(false)
    }))).unwrap();
    assert_eq!(calls.load(Ordering::SeqCst), 2);
    assert_eq!((by(&r, "cart")["status"].as_str(), by(&r, "cart")["retried"].as_bool()), (Some("new"), Some(true)));
    let o = by(&r, "order_history");
    assert_eq!(o.pointer("/failure/stuckAt/kind"), Some(&json!("ready")));
    assert!(o["error"].as_str().unwrap().contains("data did not finish loading (cell_order not found)"), "{o}");
    // Chỉ còn log của lần lỗi cuối.
    let left: Vec<_> = std::fs::read_dir(p.runs_dir().join(&r.id)).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    assert_eq!(left, ["lane-1-retry1"]);
}

#[test]
fn huy_giua_chung_van_ghi_luot_va_giu_anh_da_chup() {
    let (_t, mut p) = copy("shop", "cancel");
    let mut o = opts(Arc::new(|c| {
        shot(c, &c.flows[0].target, &c.flows[0].screens[0], &home());
        while !c.signal.aborted() { std::thread::sleep(Duration::from_millis(10)); }
        Ok(false)
    }));
    let sig = o.signal.clone();
    // Ảnh được ghi trong lúc Maestro còn chạy; thấy ảnh đầu tiên thì hủy.
    o.on_progress = Some(Arc::new(move |r| if !r.results.is_empty() { sig.abort() }));
    let r = capture(&mut p, &ids(&["home", "cart", "checkout"]), &o).unwrap();
    assert!(r.cancelled);
    assert_eq!(r.results.iter().filter(|x| x["status"] == "new").count(), 1);
    assert_eq!(r.results.iter().filter(|x| x["error"] == "Cancelled.").count(), 2);
    assert_eq!(list_runs(&p, 1)[0]["cancelled"], true);
}

#[test]
fn nhieu_may_chay_song_song() {
    let (_t, mut p) = copy("shop", "lanes");
    let (now, max) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let m = max.clone();
    let mut o = opts(Arc::new(move |c| {
        m.fetch_max(now.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(80));
        for f in c.flows { for s in &f.screens { shot(c, &f.target, s, &home()); } }
        now.fetch_sub(1, Ordering::SeqCst);
        Ok(true)
    }));
    o.devices = ids(&["a", "b", "c"]);
    let all: Vec<String> = p.screens.keys().filter(|s| *s != "promo_legacy").cloned().collect();
    let r = capture(&mut p, &all, &o).unwrap();
    assert_eq!(max.load(Ordering::SeqCst), 3);
    assert_eq!(r.results.len(), all.len());
    assert!(r.failed().is_empty(), "{:?}", r.failed());
    assert_eq!(read_shots(&p).unwrap().len(), all.len());
}

#[test]
fn mock_theo_trang_thai_ghi_va_bao_thieu() {
    let (_t, p) = copy("web-shop", "mock");
    let real = MockServer::start(&{ // API "thật" cũng là một server mock khác
        let dir = p.root.join("real/.mflow");
        copy_dir(&p.dir, &dir);
        write_json(&dir.join("mocks/base/GET x.json"), &json!({ "path": "/profile", "body": { "n": 42 } })).unwrap();
        load_project(&p.root.join("real")).unwrap()
    }, 0, None, false, quiet()).unwrap();
    let s = MockServer::start(&p, 0, Some(real.url("127.0.0.1", "base")), false, quiet()).unwrap();
    let get = |key: &str, api: &str| -> (u16, Value) {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
        let mut r = agent.get(s.url("127.0.0.1", key) + api).call().unwrap();
        (r.status().as_u16(), serde_json::from_str(&r.body_mut().read_to_string().unwrap()).unwrap())
    };
    assert_eq!(get("base", "/orders").1.as_array().unwrap().len(), 2);
    assert_eq!(get("base+orders_empty", "/orders"), (200, json!([]))); // bộ sau đè
    assert_eq!(get("base+orders_empty", "/products").1.as_array().unwrap().len(), 6); // còn lại lấy từ bộ nền
    assert_eq!(get("base", "/profile").0, 404);
    assert_eq!(s.traffic().misses[0]["suggest"], ".mflow/mocks/base/GET profile.json");
    assert_eq!(get("rec~vip", "/profile"), (200, json!({ "n": 42 })));
    let saved: Value = serde_json::from_str(&std::fs::read_to_string(p.dir.join("mocks/vip/GET profile.json")).unwrap()).unwrap();
    assert_eq!(saved, json!({ "method": "GET", "path": "/profile", "status": 200, "body": { "n": 42 } }));
    assert_eq!(get("vip", "/profile"), (200, json!({ "n": 42 })));
    write_json(&p.dir.join("mocks/base/GET order.json"), &json!({ "path": "/orders/:id", "body": { "one": true } })).unwrap();
    assert_eq!(get("base", "/orders/DH-1").1, json!({ "one": true }));
    assert_eq!(get("rec~..", "/x").0, 502);
    assert_eq!(fixture_file("GET", "/orders/12", &Default::default()), "GET orders__12.json");
    assert_eq!(list_mocks(&p).unwrap().len(), 3);
    drop((s, real));

    // Lúc chụp: mflow tự bật server; màn nào gọi API nào thì ghi lại; thiếu mock thì lỗi nói rõ file cần thêm.
    let _ = std::fs::remove_file(p.dir.join("mocks/orders_empty/GET orders.json"));
    let lines = Arc::new(Mutex::new(vec![]));
    let l2 = lines.clone();
    let runner: Runner = Arc::new(|c| {
        for (f, file) in c.flows.iter().zip(c.files) {
            let y = std::fs::read_to_string(file).unwrap();
            let q = y.split("api=").nth(1).unwrap().split(['&', '\n']).next().unwrap();
            let api = url::form_urlencoded::parse(format!("a={q}").as_bytes()).next().unwrap().1.into_owned();
            let r = ureq::get(format!("{api}/orders")).call().ok().and_then(|mut r| r.body_mut().read_to_string().ok());
            if r.is_none() || f.target == "orders@empty" { stuck(c, &f.target, visible("txt_orders_empty")); continue; }
            for s in &f.screens { shot(c, &f.target, s, &home()); }
        }
        Ok(true)
    });
    let mut o = opts(runner.clone());
    o.on_log = Some(Arc::new(move |l, _, _| l2.lock().unwrap().push(l.to_string())));
    let r = capture(&mut load_project(&p.root).unwrap(), &ids(&["orders", "orders@empty"]), &o).unwrap();
    assert_eq!((by(&r, "orders")["status"].as_str(), by(&r, "orders@empty")["status"].as_str()), (Some("new"), Some("failed")));
    assert!(r.mock.as_ref().unwrap()["hits"].as_u64().unwrap() >= 2);
    let apis = &read_shots(&p).unwrap()["orders"]["apis"];
    assert_eq!((apis[0]["path"].as_str(), apis.as_array().unwrap().len()), (Some("/orders"), 1), "{apis}");
    assert!(lines.lock().unwrap().iter().any(|l| l.starts_with("Mock API: http://localhost:")));
    for f in walk(&p.dir.join("mocks/base")) { if std::fs::read_to_string(&f).unwrap().contains("\"/orders\"") || f.to_string_lossy().contains("GET orders.json") { std::fs::remove_file(f).unwrap(); } }
    let r = capture(&mut load_project(&p.root).unwrap(), &ids(&["orders@empty"]), &opts(runner)).unwrap();
    assert!(r.results[0]["error"].as_str().unwrap().contains("APIs without a mock: GET /orders (add .mflow/mocks/orders_empty/GET orders.json)"), "{}", r.results[0]);
}
fn quiet() -> Log { Arc::new(|_| {}) }

#[test]
fn hang_doi_gop_yeu_cau_va_khoa_chung() {
    let (t, _) = copy("shop", "queue");
    let gate = Arc::new(AtomicUsize::new(0));
    let g = gate.clone();
    let runner: Runner = Arc::new(move |c| {
        while g.load(Ordering::SeqCst) == 0 && !c.signal.aborted() { std::thread::sleep(Duration::from_millis(5)); }
        for f in c.flows { for s in &f.screens { shot(c, &f.target, s, &home()); } }
        Ok(true)
    });
    let q = Queue::new(&t.0, "shop", Config { runner: Some(runner), ..Default::default() });
    let ask = |l: &[&str]| q.enqueue(Request { screens: ids(l), ..Default::default() }).unwrap();
    let until = |f: &dyn Fn() -> bool| { for _ in 0..1000 { if f() { return; } std::thread::sleep(Duration::from_millis(5)); } panic!("chờ quá lâu"); };
    let a = ask(&["home"]).0.id;
    until(&|| q.get(&a).unwrap().pending.is_some_and(|p| p == ["home"]));
    let b = ask(&["cart"]).0.id;
    let (c, merged, _) = ask(&["settings", "cart"]);
    assert_eq!((c.id == b, merged, c.screens), (true, true, Some(ids(&["cart", "settings"]))));
    let (d, merged, skipped) = ask(&["home"]); // home đang chờ chụp trong job a
    assert_eq!((d.id == a, merged, skipped), (true, true, ids(&["home"])));
    let e = q.enqueue(Request { mode: Mode::Open, screens: ids(&["cart"]), ..Default::default() }).unwrap().0.id; // mở màn không gộp với chụp
    assert_ne!(e, b);
    assert_eq!(q.cancel(&e).unwrap().status, "cancelled");
    gate.store(1, Ordering::SeqCst);
    until(&|| !q.active());
    assert_eq!((q.get(&a).unwrap().status, q.get(&b).unwrap().status), ("done", "done"));
    assert!(q.enqueue(Request { screens: ids(&["nope"]), ..Default::default() }).is_err());
    let st = graph::stale(&load_project(&t.0).unwrap()).unwrap();
    assert!(!st.contains_key("home") && !st.contains_key("promo_legacy")); // không có đường vào thì không chụp được
    assert_eq!(st["login"], ["no screenshot"]);
    q.close();
    assert!(q.enqueue(Request { screens: ids(&["home"]), ..Default::default() }).is_err());

    let lock = Arc::new(Lock::default());
    let first = lock.acquire("a", || false).unwrap();
    assert!(lock.acquire("b", || true).is_none()); // hủy lúc đang chờ
    let l2 = lock.clone();
    let h = std::thread::spawn(move || l2.acquire("c", || false).is_some());
    assert_eq!(lock.holder().as_deref(), Some("a"));
    drop(first);
    assert!(h.join().unwrap());
    assert_eq!(lock.holder(), None);
}
