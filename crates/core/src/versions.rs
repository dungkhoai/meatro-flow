//! Phiên bản ảnh theo từng màn + lượt chạy (run) + so sánh ảnh theo pixel.
//!
//! - `.mflow/shots/index.json`: màn → ảnh hiện tại + danh sách phiên bản
//! - `.mflow/shots/<màn>.webp`: ảnh hiện tại (WebP không mất nét; dữ liệu cũ là .png vẫn đọc được)
//! - `.mflow/shots/versions/<màn>/<màn>_<YYYYMMDD-HHMMSS>_vNNN.webp` (giờ UTC lúc chụp)
//!
//! `hash` là sha1 của ảnh PNG lúc chụp, không phải của file đang lưu: task bám theo hash nên đổi định dạng không làm lạc.
//! - `.mflow/runs/<run>.json`: kết quả từng lượt; `.mflow/runs/<run>/`: output Maestro của màn lỗi
use crate::path::Route;
use crate::project::{Project, read_snapshots};
use crate::util::*;
use crate::{Result, anyhow, bail};
use regex::Regex;
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

pub type Shots = Map<String, Value>;

/// > 0.1% số pixel khác thì coi là ảnh mới.
pub const DEFAULT_THRESHOLD: f64 = 0.001;
/// Số bản ảnh giữ lại mỗi màn khi app không đặt `keepVersions`.
pub const DEFAULT_KEEP: usize = 5;

fn version_file(p: &Project, id: &str, at: &str, v: u64, ext: &str) -> String {
    let base = format!("versions/{id}/{id}_{}_v{v:03}", stamp(parse_time(at).unwrap_or_else(chrono::Utc::now)));
    let mut file = format!("{base}.{ext}");
    let mut k = 2;
    while p.shots_dir().join(&file).exists() {
        file = format!("{base}-{k}.{ext}");
        k += 1;
    }
    file
}

pub fn git_info(root: &Path) -> Option<Value> {
    let r = root.to_string_lossy();
    let git = |a: &[&str]| output("git", &[&["-C", &r], a].concat()).map(|s| s.trim().to_string());
    Some(json!({ "commit": git(&["rev-parse", "--short", "HEAD"])?, "branch": git(&["rev-parse", "--abbrev-ref", "HEAD"])?, "dirty": !git(&["status", "--porcelain", "--", "."])?.is_empty() }))
}

// ---------- phiên bản ảnh ----------
/// Đọc index.json, chuyển định dạng cũ (history[]) sang versions[].
pub fn read_shots(p: &Project) -> Result<Shots> {
    let mut data = read_snapshots(p)?;
    for e in data.values_mut() {
        if e.get("versions").is_some_and(Value::is_array) { continue; }
        let mut all: Vec<Value> = e.arr("history").iter().rev().cloned().collect(); // history: mới → cũ
        all.push(json!({ "hash": e["hash"], "file": e["file"], "capturedAt": e["capturedAt"] }));
        let versions: Vec<Value> = all.iter().enumerate().map(|(i, v)| json!({ "v": i + 1, "run": null, "commit": null, "diff": null, "hash": v["hash"], "file": v["file"], "capturedAt": v["capturedAt"] })).rev().collect();
        *e = json!({
            "file": e["file"], "hash": e["hash"], "capturedAt": e["capturedAt"], "checkedAt": e.get("checkedAt").unwrap_or(&e["capturedAt"]),
            "changed": e.get("changed").and_then(Value::as_bool).unwrap_or(false), "v": versions[0]["v"], "run": null, "versions": versions,
        });
    }
    Ok(data)
}

/// Đổi tên phiên bản kiểu cũ (vNNN-<hash8>.png). Task và lượt chạy bám theo hash nên an toàn khi chạy lại. Trả về số file đã đổi.
pub fn migrate_version_names(p: &Project, shots: &mut Shots) -> Result<usize> {
    let re = Regex::new(r"^versions/.+/v\d+-[0-9a-f]+\.png$").unwrap();
    let mut n = 0;
    for (id, e) in shots.iter_mut() {
        for ver in e.get_mut("versions").and_then(Value::as_array_mut).into_iter().flatten() {
            let from = ver.str("file").unwrap_or("").to_string();
            if !re.is_match(&from) || !p.shots_dir().join(&from).exists() { continue; }
            let to = version_file(p, id, ver.str("capturedAt").unwrap_or(""), ver["v"].as_u64().unwrap_or(0), "png");
            std::fs::rename(p.shots_dir().join(&from), p.shots_dir().join(&to))?;
            ver["file"] = json!(to);
            n += 1;
        }
    }
    Ok(n)
}

/// ref: "v3", "3", đầu hash, "current" hoặc rỗng = bản hiện tại.
pub fn find_version<'a>(entry: &'a Value, r: Option<&str>) -> Option<&'a Value> {
    let l = entry.arr("versions");
    let r = r.unwrap_or("");
    if r.is_empty() || r == "current" { return l.first(); }
    let s = r.strip_prefix(['v', 'V']).unwrap_or(r);
    l.iter().find(|x| x["v"].to_string() == s).or_else(|| l.iter().find(|x| x.str("hash").is_some_and(|h| h.starts_with(s))))
}
pub fn version_path(p: &Project, ver: &Value) -> PathBuf {
    p.shots_dir().join(ver.str("file").unwrap_or("?"))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Region { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }
impl Region {
    pub fn from_json(v: &Value) -> Option<Self> {
        Some(Self { x: v.f64("x")?, y: v.f64("y")?, w: v.f64("w")?, h: v.f64("h")? })
    }
    fn has(&self, x: usize, y: usize, w: f64, h: f64) -> bool {
        let (x, y) = (x as f64, y as f64);
        x >= self.x * w && x < (self.x + self.w) * w && y >= self.y * h && y < (self.y + self.h) * h
    }
}

/// Vùng bỏ qua khi so ảnh: của app + của màn. Thanh trạng thái (giờ, pin, sóng) đổi liên tục nên mặc định bỏ qua, trừ web.
pub fn ignore_regions(p: &Project, screen: &str) -> Vec<Region> {
    let mut out: Vec<Region> = match &p.app.shot_ignore {
        Some(v) => v.as_array().into_iter().flatten().filter_map(Region::from_json).collect(),
        None if p.app.is_web() => vec![],
        None => vec![Region { x: 0.0, y: 0.0, w: 1.0, h: 0.045 }],
    };
    if let Some(s) = p.screens.get(screen) { out.extend(s.shot_ignore.iter().filter_map(Region::from_json)); }
    out
}

/// Task chưa xong còn cần bản ảnh này: bản lúc khoanh vùng, hoặc hai bản đang so ở bước kiểm tra.
pub fn needed_by_task(p: &Project, id: &str, v: &Value) -> bool {
    p.notes.iter().filter(|n| n.str("status") != Some("done") && n.str("screen") == Some(id)).any(|n| {
        n.str("shot").is_some_and(|s| !s.is_empty() && v.str("hash").is_some_and(|h| h.starts_with(s))) || ["from", "to"].iter().any(|k| n.pointer(&format!("/review/{k}")).is_some_and(|x| x == &v["v"]))
    })
}

/// Bản mới nhất từng được lưu hai lần (`<màn>.png` và `versions/`, chỉ có ở dữ liệu cũ). Trả về file thừa nếu hai bản giống hệt nhau.
pub fn twin_of(p: &Project, e: &Value) -> Option<String> {
    let top = e.arr("versions").first()?;
    let f = top.str("file").filter(|f| f.starts_with("versions/") && p.shots_dir().join(f).exists())?;
    (sha1_file(&p.shots_dir().join(e.str("file")?)).ok().as_deref() == top.str("hash")).then(|| f.to_string())
}
/// Bỏ các bản lưu trùng: chỉ còn `<màn>.png`. Ghi danh sách trước khi xóa file. Trả về số file đã bỏ.
pub fn drop_twins(p: &Project, shots: &mut Shots) -> Result<usize> {
    let mut gone = vec![];
    for e in shots.values_mut() {
        if let Some(f) = twin_of(p, e) { e["versions"][0]["file"] = e["file"].clone(); gone.push(f); }
    }
    if !gone.is_empty() { crate::project::write_snapshots(p, shots)?; }
    for f in &gone { let _ = std::fs::remove_file(p.shots_dir().join(f)); }
    Ok(gone.len())
}

/// Ghi file mới xong rồi mới thay file cũ.
fn replace(to: &Path, data: &[u8]) -> Result<()> {
    if let Some(d) = to.parent() { std::fs::create_dir_all(d)?; }
    let tmp = to.with_extension("tmp");
    std::fs::write(&tmp, data)?;
    Ok(std::fs::rename(tmp, to)?)
}
/// Các ảnh PNG cũ còn trong danh sách.
pub fn old_pngs(p: &Project, shots: &Shots) -> Vec<String> {
    let mut l: Vec<String> = shots.values().flat_map(|e| e.str("file").into_iter().chain(e.arr("versions").iter().filter_map(|v| v.str("file")))).filter(|f| f.ends_with(".png") && p.shots_dir().join(f).exists()).map(str::to_string).collect();
    l.sort();
    l.dedup();
    l
}
/// Đổi ảnh PNG cũ sang WebP không mất nét. Mỗi ảnh được đọc lại và so từng điểm ảnh; ảnh nào không khớp thì giữ PNG.
/// Danh sách ghi xong mới xóa PNG. Trả về số ảnh đã đổi.
pub fn pngs_to_webp(p: &Project, shots: &mut Shots) -> Result<usize> {
    let list = old_pngs(p, shots);
    if list.is_empty() { return Ok(0); }
    let (next, done) = (std::sync::atomic::AtomicUsize::new(0), std::sync::Mutex::new(std::collections::HashMap::new()));
    let workers = std::thread::available_parallelism().map_or(2, |n| (n.get() / 2).clamp(1, 6));
    std::thread::scope(|s| for _ in 0..workers { s.spawn(|| {
        while let Some(f) = list.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
            let one = || -> Result<Option<String>> {
                let img = Img::read(&p.shots_dir().join(f))?;
                let data = img.encode_webp()?;
                if Img::decode(&data)?.px != img.px { return Ok(None); }
                let to = format!("{}.webp", f.strip_suffix(".png").unwrap_or(f));
                replace(&p.shots_dir().join(&to), &data)?;
                Ok(Some(to))
            };
            if let Ok(Some(to)) = one() { done.lock().unwrap().insert(f.clone(), to); }
        }
    }); });
    let done = done.into_inner().unwrap();
    let swap = |v: &mut Value| if let Some(to) = v.str("file").and_then(|f| done.get(f)) { v["file"] = json!(to); };
    for e in shots.values_mut() {
        swap(e);
        e.get_mut("versions").and_then(Value::as_array_mut).into_iter().flatten().for_each(swap);
    }
    crate::project::write_snapshots(p, shots)?;
    for f in done.keys() { let _ = std::fs::remove_file(p.shots_dir().join(f)); }
    Ok(done.len())
}

pub struct Recorded {
    pub status: &'static str,
    pub v: u64,
    pub from: Option<u64>,
    pub diff: Option<Value>,
}
/// Ghi ảnh vừa chụp vào lịch sử của màn. Chỉ thành phiên bản mới khi khác bản trước nhiều hơn ngưỡng.
pub fn record_shot(p: &Project, shots: &mut Shots, id: &str, src: &Path, run: Option<&str>, commit: Option<&str>, at: &str) -> Result<Recorded> {
    let file = format!("{id}.webp");
    let hash = sha1_file(src)?;
    let prev = shots.get(id).cloned();
    let prev_v = prev.as_ref().and_then(|e| e["v"].as_u64());
    let old = prev.as_ref().and_then(|e| e.str("file")).unwrap_or(&file).to_string();
    let current = p.shots_dir().join(&old);
    let mut diff: Option<Diff> = None;
    // Ảnh hiện tại mất file hoặc hỏng thì không so được: coi như màn đã đổi, và bỏ bản đó khỏi lịch sử.
    let mut usable = current.exists();
    let compared = match &prev {
        Some(e) if usable && e.str("hash") == Some(&hash) => Some(Diff::default()),
        Some(_) if usable => match diff_png(&current, src, &ignore_regions(p, id), &[], None) { Ok(d) => Some(d), Err(e) => { if Img::read(src).is_err() { return Err(e); } usable = false; None } },
        _ => None,
    };
    if let Some(e) = &prev && let Some(d) = compared {
        if d.ratio <= p.app.shot_threshold.unwrap_or(DEFAULT_THRESHOLD) && !d.size_changed {
            let _ = std::fs::remove_file(src);
            let mut e = e.clone();
            e["checkedAt"] = json!(at);
            e["changed"] = json!(false);
            shots.insert(id.into(), e);
            return Ok(Recorded { status: "same", v: prev_v.unwrap_or(1), from: prev_v, diff: Some(json!({ "ratio": num(d.ratio), "box": d.bounds })) });
        }
        diff = Some(d);
    }

    let mut versions = prev.as_ref().map(|e| e.arr("versions").to_vec()).unwrap_or_default();
    let v = versions.first().and_then(|x| x["v"].as_u64()).unwrap_or(0) + 1;
    if !usable { versions.retain(|x| x.str("file") != Some(&old)); }
    // Bản hiện tại đang nằm ở <màn>.webp (hoặc .png cũ): chép sang versions/ trước khi ghi đè.
    for ver in &mut versions {
        if ver.str("file") == Some(&old) {
            let keep = version_file(p, id, ver.str("capturedAt").unwrap_or(at), ver["v"].as_u64().unwrap_or(0), old.rsplit('.').next().unwrap_or("webp"));
            let to = p.shots_dir().join(&keep);
            std::fs::create_dir_all(to.parent().unwrap())?;
            std::fs::copy(&current, to)?;
            ver["file"] = json!(keep);
        }
    }
    replace(&p.shots_dir().join(&file), &Img::read(src)?.encode_webp()?)?;
    let _ = std::fs::remove_file(src);
    if old != file { let _ = std::fs::remove_file(&current); }
    let info = diff.map(|d| {
        let mut o = json!({ "ratio": num(round5(d.ratio)), "box": d.bounds });
        if d.size_changed { o["sizeChanged"] = json!(true); }
        o
    });
    versions.insert(0, json!({ "v": v, "hash": hash, "file": file, "capturedAt": at, "run": run, "commit": commit, "diff": info }));
    // Quá giới hạn thì bỏ bản cũ, trừ bản mà task chưa xong đang cần để so trước/sau.
    let keep = p.app.keep_versions.map_or(DEFAULT_KEEP, |k| k.max(1.0) as usize);
    let (keep, old): (Vec<_>, Vec<_>) = versions.into_iter().enumerate().partition(|(i, x)| *i < keep || needed_by_task(p, id, x));
    let versions: Vec<Value> = keep.into_iter().map(|x| x.1).collect();
    for (_, x) in old { if !versions.iter().any(|k| k["file"] == x["file"]) { let _ = std::fs::remove_file(version_path(p, &x)); } }
    shots.insert(id.into(), json!({ "file": file, "hash": hash, "capturedAt": at, "checkedAt": at, "changed": prev.is_some(), "v": v, "run": run, "versions": versions }));
    Ok(Recorded { status: if prev.is_some() { "changed" } else { "new" }, v, from: prev_v, diff: info })
}

// ---------- PNG ----------
pub struct Img { pub w: usize, pub h: usize, pub px: Vec<u8> }
impl Img {
    pub fn new(w: usize, h: usize) -> Self {
        Self { w, h, px: vec![0; w * h * 4] }
    }
    /// Đọc PNG, WebP, JPEG hoặc GIF (khung đầu) thành RGBA 8 bit.
    pub fn read(file: &Path) -> Result<Self> {
        Self::decode(&std::fs::read(file)?).map_err(|e| anyhow!("{}", trf!("Could not read image {}: {e}", "Không đọc được ảnh {}: {e}", file.display())))
    }
    pub fn decode(data: &[u8]) -> Result<Self> {
        if data.starts_with(b"RIFF") {
            let i = webp::Decoder::new(data).decode().ok_or_else(|| anyhow!("{}", tr!("damaged WebP", "WebP hỏng")))?;
            let px = if i.is_alpha() { i.to_vec() } else { i.as_chunks::<3>().0.iter().flat_map(|c| [c[0], c[1], c[2], 255]).collect() };
            return Ok(Self { w: i.width() as usize, h: i.height() as usize, px });
        }
        if data.starts_with(b"\xff\xd8\xff") || data.starts_with(b"GIF8") {
            use image::ImageDecoder;
            let mut d = image::ImageReader::new(std::io::Cursor::new(data)).with_guessed_format()?.into_decoder()?;
            let turn = d.orientation()?; // ảnh chụp bằng điện thoại ghi chiều xoay trong EXIF
            let mut i = image::DynamicImage::from_decoder(d)?;
            i.apply_orientation(turn);
            let i = i.into_rgba8();
            return Ok(Self { w: i.width() as usize, h: i.height() as usize, px: i.into_raw() });
        }
        let mut d = png::Decoder::new(std::io::Cursor::new(data));
        d.set_transformations(png::Transformations::normalize_to_color8());
        let mut r = d.read_info()?;
        let mut buf = vec![0; r.output_buffer_size().ok_or_else(|| anyhow!("{}", tr!("the image is too large", "ảnh quá lớn")))?];
        let i = r.next_frame(&mut buf)?;
        buf.truncate(i.buffer_size());
        let (w, h) = (i.width as usize, i.height as usize);
        let px = match i.color_type {
            png::ColorType::Rgba => buf,
            png::ColorType::Rgb => buf.as_chunks::<3>().0.iter().flat_map(|c| [c[0], c[1], c[2], 255]).collect(),
            png::ColorType::Grayscale => buf.iter().flat_map(|g| [*g, *g, *g, 255]).collect(),
            png::ColorType::GrayscaleAlpha => buf.as_chunks::<2>().0.iter().flat_map(|c| [c[0], c[0], c[0], c[1]]).collect(),
            png::ColorType::Indexed => bail!("{}", tr!("unknown color format", "bảng màu lạ")),
        };
        Ok(Self { w, h, px })
    }
    /// WebP không mất nét: từng điểm ảnh giữ nguyên, nhẹ hơn PNG khoảng một phần ba tới một nửa.
    pub fn encode_webp(&self) -> Result<Vec<u8>> {
        let mut c = webp::WebPConfig::new().map_err(|_| anyhow!("{}", tr!("could not start the WebP encoder", "không bật được bộ nén WebP")))?;
        (c.lossless, c.quality, c.method, c.exact) = (1, 50.0, 2, 1);
        let m = webp::Encoder::from_rgba(&self.px, self.w as u32, self.h as u32).encode_advanced(&c).map_err(|e| anyhow!("{}", trf!("could not encode WebP: {e:?}", "không nén được WebP: {e:?}")))?;
        Ok(m.to_vec())
    }
    pub fn encode(&self) -> Result<Vec<u8>> {
        let mut out = vec![];
        let mut e = png::Encoder::new(&mut out, self.w as u32, self.h as u32);
        e.set_color(png::ColorType::Rgba);
        e.set_depth(png::BitDepth::Eight);
        e.set_compression(png::Compression::Fast);
        e.write_header()?.write_image_data(&self.px)?;
        Ok(out)
    }
    pub fn write(&self, file: &Path) -> Result<()> {
        if let Some(d) = file.parent() { std::fs::create_dir_all(d)?; }
        Ok(std::fs::write(file, self.encode()?)?)
    }
    fn at(&self, x: usize, y: usize) -> usize {
        (y * self.w + x) * 4
    }
    pub fn put(&mut self, x: i64, y: i64, c: [u8; 4]) {
        if x >= 0 && y >= 0 && (x as usize) < self.w && (y as usize) < self.h {
            let i = self.at(x as usize, y as usize);
            self.px[i..i + 4].copy_from_slice(&c);
        }
    }
    pub fn crop(&self, x: usize, y: usize, w: usize, h: usize) -> Self {
        let mut o = Self::new(w, h);
        for j in 0..h {
            let (a, b) = (self.at(x, y + j), j * w * 4);
            o.px[b..b + w * 4].copy_from_slice(&self.px[a..a + w * 4]);
        }
        o
    }
    /// Thu nhỏ bằng trung bình ô, để cạnh dài nhất không quá `max`.
    pub fn shrink(self, max: usize) -> Self {
        let k = self.w.max(self.h) as f64 / max as f64;
        if k <= 1.0 { return self; }
        let (w, h) = (js_round(self.w as f64 / k).max(1.0) as usize, js_round(self.h as f64 / k).max(1.0) as usize);
        let span = |i: usize, n: usize| { let a = ((i as f64 * k) as usize).min(n - 1); (a, (((i + 1) as f64 * k) as usize).min(n).max(a + 1)) };
        let cols: Vec<_> = (0..w).map(|x| span(x, self.w)).collect();
        let mut o = Self::new(w, h);
        for y in 0..h {
            let (y0, y1) = span(y, self.h);
            for (x, (x0, x1)) in cols.iter().enumerate() {
                let mut s = [0u32; 4];
                for j in y0..y1 { for px in self.px[self.at(*x0, j)..self.at(*x1 - 1, j) + 4].as_chunks::<4>().0 { for c in 0..4 { s[c] += px[c] as u32; } } }
                let n = ((y1 - y0) * (x1 - x0)) as u32;
                let i = o.at(x, y);
                for c in 0..4 { o.px[i + c] = ((s[c] + n / 2) / n) as u8; }
            }
        }
        o
    }
}

// ---------- so ảnh ----------
#[derive(Default, Debug)]
pub struct Diff {
    /// Tỉ lệ pixel khác, không tính vùng bỏ qua.
    pub ratio: f64,
    pub changed: u64,
    /// Khung bao vùng khác (0..1), null nếu giống hệt.
    pub bounds: Value,
    pub size_changed: bool,
    pub size: [[usize; 2]; 2],
    /// Tỉ lệ khác bên trong từng vùng được hỏi.
    pub regions: Vec<f64>,
}

/// So hai PNG theo pixel. out: ghi ảnh diff (bản B nhạt + pixel khác màu đỏ).
pub fn diff_png(a: &Path, b: &Path, ignore: &[Region], regions: &[Region], out: Option<&Path>) -> Result<Diff> {
    const TOLERANCE: u32 = 40;
    // Giải nén chiếm phần lớn thời gian: làm hai ảnh cùng lúc.
    let (a, b) = std::thread::scope(|s| { let t = s.spawn(|| Img::read(a)); let b = Img::read(b); (t.join().unwrap(), b) });
    let (a, b) = (a?, b?);
    let (w, h) = (a.w.max(b.w), a.h.max(b.h));
    let (wf, hf) = (w as f64, h as f64);
    let mut img = out.map(|_| Img::new(b.w, b.h));
    let mut hits = vec![0u64; regions.len()];
    let (mut changed, mut counted) = (0u64, 0u64);
    let (mut x0, mut y0, mut x1, mut y1) = (usize::MAX, usize::MAX, 0, 0);
    for y in 0..h {
        for x in 0..w {
            let (in_a, in_b) = (x < a.w && y < a.h, x < b.w && y < b.h);
            let differs = !(in_a && in_b) || {
                let (p, q) = (&a.px[a.at(x, y)..], &b.px[b.at(x, y)..]);
                (0..3).map(|c| p[c].abs_diff(q[c]) as u32).sum::<u32>() > TOLERANCE
            };
            let ignored = ignore.iter().any(|r| r.has(x, y, wf, hf));
            if !ignored {
                counted += 1;
                if differs {
                    changed += 1;
                    (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
                    for (k, r) in regions.iter().enumerate() { if r.has(x, y, b.w as f64, b.h as f64) { hits[k] += 1; } }
                }
            }
            if in_b && let Some(img) = &mut img {
                let i = b.at(x, y);
                let c = if differs && !ignored { [230, 40, 40, 255] } else {
                    let g = 0.3 * b.px[i] as f64 + 0.59 * b.px[i + 1] as f64 + 0.11 * b.px[i + 2] as f64;
                    let v = js_round(255.0 - (255.0 - g) * 0.35) as u8;
                    [v, v, v, 255]
                };
                img.px[i..i + 4].copy_from_slice(&c);
            }
        }
    }
    if let (Some(img), Some(out)) = (img, out) { img.write(out)?; }
    let bounds = if changed == 0 { Value::Null } else {
        json!({ "x": num(round5(x0 as f64 / wf)), "y": num(round5(y0 as f64 / hf)), "w": num(round5((x1 - x0 + 1) as f64 / wf)), "h": num(round5((y1 - y0 + 1) as f64 / hf)) })
    };
    Ok(Diff {
        ratio: if counted > 0 { changed as f64 / counted as f64 } else { 0.0 },
        changed, bounds, size_changed: a.w != b.w || a.h != b.h, size: [[a.w, a.h], [b.w, b.h]],
        regions: regions.iter().zip(hits).map(|(r, n)| round5(n as f64 / (js_round(r.w * b.w as f64) * js_round(r.h * b.h as f64)).max(1.0))).collect(),
    })
}

/// So hai phiên bản của một màn; mặc định bản trước với bản hiện tại. Có `image` thì ghi ảnh diff vào generated/diffs.
pub fn diff_versions(p: &Project, screen: &str, a: Option<&str>, b: Option<&str>, image: bool, regions: &[Region]) -> Result<Value> {
    let shots = read_shots(p)?;
    let Some(entry) = shots.get(screen) else { bail!("{}", trf!("Screen \"{screen}\" has no screenshots.", "Màn \"{screen}\" chưa có ảnh nào.")) };
    let l = entry.arr("versions");
    let vb = find_version(entry, b);
    let va = match a.filter(|a| !a.is_empty()) {
        Some(a) => find_version(entry, Some(a)),
        None => vb.and_then(|b| l.get(l.iter().position(|x| std::ptr::eq(x, b))? + 1)),
    };
    let (Some(va), Some(vb)) = (va, vb) else {
        bail!("{}", trf!("No such version to compare. Screen \"{screen}\" has: {}", "Không tìm thấy phiên bản để so. Màn \"{screen}\" có: {}", l.iter().map(|x| format!("v{}", x["v"])).collect::<Vec<_>>().join(", ")));
    };
    for v in [va, vb] { if !version_path(p, v).exists() { bail!("{}", trf!("The image file {} is missing on this computer.", "Thiếu file ảnh {} trên máy này.", v.str("file").unwrap_or("?"))); } }
    let out = image.then(|| p.generated_dir().join("diffs").join(format!("{screen}-v{}-v{}.png", va["v"], vb["v"])));
    let d = diff_png(&version_path(p, va), &version_path(p, vb), &ignore_regions(p, screen), regions, out.as_deref())?;
    Ok(json!({
        "screen": screen, "from": va, "to": vb, "image": out.map(|o| o.to_string_lossy().into_owned()), "ratio": num(round5(d.ratio)), "changedPixels": d.changed,
        "box": d.bounds, "sizeChanged": d.size_changed, "size": { "a": d.size[0], "b": d.size[1] }, "regions": d.regions.iter().map(|r| num(*r)).collect::<Vec<_>>(),
    }))
}

// ---------- lượt chạy ----------
pub fn new_run_id(p: &Project) -> String {
    let base = format!("R-{}", stamp(chrono::Utc::now()));
    let mut id = base.clone();
    let mut k = 2;
    while p.runs_dir().join(format!("{id}.json")).exists() || p.runs_dir().join(&id).exists() {
        id = format!("{base}-{k}");
        k += 1;
    }
    id
}
/// Một lượt chụp: ghi ra `.mflow/runs/<id>.json` khi xong, và là tiến độ báo cho giao diện khi đang chạy.
#[derive(Clone, Debug, Default)]
pub struct Run {
    pub id: String,
    pub label: Option<String>,
    pub trigger: Option<String>,
    pub device: Option<String>,
    pub git: Option<Value>,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub results: Vec<Value>,
    /// { screens, flows, reusedSessions }
    pub plan: Map<String, Value>,
    pub pending: Vec<String>,
    pub current: Vec<String>,
    pub mock: Option<Value>,
    pub cancelled: bool,
}
impl Run {
    pub fn start(p: &Project, trigger: Option<String>, label: Option<String>, device: Option<String>) -> Self {
        Self { id: new_run_id(p), label, trigger, device, git: git_info(&p.root), started_at: now_iso(), ..Default::default() }
    }
    pub fn to_json(&self) -> Value {
        let mut v = json!({
            "id": self.id, "label": self.label, "trigger": self.trigger, "device": self.device, "git": self.git, "startedAt": self.started_at, "finishedAt": self.finished_at,
            "results": self.results, "plan": self.plan,
        });
        if let Some(m) = &self.mock { v["mock"] = m.clone(); }
        if self.cancelled { v["cancelled"] = json!(true); }
        v["counts"] = counts(&self.results);
        v
    }
    pub fn save(&self, p: &Project) -> Result<()> {
        Ok(write_json(&p.runs_dir().join(format!("{}.json", self.id)), &self.to_json())?)
    }
    pub fn failed(&self) -> Vec<&Value> {
        self.results.iter().filter(|r| r.str("status") == Some("failed")).collect()
    }
}
fn run_entries(p: &Project, dirs: bool) -> Vec<String> {
    let mut l: Vec<String> = std::fs::read_dir(p.runs_dir()).into_iter().flatten().flatten().filter(|e| e.path().is_dir() == dirs)
        .map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.starts_with("R-") && (dirs || n.ends_with(".json"))).collect();
    l.sort_by(|a, b| b.cmp(a));
    l
}
/// Các thư mục output Maestro, mới nhất trước.
pub fn run_dirs(p: &Project) -> Vec<String> {
    run_entries(p, true)
}
/// Output Maestro của màn lỗi (~3 MB/màn) chỉ giữ cho `keep` lượt gần nhất; kết quả lượt (vài KB) thì giữ theo `prune_runs`.
pub fn prune_run_artifacts(p: &Project, keep: usize) {
    for d in run_dirs(p).into_iter().skip(keep) { let _ = std::fs::remove_dir_all(p.runs_dir().join(d)); }
}
/// Log thiết bị và cây giao diện lúc lỗi: to (0,5-1 MB/màn), không có chỗ nào đọc tự động, nén gzip còn khoảng 1/10.
/// Ảnh, maestro.log và commands*.json để nguyên vì `read_failure` và người xem cần đọc thẳng.
pub fn bulky_logs(dir: &Path) -> Vec<PathBuf> {
    walk(dir).into_iter().filter(|f| {
        let n = f.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        (n.ends_with(".txt") || n.ends_with(".json") && !n.contains("commands")) && std::fs::metadata(f).is_ok_and(|m| m.len() > 16 * 1024)
    }).collect()
}
/// Nén một file tại chỗ thành `<file>.gz`. Bản nén ghi xong rồi mới bỏ bản gốc.
pub fn gzip_file(f: &Path) -> Result<()> {
    let name = |ext: &str| { let mut n = f.as_os_str().to_owned(); n.push(ext); PathBuf::from(n) };
    let (tmp, to) = (name(".gz.tmp"), name(".gz"));
    let mut z = flate2::write::GzEncoder::new(std::fs::File::create(&tmp)?, flate2::Compression::default());
    std::io::copy(&mut std::fs::File::open(f)?, &mut z)?;
    z.finish()?.sync_all()?;
    std::fs::rename(&tmp, &to)?;
    Ok(std::fs::remove_file(f)?)
}
pub fn prune_runs(p: &Project, keep: usize) {
    for f in run_entries(p, false).into_iter().skip(keep) { let _ = std::fs::remove_file(p.runs_dir().join(f)); }
}
pub fn counts(results: &[Value]) -> Value {
    let n = |s: &str| results.iter().filter(|r| r.str("status") == Some(s)).count();
    json!({ "total": results.len(), "failed": n("failed"), "changed": n("changed"), "new": n("new"), "same": n("same") })
}
/// Các lượt gần nhất, mới nhất trước. Tên file là giờ chạy nên chỉ cần đọc đúng `limit` file.
pub fn list_runs(p: &Project, limit: usize) -> Vec<Value> {
    let mut l: Vec<Value> = run_entries(p, false).into_iter().take(limit.saturating_add(5)).filter_map(|f| serde_json::from_str(&std::fs::read_to_string(p.runs_dir().join(f)).ok()?).ok()).collect();
    l.sort_by(|a, b| b.str("startedAt").cmp(&a.str("startedAt")).then_with(|| b.str("id").cmp(&a.str("id"))));
    l.truncate(limit);
    l
}
pub fn read_run(p: &Project, id: &str) -> Result<Value> {
    static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^R-[A-Za-z0-9_-]+$").unwrap());
    let f = p.runs_dir().join(format!("{id}.json"));
    if !RE.is_match(id) || !f.exists() { bail!("{}", trf!("No run {id}.", "Không có lượt chạy {id}.")); }
    Ok(serde_json::from_str(&std::fs::read_to_string(f)?)?)
}

// ---------- đọc output Maestro khi lỗi ----------
fn describe_command(cmd: &Value) -> Option<String> {
    let (k, v) = cmd.as_object()?.iter().find(|(_, v)| truthy(Some(v)))?;
    let text = v.get("description").or_else(|| v.get("label")).filter(|v| !v.is_null()).unwrap_or(v);
    Some(format!("{}: {}", k.strip_suffix("Command").unwrap_or(k), take(&text_of(text), 200)))
}
/// Mọi chuỗi trong một cấu trúc (id, text của các bước Maestro).
fn strings_in(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::String(s) if s.chars().count() > 1 => out.push(s.clone()),
        Value::Array(l) => l.iter().for_each(|x| strings_in(x, out)),
        Value::Object(m) => m.values().for_each(|x| strings_in(x, out)),
        _ => {}
    }
}

/// Tìm step Maestro bị lỗi (commands*.json) và ảnh lúc lỗi, đối chiếu với đường đi để biết kẹt ở chuyển màn nào.
/// Định dạng Maestro có thể đổi giữa các bản, nên mọi thứ ở đây là "nếu đọc được".
pub fn read_failure(p: &Project, dir: &Path, route: &Route, name: &str) -> Value {
    let all = walk(dir);
    let mine: Vec<PathBuf> = all.iter().filter(|f| f.to_string_lossy().contains(name)).cloned().collect();
    let files = if mine.is_empty() { all } else { mine };
    let base = |f: &Path| f.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let (mut step, mut error, mut raw) = (None, Value::Null, String::new());
    for f in files.iter().filter(|f| base(f).contains("commands") && base(f).ends_with(".json")) {
        let Some(data) = std::fs::read_to_string(f).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { continue };
        let list = data.as_array().map_or_else(|| data.arr("commands"), |l| l);
        let failed = |c: &&Value| c.pointer("/metadata/status").or_else(|| c.get("status")).and_then(Value::as_str).is_some_and(|s| s.eq_ignore_ascii_case("failed"));
        if let Some(bad) = list.iter().find(failed) {
            let cmd = bad.get("command").filter(|c| !c.is_null()).unwrap_or(bad);
            step = describe_command(cmd);
            error = bad.pointer("/metadata/error/message").or_else(|| bad.pointer("/error/message")).cloned().unwrap_or(Value::Null);
            raw = cmd.to_string();
            break;
        }
    }
    let tag = |id: &str| p.screens.get(id).map_or_else(|| format!("screen_{id}"), |s| s.tag.clone());
    let mut stuck = Value::Null;
    if !raw.is_empty() {
        // Chờ phần tử `ready` quá lâu: màn đã mở nhưng dữ liệu API chưa về (hoặc API lỗi).
        if !raw.to_lowercase().contains("tapon") {
            for (i, id) in route.screens().iter().enumerate() {
                if let Some(ready) = p.screens.get(*id).and_then(|s| s.ready.as_deref()) && raw.contains(&format!("\"{ready}\"")) && !raw.contains(&format!("{}\"", tag(id))) {
                    let h = i.checked_sub(1).map(|k| &route.hops[k]);
                    stuck = json!({ "from": h.map(|h| &h.from), "action": h.and_then(|h| h.action.id.as_ref()), "to": id, "kind": "ready", "ready": ready });
                    break;
                }
            }
        }
        if stuck.is_null() {
            for h in &route.hops {
                let at = |action: &str, kind: &str| json!({ "from": h.from, "action": action, "to": h.to, "kind": kind });
                // Trạng thái cùng view gốc với màn cha: lỗi nằm ở một bước trong `steps` của trạng thái.
                if h.action.state {
                    let mut l = vec![];
                    if let Some(s) = &h.action.steps { strings_in(s, &mut l); }
                    if l.iter().any(|x| raw.contains(&format!("\"{x}\""))) { stuck = at(h.action.label(), "state"); break; }
                    continue;
                }
                if raw.contains(&tag(&h.to)) { stuck = at(h.action.id(), "arrive"); break; }
                if raw.contains(h.action.id()) { stuck = at(h.action.id(), "tap"); break; }
            }
        }
        if stuck.is_null() && raw.contains(&tag(&route.start)) { stuck = json!({ "from": null, "action": null, "to": route.start, "kind": "start" }); }
    }
    let rel = |f: Option<&PathBuf>| f.map(|f| rel_path(&p.runs_dir(), f));
    json!({ "step": step, "error": error, "stuckAt": stuck, "shot": rel(files.iter().find(|f| base(f).ends_with(".png"))), "log": rel(files.iter().find(|f| base(f).ends_with("maestro.log"))) })
}
