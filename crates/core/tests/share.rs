//! Máy host và máy client trong cùng một tiến trình, nối qua mạng nội bộ (127.0.0.1).
//! Mọi thứ trong một test vì thư mục cấu hình là biến môi trường chung.
use mflow_core::init::init_project;
use mflow_core::ops::{self, Op};
use mflow_core::project::NewNote;
use mflow_core::registry::{Entry, list_projects};
use mflow_core::remote::{self, connect, list_hosts, parse_link};
use mflow_core::service::{Options, Service};
use mflow_core::share::{Share, Status, Via};
use mflow_core::util::Json;
use mflow_core::versions::Img;
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn err<T>(r: mflow_core::Result<T>) -> String { r.err().expect("phải lỗi").to_string() }

#[test]
fn client_lam_viec_qua_may_host() {
    let top = std::env::temp_dir().join(format!("mflow-share-{}", std::process::id()));
    let _t = Tmp(top.clone());
    std::fs::create_dir_all(&top).unwrap();
    // SAFETY: test duy nhất trong file này, chưa có luồng nào khác.
    unsafe { std::env::set_var("MFLOW_CONFIG_DIR", top.join("cfg")); std::env::remove_var("MFLOW_DATA_DIR"); std::env::set_var("MFLOW_SHARE_PORT", "0"); }
    for n in ["shop", "kin"] { std::fs::create_dir_all(top.join(n)).unwrap(); init_project(&top.join(n), Some("web"), None, Some("http://localhost:1"), Some(n)).unwrap(); }
    let l = list_projects();
    let (shop, hidden) = (l.iter().find(|e| e.name == "shop").unwrap().clone(), l.iter().find(|e| e.name == "kin").unwrap().clone());

    // ---- máy host ----
    let svc = Service::new(Options { jobs: true, ..Default::default() });
    let said = Arc::new(Mutex::new(vec![]));
    let s2 = said.clone();
    let share = Share::open(svc.clone(), Arc::new(move |m| if let Some(m) = m { s2.lock().unwrap().push(m) }));
    assert_eq!(share.status(), Status::Off);
    share.start(Via::Lan);
    let Status::On(url) = share.status() else { return eprintln!("máy này không có mạng, bỏ qua: {:?}", share.status()) };
    let url = format!("http://127.0.0.1:{}", url.rsplit(':').next().unwrap());
    share.set_project(&shop.id, true).unwrap();
    let g = share.invite("Máy A").unwrap();
    assert!(err(share.invite("Máy A")).contains("already exists"));
    let token = share.link(&g).unwrap().split_once('#').unwrap().1.to_string();
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; assert_eq!(std::fs::metadata(top.join("cfg/share.json")).unwrap().permissions().mode() & 0o777, 0o600); }

    // ---- kết nối ----
    assert!(err(parse_link("https://a.example", "")).contains("token is missing"));
    assert!(err(connect(&format!("{url}/#sai"), "")).contains("revoked by the host"));
    assert!(list_hosts().is_empty());
    let h = connect(&format!("{url}/#{token}"), "").unwrap();
    assert_eq!(connect(&url, &token).unwrap().id, h.id); // nối lại: không thêm lần nữa
    assert_eq!((list_hosts().len(), h.me.as_str()), (1, "Máy A"));
    assert!(share.online(&g.id));
    let l = h.projects().unwrap();
    assert_eq!(l.len(), 1);
    assert!(!json!(l).to_string().contains(&*top.to_string_lossy()), "lộ đường dẫn trên máy host");
    let e = Entry::remote(&h, &l[0]).unwrap();
    assert_eq!((e.name.as_str(), e.far().unwrap().1), ("shop", shop.id.as_str()));
    let kin = Entry::remote(&h, &json!({ "id": hidden.id })).unwrap();
    assert!(err(ops::graph(&kin)).contains("no longer shares"));

    // ---- làm việc ----
    let g0 = ops::graph(&e).unwrap();
    assert!(!g0["project"].to_string().contains("root"));
    let n = ops::run(&e, Op::AddNote(NewNote { screen: Some("home".into()), text: "Lệch chữ".into(), ..Default::default() })).unwrap();
    let id = n.str("id").unwrap().to_string();
    assert_eq!(n.str("author"), Some("Máy A"));
    ops::run(&e, Op::UpdateNote(id.clone(), json!({ "status": "in_progress" }))).unwrap();
    let img = top.join("a b.png");
    std::fs::write(&img, Img { w: 40, h: 30, px: vec![90; 40 * 30 * 4] }.encode().unwrap()).unwrap();
    let x = ops::run(&e, Op::AddFile { file: img.clone(), name: "a b.png".into(), meta: json!({ "version": "1.4" }), from: None }).unwrap();
    let evd = x.str("id").unwrap().to_string();
    ops::run(&e, Op::UpdateImages(vec![evd.clone()], json!({ "screen": "home" }))).unwrap();
    let g1 = ops::graph(&e).unwrap();
    assert_ne!(g0["stamp"], g1["stamp"]);
    let find = |v: &Value, k: &str, id: &str| v.arr(k).iter().find(|n| n.str("id") == Some(id)).cloned();
    assert_eq!(find(&g1, "notes", &id).unwrap().str("status"), Some("in_progress"));
    let pic = find(&g1, "qc", &evd).unwrap();
    assert_eq!((pic.str("version"), pic.str("screen"), pic.str("author")), (Some("1.4"), Some("home"), Some("Máy A")));
    // Dữ liệu nằm ở máy host, giống hệt khi đọc tại chỗ.
    assert_eq!(find(&ops::graph(&shop).unwrap(), "notes", &id), find(&g1, "notes", &id));
    let url_ = format!("qc/files/{}", pic.str("file").unwrap());
    let (far, near) = (ops::fetch(&e, &url_).unwrap(), ops::fetch(&shop, &url_).unwrap());
    assert_eq!(std::fs::read(&far).unwrap(), std::fs::read(&near).unwrap());
    assert!(far.starts_with(top.join("cfg/remote")) && ops::fetch(&e, &url_).unwrap() == far);
    assert!(ops::fetch(&e, "qc/files/..%2f..%2fnotes.yaml").is_err());
    let (total, items) = ops::storage_plan(&e, 3, 3).unwrap();
    assert!(total > 0 && items.iter().any(|i| i.0 == "versions"));
    let m = ops::tell_agent(&svc, &e, "Sửa giúp", Some(&id), Some("home")).unwrap();
    assert_eq!(svc.hub.list(&shop.id).len(), 1);
    ops::withdraw(&svc, &e, m.str("id").unwrap()).unwrap();

    // ---- không chụp được, kể cả qua việc duyệt cho agent ----
    let p = format!("/p/{}/api", shop.id);
    for (m, s) in [("POST", "jobs"), ("GET", "devices"), ("DELETE", "jobs/J-1")] { assert!(err(h.json(m, &format!("{p}/{s}"), Some(&json!({ "mode": "all" })))).contains("Capturing is not available"), "{m} {s}"); }
    let ask = svc.hub.ask(&shop.id, json!({ "kind": "approval", "text": "", "capture": {}, "count": 1, "devices": ["x"], "agent": "a" })).unwrap();
    assert!(err(ops::answer_agent(&svc, &e, ask.str("id").unwrap(), "x", false, false)).contains("Capturing is not available"));
    ops::answer_agent(&svc, &e, ask.str("id").unwrap(), "", true, false).unwrap();
    assert!(svc.jobs(&shop.id).is_empty());
    assert!(h.json("GET", "/api/help", None).is_err() && h.json("POST", "/api/projects", Some(&json!({ "root": "/" }))).is_err());

    // ---- chờ thay đổi ----
    let now = h.wait(&shop.id, "").unwrap();
    assert_eq!(Some(now.as_str()), ops::graph(&e).unwrap().str("stamp"));
    let (h2, pid, since) = (h.clone(), shop.id.clone(), now.clone());
    let t = std::thread::spawn(move || (h2.wait(&pid, &since), Instant::now()));
    std::thread::sleep(Duration::from_millis(600));
    let at = Instant::now();
    ops::run(&shop, Op::DeleteNote(id)).unwrap(); // người ở máy host sửa
    let (r, seen) = t.join().unwrap();
    assert!(r.unwrap() != now && seen - at < Duration::from_secs(5));

    // ---- nhật ký, thu hồi ----
    let log = share.history(50);
    assert!(log.iter().any(|x| x.str("what").is_some_and(|w| w.starts_with("added N-"))) && log.iter().all(|x| x.str("name") == Some("Máy A")), "{log:?}");
    assert!(said.lock().unwrap().iter().any(|m| m.contains("Máy A added EVD")));
    let now = h.wait(&shop.id, "").unwrap();
    let (h2, pid) = (h.clone(), shop.id.clone());
    let t = std::thread::spawn(move || h2.wait(&pid, &now));
    std::thread::sleep(Duration::from_millis(400));
    share.revoke(&g.id).unwrap();
    assert!(err(t.join().unwrap()).contains("revoked by the host")); // đang chờ cũng bị ngắt
    assert!(err(h.projects()).contains("revoked by the host"));

    // ---- tắt host, bỏ máy host ----
    share.stop();
    assert!(!share.online(&g.id));
    assert!(err(h.projects()).contains("Hosting is not on"));
    remote::forget(&h.id).unwrap();
    assert!(list_hosts().is_empty() && !far.exists() && near.exists());
    svc.close();
}
