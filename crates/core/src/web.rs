//! API của trang đầu trên web: tạo project từ thư mục source code, chuyển dữ liệu cũ, chế độ host và client.
//! Project của máy host mở ở `/p/<host>~<id>/`: yêu cầu được chuyển tới máy đó, token không ra tới trình duyệt.
use crate::http::{Who, error, file, media, not_found, reply, viewer};
use crate::init::{detect, drop_old, init_project, move_out, open_folder};
use crate::registry::{get_project, home, place_at, tilde};
use crate::remote::{self, Host, connect, forget, list_hosts};
use crate::service::Service;
use crate::share::{Share, Status, Via, install_help, installed};
use crate::util::*;
use crate::{Result, bail};
use axum::http::{HeaderMap, Method};
use axum::response::Response;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// `~/code/app` → đường dẫn đầy đủ.
fn typed(s: &str) -> PathBuf {
    let s = s.trim();
    match s.strip_prefix('~') { Some(r) if r.is_empty() || r.starts_with(['/', '\\']) => home().join(r.trim_start_matches(['/', '\\'])), _ => PathBuf::from(s) }
}
/// Các thư mục con để chọn trên web, vì trình duyệt không cho biết đường dẫn thật của thư mục.
fn folders(dir: &str) -> Result<Value> {
    let dir = if dir.trim().is_empty() { home() } else { typed(dir) };
    if !dir.is_absolute() || !dir.is_dir() { bail!("{}", trf!("No folder {}.", "Không có thư mục {}.", dir.display())); }
    let dir = normalize(&dir);
    let mut l: Vec<String> = std::fs::read_dir(&dir)?.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| !n.starts_with('.') && n != "node_modules").collect();
    l.sort_by_key(|n| plain(n));
    let project = place_at(&dir).map(|p| p.entry.map_or_else(|| crate::project::base_name(&dir), |e| e.name));
    let seen = detect(&dir);
    Ok(json!({ "dir": dir, "parent": dir.parent(), "folders": l, "project": project, "platform": seen.platform }))
}
/// Mở project của thư mục, chưa có thì tạo. Source không cho biết đủ thì trả `ask` để người dùng điền.
fn create(svc: &Service, b: &Value) -> Result<Response> {
    let Some(root) = b.str("root").map(typed).filter(|r| !r.as_os_str().is_empty()) else { bail!("{}", tr!("Choose a source folder.", "Chọn thư mục source code.")) };
    let root = absolute(root);
    if !root.is_dir() { bail!("{}", trf!("No folder {}.", "Không có thư mục {}.", root.display())); }
    let app = b.str("app");
    let r = if b.str("platform").is_some() { init_project(&root, b.str("platform"), app, app, b.str("name")).map(|i| (i.project, true)) } else { open_folder(&root) };
    let (e, new) = match r {
        Ok(x) => x,
        Err(x) => {
            let seen = detect(&root);
            if b.str("platform").is_some() || (seen.platform.is_some() && seen.app.is_some()) { return Err(x); }
            return Ok(reply(422, &json!({ "error": x.to_string(), "ask": { "root": root, "platform": seen.platform, "app": seen.app, "name": seen.name } })));
        }
    };
    svc.queue(&e);
    let mut v = svc.summary(&e);
    v["created"] = json!(new);
    Ok(reply(201, &v))
}

fn via(s: Option<&str>) -> Option<Via> { serde_json::from_value(json!(s?)).ok() }
fn sharing(s: &Share) -> Value {
    let (state, url, err) = match s.status() { Status::Off => ("off", None, None), Status::Starting => ("starting", None, None), Status::On(u) => ("on", Some(u), None), Status::Failed(e) => ("failed", None, Some(e)) };
    let ways: Vec<Value> = [Via::Lan, Via::Cloudflare, Via::Ngrok].into_iter().map(|v| { let (cmd, page) = install_help(v); json!({ "via": v, "installed": installed(v), "install": cmd, "page": page }) }).collect();
    let guests: Vec<Value> = s.guests().iter().map(|g| json!({ "id": g.id, "name": g.name, "created": g.created, "online": s.online(&g.id), "link": s.link(g) })).collect();
    json!({ "available": true, "status": state, "url": url, "error": err, "via": s.via(), "ways": ways, "projects": s.projects(), "guests": guests, "log": s.history(8) })
}

/// None: không phải đường dẫn của trang đầu.
pub(crate) fn route(svc: &Arc<Service>, m: &Method, path: &str, q: &HashMap<String, String>, body: &[u8], who: &Who) -> Result<Option<Response>> {
    let mine = ["/api/folders", "/api/hosts", "/api/share"].iter().any(|p| path == *p || path.strip_prefix(p).is_some_and(|r| r.starts_with('/')));
    let project = path.strip_prefix("/api/projects/").and_then(|r| r.split_once('/'));
    let add = path == "/api/projects" && m == Method::POST;
    if !mine && project.is_none() && !add { return Ok(None); }
    // Đọc thư mục, token và bật host: chỉ người ngồi ở chính máy này.
    if !who.local { return Ok(Some(error(403, tr!("This only works from the computer running the app.", "Chỉ làm được từ chính máy chạy app.")))); }
    let b: Value = if body.is_empty() { json!({}) } else { serde_json::from_slice(body)? };
    let ok = |v: Value| Ok(Some(reply(200, &v)));
    if add { return create(svc, &b).map(Some); }
    if let Some((id, what)) = project {
        let Some(e) = get_project(id) else { return Ok(Some(error(404, trf!("No project {id}.", "Không có project {id}.")))) };
        return match (m.as_str(), what) {
            ("POST", "move") => {
                if svc.jobs(id).iter().any(|j| j.active()) { bail!("{}", tr!("This project is being captured. Move it when the run is done.", "Project đang chụp. Chụp xong rồi chuyển.")); }
                let r = move_out(&e)?;
                ok(json!({ "files": r.files, "bytes": r.bytes }))
            }
            ("DELETE", "old") => ok(json!({ "freed": drop_old(&e)? })),
            _ => Ok(Some(not_found())),
        };
    }
    if let Some(rest) = path.strip_prefix("/api/hosts") {
        return match (m.as_str(), rest.trim_start_matches('/')) {
            ("GET", "") => ok(json!({ "hosts": list_hosts().iter().map(|h| show(h)).collect::<Vec<_>>() })),
            ("POST", "") => ok(show(&*connect(b.str("link").unwrap_or(""), b.str("token").unwrap_or(""))?)),
            ("DELETE", id) => { forget(id)?; ok(json!({})) }
            ("GET", r) => {
                let Some(h) = r.strip_suffix("/projects").and_then(remote::host) else { return Ok(Some(not_found())) };
                let l: Vec<Value> = h.projects()?.into_iter().filter_map(|mut v| { v["id"] = json!(format!("{}~{}", h.id, v.str("id")?)); Some(v) }).collect();
                ok(json!({ "projects": l }))
            }
            _ => Ok(Some(not_found())),
        };
    }
    if path == "/api/folders" { return if m == Method::GET { ok(folders(q.get("dir").map_or("", String::as_str))?) } else { Ok(Some(not_found())) }; }
    // ---- chế độ host ----
    let Some(s) = svc.share() else {
        if m == Method::GET && path == "/api/share" { return ok(json!({ "available": false })); }
        bail!("{}", tr!("Hosting can only be started while the Meatro Flow app is open.", "Chỉ bật host được khi app Meatro Flow đang mở."));
    };
    match (m.as_str(), path) {
        ("GET", "/api/share") => {}
        ("PATCH", "/api/share") => {
            if let (Some(p), Some(on)) = (b.str("project"), b["shared"].as_bool()) {
                if get_project(p).is_none() { bail!("{}", trf!("No project {p}.", "Không có project {p}.")); }
                s.set_project(p, on)?;
            }
            let v = via(b.str("via"));
            let running = !matches!(s.status(), Status::Off | Status::Failed(_));
            match (b["on"].as_bool(), v) {
                (Some(false), _) => s.stop(),
                (Some(true), v) => s.start(v.unwrap_or(s.via())),
                // Đang bật mà đổi đường thì mở lại theo đường mới.
                (None, Some(v)) if v != s.via() => if running { s.start(v) } else { s.choose(v) },
                _ => {}
            }
        }
        ("POST", "/api/share/guests") => { let g = s.invite(b.str("name").unwrap_or(""))?; let mut v = sharing(&s); v["link"] = json!(s.link(&g)); return ok(v); }
        ("DELETE", p) if p.starts_with("/api/share/guests/") => s.revoke(&p["/api/share/guests/".len()..])?,
        _ => return Ok(Some(not_found())),
    }
    ok(sharing(&s))
}
fn show(h: &Host) -> Value { json!({ "id": h.id, "name": h.name, "me": h.me, "tunnel": h.tunnel() }) }

/// `/p/<host>~<id>/...` → (host, id, phần sau). Id project ở máy này không có dấu `~`.
pub(crate) fn far(path: &str) -> Option<(&str, &str, &str)> {
    let r = path.strip_prefix("/p/")?;
    let (id, sub) = r.find('/').map_or((r, ""), |k| r.split_at(k));
    let (h, p) = id.split_once('~')?;
    Some((h, p, sub))
}
fn find(id: &str) -> Result<Arc<Host>> { remote::host(id).ok_or_else(|| crate::anyhow!("{}", tr!("Not connected to this host. Open / to connect again.", "Chưa nối tới máy host này. Mở / để nối lại."))) }
/// Một yêu cầu tới project của máy host.
pub(crate) fn proxy(m: &Method, path: &str, query: Option<&str>, q: &HashMap<String, String>, h: &HeaderMap, body: &[u8]) -> Result<Response> {
    let Some((host, id, sub)) = far(path) else { return Ok(not_found()) };
    if m == Method::GET && sub == "/" { return Ok(viewer("index.html")); }
    let far = find(host)?;
    let full = |s: &str| query.map_or_else(|| s.to_string(), |q| format!("{s}?{q}"));
    let get = m == Method::GET;
    if get && ["/shots/", "/runs/", "/qc/files/"].iter().any(|p| sub.starts_with(p)) || get && sub == "/api/diff.png" {
        let f = far.fetch(id, &full(&sub[1..]))?;
        return Ok(if sub.starts_with("/qc/") { media(h, Some(f)) } else { file(Some(f)) });
    }
    if get && sub == "/api/wait" { return Ok(reply(200, &json!({ "stamp": far.wait(id, q.get("since").map_or("", String::as_str))? }))); }
    let b: Option<Value> = if body.is_empty() { None } else { Some(serde_json::from_slice(body)?) };
    let mut v = far.json(m.as_str(), &format!("/p/{id}{}", full(sub)), b.as_ref())?;
    if get && sub == "/api/graph" {
        v["project"] = json!({ "id": format!("{host}~{id}") });
        (v["client"], v["jobsEnabled"]) = (json!({ "host": far.name, "me": far.me }), json!(false));
    }
    Ok(reply(200, &v))
}
/// Ảnh, video thêm vào project của máy host. `part`: file đã nhận xong từ trình duyệt.
pub(crate) fn send_up(path: &str, part: &Path, q: &HashMap<String, String>) -> Result<Response> {
    let Some((host, id, _)) = far(path) else { return Ok(not_found()) };
    let l: Vec<(&str, String)> = ["name", "version", "screen", "author", "from", "t"].iter().filter_map(|k| Some((*k, q.get(*k)?.clone()))).collect();
    Ok(reply(201, &find(host)?.upload(id, part, &l)?))
}
/// Điều trang đầu cần biết thêm về một project ở máy này.
pub(crate) fn place(e: &crate::registry::Entry, v: &mut Value) {
    v["place"] = json!({ "root": tilde(&e.root), "dir": tilde(&e.dir()), "inside": e.data.is_none(), "leftover": e.leftover().is_some(), "gone": !e.root.is_dir() });
}
