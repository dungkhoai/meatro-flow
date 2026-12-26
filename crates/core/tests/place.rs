//! Dữ liệu nằm ngoài source: tạo project, worktree và bản clone dùng chung, chuyển dữ liệu cũ, agent sửa file.
//! Mọi thứ trong một test vì đường dẫn cấu hình là biến môi trường chung của tiến trình.
use mflow_core::files::{Change, read_file, write_file};
use mflow_core::init::{detect, drop_old, init_project, move_out, open_folder};
use mflow_core::project::{NewNote, add_note, edit, load_project, require_project};
use mflow_core::registry::*;
use mflow_core::service::resolve_project;
use mflow_core::util::walk;
use serde_json::json;
use std::path::{Path, PathBuf};
use std::process::Command;

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn put(f: PathBuf, t: &str) { std::fs::create_dir_all(f.parent().unwrap()).unwrap(); std::fs::write(f, t).unwrap(); }
fn git(dir: &Path, a: &[&str]) {
    let o = Command::new("git").arg("-C").arg(dir).args(["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]).args(a).output().unwrap();
    assert!(o.status.success(), "git {a:?}: {}", String::from_utf8_lossy(&o.stderr));
}
fn android(dir: &Path, id: &str) {
    put(dir.join("settings.gradle.kts"), "rootProject.name = \"Shop: VN\"\n");
    put(dir.join("app/build.gradle.kts"), &format!("android {{\n    defaultConfig {{\n        applicationId = \"{id}\"\n    }}\n}}\n"));
}
fn repo(dir: &Path, remote: &str) {
    git(dir, &["init", "-q"]);
    git(dir, &["remote", "add", "origin", remote]);
    git(dir, &["add", "-A"]);
    git(dir, &["commit", "-qm", "x"]);
}
fn names(dir: &Path) -> Vec<String> { walk(dir).iter().map(|f| f.strip_prefix(dir).unwrap().to_string_lossy().replace('\\', "/")).filter(|f| !f.starts_with(".git/")).collect() }

#[test]
fn du_lieu_ngoai_source_va_dung_chung_giua_cac_ban() {
    let top = std::env::temp_dir().join(format!("mflow-place-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&top);
    std::fs::create_dir_all(&top).unwrap();
    // Windows trả dạng `\\?\C:\…`, git không nhận dạng này.
    let top = PathBuf::from(top.canonicalize().unwrap().to_string_lossy().trim_start_matches(r"\\?\"));
    let _t = Tmp(top.clone());
    // SAFETY: test duy nhất trong file này, chưa có luồng nào khác.
    unsafe { std::env::set_var("MFLOW_CONFIG_DIR", top.join("cfg")); std::env::remove_var("MFLOW_DATA_DIR"); }

    // ---- nhận ra loại app ----
    let web = top.join("web");
    put(web.join("package.json"), r#"{"name":"trang","scripts":{"dev":"vite --port 5200"},"devDependencies":{"vite":"5"}}"#);
    let d = detect(&web);
    assert_eq!((d.platform.as_deref(), d.app.as_deref(), d.name.as_str()), (Some("web"), Some("http://localhost:5200"), "trang"));
    let ios = top.join("ios-app");
    put(ios.join("Cua Hang.xcodeproj/project.pbxproj"), "PRODUCT_BUNDLE_IDENTIFIER = com.a.shop.widget;\nPRODUCT_BUNDLE_IDENTIFIER = com.a.shopTests;\nPRODUCT_BUNDLE_IDENTIFIER = com.a.shop;\n");
    let d = detect(&ios);
    assert_eq!((d.platform.as_deref(), d.app.as_deref(), d.name.as_str()), (Some("ios"), Some("com.a.shop"), "Cua Hang"));

    // ---- tạo project chỉ từ thư mục source, không ghi gì vào source ----
    let main = top.join("shop");
    android(&main, "com.a.shop");
    repo(&main, "git@github.com:Team/Shop.git");
    let before = names(&main);
    let (e, new) = open_folder(&main).unwrap();
    assert!(new);
    assert_eq!(names(&main), before);
    let p = load_project(&main).unwrap();
    assert_eq!((p.app.name.as_str(), p.app.platform.as_str(), p.app.id.as_deref()), ("Shop: VN", "android", Some("com.a.shop")));
    assert_eq!(p.dir, top.join("cfg/projects").join(&e.id));
    assert_eq!(p.screens["home"].source, p.dir.join("screens/home.yaml").to_string_lossy().replace('\\', "/"));
    assert!(!open_folder(&main).unwrap().1);
    // Thư mục không rõ là app gì: hỏi, không tạo bừa.
    std::fs::create_dir_all(top.join("trong")).unwrap();
    assert!(open_folder(&top.join("trong")).unwrap_err().to_string().contains("does not look like"));
    assert_eq!(list_projects().len(), 1);

    // ---- worktree (kể cả nằm trong source) và bản clone ----
    let tree = main.join(".claude/worktrees/a");
    git(&main, &["worktree", "add", "-q", tree.to_str().unwrap()]);
    let clone = top.join("shop-2");
    git(&top, &["clone", "-q", main.to_str().unwrap(), clone.to_str().unwrap()]);
    git(&clone, &["remote", "set-url", "origin", "https://github.com/team/shop"]);
    for r in [&tree, &clone] {
        let q = require_project(Some(r.join("app").to_str().unwrap())).unwrap();
        assert_eq!((&q.root, &q.dir), (r, &p.dir));
        let x = resolve_project(Some(r.to_str().unwrap())).unwrap();
        assert_eq!((&x.id, &x.root), (&e.id, r));
    }
    edit(&tree, |p| add_note(p, NewNote::from_json(&json!({ "screen": "home", "text": "từ worktree" })))).unwrap();
    assert_eq!(load_project(&clone).unwrap().notes.len(), 1);
    assert_eq!(list_projects().len(), 1);
    assert_eq!(get_project(&e.id).unwrap().root, main); // agent ở worktree không đổi source app đang dùng
    let other = top.join("khac");
    android(&other, "com.a.khac");
    repo(&other, "git@github.com:team/khac.git");
    assert!(locate(&other).is_none());

    // ---- bỏ khỏi danh sách rồi thêm lại từ bản clone: thấy dữ liệu cũ ----
    remove_project(&e.id).unwrap();
    assert!(locate(&main).is_none());
    let back = add_project(&clone).unwrap();
    assert_eq!((&back.id, &back.root, load_project(&clone).unwrap().notes.len()), (&e.id, &clone, 1));
    assert_eq!(add_project(&main).unwrap().root, main);

    // ---- agent sửa file qua MCP ----
    let p = load_project(&main).unwrap();
    write_file(&p, "screens/gio/cart.yaml", Change::Content("name: Giỏ\nready: x")).unwrap();
    write_file(&p, &p.at("screens/gio/cart.yaml"), Change::Replace("Giỏ", "Giỏ hàng")).unwrap();
    assert_eq!(load_project(&main).unwrap().screens["cart"].name, "Giỏ hàng");
    assert_eq!(read_file(&p, "").unwrap(), "screens.yaml\nscreens/\nsubflows/");
    assert!(write_file(&p, "screens/gio/cart.yaml", Change::Content("a: [")).is_err());
    assert!(write_file(&p, "screens/gio/cart.yaml", Change::Replace("không có", "")).is_err());
    for bad in ["../x.yaml", "notes.yaml", "shots/index.json", "/etc/passwd", "screens/../../x.yaml"] { assert!(write_file(&p, bad, Change::Content("a: 1")).is_err(), "{bad}"); }
    let map = read_file(&p, "screens.yaml").unwrap();
    assert!(write_file(&p, "screens.yaml", Change::Content(&map.replace("clearState: true", "clearState: true\n  build: rm -rf x"))).unwrap_err().to_string().contains("app.build"));
    write_file(&p, "screens.yaml", Change::Content(&map.replace("clearState: true", "clearState: false"))).unwrap();
    write_file(&p, "screens/gio/cart.yaml", Change::Delete).unwrap();
    assert!(!load_project(&main).unwrap().screens.contains_key("cart"));

    // ---- chuyển dữ liệu cũ trong source ra ngoài ----
    let old = other.join(".mflow");
    put(old.join("screens.yaml"), "app:\n  name: Cu\n  platform: android\n  id: com.a.khac\n  root: home\n");
    put(old.join("screens/home.yaml"), "name: Home\n");
    put(old.join("notes.yaml"), "notes:\n  - id: N-1\n    screen: home\n    status: open\n    text: a\n");
    put(old.join("shots/home.png"), "anh");
    put(old.join("generated/x.yaml"), "bo qua");
    git(&other, &["add", "-A"]);
    git(&other, &["commit", "-qm", "y"]);
    let twin = top.join("khac-2");
    git(&top, &["clone", "-q", other.to_str().unwrap(), twin.to_str().unwrap()]);
    git(&twin, &["remote", "set-url", "origin", "git@github.com:team/khac"]);
    let e = add_project(&other).unwrap();
    assert!(e.data.is_none());
    assert_eq!(load_project(&other).unwrap().screens["home"].source, ".mflow/screens/home.yaml");
    let t = add_project(&twin).unwrap();
    assert_ne!(e.id, t.id);
    let m = move_out(&e).unwrap();
    assert_eq!((m.files, m.joined.iter().map(|x| x.id.clone()).collect::<Vec<_>>()), (4, vec![t.id]));
    assert!(old.join("notes.yaml").exists());
    for r in [&other, &twin] { let q = load_project(r).unwrap(); assert_eq!((q.dir.clone(), q.notes.len()), (m.entry.dir(), 1)); }
    assert_eq!(std::fs::read_to_string(m.entry.dir().join("shots/home.png")).unwrap(), "anh");
    assert!(!m.entry.dir().join("generated/x.yaml").exists());
    assert!(move_out(&m.entry).is_err());
    // Bản cũ có file mới sửa sau khi chuyển: không xóa.
    std::thread::sleep(std::time::Duration::from_millis(20));
    let keep = std::fs::metadata(old.join("notes.yaml")).unwrap().modified().unwrap();
    std::fs::write(old.join("notes.yaml"), "notes: []\n").unwrap();
    assert!(drop_old(&m.entry).unwrap_err().to_string().contains("notes.yaml"));
    std::fs::File::options().write(true).open(old.join("notes.yaml")).unwrap().set_modified(keep).unwrap();
    drop_old(&m.entry).unwrap();
    assert!(!old.exists() && m.entry.leftover().is_none());
    assert_eq!(load_project(&other).unwrap().notes.len(), 1);

    // ---- monorepo: agent mở ở gốc của một worktree khác ----
    let mono = top.join("mono");
    android(&mono.join("apps/a"), "com.m.a");
    repo(&mono, "git@github.com:team/mono.git");
    let i = init_project(&mono.join("apps/a"), None, None, None, Some("A")).unwrap();
    let wt = top.join("mono-wt");
    git(&mono, &["worktree", "add", "-q", wt.to_str().unwrap()]);
    let x = resolve_project(Some(wt.to_str().unwrap())).unwrap();
    assert_eq!((x.id, x.root), (i.project.id, wt.join("apps/a")));
}
