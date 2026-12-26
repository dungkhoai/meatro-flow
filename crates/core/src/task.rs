//! Ngữ cảnh đầy đủ của một task cho agent: nội dung, màn hình, vị trí trong code, đường đi, ảnh có khung vùng lỗi
//! và ảnh cắt đúng vùng đó.
use crate::path::{find_path, path_to_text};
use crate::project::{Project, save_notes, screen_tag};
use crate::util::*;
use crate::validate::has_word;
use crate::versions::{Img, read_shots, version_path};
use crate::{Result, bail, qc};
use serde_json::{Map, Value, json};
use std::path::Path;

/// Tìm `term` (nguyên từ) trong các file.
fn grep_files(root: &Path, files: &[String], term: &str) -> Vec<Value> {
    let mut hits = vec![];
    for f in files {
        let Ok(t) = std::fs::read(resolve(root, f)) else { continue };
        for (i, l) in String::from_utf8_lossy(&t).split('\n').enumerate() {
            if hits.len() < 10 && has_word(l, term) { hits.push(json!({ "file": f, "line": i + 1, "text": l.trim() })); }
        }
    }
    hits
}
/// Không thấy trong files của màn thì tìm cả repo bằng git grep (nếu có git).
fn grep_repo(root: &Path, term: &str) -> Vec<Value> {
    let r = root.to_string_lossy();
    output("git", &["-C", &r, "grep", "-n", "-w", "-I", "--", term, ":!.mflow"]).unwrap_or_default().lines().filter(|l| !l.is_empty()).take(10).filter_map(|l| {
        let mut it = l.splitn(3, ':');
        let (f, n, t) = (it.next()?, it.next()?, it.next()?);
        Some(json!({ "file": f, "line": n.parse::<u64>().ok()?, "text": t.trim() }))
    }).collect()
}
fn matched(hits: Vec<Value>, m: &str) -> impl Iterator<Item = Value> {
    hits.into_iter().map(move |mut h| { h["match"] = json!(m); h })
}

/// Vẽ khung đỏ lên ảnh toàn màn, và cắt vùng (thêm lề 25%, tối thiểu 24px) ra một ảnh riêng.
fn render_images(shot: &Path, region: &Value, out: &Path) -> Result<Map<String, Value>> {
    let mut src = Img::read(shot)?;
    let (w, h) = (src.w as f64, src.h as f64);
    let g = |k: &str| region.f64(k).unwrap_or(0.0);
    let (x, y) = (js_round(g("x") * w) as i64, js_round(g("y") * h) as i64);
    let (rw, rh) = (js_round(g("w") * w).max(1.0) as i64, js_round(g("h") * h).max(1.0) as i64);
    let (px, py) = (js_round(rw as f64 * 0.25).max(24.0) as i64, js_round(rh as f64 * 0.25).max(24.0) as i64);
    let (cx, cy) = ((x - px).max(0), (y - py).max(0));
    let (cw, ch) = ((x + rw + px).min(src.w as i64) - cx, (y + rh + py).min(src.h as i64) - cy);
    if cw <= 0 || ch <= 0 { bail!("{}", tr!("the area is outside the image", "vùng nằm ngoài ảnh")); }
    let mut crop = src.crop(cx as usize, cy as usize, cw as usize, ch as usize);
    let stroke = |img: &mut Img, rx: i64, ry: i64, t: i64| {
        const RED: [u8; 4] = [230, 40, 40, 255];
        for k in 0..t {
            for i in rx - k..=rx + rw + k { img.put(i, ry - k, RED); img.put(i, ry + rh + k, RED); }
            for j in ry - k..=ry + rh + k { img.put(rx - k, j, RED); img.put(rx + rw + k, j, RED); }
        }
    };
    stroke(&mut src, x, y, 4);
    stroke(&mut crop, x - cx, y - cy, 2);
    let base = out.to_string_lossy();
    let (a, c) = (format!("{base}.png"), format!("{base}.crop.png"));
    src.write(Path::new(&a))?;
    crop.write(Path::new(&c))?;
    let v = json!({ "annotated": a, "crop": c, "pixels": { "x": x, "y": y, "w": rw, "h": rh }, "size": { "width": src.w, "height": src.h } });
    Ok(v.as_object().cloned().unwrap())
}

/// Ảnh EVD của task: file gốc, và bản có khung đỏ + ảnh cắt nếu là PNG.
fn qc_context(p: &Project, note: &Value) -> Value {
    let image = note.str("image").unwrap_or("");
    let Some((e, file)) = qc::find_image(p, image).map(|e| { let f = qc::image_file(p, &e); (e, f) }).filter(|x| x.1.exists()) else { return json!({ "id": image, "missing": true }) };
    let mut out = json!({ "id": e["id"], "file": file.to_string_lossy(), "version": e.get("version"), "note": e.get("note"), "from": e.get("from"), "region": note.get("region") });
    if let Some(r) = note.get("region") && qc::media_of(&file.to_string_lossy()).is_some_and(|m| !m.0)
        && let Ok(m) = render_images(&file, r, &p.generated_dir().join("tasks").join(note.str("id").unwrap_or("x"))) {
        out.as_object_mut().unwrap().extend(m); // ảnh không đọc được thì thôi: agent xem file gốc + vùng theo %
    }
    out
}

pub fn task_context(p: &Project, id: &str) -> Result<Value> {
    let Some(note) = p.note(id) else { bail!("{}", trf!("No task {id}.", "Không có task {id}.")) };
    let screen = note.str("screen").and_then(|s| p.screens.get(s));
    let qc = truthy(note.get("image")).then(|| qc_context(p, note));
    let resolve_cmd = trf!("mflow resolve {id} \"<what you changed>\"", "mflow resolve {id} \"<đã sửa gì>\"");
    let Some(s) = screen else {
        if qc.is_some() { return Ok(json!({ "task": note, "screen": null, "element": null, "code": [], "path": null, "apis": null, "commands": { "resolve": resolve_cmd }, "images": null, "qc": qc })); }
        bail!("{}", trf!("Task {id} is linked to screen \"{}\", which is no longer in the screen map.", "Task {id} gắn với màn \"{}\" không còn trong bản đồ màn hình.", note.str("screen").unwrap_or("undefined")));
    };

    let element = note.str("element").filter(|e| !e.is_empty()).map(|e| match s.actions.iter().find(|a| a.id.as_deref() == Some(e)) {
        Some(a) => json!({ "id": a.id, "label": a.label, "to": a.to, "steps": a.steps }),
        None => json!({ "id": e, "label": null, "to": null }),
    });
    let route = find_path(p, &s.id)?;

    // Vị trí trong code: id phần tử trước, rồi id màn hình.
    let mut code: Vec<Value> = vec![];
    if let Some(e) = note.str("element").filter(|e| !e.is_empty()) {
        let hits = grep_files(&p.root, &s.files, e);
        code.extend(matched(if hits.is_empty() { grep_repo(&p.root, e) } else { hits }, e));
    }
    // Trạng thái dùng chung view gốc với màn cha; phần tử `ready` của trạng thái chỉ ra đúng chỗ vẽ trạng thái đó.
    let base = s.parent.as_deref().unwrap_or(&s.id);
    if s.parent.is_some() && let Some(r) = &s.ready { code.extend(matched(grep_files(&p.root, &s.files, r), r)); }
    let mut hits = grep_files(&p.root, &s.files, &s.tag);
    if hits.is_empty() { hits = grep_files(&p.root, &s.files, base).into_iter().filter(|h| h.str("text").is_some_and(|t| t.contains("mflowScreen"))).collect(); }
    code.extend(matched(hits, &format!("mflowScreen(\"{base}\")")));

    let shots = read_shots(p)?;
    let snap = shots.get(&s.id);
    let mut images = Value::Null;
    if let Some(e) = snap {
        let file = p.shots_dir().join(e.str("file").unwrap_or("?"));
        if file.exists() {
            let mut m = Map::new();
            m.insert("screenshot".into(), json!(file.to_string_lossy()));
            m.insert("capturedAt".into(), e["capturedAt"].clone());
            m.insert("version".into(), e["v"].clone());
            let shot = note.str("shot").filter(|s| !s.is_empty());
            // Ảnh lúc báo task (nếu màn đã được chụp lại sau đó): để so trước/sau.
            if let Some(r) = shot.and_then(|h| e.arr("versions").iter().find(|x| x.str("hash").is_some_and(|y| y.starts_with(h)))) && r["v"] != e["v"] && version_path(p, r).exists() {
                m.insert("reported".into(), json!({ "version": r["v"], "file": version_path(p, r).to_string_lossy(), "compare": format!("mflow diff {} v{} v{}", s.id, r["v"], e["v"]) }));
            }
            if let Some(r) = note.get("region").filter(|_| qc.is_none()) {
                m.extend(render_images(&file, r, &p.generated_dir().join("tasks").join(id))?);
                m.insert("regionOnOldShot".into(), json!(shot.is_some_and(|h| !e.str("hash").unwrap_or("").starts_with(h))));
            }
            images = Value::Object(m);
        }
    }

    let mut sv = json!({ "id": s.id, "name": s.name, "group": s.group, "files": s.files, "deepLink": s.deep_link, "requires": s.requires, "tag": s.tag, "source": s.source });
    if s.parent.is_some() {
        for (k, v) in [("parent", &s.parent), ("state", &s.state), ("stateName", &s.state_name), ("description", &s.description), ("ready", &s.ready)] { sv[k] = json!(v); }
    }
    let mut out = json!({
        "task": note, "screen": sv, "element": element, "code": code, "path": route.map(|r| path_to_text(p, &r)), "apis": snap.and_then(|e| e.get("apis")),
        "commands": { "open": format!("mflow open {}", s.id), "capture": format!("mflow capture {}", s.id), "resolve": resolve_cmd }, "images": images,
    });
    if let Some(q) = qc { out["qc"] = q; }
    Ok(out)
}

/// Task tiếp theo cần làm: đang làm trước, rồi mở; cũ nhất trước.
pub fn next_task<'a>(p: &'a Project, screen: Option<&str>, kind: Option<&str>) -> Option<&'a Value> {
    let mut l: Vec<&Value> = p.notes.iter().filter(|n| matches!(n.str("status"), Some("open" | "in_progress")) && screen.is_none_or(|s| n.str("screen") == Some(s)) && kind.is_none_or(|t| n.str("type") == Some(t))).collect();
    l.sort_by_key(|n| (n.str("status") != Some("in_progress"), n.str("created").unwrap_or("undefined")));
    l.first().copied()
}

pub fn resolve_task(p: &mut Project, id: &str, resolution: &str, author: Option<&str>) -> Result<Value> {
    let Some(k) = p.notes.iter().position(|n| n.str("id") == Some(id)) else { bail!("{}", trf!("No task {id}.", "Không có task {id}.")) };
    if resolution.trim().is_empty() { bail!("{}", tr!("A description of the fix is required.", "Cần mô tả đã sửa gì.")); }
    let by = author.map(str::to_string).or_else(user).unwrap_or_else(|| "agent".into());
    for (f, v) in [("status", "review".to_string()), ("resolution", resolution.trim().into()), ("resolvedBy", by), ("updated", now_z())] { p.notes[k][f] = json!(v); }
    save_notes(p)?;
    Ok(p.notes[k].clone())
}

fn type_vi(t: &str) -> &str {
    match t { "bug" => tr!("Bug", "Lỗi"), "design" => tr!("Design", "Thiết kế"), "copy" => tr!("Copy", "Nội dung chữ"), "question" => tr!("Question", "Câu hỏi"), t => t }
}

/// Bản tóm tắt dạng Markdown cho agent đọc. mcp: ghi tên tool thay cho lệnh CLI.
pub fn task_to_markdown(ctx: &Value, root: &Path, mcp: bool) -> String {
    let (t, s, e, im) = (&ctx["task"], &ctx["screen"], &ctx["element"], &ctx["images"]);
    let q = ctx.get("qc").unwrap_or(&Value::Null);
    let g = |v: &Value, k: &str| v.get(k).filter(|x| !x.is_null()).map(text_of).unwrap_or_else(|| "undefined".into());
    let has = |v: &Value, k: &str| truthy(v.get(k));
    let rel = |v: &Value, k: &str| show_path(root, Path::new(&g(v, k)));
    let (id, sid) = (g(t, "id"), g(s, "id"));
    let resolve = if mcp { trf!("resolve_task {{ id: \"{id}\", resolution: \"<what you changed>\" }}", "resolve_task {{ id: \"{id}\", resolution: \"<đã sửa gì>\" }}") } else { g(&ctx["commands"], "resolve") };
    let pct = |k: &str| format!("{}%", js_round(q.pointer(&format!("/region/{k}")).and_then(Value::as_f64).unwrap_or(0.0) * 100.0));
    let mut l = vec![format!("# {id} · {} · {}", type_vi(&g(t, "type")), g(t, "status")), String::new(), trf!("**To fix:** {}", "**Cần sửa:** {}", g(t, "text")), String::new()];
    let mut qcl = vec![];
    if has(q, "missing") { qcl = vec![String::new(), tr!("## Reported image", "## Ảnh của QC").into(), trf!("- Image {} was not found on this computer.", "- Không thấy ảnh {} trên máy này.", g(q, "id"))]; }
    else if !q.is_null() {
        qcl = vec![String::new(), tr!("## Reported image (the bug is here)", "## Ảnh của QC (chỗ lỗi nằm ở đây)").into()];
        if has(q, "crop") {
            qcl.push(trf!("- Bug area (cropped): `{}`", "- Vùng lỗi (ảnh cắt): `{}`", rel(q, "crop")));
            qcl.push(trf!("- Full image with a red box: `{}`", "- Toàn ảnh có khung đỏ: `{}`", rel(q, "annotated")));
        } else {
            qcl.push(trf!("- Original image: `{}`", "- Ảnh gốc: `{}`", rel(q, "file")));
            if has(q, "region") { qcl.push(trf!("- Bug area: left {}, top {}, width {}, height {} of the image", "- Vùng lỗi: trái {}, trên {}, rộng {}, cao {} của ảnh", pct("x"), pct("y"), pct("w"), pct("h"))); }
        }
        if has(q, "version") { qcl.push(trf!("- Build: {}", "- Bản build: {}", g(q, "version"))); }
        if has(q, "note") { qcl.push(trf!("- Image notes: {}", "- Ghi chú ảnh: {}", g(q, "note"))); }
        if has(q, "from") { qcl.push(trf!("- From second {} of video {}", "- Lấy từ giây {} của video {}", q["from"]["t"], g(&q["from"], "image"))); }
    }
    let reporter = trf!("- Reported by: {}, at {}", "- Người báo: {}, lúc {}", g(t, "author"), g(t, "created"));
    let fixed = has(t, "resolution").then(|| trf!("- Fixed before: {}", "- Đã sửa trước đó: {}", g(t, "resolution")));
    if s.is_null() {
        l.push(reporter);
        l.extend(fixed);
        l.push(tr!("- No screen linked: look at the image and find the screen by its text (find_screens or grep the code). If you are not sure which screen it is, ask.", "- QC chưa gắn màn: nhìn ảnh, tìm màn theo chữ trên ảnh (find_screens hoặc grep code). Không chắc là màn nào thì hỏi lại.").into());
        l.extend(qcl);
        l.extend([String::new(), tr!("## After the fix", "## Sau khi sửa").into(), format!("`{resolve}`")]);
        return l.join("\n");
    }
    let rep = im.get("reported").unwrap_or(&Value::Null);
    let (capture, validate, compare) = if mcp {
        (format!("capture {{ screens: [\"{sid}\"], build: true }}"), format!("validate {{ screens: [\"{sid}\"], code: true }}"), format!("diff_screen {{ screen: \"{sid}\", a: \"v{}\", b: \"v{}\" }}", g(rep, "version"), g(im, "version")))
    } else { (g(&ctx["commands"], "capture"), "mflow validate --code".into(), g(rep, "compare")) };
    l.push(trf!("- Screen: {} (`{sid}`, root view `{}`)", "- Màn hình: {} (`{sid}`, view gốc `{}`)", g(s, "name"), if has(s, "tag") { g(s, "tag") } else { screen_tag(&sid) }));
    if has(s, "source") { l.push(trf!("- Declaration (buttons, states, ready): `{}`", "- Khai báo màn (nút, trạng thái, ready): `{}`", g(s, "source"))); }
    if !ctx.arr("apis").is_empty() {
        l.push(trf!("- APIs of the screen (mocks): {}", "- API của màn (mock): {}", ctx.arr("apis").iter().map(|a| format!("{} {} → {}", g(a, "method"), g(a, "path"), if has(a, "mock") { format!("`{}`", g(a, "mock")) } else { tr!("no mock", "chưa có mock").into() })).collect::<Vec<_>>().join(", ")));
    }
    if has(s, "parent") {
        l.push(trf!("- State: \"{}\" of screen `{}`{}. Only change the UI of this state, and do not break the other states of the screen.", "- Trạng thái: \"{}\" của màn `{}`{}. Chỉ sửa phần giao diện của trạng thái này, không làm hỏng trạng thái khác của màn.", g(s, "stateName"), g(s, "parent"), if has(s, "description") { format!(": {}", g(s, "description")) } else { String::new() }));
        if !s.arr("requires").is_empty() { l.push(trf!("- Data of the state: {}", "- Dữ liệu của trạng thái: {}", s.arr("requires").iter().map(|r| format!("`{}`", text_of(r))).collect::<Vec<_>>().join(", "))); }
        if has(s, "ready") { l.push(trf!("- Element only present in this state: `{}`", "- Phần tử chỉ có ở trạng thái này: `{}`", g(s, "ready"))); }
    }
    if !e.is_null() {
        l.push(trf!("- Element: {}`{}`{}", "- Phần tử: {}`{}`{}", if has(e, "label") { format!("\"{}\" ", g(e, "label")) } else { String::new() }, g(e, "id"), if has(e, "to") { trf!(" (opens screen `{}`)", " (mở màn `{}`)", g(e, "to")) } else { String::new() }));
    }
    l.push(reporter);
    l.extend(fixed);
    l.extend(qcl);
    l.extend([String::new(), tr!("## Place in the code", "## Vị trí trong code").into()]);
    let files = s.arr("files").iter().map(|f| format!("`{}`", text_of(f))).collect::<Vec<_>>().join(", ");
    if ctx.arr("code").is_empty() { l.push(trf!("- The id was not found in the code. Files declared for the screen: {}", "- Không tìm thấy id trong code. Files khai báo của màn: {}", if files.is_empty() { tr!("(not declared)", "(chưa khai báo)") } else { &files })); }
    for c in ctx.arr("code") { l.push(format!("- `{}:{}` {}: `{}`", g(c, "file"), c["line"], g(c, "match"), take(&g(c, "text"), 140))); }
    if im.is_null() { l.extend([String::new(), String::new(), tr!("## Image", "## Ảnh").into(), trf!("- The screen has no screenshot. Run `{capture}` to capture it.", "- Màn chưa có ảnh. Chạy `{capture}` để chụp.")]); l.remove(l.len() - 4); }
    else {
        l.extend([String::new(), if q.is_null() { tr!("## Image", "## Ảnh") } else { tr!("## Captured screenshot of the screen (to compare)", "## Ảnh app tự chụp của màn (để so)") }.into()]);
        if has(im, "crop") {
            l.push(trf!("- Area to fix (cropped): `{}`", "- Vùng cần sửa (ảnh cắt): `{}`", rel(im, "crop")));
            l.push(trf!("- Full screen with a red box: `{}`", "- Toàn màn có khung đỏ: `{}`", rel(im, "annotated")));
            let (px, sz) = (&im["pixels"], &im["size"]);
            l.push(trf!("- Area: x={}, y={}, width {}, height {} px on a {}×{} image", "- Vùng: x={}, y={}, rộng {}, cao {} px trên ảnh {}×{}", px["x"], px["y"], px["w"], px["h"], sz["width"], sz["height"]));
            if has(im, "regionOnOldShot") { l.push(tr!("- Note: the area was drawn on an older image. The screen has been recaptured since, so the position may be off.", "- Lưu ý: vùng được khoanh trên ảnh cũ; màn đã được chụp lại sau đó, vị trí có thể lệch.").into()); }
            if !rep.is_null() { l.push(trf!("- Image when reported (v{}): `{}`, compare with the current one: `{compare}`", "- Ảnh lúc báo (v{}): `{}`, so với bản hiện tại: `{compare}`", g(rep, "version"), rel(rep, "file"))); }
        } else { l.push(trf!("- Screenshot: `{}` {}", "- Ảnh màn hình: `{}` {}", rel(im, "screenshot"), if q.is_null() { tr!("(no area marked)", "(task không khoanh vùng)") } else { "" })); }
    }
    l.extend([String::new(), tr!("## How to reach the screen", "## Cách tới màn hình").into(), ctx.str("path").unwrap_or(tr!("Nothing leads to this screen.", "Không có đường vào màn này.")).into(), String::new(), tr!("## After the fix", "## Sau khi sửa").into()]);
    l.extend([format!("1. `{validate}`"), trf!("2. `{capture}` (needs a device; erases the app's data)", "2. `{capture}` (cần thiết bị; xóa dữ liệu app)"), format!("3. `{resolve}`")]);
    l.join("\n")
}
