//! Cách lưu ảnh: mỗi bản ảnh chỉ nằm một nơi, bản cũ có giới hạn, log lỗi được nén.
use mflow_core::project::{Project, load_project, write_snapshots};
use mflow_core::versions::{Img, Shots, read_shots, record_shot};
use mflow_core::{storage, util::{sha1_file, walk}};
use serde_json::json;
use std::path::PathBuf;

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn project(name: &str, notes: &str) -> (Tmp, Project) {
    let root = std::env::temp_dir().join(format!("mflow-rs-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join(".mflow/screens")).unwrap();
    std::fs::write(root.join(".mflow/screens.yaml"), "app:\n  name: T\n  platform: android\n  id: a.b\n  start: home\n").unwrap();
    std::fs::write(root.join(".mflow/screens/home.yaml"), "name: Home\n").unwrap();
    std::fs::write(root.join(".mflow/notes.yaml"), notes).unwrap();
    let p = load_project(&root).unwrap();
    (Tmp(root), p)
}
fn shoot(p: &Project, shots: &mut Shots, tone: u8) -> &'static str {
    let mut i = Img::new(40, 80);
    i.px.fill(tone);
    let f = p.dir.join("new.png");
    i.write(&f).unwrap();
    record_shot(p, shots, "home", &f, None, None, &format!("2026-01-01T00:00:{:02}.000Z", tone / 5)).unwrap().status
}
fn pngs(p: &Project) -> usize { walk(&p.shots_dir()).iter().filter(|f| f.extension().is_some_and(|e| e == "png" || e == "webp")).count() }

#[test]
fn moi_ban_mot_file_va_co_gioi_han() {
    let (_t, p) = project("keep", "");
    let mut s = Shots::new();
    assert_eq!(shoot(&p, &mut s, 0), "new");
    assert_eq!(shoot(&p, &mut s, 0), "same");
    assert_eq!(pngs(&p), 1);
    for k in 1..8 { assert_eq!(shoot(&p, &mut s, k * 30), "changed"); }
    let l = s["home"]["versions"].as_array().unwrap();
    assert_eq!(l.iter().map(|v| v["v"].as_u64().unwrap()).collect::<Vec<_>>(), [8, 7, 6, 5, 4]);
    assert_eq!(pngs(&p), 5);
    // Mỗi bản đúng là ảnh của lần chụp đó: tông màu lúc chụp bản vN là (N-1)*30.
    for v in l { assert_eq!(Img::read(&p.shots_dir().join(v["file"].as_str().unwrap())).unwrap().px[0] as u64, (v["v"].as_u64().unwrap() - 1) * 30); }
}

#[test]
fn giu_ban_ma_task_dang_mo_can() {
    let (_t, mut p) = project("task", "");
    let mut s = Shots::new();
    shoot(&p, &mut s, 0);
    p.notes.push(json!({ "id": "N-1", "screen": "home", "status": "open", "shot": s["home"]["hash"].as_str().unwrap()[..10] }));
    for k in 1..8 { shoot(&p, &mut s, k * 30); }
    let last = |s: &Shots| s["home"]["versions"].as_array().unwrap().last().unwrap()["v"].as_u64();
    assert_eq!(last(&s), Some(1));
    p.notes[0]["status"] = json!("done");
    shoot(&p, &mut s, 250);
    assert_eq!(last(&s), Some(5));
    assert_eq!(pngs(&p), 5);
}

#[test]
fn bo_ban_trung_va_nen_log() {
    let (_t, p) = project("tidy", "");
    let mut s = Shots::new();
    shoot(&p, &mut s, 100);
    // Dữ liệu của bản cũ: PNG, ảnh mới nhất nằm cả trong versions/.
    let old = Img::read(&p.shots_dir().join("home.webp")).unwrap();
    std::fs::remove_file(p.shots_dir().join("home.webp")).unwrap();
    for f in ["home.png", "versions/home/a.png"] { old.write(&p.shots_dir().join(f)).unwrap(); }
    s["home"]["file"] = json!("home.png");
    s["home"]["hash"] = json!(sha1_file(&p.shots_dir().join("home.png")).unwrap());
    s["home"]["versions"][0]["hash"] = s["home"]["hash"].clone();
    s["home"]["versions"][0]["file"] = json!("versions/home/a.png");
    write_snapshots(&p, &s).unwrap();
    let d = p.runs_dir().join("R-20260101-000000/x");
    std::fs::create_dir_all(&d).unwrap();
    let text = "12-18 16:50:04.705 E/mapper: failure\n".repeat(20_000);
    for f in ["device-logcat.txt", "commands-(a).json", "maestro.log"] { std::fs::write(d.join(f), &text).unwrap(); }
    let pl = storage::plan(&p, None, None).unwrap().to_json();
    assert_eq!((&pl["items"]["twins"]["count"], &pl["items"]["pack"]["count"]), (&json!(1), &json!(1)));

    storage::tidy(&p, &mut s).unwrap();
    assert_eq!(pngs(&p), 1);
    assert_eq!(read_shots(&p).unwrap()["home"]["versions"][0]["file"], "home.webp");
    assert_eq!(Img::read(&p.shots_dir().join("home.webp")).unwrap().px, old.px);
    assert!(d.join("commands-(a).json").exists() && d.join("maestro.log").exists() && !d.join("device-logcat.txt").exists());
    let mut back = String::new();
    std::io::Read::read_to_string(&mut flate2::read::GzDecoder::new(std::fs::File::open(d.join("device-logcat.txt.gz")).unwrap()), &mut back).unwrap();
    assert_eq!(back, text);
}
