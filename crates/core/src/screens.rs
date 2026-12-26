//! Xem nhanh một màn, tóm tắt project, và tách screens.yaml thành mỗi màn một file.
use crate::graph::stale_screens;
use crate::mock::{mock_key, mock_sets};
use crate::path::{find_path, path_to_text, requires_on_path, state_edges};
use crate::project::Project;
use crate::util::*;
use crate::validate::validate;
use crate::versions::{list_runs, read_shots};
use crate::{Result, bail, yaml};
use serde_json::{Value, json};
use std::path::PathBuf;

/// Chuyển khối `screens:` trong screens.yaml thành mỗi màn một file. Cắt nguyên văn từng đoạn nên comment và định dạng giữ nguyên.
/// by_group: đặt file vào thư mục con theo group. Trả về danh sách file đã tạo.
pub fn split_screens(p: &Project, by_group: bool) -> Result<Vec<String>> {
    let text = std::fs::read_to_string(p.screens_file())?;
    let raw = yaml::parse(&text)?;
    let Some(defs) = raw.get("screens").and_then(Value::as_object).filter(|m| !m.is_empty()) else { return Ok(vec![]) };
    let lines: Vec<&str> = text.lines().collect();
    let indent = |l: &str| l.len() - l.trim_start().len();
    let blank = |l: &str| l.trim().is_empty() || l.trim_start().starts_with('#');
    let bad = || crate::anyhow!("{}", trf!("The screens: block is written in an unusual way (e.g. on one line {{...}}). Please split it by hand.", "Khối screens: viết kiểu lạ (vd. một dòng {{...}}), tách bằng tay giúp."));
    let start = lines.iter().position(|l| l.starts_with("screens:")).ok_or_else(bad)?;
    let end = (start + 1..lines.len()).find(|i| !blank(lines[*i]) && indent(lines[*i]) == 0).unwrap_or(lines.len());
    // Comment sát ngay trên khối tiếp theo thuộc về khối đó.
    let mut body_end = end;
    if end < lines.len() { while body_end > start + 1 && lines[body_end - 1].starts_with('#') { body_end -= 1; } }
    let first = (start + 1..body_end).find(|i| !blank(lines[*i])).ok_or_else(bad)?;
    let ind = indent(lines[first]);
    let heads: Vec<usize> = (start + 1..body_end).filter(|i| !blank(lines[*i]) && indent(lines[*i]) == ind).collect();
    if heads.len() != defs.len() { return Err(bad()); }

    let mut plan: Vec<(PathBuf, String)> = vec![];
    for (k, (id, def)) in defs.iter().enumerate() {
        let next = heads.get(k + 1).copied().unwrap_or(body_end);
        // Comment ngay trên khóa là của màn đó.
        let above = |h: usize, min: usize| { let mut i = h; while i > min && lines[i - 1].trim_start().starts_with('#') { i -= 1; } i };
        let from = above(heads[k], if k == 0 { start + 1 } else { heads[k - 1] + 1 });
        let to = if k + 1 < heads.len() { above(next, heads[k] + 1) } else { next };
        let head = lines[heads[k]].trim();
        let after = head[head.find(':').ok_or_else(bad)? + 1..].trim();
        let body: Vec<&str> = lines[heads[k] + 1..to].to_vec();
        let cut = body.iter().filter(|l| !blank(l)).map(|l| indent(l)).min().unwrap_or(0);
        let mut out = format!("# Screen \"{id}\" (id = file name). The code attaches screen_{id} to the root view. Syntax: references/screens-yaml.md\n");
        for l in &lines[from..heads[k]] { out += l.trim_start(); out.push('\n'); }
        if !after.is_empty() { out += after; out.push('\n'); }
        for l in &body { out += l.get(cut.min(indent(l))..).unwrap_or(""); out.push('\n'); }
        let out = format!("{}\n", out.trim_end());
        // Tách xong phải đọc lại ra đúng nội dung cũ.
        let back = yaml::parse(&out)?;
        if back != *def && !(back.is_null() && def.is_null()) { bail!("{}", trf!("Screen \"{id}\" could not be split without changing its content. Please split it by hand.", "Không tách được màn \"{id}\" mà giữ nguyên nội dung, tách bằng tay giúp.")); }
        let dir = match def.get("group").filter(|g| by_group && truthy(Some(g))) {
            Some(g) => { let s = slug(&text_of(g), '_'); p.screens_dir().join(if s.is_empty() { "khac".into() } else { s }) }
            None => p.screens_dir(),
        };
        plan.push((dir.join(format!("{id}.yaml")), out));
    }
    let exists: Vec<String> = plan.iter().filter(|x| x.0.exists()).map(|x| show_path(&p.root, &x.0)).collect();
    if !exists.is_empty() { bail!("{}", trf!("These files already exist: {}. Delete or merge them by hand first.", "Đã có file: {}. Xóa hoặc gộp tay trước.", exists.join(", "))); }
    for (f, t) in &plan {
        std::fs::create_dir_all(f.parent().unwrap())?;
        std::fs::write(f, t)?;
    }
    let rest = [&lines[..start], &lines[body_end..]].concat().join("\n");
    std::fs::write(p.screens_file(), format!("{}\n\n# Screens: one file per screen, screens/<id>.yaml (including its states).\n", rest.trim_end()))?;
    Ok(plan.iter().map(|x| show_path(&p.root, &x.0)).collect())
}

/// Mọi thông tin về một màn để sửa nó mà không cần đọc cả bản đồ.
pub fn describe_screen(p: &Project, id: &str) -> Result<Value> {
    let Some(s) = p.screens.get(id) else {
        let near: Vec<&str> = p.screens.keys().filter(|k| k.contains(id) || id.contains(k.as_str())).take(8).map(String::as_str).collect();
        bail!("{}", trf!("No screen \"{id}\".{}", "Không có màn \"{id}\".{}", if near.is_empty() { String::new() } else { trf!(" Similar: {}.", " Gần giống: {}.", near.join(", ")) }));
    };
    let mut incoming = vec![];
    for o in p.screens.values() {
        for a in o.actions.iter().filter(|a| a.to.as_deref() == Some(id)) { incoming.push(json!({ "from": o.id, "id": a.id, "label": a.label })); }
        for e in state_edges(p, &o.id).iter().filter(|e| e.to.as_deref() == Some(id)) { incoming.push(json!({ "from": o.id, "id": e.id, "label": e.label, "state": true })); }
    }
    let r = find_path(p, id)?;
    let shots = read_shots(p)?;
    let shot = shots.get(id);
    Ok(json!({
        "id": id, "name": s.name, "group": s.group, "source": s.source, "files": s.files, "parent": s.parent, "state": s.state, "from": s.from, "steps": s.steps,
        "requires": s.requires, "deepLink": s.deep_link, "ready": s.ready, "timeout": s.timeout.map(num), "path": r.as_ref().map(|r| path_to_text(p, r)),
        "mock": r.as_ref().filter(|_| p.app.mock.is_some()).map(|r| mock_key(&mock_sets(p, &requires_on_path(p, r)))),
        "incoming": incoming,
        "actions": s.actions.iter().map(|a| json!({ "id": a.id, "label": a.label, "to": a.to, "custom": truthy(a.steps.as_ref()) })).collect::<Vec<_>>(),
        "states": s.states.iter().filter_map(|k| p.screens.get(k)).map(|x| json!({ "id": x.id, "name": x.state_name, "from": x.from, "requires": x.requires, "steps": x.steps_len(), "ready": x.ready })).collect::<Vec<_>>(),
        "shot": shot.map(|e| json!({ "v": e.get("v"), "file": e.get("file"), "at": e.get("checkedAt").or(e.get("capturedAt")) })),
        "apis": shot.and_then(|e| e.get("apis")),
        "notes": p.notes.iter().filter(|n| n.str("screen") == Some(id) && n.str("status") != Some("done")).map(|n| json!({ "id": n["id"], "status": n["status"], "text": n["text"] })).collect::<Vec<_>>(),
    }))
}

fn join(l: &[Value], f: impl Fn(&Value) -> String, sep: &str) -> String {
    l.iter().map(f).collect::<Vec<_>>().join(sep)
}
fn t(v: &Value, k: &str) -> String {
    v.get(k).map(|x| if x.is_null() { "null".into() } else { text_of(x) }).unwrap_or_else(|| "undefined".into())
}

pub fn screen_to_text(d: &Value) -> String {
    let has = |k: &str| truthy(d.get(k));
    let words = |v: &Value, k: &str, sep: &str| join(v.arr(k), text_of, sep);
    let mut l = vec![format!("{} · {}{}", t(d, "id"), t(d, "name"), if has("source") { format!("   ({})", t(d, "source")) } else { String::new() })];
    if has("parent") {
        let n = d.arr("steps").len();
        l.push(trf!("State \"{}\" of screen {}{}{}", "Trạng thái \"{}\" của màn {}{}{}", t(d, "state"), t(d, "parent"), if has("from") { trf!(", continues from {}@{}", ", đi tiếp từ {}@{}", t(d, "parent"), t(d, "from")) } else { String::new() }, if n > 0 { trf!(", {n} step‹s›", ", {n} bước") } else { String::new() }));
    }
    let mut meta = vec![];
    if has("group") { meta.push(trf!("group {}", "nhóm {}", t(d, "group"))); }
    if !d.arr("requires").is_empty() { meta.push(format!("requires {}", words(d, "requires", ", "))); }
    for k in ["deepLink", "ready", "mock"] { if has(k) { meta.push(format!("{k} {}", t(d, k))); } }
    if !meta.is_empty() { l.push(meta.join(" · ")); }
    l.push(trf!("Path: {}", "Đường đi: {}", d.str("path").unwrap_or(tr!("NONE (no screen points to it, no deepLink)", "KHÔNG CÓ (không màn nào trỏ tới, không deepLink)"))));
    let inc = join(d.arr("incoming"), |x| format!("{} [{}]", t(x, "from"), if truthy(x.get("state")) { trf!("state \"{}\"", "trạng thái \"{}\"", t(x, "label")) } else { format!("{} \"{}\"", t(x, "id"), t(x, "label")) }), ", ");
    l.push(trf!("Reached from: {}", "Vào từ: {}", if inc.is_empty() { "—" } else { &inc }));
    if !d.arr("actions").is_empty() { l.push(trf!("Goes to: {}", "Đi tới: {}", join(d.arr("actions"), |a| format!("{} \"{}\" → {}{}", t(a, "id"), t(a, "label"), a.str("to").unwrap_or("?"), if truthy(a.get("custom")) { " (steps)" } else { "" }), ", "))); }
    if !d.arr("states").is_empty() {
        l.push(trf!("States: {}", "Trạng thái: {}", join(d.arr("states"), |x| format!("{} \"{}\"{}{}", t(x, "id"), t(x, "name"), if x.arr("requires").is_empty() { String::new() } else { format!(" requires {}", words(x, "requires", ",")) }, if truthy(x.get("steps")) { trf!(" {} step‹s›", " {} bước", x["steps"]) } else { String::new() }), " · ")));
    }
    if !d.arr("files").is_empty() { l.push(format!("Code: {}", words(d, "files", ", "))); }
    if d.get("apis").is_some_and(Value::is_array) {
        let a = join(d.arr("apis"), |a| format!("{} {} → {}", t(a, "method"), t(a, "path"), a.str("mock").unwrap_or(tr!("NO MOCK", "CHƯA CÓ MOCK"))), " · ");
        l.push(trf!("APIs (last capture): {}", "API (lần chụp gần nhất): {}", if a.is_empty() { tr!("no API calls", "không gọi API nào") } else { &a }));
    }
    l.push(trf!("Screenshot: {}", "Ảnh: {}", if has("shot") { let s = &d["shot"]; format!("v{}{}", if s["v"].is_null() { "?".into() } else { t(s, "v") }, s.str("at").map(|a| format!(" ({})", take(a, 16).replace('T', " "))).unwrap_or_default()) } else { tr!("none", "chưa có").into() }));
    if !d.arr("notes").is_empty() { l.push(format!("Task: {}", join(d.arr("notes"), |n| format!("{} [{}] {}", t(n, "id"), t(n, "status"), t(n, "text")), " | "))); }
    l.join("\n")
}

const LIMIT: usize = 15;
/// Tóm tắt tình trạng cả project trong vài dòng, thay cho đọc graph/notes/runs đầy đủ.
pub fn project_status(p: &Project) -> Result<Value> {
    let runs = list_runs(p, 20);
    let issues = validate(p, true);
    let notes: Vec<&Value> = p.notes.iter().filter(|n| n.str("status") != Some("done")).collect();
    let on = |n: &Value| n.get("screen").or(n.get("image")).cloned().unwrap_or(Value::Null);
    Ok(json!({
        "data": p.dir, "source": p.root,
        "screens": p.screens.len(),
        "lastRun": runs.first().map(|r| json!({
            "id": r["id"], "at": r["startedAt"], "counts": r.get("counts"),
            "failed": r.arr("results").iter().filter(|x| x.str("status") == Some("failed")).map(|x| json!({ "screen": x["screen"], "error": x["error"] })).collect::<Vec<_>>(),
            "flaky": r.arr("results").iter().filter(|x| truthy(x.get("retried")) && x.str("status") != Some("failed")).map(|x| x["screen"].clone()).collect::<Vec<_>>(),
        })),
        "review": notes.iter().filter(|n| n.str("status") == Some("review")).map(|n| json!({ "id": n["id"], "screen": on(n), "author": n.get("author"), "text": n["text"] })).collect::<Vec<_>>(),
        "open": notes.iter().filter(|n| n.str("status") != Some("review")).map(|n| json!({ "id": n["id"], "screen": on(n), "status": n["status"], "author": n.get("author"), "text": n["text"] })).collect::<Vec<_>>(),
        "stale": stale_screens(p, &read_shots(p)?, &runs).iter().map(|(s, w)| json!({ "screen": s, "why": w })).collect::<Vec<_>>(),
        "errors": issues.iter().filter(|i| i.error).map(|i| json!({ "screen": i.screen, "message": i.message, "file": i.file })).collect::<Vec<_>>(),
        "warnings": issues.iter().filter(|i| !i.error).count(),
        "limit": LIMIT,
    }))
}
pub fn status_to_text(st: &Value) -> String {
    let mut l = vec![trf!("Data: {}", "Dữ liệu: {}", t(st, "data"))];
    fn part(l: &mut Vec<String>, v: &[Value], f: impl Fn(&Value) -> String) {
        l.extend(v.iter().take(LIMIT).map(f));
        if v.len() > LIMIT { l.push(trf!("  … and {} more (--json to see all)", "  … và {} mục nữa (--json để xem hết)", v.len() - LIMIT)); }
    }
    let by = |n: &Value| if truthy(n.get("author")) { format!(" · {}", t(n, "author")) } else { String::new() };
    let r = &st["lastRun"];
    if r.is_null() { l.push(tr!("No runs yet.", "Chưa có lượt chụp nào.").into()); } else {
        let c = &r["counts"];
        let n = |k: &str| c[k].as_u64().unwrap_or(0);
        l.push(trf!("Last run {}{}", "Lượt gần nhất {}{}", t(r, "id"), if c.is_null() { String::new() } else { trf!(": {}/{} screens captured, {} changed, {} failed", ": {}/{} màn chụp được, {} đổi, {} lỗi", n("total") - n("failed"), n("total"), n("changed"), n("failed")) }));
        part(&mut l, r.arr("failed"), |f| format!("  ✗ {}: {}", t(f, "screen"), cut(f.str("error").unwrap_or(""), 140)));
        if !r.arr("flaky").is_empty() { l.push(trf!("  ↻ flaky: {}", "  ↻ chập chờn: {}", join(r.arr("flaky"), text_of, ", "))); }
    }
    l.push(trf!("Tasks to review: {}", "Task chờ QC: {}", st.arr("review").len()));
    part(&mut l, st.arr("review"), |n| format!("  {} [{}] {}{}", t(n, "id"), t(n, "screen"), cut(&t(n, "text"), 90), by(n)));
    l.push(trf!("Open tasks: {}", "Task đang mở: {}", st.arr("open").len()));
    part(&mut l, st.arr("open"), |n| format!("  {} [{}] {}{}{}", t(n, "id"), t(n, "screen"), if n.str("status") == Some("in_progress") { tr!("(in progress) ", "(đang làm) ") } else { "" }, cut(&t(n, "text"), 90), by(n)));
    l.push(trf!("Needs recapture: {}", "Cần chụp lại: {}", st.arr("stale").len()));
    part(&mut l, st.arr("stale"), |s| format!("  {}: {}", t(s, "screen"), join(s.arr("why"), text_of, "; ")));
    l.push(trf!("Map: {} screen‹s› · {} error‹s› · {} warning‹s›", "Bản đồ: {} màn · {} lỗi · {} cảnh báo", st["screens"], st.arr("errors").len(), st["warnings"]));
    part(&mut l, st.arr("errors"), |e| format!("  ✗ {}{}{}", if truthy(e.get("screen")) { format!("[{}] ", t(e, "screen")) } else { String::new() }, t(e, "message"), e.str("file").filter(|f| !f.ends_with("screens.yaml")).map(|f| format!(" ({f})")).unwrap_or_default()));
    l.join("\n")
}

/// Kết quả một lượt chụp dạng chữ: mỗi màn một dòng.
pub fn run_to_text(r: &Value) -> String {
    let git = &r["git"];
    let mut l = vec![format!("{}{} · {}{}{}", t(r, "id"), if truthy(r.get("label")) { format!(" · {}", t(r, "label")) } else { String::new() }, local_time(r.str("startedAt").unwrap_or("")),
        if git.is_null() { String::new() } else { format!(" · {}@{}{}", t(git, "branch"), t(git, "commit"), if truthy(git.get("dirty")) { "*" } else { "" }) },
        if truthy(r.get("device")) { format!(" · {}", t(r, "device")) } else { String::new() }),
        format!("  {}", r.str("trigger").unwrap_or(""))];
    for x in r.arr("results") {
        let st = x.str("status").unwrap_or("");
        let head = format!("{}{}", match st { "new" => tr!("+ new   ", "+ mới   "), "changed" => tr!("~ diff  ", "~ đổi   "), "same" => tr!("= same  ", "= giữ   "), "failed" => tr!("✗ fail  ", "✗ lỗi   "), _ => "undefined" }, t(x, "screen"));
        let flaky = if truthy(x.get("retried")) { tr!(" (flaky: failed once, passed on retry)", " (chập chờn: lần đầu lỗi, chạy lại thì qua)") } else { "" };
        l.push(match st {
            "failed" => {
                let f = &x["failure"];
                format!("{head}: {}{}{}", t(x, "error"), if truthy(f.get("step")) { format!("\n           step: {}", t(f, "step")) } else { String::new() }, if truthy(f.get("shot")) { trf!("\n           image when it stopped: .mflow/runs/{}", "\n           ảnh lúc dừng: .mflow/runs/{}", t(f, "shot")) } else { String::new() })
            }
            "changed" => trf!("{head}: v{} → v{} ({:.2}% of pixels differ){flaky}", "{head}: v{} → v{} ({:.2}% pixel khác){flaky}", t(x, "from"), t(x, "v"), x.pointer("/diff/ratio").and_then(Value::as_f64).unwrap_or(0.0) * 100.0),
            _ => format!("{head}: v{}{flaky}", t(x, "v")),
        });
    }
    l.join("\n")
}
