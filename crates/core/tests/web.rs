//! API của trang đầu trên web, và một trang web mở project của máy host.
//! Mọi thứ trong một test vì thư mục cấu hình là biến môi trường chung.
use mflow_core::http::Server;
use mflow_core::service::{Options, Service};
use mflow_core::share::Share;
use mflow_core::util::{Json, walk};
use mflow_core::versions::Img;
use serde_json::{Value, json};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

fn send(port: u16, method: &str, path: &str, head: &str, body: &[u8]) -> (u16, Vec<u8>) {
    let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(40))).unwrap();
    let host = if head.contains("Host:") { String::new() } else { format!("Host: localhost:{port}\r\n") };
    write!(s, "{method} {path} HTTP/1.1\r\n{host}{head}Content-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
    s.write_all(body).unwrap();
    let mut b = vec![];
    s.read_to_end(&mut b).unwrap();
    let k = b.windows(4).position(|w| w == b"\r\n\r\n").expect("thiếu phần đầu trả lời");
    let code = String::from_utf8_lossy(&b[..k]).split(' ').nth(1).unwrap().parse().unwrap();
    (code, b.split_off(k + 4))
}
fn call(port: u16, method: &str, path: &str, body: Value) -> (u16, Value) {
    let b = if body.is_null() { vec![] } else { body.to_string().into_bytes() };
    let (c, b) = send(port, method, path, "", &b);
    (c, serde_json::from_slice(&b).unwrap_or(Value::Null))
}

#[test]
fn trang_dau_va_project_cua_may_host() {
    let top = std::env::temp_dir().join(format!("mflow-web-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&top);
    std::fs::create_dir_all(&top).unwrap();
    // Windows trả dạng `\\?\C:\…`, app không dùng dạng này.
    let top = PathBuf::from(top.canonicalize().unwrap().to_string_lossy().trim_start_matches(r"\\?\"));
    let _t = Tmp(top.clone());
    // SAFETY: test duy nhất trong file này, chưa có luồng nào khác.
    unsafe { std::env::set_var("MFLOW_CONFIG_DIR", top.join("cfg")); std::env::remove_var("MFLOW_DATA_DIR"); std::env::set_var("MFLOW_SHARE_PORT", "0"); }
    let code = top.join("code");
    for d in ["trang", "la", "node_modules", ".an"] { std::fs::create_dir_all(code.join(d)).unwrap(); }
    std::fs::write(code.join("trang/package.json"), r#"{"name":"trang","scripts":{"dev":"vite --port 5200"},"devDependencies":{"vite":"5"}}"#).unwrap();

    let svc = Service::new(Options { jobs: true, ..Default::default() });
    let srv = Server::start(svc.clone(), "127.0.0.1", 0).unwrap();
    let port = srv.port;

    // ---- chọn thư mục ----
    let enc = |p: &std::path::Path| p.to_string_lossy().replace('\\', "%5C").replace(':', "%3A").replace(' ', "%20");
    let (c, v) = call(port, "GET", &format!("/api/folders?dir={}", enc(&code)), Value::Null);
    assert_eq!((c, &v["folders"], &v["project"]), (200, &json!(["la", "trang"]), &Value::Null));
    let (_, v) = call(port, "GET", &format!("/api/folders?dir={}", enc(&code.join("trang"))), Value::Null);
    assert_eq!(v.str("platform"), Some("web"));
    assert_eq!(call(port, "GET", "/api/folders?dir=/khong/co", Value::Null).0, 400);
    // Trang web lạ và tên máy lạ (DNS rebinding) không đọc được thư mục, không bật được host.
    for h in ["Origin: http://evil.example\r\n", "Host: evil.example\r\n"] {
        assert_eq!(send(port, "POST", "/api/projects", h, br#"{"root":"/"}"#).0, 403, "{h}");
        assert_eq!(send(port, "PATCH", "/api/share", h, br#"{"on":true}"#).0, 403, "{h}");
    }

    // ---- tạo project ----
    let (c, v) = call(port, "POST", "/api/projects", json!({ "root": code.join("trang") }));
    assert_eq!((c, v.str("name"), v["created"].as_bool()), (201, Some("trang"), Some(true)));
    let id = v.str("id").unwrap().to_string();
    let (c, v) = call(port, "POST", "/api/projects", json!({ "root": code.join("trang") }));
    assert_eq!((c, v.str("id"), v["created"].as_bool()), (201, Some(&*id), Some(false)));
    let (c, v) = call(port, "POST", "/api/projects", json!({ "root": code.join("la") }));
    assert_eq!((c, v["ask"].str("name")), (422, Some("la")));
    let (c, v) = call(port, "POST", "/api/projects", json!({ "root": code.join("la"), "platform": "android", "app": "com.a.la", "name": "App lạ" }));
    assert_eq!((c, v.str("name")), (201, Some("App lạ")));
    let la = v.str("id").unwrap().to_string();
    assert!(walk(&code).iter().all(|f| f.ends_with("package.json")), "có file bị ghi vào source");
    assert_eq!(call(port, "POST", "/api/projects", json!({ "root": code.join("khong") })).0, 400);
    let (_, v) = call(port, "GET", "/api/projects", Value::Null);
    let place = &v.arr("projects").iter().find(|p| p.str("id") == Some(&id)).unwrap()["place"];
    assert_eq!((&place["inside"], &place["gone"], &place["leftover"]), (&json!(false), &json!(false), &json!(false)));

    // ---- chế độ host ----
    assert_eq!(call(port, "GET", "/api/share", Value::Null).1, json!({ "available": false }));
    assert_eq!(call(port, "PATCH", "/api/share", json!({ "on": true })).0, 400);
    let _share = Share::open(svc.clone(), Arc::new(|_| {}));
    assert_eq!(call(port, "GET", "/api/share", Value::Null).1.str("status"), Some("off"));
    assert_eq!(call(port, "PATCH", "/api/share", json!({ "project": "khong-co", "shared": true })).0, 400);
    assert_eq!(call(port, "PATCH", "/api/share", json!({ "project": id, "shared": true })).1["projects"], json!([id]));
    let (_, v) = call(port, "PATCH", "/api/share", json!({ "on": true, "via": "lan" }));
    if v.str("status") != Some("on") { return eprintln!("máy này không có mạng, bỏ qua: {v}"); }
    let far: u16 = v.str("url").unwrap().rsplit(':').next().unwrap().parse().unwrap();
    let (_, v) = call(port, "POST", "/api/share/guests", json!({ "name": "Lan" }));
    let token = v.str("link").unwrap().split_once('#').unwrap().1.to_string();
    let guest = v.arr("guests")[0].str("id").unwrap().to_string();
    // Người có link không duyệt được thư mục, không thấy token của người khác.
    let auth = format!("Authorization: Bearer {token}\r\n");
    for (m, p) in [("GET", "/api/folders?dir="), ("GET", "/api/share"), ("GET", "/api/hosts"), ("POST", "/api/projects"), ("DELETE", &*format!("/api/projects/{id}/old"))] {
        let c = send(far, m, p, &auth, b"{}").0;
        assert!(matches!(c, 400..=499), "{m} {p}: {c}");
    }

    // ---- chế độ client, qua chính server web này ----
    assert_eq!(call(port, "POST", "/api/hosts", json!({ "link": format!("http://127.0.0.1:{far}/#sai") })).0, 400);
    let (c, h) = call(port, "POST", "/api/hosts", json!({ "link": format!("http://127.0.0.1:{far}/#{token}") }));
    assert_eq!((c, h.str("me")), (200, Some("Lan")));
    let hid = h.str("id").unwrap();
    assert!(!call(port, "GET", "/api/hosts", Value::Null).1.to_string().contains(&token), "token ra tới trình duyệt");
    let (_, v) = call(port, "GET", &format!("/api/hosts/{hid}/projects"), Value::Null);
    let ids: Vec<_> = v.arr("projects").iter().filter_map(|p| p.str("id")).collect();
    assert_eq!(ids, [format!("{hid}~{id}")]);
    let at = format!("/p/{hid}~{id}");
    assert_eq!(send(port, "GET", &format!("{at}/"), "", b"").0, 200);
    let (_, g) = call(port, "GET", &format!("{at}/api/graph"), Value::Null);
    assert_eq!((g["project"].str("id"), &g["jobsEnabled"], g["client"].str("me")), (Some(&*ids[0]), &json!(false), Some("Lan")));
    assert!(!g["project"].to_string().contains("root"));
    let (c, n) = call(port, "POST", &format!("{at}/api/notes"), json!({ "screen": "home", "text": "Lệch chữ", "type": "bug" }));
    assert_eq!((c, n.str("author")), (200, Some("Lan")));
    let png = Img { w: 40, h: 30, px: vec![90; 40 * 30 * 4] }.encode().unwrap();
    let (c, b) = send(port, "POST", &format!("{at}/api/qc?name=a%20b.png&version=1.4"), "Content-Type: image/png\r\n", &png);
    assert_eq!(c, 201, "{}", String::from_utf8_lossy(&b));
    let (_, g) = call(port, "GET", &format!("{at}/api/graph"), Value::Null);
    let pic = &g.arr("qc")[0];
    assert_eq!((pic.str("version"), pic.str("author")), (Some("1.4"), Some("Lan")));
    let url = format!("/qc/files/{}", pic.str("file").unwrap());
    let (c, b) = send(port, "GET", &format!("{at}{url}"), "", b"");
    assert_eq!((c, &b), (200, &send(port, "GET", &format!("/p/{id}{url}"), "", b"").1));
    let (c, v) = call(port, "POST", &format!("{at}/api/jobs"), json!({ "mode": "all" }));
    assert!(c >= 400 && v.str("error").unwrap().contains("Capturing is not available"));
    // Project không được chia sẻ, máy host lạ.
    assert!(call(port, "GET", &format!("/p/{hid}~{la}/api/graph"), Value::Null).0 >= 400);
    assert!(call(port, "GET", &format!("/p/la~{id}/api/graph"), Value::Null).0 >= 400);
    // Trang đang chờ thì biết ngay khi máy host sửa.
    let since = call(port, "GET", &format!("{at}/api/wait?since="), Value::Null).1.str("stamp").unwrap().to_string();
    let (w, s2) = (format!("{at}/api/wait?since={since}"), since.clone());
    let t = std::thread::spawn(move || (call(port, "GET", &w, Value::Null).1.str("stamp").map(str::to_string), Instant::now()));
    std::thread::sleep(Duration::from_millis(500));
    let now = Instant::now();
    call(port, "PATCH", &format!("/p/{id}/api/notes/{}", n.str("id").unwrap()), json!({ "text": "Đã đổi" }));
    let (got, seen) = t.join().unwrap();
    assert!(got.is_some_and(|x| x != s2) && seen - now < Duration::from_secs(5));

    // ---- thu hồi, bỏ máy host, tắt ----
    call(port, "DELETE", &format!("/api/share/guests/{guest}"), Value::Null);
    assert!(call(port, "GET", &format!("{at}/api/graph"), Value::Null).1.str("error").unwrap().contains("revoked by the host"));
    assert_eq!(call(port, "DELETE", &format!("/api/hosts/{hid}"), Value::Null).0, 200);
    assert_eq!(call(port, "GET", "/api/hosts", Value::Null).1, json!({ "hosts": [] }));
    assert_eq!(call(port, "PATCH", "/api/share", json!({ "on": false })).1.str("status"), Some("off"));
    assert_eq!(call(port, "DELETE", &format!("/api/projects/{la}"), Value::Null).0, 200);
}
