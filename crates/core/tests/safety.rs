//! Dữ liệu không được mất: file hỏng, nhiều chương trình cùng ghi, dọn trong lúc chụp, ảnh mất hoặc hỏng.
use mflow_core::capture::{Call, Opts, Runner, capture, shot_name};
use mflow_core::proc::{Signal, run_lines, shell};
use mflow_core::project::{NewNote, Project, add_note, edit, load_project, update_note, write_snapshots};
use mflow_core::storage;
use mflow_core::versions::{Img, Shots, read_shots, record_shot, version_path};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn project(name: &str, app: &str) -> (Tmp, Project) {
    let root = std::env::temp_dir().join(format!("mflow-safe-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join(".mflow/screens")).unwrap();
    std::fs::write(root.join(".mflow/screens.yaml"), format!("app:\n  name: T\n  platform: android\n  id: a.b\n  root: home\n{app}")).unwrap();
    std::fs::write(root.join(".mflow/screens/home.yaml"), "name: Home\nactions:\n  - { id: btn, to: cart }\n").unwrap();
    std::fs::write(root.join(".mflow/screens/cart.yaml"), "name: Cart\n").unwrap();
    let p = load_project(&root).unwrap();
    (Tmp(root), p)
}
fn note(p: &mut Project, text: &str) -> mflow_core::Result<Value> { add_note(p, NewNote { screen: Some("home".into()), text: text.into(), ..Default::default() }) }
fn png(tone: u8) -> Vec<u8> { Img { w: 40, h: 80, px: vec![tone; 40 * 80 * 4] }.encode().unwrap() }
fn shoot(p: &Project, s: &mut Shots, tone: u8) -> mflow_core::versions::Recorded {
    let f = p.dir.join("new.png");
    std::fs::write(&f, png(tone)).unwrap();
    let r = record_shot(p, s, "home", &f, None, None, &format!("2026-01-01T00:00:{:02}.000Z", tone / 5)).unwrap();
    write_snapshots(p, s).unwrap();
    r
}
fn opts(r: Runner) -> Opts { Opts { runner: Some(r), ..Default::default() } }
fn give(c: &Call, tone: u8) { for f in c.flows { for s in &f.screens { std::fs::write(c.output_dir.join(format!("{}.png", shot_name(&f.target, s))), png(tone)).unwrap(); } } }

#[test]
fn chu_dan_co_ky_tu_la_van_mo_lai_duoc() {
    let (_t, mut p) = project("odd", "");
    note(&mut p, "a\u{2028}b \"c\"\n\u{2029}d\u{ffff}").unwrap();
    assert_eq!(load_project(&p.root).unwrap().notes[0]["text"], "a\u{2028}b \"c\"\n\u{2029}d\u{ffff}");
}
#[test]
fn notes_sai_dang_thi_bao_loi_chu_khong_ghi_de() {
    let (_t, p) = project("shape", "");
    for bad in ["- id: N-1\n  text: a\n", "note:\n  - id: N-1\n", "notes: chữ\n"] {
        std::fs::write(p.notes_file(), bad).unwrap();
        assert!(edit(&p.root, |p| note(p, "mới")).is_err(), "{bad}");
        assert_eq!(std::fs::read_to_string(p.notes_file()).unwrap(), bad);
    }
    for ok in ["", "# trống\n", "notes:\n", "notes: []\n"] { std::fs::write(p.notes_file(), ok).unwrap(); assert!(load_project(&p.root).unwrap().notes.is_empty()); }
}
#[test]
fn nhieu_luong_cung_them_task_khong_mat_cai_nao() {
    let (_t, p) = project("many", "");
    std::thread::scope(|s| for k in 0..16 { let root = &p.root; s.spawn(move || edit(root, |p| note(p, &format!("{k}"))).unwrap()); });
    let mut ids: Vec<String> = load_project(&p.root).unwrap().notes.iter().map(|n| n["id"].to_string()).collect();
    ids.sort(); ids.dedup();
    assert_eq!(ids.len(), 16);
}
#[test]
fn task_them_trong_luc_chup_con_nguyen_du_file_man_dang_sua_do() {
    let (_t, mut p) = project("merge", "");
    let mut s = Shots::new();
    shoot(&p, &mut s, 10);
    note(&mut p, "sai màu").unwrap();
    let root = p.root.clone();
    capture(&mut p, &["home".into()], &opts(Arc::new(move |c| {
        edit(&root, |p| note(p, "thêm giữa chừng"))?;
        std::fs::write(root.join(".mflow/screens/cart.yaml"), "name: [\n")?; // agent đang sửa dở
        give(c, 200);
        Ok(true)
    }))).unwrap();
    std::fs::write(p.root.join(".mflow/screens/cart.yaml"), "name: Cart\n").unwrap();
    let n = load_project(&p.root).unwrap().notes;
    assert_eq!(n.iter().map(|n| n["text"].as_str().unwrap()).collect::<Vec<_>>(), ["sai màu", "thêm giữa chừng"]);
    assert_eq!(n[0]["status"], "review");
}
#[test]
fn dang_chup_thi_khong_don_duoc() {
    let (_t, mut p) = project("busy", "");
    let root = p.root.clone();
    capture(&mut p, &["home".into()], &opts(Arc::new(move |c| {
        let e = storage::clean(&load_project(&root)?, &["logs".into(), "versions".into()], Some(1.0), Some(0.0)).unwrap_err();
        assert!(e.to_string().contains("Đang có lượt chụp"));
        give(c, 200);
        Ok(true)
    }))).unwrap();
    storage::clean(&load_project(&p.root).unwrap(), &["logs".into()], None, None).unwrap();
}
#[test]
fn anh_hien_tai_mat_hoac_hong_van_chup_tiep_duoc() {
    for (k, broken) in [("gone", false), ("bad", true)] {
        for keep in ["", "  keepVersions: 1\n"] {
            let (_t, p) = project(&format!("{k}{}", keep.len()), keep);
            let mut s = Shots::new();
            shoot(&p, &mut s, 10);
            shoot(&p, &mut s, 100);
            let f = p.shots_dir().join("home.webp");
            if broken { std::fs::write(&f, "hỏng").unwrap() } else { std::fs::remove_file(&f).unwrap() }
            let r = shoot(&p, &mut s, 200);
            assert_eq!((r.status, r.v), ("changed", 3));
            let s = read_shots(&p).unwrap();
            let l = s["home"]["versions"].as_array().unwrap();
            assert_eq!(l.iter().map(|v| v["v"].as_u64().unwrap()).collect::<Vec<_>>(), if keep.is_empty() { vec![3, 1] } else { vec![3] });
            for v in l { assert_eq!(Img::read(&version_path(&p, v)).unwrap().px[0], if v["v"] == 3 { 200 } else { 10 }); }
        }
    }
}
#[test]
fn doc_duoc_jpeg_va_gif() {
    let mut out = std::io::Cursor::new(vec![]);
    image::RgbImage::from_pixel(8, 6, image::Rgb([255, 0, 0])).write_to(&mut out, image::ImageFormat::Jpeg).unwrap();
    let i = Img::decode(out.get_ref()).unwrap();
    assert_eq!((i.w, i.h, i.px[0] > 240, i.px[1] < 15, i.px[3]), (8, 6, true, true, 255));
    let mut out = std::io::Cursor::new(vec![]);
    image::RgbaImage::from_pixel(8, 6, image::Rgba([0, 0, 255, 255])).write_to(&mut out, image::ImageFormat::Gif).unwrap();
    assert_eq!(Img::decode(out.get_ref()).unwrap().px[..4], [0, 0, 255, 255]);
}
#[test]
fn loi_tren_anh_jpeg_co_anh_cat_cho_agent() {
    let (_t, mut p) = project("jpeg", "");
    let part = mflow_core::qc::upload_path(&p).unwrap();
    image::RgbImage::from_pixel(200, 400, image::Rgb([9, 9, 200])).save_with_format(&part, image::ImageFormat::Jpeg).unwrap();
    let e = mflow_core::qc::add_image(&p, &part, mflow_core::qc::NewImage { name: "a.jpg".into(), meta: json!({}), from: None }).unwrap();
    let n = add_note(&mut p, NewNote { image: e["id"].as_str().map(Into::into), text: "lệch".into(), region: Some(json!({ "x": 0.25, "y": 0.25, "w": 0.5, "h": 0.25 })), ..Default::default() }).unwrap();
    let c = mflow_core::task::task_context(&p, n["id"].as_str().unwrap()).unwrap();
    let i = Img::read(std::path::Path::new(c["qc"]["crop"].as_str().expect("phải có ảnh cắt"))).unwrap();
    assert_eq!((i.w, i.h), (150, 150));
}
#[test]
#[cfg(unix)]
fn lenh_de_lai_tien_trinh_nen_khong_treo() {
    let t = Instant::now();
    let l = std::sync::Mutex::new(vec![]);
    assert!(run_lines(shell("sleep 6 & echo mot; echo hai >&2", &std::env::temp_dir()), &Signal::default(), &|x| l.lock().unwrap().push(x.to_string())).unwrap());
    assert!(t.elapsed() < Duration::from_secs(3), "{:?}", t.elapsed());
    let mut l = l.into_inner().unwrap(); l.sort();
    assert_eq!(l, ["hai", "mot"]);
    // Không mất dòng nào khi lệnh in nhiều, và hủy có tác dụng.
    let n = std::sync::atomic::AtomicUsize::new(0);
    run_lines(shell("seq 1 20000", &std::env::temp_dir()), &Signal::default(), &|_| { n.fetch_add(1, std::sync::atomic::Ordering::Relaxed); }).unwrap();
    assert_eq!(n.into_inner(), 20000);
    let (s, t) = (Signal::default(), Instant::now());
    let s2 = s.clone();
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(200)); s2.abort() });
    assert!(!run_lines(shell("sleep 9", &std::env::temp_dir()), &s, &|_| {}).unwrap());
    assert!(t.elapsed() < Duration::from_secs(3));
}
#[test]
fn sua_task_chi_doi_truong_gui_len() {
    let (_t, mut p) = project("patch", "");
    note(&mut p, "a").unwrap();
    update_note(&mut p, "N-1", &json!({ "status": "review" })).unwrap();
    assert_eq!(update_note(&mut p, "N-1", &json!({ "text": "b" })).unwrap()["status"], "review");
}
