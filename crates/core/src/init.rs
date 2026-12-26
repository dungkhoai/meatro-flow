//! Tạo project từ thư mục source code, và chuyển dữ liệu cũ trong source ra ngoài.
//! Dùng chung cho app, `mflow init`, `mflow move` và tool MCP init_project. Không ghi gì vào source code.
use crate::kit::{TEMPLATES, sdk_dir};
use crate::project::{base_name, edit_lock, try_capture_lock};
use crate::registry::{Entry, add_project, data_dir, new_id, place_at, projects_dir, register, save, twins};
use crate::util::*;
use crate::{Result, bail};
use regex::{NoExpand, Regex};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

pub const PLATFORMS: [(&str, &str); 3] = [("android", "Android"), ("ios", "iOS"), ("web", "Web")];

/// Điều đọc được từ source code. Thiếu platform hoặc app nghĩa là phải hỏi người dùng.
#[derive(Clone, Default, Debug, PartialEq)]
pub struct About { pub platform: Option<String>, /** applicationId, bundle id, hoặc url trang đầu (web) */ pub app: Option<String>, pub name: String }

/// Đoán loại app, id và tên từ file build.
pub fn detect(root: &Path) -> About {
    let read = |f: PathBuf| std::fs::read_to_string(f).unwrap_or_default();
    let first = |re: &str, t: &str| Regex::new(re).unwrap().captures_iter(t).map(|c| c[1].to_string()).find(|s| !s.contains('$'));
    let mut subs: Vec<PathBuf> = std::fs::read_dir(root).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir() && !base_name(p).starts_with('.') && !["node_modules", "build", "Pods"].contains(&base_name(p).as_str())).collect();
    subs.sort_by_key(|p| (base_name(p) != "app", base_name(p)));
    let name = |n: Option<String>| n.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()).unwrap_or_else(|| base_name(root));
    let about = |p: &str, app: Option<String>, n: Option<String>| About { platform: Some(p.into()), app, name: name(n) };
    // Android: module có applicationId (native, hoặc android/app của Flutter và React Native).
    let modules = [root.to_path_buf(), root.join("android/app")].into_iter().chain(subs.iter().cloned());
    if let Some(id) = modules.flat_map(|d| [d.join("build.gradle.kts"), d.join("build.gradle")]).find_map(|f| first(r#"(?m)^\s*applicationId\s*=?\s*["']([^"']+)["']"#, &read(f))) {
        let n = ["settings.gradle.kts", "settings.gradle"].iter().find_map(|f| first(r#"rootProject\.name\s*=\s*["']([^"']+)["']"#, &read(root.join(f))));
        return about("android", Some(id), n);
    }
    // iOS: bundle id của target app, bỏ qua target test và extension (id dài hơn id app).
    for d in [root.to_path_buf(), root.join("ios")].iter().chain(&subs) {
        let Some(proj) = std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x == "xcodeproj") && base_name(p) != "Pods.xcodeproj") else { continue };
        let t = read(proj.join("project.pbxproj"));
        let id = Regex::new(r#"PRODUCT_BUNDLE_IDENTIFIER = "?([\w.-]+)"?;"#).unwrap().captures_iter(&t).map(|c| c[1].to_string()).filter(|s| !s.to_lowercase().contains("test")).min_by_key(String::len);
        return about("ios", id, proj.file_stem().map(|s| s.to_string_lossy().into_owned()));
    }
    if let Ok(v) = serde_json::from_str::<Value>(&read(root.join("package.json"))) {
        let has = |k: &str| ["dependencies", "devDependencies"].iter().any(|d| v[d].get(k).is_some());
        let script = v.pointer("/scripts/dev").or(v.pointer("/scripts/start")).and_then(Value::as_str).unwrap_or("");
        let vite: String = ["vite.config.ts", "vite.config.js", "vite.config.mjs"].iter().map(|f| read(root.join(f))).collect();
        let port = first(r"(?:--port[ =]|-p |PORT=)(\d{2,5})", script).or_else(|| first(r"\bport:\s*(\d{2,5})", &vite));
        let usual = if has("@angular/core") { "4200" } else if has("vite") || has("@sveltejs/kit") { "5173" } else if has("astro") { "4321" } else if has("vue-cli-service") || has("@vue/cli-service") { "8080" } else { "3000" };
        if ["react", "vue", "svelte", "next", "nuxt", "vite", "astro", "@angular/core", "solid-js", "preact"].iter().any(|k| has(k)) {
            return about("web", Some(format!("http://localhost:{}", port.as_deref().unwrap_or(usual))), v.str("name").map(str::to_string));
        }
    }
    About { name: base_name(root), ..Default::default() }
}

pub struct Init {
    pub root: PathBuf,
    /// Thư mục dữ liệu.
    pub dir: PathBuf,
    pub project: Entry,
    /// (đường dẫn, vừa tạo hay đã có sẵn)
    pub files: Vec<(String, bool)>,
    pub next: Vec<String>,
}

pub fn init_project(root: &Path, platform: Option<&str>, app_id: Option<&str>, url: Option<&str>, name: Option<&str>) -> Result<Init> {
    if !root.is_dir() { bail!("{}", trf!("No folder {}.", "Không có thư mục {}.", root.display())); }
    let set = |v: Option<&str>| v.map(str::trim).filter(|v| !v.is_empty()).map(str::to_string);
    let seen = detect(root);
    let Some(platform) = set(platform).or(seen.platform.clone()) else { bail!("{}", trf!("{} does not look like an Android, iOS or web app. Choose the app's root folder, or set the platform.", "Không nhận ra {} là app Android, iOS hay web. Chọn đúng thư mục gốc của app, hoặc nói rõ platform.", root.display())) };
    if !PLATFORMS.iter().any(|p| p.0 == platform) { bail!("{}", tr!("platform must be android, ios or web.", "platform phải là android, ios hoặc web.")); }
    let web = platform == "web";
    let Some(app) = set(if web { url } else { app_id }).or(seen.app.filter(|_| seen.platform.as_ref() == Some(&platform))) else {
        if web { bail!("{}", tr!("A web app needs a url (the first page to open, e.g. http://localhost:5173).", "App web cần url (trang mở đầu tiên, vd http://localhost:5173).")); }
        bail!("{}", trf!("Could not read {} from the source, please set it.", "Không đọc được {} từ source, cần nói rõ.", if platform == "ios" { "bundle id" } else { "applicationId" }));
    };
    if app.contains(['\n', '"']) { bail!("{}", trf!("Invalid value: {app}", "Giá trị không hợp lệ: {app}")); }
    let name = set(name).unwrap_or(seen.name);
    let fill = |s: &str| {
        let mut s = s.replace(".mflow/", "");
        if web {
            // Web: flow Maestro dùng `url:` thay cho `appId:`.
            s = Regex::new(r"(?m)^( *)id: __APP_ID__.*$").unwrap().replace(&s, |c: &regex::Captures| format!("{0}url: {app}   # first page to open (dev server or staging)\n{0}# screenSize: 1280x800   # browser size when capturing (default 1024x768)", &c[1])).into_owned();
            s = Regex::new(r"(?m)^appId: __APP_ID__$").unwrap().replace(&s, NoExpand(&format!("url: {app}"))).into_owned();
        }
        s.replace("__APP_ID__", &app).replace("__PLATFORM__", &platform).replace("__APP_NAME__", &if Regex::new(r"^\p{L}[\p{L}\p{N} ._-]*$").unwrap().is_match(&name) { name.clone() } else { json!(name).to_string() })
    };
    // Repo đã có dữ liệu (kể cả bản cũ trong source) thì chỉ bổ sung file còn thiếu ở đó.
    let old = place_at(root);
    let id = new_id(root);
    let dir = old.as_ref().map_or_else(|| projects_dir().join(&id), |p| p.dir.clone());
    let mut files = vec![];
    for f in ["screens.yaml", "screens/home.yaml", "notes.yaml", "subflows/login.yaml"] {
        let target = dir.join(f);
        // Bản đồ có sẵn thì không thêm màn mẫu.
        if old.is_some() && f != "notes.yaml" && !target.exists() { continue; }
        let created = !target.exists();
        if created {
            std::fs::create_dir_all(target.parent().unwrap())?;
            std::fs::write(&target, fill(TEMPLATES.get_file(f).and_then(|f| f.contents_utf8()).unwrap_or("")))?;
        }
        files.push((show_path(root, &target), created));
    }
    let project = if old.is_some() { add_project(root)? } else { register(root, Some((&id, &dir)))? };
    let sdk = sdk_dir();
    let add = match platform.as_str() {
        "android" => trf!("copy {} into the app", "copy {} vào app", sdk.join("android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt").display()),
        "ios" => trf!("add the Swift package {}", "thêm Swift package {}", sdk.join("ios").display()),
        _ => trf!("copy {} (and meatroflow.d.ts if you use TypeScript) into src/", "copy {} (và meatroflow.d.ts nếu dùng TypeScript) vào src/", sdk.join("web/meatroflow.js").display()),
    };
    Ok(Init {
        root: root.into(),
        next: vec![
            trf!("Add the SDK: {add}.", "Thêm SDK: {add}."),
            trf!("Attach mflowScreen(\"home\") to the root view, and declare each screen in its own file {}.", "Gắn mflowScreen(\"home\") vào màn gốc, khai báo mỗi màn một file {}.", show_path(root, &dir.join("screens/<id>.yaml"))),
            tr!("mflow validate --code, then mflow capture home.", "mflow validate --code, rồi mflow capture home.").into(),
            tr!("Agents: connect to the Meatro Flow app over MCP (see the app's home page), or use the CLI: mflow guide.", "Agent: nối vào app Meatro Flow qua MCP (xem trang đầu của app), hoặc dùng CLI: mflow guide.").into(),
        ],
        dir, project, files,
    })
}

/// Chọn một thư mục source: mở project đã có của repo đó, chưa có thì tạo.
pub fn open_folder(dir: &Path) -> Result<(Entry, bool)> {
    if let Ok(e) = add_project(dir) { return Ok((e, false)); }
    Ok((init_project(&absolute(dir), None, None, None, None)?.project, true))
}

// ---------- chuyển dữ liệu cũ ra ngoài ----------
pub struct Moved { pub entry: Entry, pub files: usize, pub bytes: u64, /** Bản clone khác của repo từng được thêm riêng, giờ dùng chung dữ liệu này. */ pub joined: Vec<Entry> }

fn listing(dir: &Path) -> Vec<(PathBuf, u64, Option<u64>)> {
    let skip = ["generated", ".gitignore"];
    let mut l: Vec<_> = walk(dir).into_iter().filter(|f| f.strip_prefix(dir).ok().and_then(|r| r.components().next()).is_some_and(|c| !skip.contains(&c.as_os_str().to_string_lossy().as_ref())))
        .map(|f| { let n = std::fs::metadata(&f).map_or(0, |m| m.len()); let t = mtime_ms(&f).map(f64::to_bits); (f, n, t) }).collect();
    l.sort();
    l
}
/// Chép `.mflow/` trong source ra thư mục dữ liệu, so lại từng file rồi mới dùng bản mới. Bản trong source giữ nguyên, xem `drop_old`.
pub fn move_out(e: &Entry) -> Result<Moved> {
    if e.data.is_some() { bail!("{}", trf!("The data of {} is already outside the source: {}", "Dữ liệu của {} đã nằm ngoài source: {}", e.name, e.dir().display())); }
    let src = e.root.join(".mflow");
    if e.missing() { bail!("{}", trf!("{}/screens.yaml not found.", "Không thấy {}/screens.yaml.", src.display())); }
    let _g = edit_lock(&src);
    let Some(_busy) = try_capture_lock(&src) else { bail!("{}", tr!("This project is being captured. Move it when the run is done.", "Project đang chụp. Chụp xong rồi chuyển.")) };
    let to = projects_dir().join(&e.id);
    if to.exists() { bail!("{}", trf!("The folder {} already exists. Check it and move it away first.", "Đã có thư mục {}. Xem lại rồi dời đi trước khi chuyển.", to.display())); }
    let part = projects_dir().join(format!(".{}.part", e.id));
    if part.exists() { std::fs::remove_dir_all(&part)?; }
    let copy = || -> Result<(usize, u64)> {
        let l = listing(&src);
        for (f, n, t) in &l {
            let out = part.join(f.strip_prefix(&src)?);
            std::fs::create_dir_all(out.parent().unwrap())?;
            std::fs::copy(f, &out)?;
            if let Some(t) = t { let _ = std::fs::File::options().write(true).open(&out).and_then(|h| h.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs_f64(f64::from_bits(*t) / 1000.0))); }
            if std::fs::metadata(&out)?.len() != *n || sha1_file(&out)? != sha1_file(f)? { bail!("{}", trf!("The copy of {} does not match, please try again.", "Chép {} không khớp, thử lại.", f.display())); }
        }
        // Có chương trình ghi vào bản cũ trong lúc chép: bản mới có thể thiếu.
        if listing(&src) != l { bail!("{}", tr!("The data was being written during the copy. Wait for the agent or the run to finish, then try again.", "Dữ liệu đang được ghi trong lúc chép. Đợi agent hoặc lượt chụp xong rồi thử lại.")); }
        write_json(&part.join("project.json"), &json!({ "movedFrom": src, "movedAt": now_iso() }))?;
        Ok((l.len(), l.iter().map(|x| x.1).sum()))
    };
    let (files, bytes) = copy().inspect_err(|_| { let _ = std::fs::remove_dir_all(&part); })?;
    std::fs::rename(&part, &to)?;
    let joined = twins(e);
    let entry = save(&e.id, |v| v["data"] = json!(to))?;
    for t in &joined { crate::registry::remove_project(&t.id)?; }
    Ok(Moved { entry, files, bytes, joined })
}
/// Xóa `.mflow/` cũ trong source sau khi đã chuyển. Có file sửa sau lúc chuyển thì dừng để người dùng xem.
pub fn drop_old(e: &Entry) -> Result<u64> {
    let Some(old) = e.leftover() else { bail!("{}", tr!("There is no old copy left in the source.", "Không còn bản cũ trong source.")) };
    if std::fs::symlink_metadata(&old)?.is_symlink() { std::fs::remove_file(&old)?; return Ok(0); }
    let card: Value = serde_json::from_str(&std::fs::read_to_string(e.dir().join("project.json"))?)?;
    let at = card.str("movedAt").filter(|_| card.str("movedFrom") == old.to_str()).and_then(parse_time).map(|t| t.timestamp_millis() as f64);
    let Some(at) = at else { bail!("{}", trf!("{} is not the copy that was moved from here. Check it and delete it yourself.", "{} không phải bản đã chuyển từ đây, xem lại rồi tự xóa.", old.display())) };
    let l = listing(&old);
    let new: Vec<String> = l.iter().filter(|x| x.2.is_some_and(|t| f64::from_bits(t) > at)).map(|x| show_path(&e.root, &x.0)).collect();
    if !new.is_empty() { bail!("{}", trf!("{} file‹s› in the old copy changed after the move ({}…). Check them, then delete {} yourself.", "{} file trong bản cũ mới sửa sau khi chuyển ({}…). Xem lại rồi tự xóa {}.", new.len(), new[0], old.display())); }
    std::fs::remove_dir_all(&old)?;
    Ok(l.iter().map(|x| x.1).sum())
}
/// Dung lượng dữ liệu của một project.
pub fn size_of(e: &Entry) -> u64 { walk(&data_dir(&e.root)).iter().filter_map(|f| std::fs::metadata(f).ok()).map(|m| m.len()).sum() }
