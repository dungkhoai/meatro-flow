//! mflow: bản đồ màn hình + đường đi Maestro + ghi chú theo màn hình.
use mflow_core::project::{NewNote, Project, add_note, edit, require_project, set_note_status};
use mflow_core::screens::{describe_screen, project_status, run_to_text, screen_to_text, split_screens, status_to_text};
use mflow_core::util::*;
use mflow_core::validate::{Issue, validate_screens};
use mflow_core::versions::{diff_versions, list_runs, read_run, read_shots};
use mflow_core::{Result, bail, graph, guide, init, kit, mock, path, registry, storage, task};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::Path;
use std::process::ExitCode;

/// In ra stdout; người đọc đóng ống sớm (`mflow graph | head`) thì dừng êm.
macro_rules! println {
    ($($x:tt)*) => { if std::io::Write::write_fmt(&mut std::io::stdout(), format_args!("{}\n", format_args!($($x)*))).is_err() { std::process::exit(0) } };
}

#[macro_use(tr, trf)]
extern crate mflow_core;
mod device;

/// Dòng log Maestro/build vẫn in khi không có --verbose.
static NOISE: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| regex::Regex::new(r"(?i)fail|error|exception|✗|not found|timed? ?out").unwrap());

fn help() -> &'static str { if mflow_core::lang::vi() { include_str!("help.vi.txt") } else { include_str!("help.en.txt") } }
const FLAGS: [&str; 14] = ["yes", "no-skill", "code", "yaml", "all", "changed", "stale", "build", "jobs", "watch", "json", "verbose", "dry-run", "by-group"];
const VALUES: [&str; 24] = ["dir", "keep", "runs", "only", "platform", "app-id", "url", "name", "device", "base", "element", "region", "type", "author", "screen", "status", "out", "port", "label", "devices", "workers", "host", "record", "target"];

#[derive(Default)]
struct Args { pos: Vec<String>, flags: Vec<String>, values: HashMap<String, String> }
impl Args {
    fn parse(argv: impl Iterator<Item = String>) -> Result<Self> {
        let (mut a, mut it) = (Self::default(), argv.peekable());
        while let Some(x) = it.next() {
            let x = match x.as_str() { "-v" => "--verbose".into(), "-h" => "--help".into(), _ => x };
            if x == "--" { a.pos.extend(it); break; }
            let Some(name) = x.strip_prefix("--") else {
                if x.len() > 1 && x.starts_with('-') { bail!("{}", trf!("Unknown option {x}. See mflow --help.", "Không rõ tùy chọn {x}. Xem mflow --help.")); }
                a.pos.push(x);
                continue;
            };
            let (name, inline) = name.split_once('=').map_or((name, None), |(n, v)| (n, Some(v.to_string())));
            if (FLAGS.contains(&name) || name == "help") && inline.is_none() { a.flags.push(name.into()); }
            else if VALUES.contains(&name) {
                let v = match inline { Some(v) => v, None => it.next_if(|v| !v.starts_with('-') || v == "-").ok_or_else(|| mflow_core::anyhow!("{}", trf!("--{name} needs a value.", "--{name} cần một giá trị.")))? };
                a.values.insert(name.into(), v);
            } else { bail!("{}", trf!("Unknown option --{name}. See mflow --help.", "Không rõ tùy chọn --{name}. Xem mflow --help.")); }
        }
        Ok(a)
    }
    fn on(&self, f: &str) -> bool { self.flags.iter().any(|x| x == f) }
    fn get(&self, k: &str) -> Option<&str> { self.values.get(k).map(String::as_str) }
    fn number(&self, k: &str) -> Option<f64> { self.get(k).and_then(|v| v.trim().parse().ok()) }
    fn need(&self, i: usize, msg: &str) -> Result<&str> {
        match self.pos.get(i + 1) { Some(v) if !v.is_empty() => Ok(v), _ => bail!("{msg}") }
    }
    fn project(&self) -> Result<Project> { require_project(self.get("dir")) }
    fn out(&self, data: &Value, text: impl FnOnce() -> String) {
        println!("{}", if self.on("json") { to_pretty(data) } else { text() });
    }
}

fn print_issues(l: &[Issue]) {
    if l.is_empty() { return println!("{}", tr!("✓ No errors.", "✓ Không có lỗi.")); }
    for i in l {
        println!("{} {}{}{}", if i.error { tr!("✗ error   ", "✗ lỗi ") } else { tr!("! warning ", "! cảnh báo") }, i.screen.as_ref().map(|s| format!("[{s}] ")).unwrap_or_default(), i.message, i.file.as_ref().filter(|f| !f.ends_with("screens.yaml")).map(|f| format!("  ({f})")).unwrap_or_default());
    }
    let e = l.iter().filter(|i| i.error).count();
    println!("{}", trf!("\n{e} error‹s›, {} warning‹s›.", "\n{e} lỗi, {} cảnh báo.", l.len() - e));
}
fn s<'a>(v: &'a Value, k: &str) -> &'a str { v.get(k).and_then(Value::as_str).unwrap_or("") }

fn run(a: &Args) -> Result<u8> {
    let Some(cmd) = a.pos.first().filter(|_| !a.on("help")) else { println!("{}", help()); return Ok(0) };
    let args = &a.pos[1..];
    match cmd.as_str() {
        "version" => println!("{}", kit::VERSION),
        "init" => {
            let r = init::init_project(&absolute(a.get("dir").unwrap_or(".")), a.get("platform"), a.get("app-id"), a.get("url"), a.get("name"))?;
            println!("{}", trf!("{} ({})\nData: {}\n", "{} ({})\nDữ liệu: {}\n", r.project.name, r.project.id, r.dir.display()));
            for (f, created) in &r.files { println!("{} {f}", if *created { "+" } else { tr!("- unchanged", "- giữ nguyên") }); }
            println!("{}", trf!("\nNext:\n{}", "\nTiếp theo:\n{}", r.next.iter().enumerate().map(|(k, x)| format!("  {}. {x}", k + 1)).collect::<Vec<_>>().join("\n")));
        }
        "lang" => {
            match args.first().map(String::as_str) { None => {} Some("en") => mflow_core::lang::set(false)?, Some("vi") => mflow_core::lang::set(true)?, Some(x) => bail!("{}", trf!("Unknown language: {x}. Use en or vi.", "Không có ngôn ngữ: {x}. Dùng en hoặc vi.")) }
            println!("{}", tr!("Language: English (mflow lang vi: tiếng Việt)", "Ngôn ngữ: tiếng Việt (mflow lang en: English)"));
        }
        "where" => { let p = a.project()?; a.out(&json!({ "data": p.dir, "source": p.root }), || p.dir.display().to_string()); }
        "guide" => match args.first() {
            Some(t) => println!("{}", guide::read_guide(t, true)?),
            None => println!("{}", trf!("Topics:\n{}", "Các mục:\n{}", guide::TOPICS.iter().map(|(k, t)| format!("  mflow guide {k:<13} {t}")).collect::<Vec<_>>().join("\n"))),
        },
        "validate" => {
            let (issues, hidden) = validate_screens(&a.project()?, args, a.on("code"))?;
            let bad = issues.iter().any(|i| i.error);
            if a.on("json") { println!("{}", to_pretty(&json!({ "ok": !bad, "issues": issues.iter().map(Issue::to_json).collect::<Vec<_>>(), "hiddenWarnings": hidden }))); }
            else {
                print_issues(&issues);
                if hidden > 0 { println!("{}", trf!("({hidden} warning‹s› for other screens not shown; run mflow validate without arguments to see all)", "({hidden} cảnh báo của màn khác không in; chạy mflow validate không tham số để xem hết)")); }
            }
            return Ok(bad as u8);
        }
        "path" => {
            let p = a.project()?;
            let id = a.need(0, tr!("A screen is required: mflow path <screen>", "Cần tên màn hình: mflow path <màn>"))?;
            let Some(r) = path::find_path(&p, id)? else { bail!("{}", trf!("Screen \"{id}\" cannot be reached.", "Màn \"{id}\" không có đường vào.")) };
            if a.on("yaml") { println!("{}", path::build_flow(&p, &r, &Default::default())?); return Ok(0); }
            let text = path::path_to_text(&p, &r);
            a.out(&json!({ "screen": id, "text": text, "start": { "kind": r.kind(), "screen": r.start }, "hops": r.hops.iter().map(|h| json!({ "from": h.from, "action": h.action.id, "label": h.action.label, "to": h.to })).collect::<Vec<_>>() }), || text.clone());
        }
        "status" => { let st = project_status(&a.project()?)?; a.out(&st, || status_to_text(&st)); }
        "show" => { let d = describe_screen(&a.project()?, a.need(0, tr!("A screen is required: mflow show <screen>", "Cần tên màn hình: mflow show <màn>"))?)?; a.out(&d, || screen_to_text(&d)); }
        "split" => {
            let p = a.project()?;
            let n = split_screens(&p, a.on("by-group"))?.len();
            if n == 0 { println!("{}", tr!("screens.yaml has no screens: block left, nothing to split.", "screens.yaml không còn khối screens:, không có gì để tách.")); }
            else { println!("{}", trf!("✓ Split {n} screen‹s› into {}/ (screens.yaml keeps app and subflows).", "✓ Tách {n} màn ra {}/ (screens.yaml giữ app và subflows).", p.at("screens"))); }
        }
        "capture" => return capture(a, args),
        "runs" => {
            let p = a.project()?;
            if let Some(id) = args.first() { let r = read_run(&p, id)?; a.out(&r, || run_to_text(&r)); return Ok(0); }
            let l = list_runs(&p, 30);
            a.out(&l.iter().map(graph::without_results).collect(), || if l.is_empty() { tr!("No runs yet. Try: mflow capture --all", "Chưa có lượt chạy nào. Chạy: mflow capture --all").into() } else {
                l.iter().map(|r| {
                    let n = |k: &str| r["counts"].get(k).map_or("undefined".into(), Value::to_string);
                    trf!("{}  {}  {} screen‹s› · {} changed · {} new · {} failed{}{}", "{}  {}  {} màn · {} đổi · {} mới · {} lỗi{}{}", s(r, "id"), local_time(s(r, "startedAt")), n("total"), n("changed"), n("new"), n("failed"),
                        if r["git"].is_null() { String::new() } else { format!("  {}@{}", s(&r["git"], "branch"), s(&r["git"], "commit")) }, if s(r, "label").is_empty() { String::new() } else { format!("  “{}”", s(r, "label")) })
                }).collect::<Vec<_>>().join("\n")
            });
        }
        "versions" => {
            let id = a.need(0, tr!("A screen is required: mflow versions <screen>", "Cần tên màn hình: mflow versions <màn>"))?;
            let p = a.project()?;
            let shots = read_shots(&p)?;
            let Some(e) = shots.get(id) else { a.out(&json!([]), || trf!("Screen \"{id}\" has no screenshot. Run: mflow capture {id}", "Màn \"{id}\" chưa có ảnh. Chạy: mflow capture {id}")); return Ok(0) };
            a.out(&e["versions"], || e["versions"].as_array().unwrap().iter().map(|x| format!("v{}{}  {}  {}{}{}\n     {}", x["v"], if x["v"] == e["v"] { tr!(" (current)", " (hiện tại)") } else { "" }, local_time(s(x, "capturedAt")),
                x["run"].as_str().unwrap_or("-"), if s(x, "commit").is_empty() { String::new() } else { format!("  @{}", s(x, "commit")) },
                x.pointer("/diff/ratio").and_then(Value::as_f64).map(|r| trf!("  {:.2}% different from the previous one", "  {:.2}% khác bản trước", r * 100.0)).unwrap_or_default(), s(x, "file"))).collect::<Vec<_>>().join("\n"));
        }
        "diff" => {
            let p = a.project()?;
            let mut d = diff_versions(&p, a.need(0, tr!("A screen is required: mflow diff <screen> [vA] [vB]", "Cần tên màn hình: mflow diff <màn> [vA] [vB]"))?, args.get(1).map(String::as_str), args.get(2).map(String::as_str), true, &[])?;
            let rel = |f: &Path| show_path(&absolute("."), f);
            for k in ["from", "to"] { d[k]["path"] = json!(rel(&p.shots_dir().join(s(&d[k], "file")))); }
            d["image"] = json!(rel(Path::new(s(&d, "image"))));
            a.out(&d, || {
                let b = &d["box"];
                [trf!("{}: v{} → v{} · {:.2}% of pixels differ{}", "{}: v{} → v{} · {:.2}% pixel khác{}", s(&d, "screen"), d["from"]["v"], d["to"]["v"], d["ratio"].as_f64().unwrap_or(0.0) * 100.0, if d["sizeChanged"] == true { tr!(" · different image sizes", " · kích thước ảnh khác nhau") } else { "" }),
                    if b.is_null() { tr!("No area differs.", "Không có vùng khác.").into() } else { trf!("Changed area: x={}, y={}, w={}, h={} (fractions 0..1)", "Vùng khác: x={}, y={}, w={}, h={} (tỉ lệ 0..1)", b["x"], b["y"], b["w"], b["h"]) },
                    trf!("Diff image (red = different): {}", "Ảnh diff (đỏ = khác): {}", s(&d, "image")), trf!("Before: {}", "Trước: {}", s(&d["from"], "path")), trf!("After:  {}", "Sau:   {}", s(&d["to"], "path"))].join("\n")
            });
        }
        "note" => {
            let p = a.project()?;
            let screen = a.need(0, tr!("A screen is required: mflow note <screen> \"<text>\"", "Cần tên màn hình: mflow note <màn> \"<nội dung>\""))?;
            let text = args[1..].join(" ");
            if text.is_empty() { bail!("{}", tr!("The note text is required.", "Cần nội dung ghi chú.")); }
            let n = edit(&p.root, |p| add_note(p, NewNote::from_json(&json!({ "screen": screen, "text": text, "element": a.get("element"), "type": a.get("type"), "author": a.get("author"), "region": a.get("region") }))))?;
            a.out(&n, || trf!("Created {} for screen {}.", "Đã tạo {} cho màn {}.", s(&n, "id"), s(&n, "screen")));
        }
        "notes" => {
            let p = a.project()?;
            let l: Vec<&Value> = p.notes.iter().filter(|n| a.get("screen").is_none_or(|x| s(n, "screen") == x) && a.get("status").is_none_or(|x| s(n, "status") == x)).collect();
            if a.on("json") { println!("{}", to_pretty(&json!(l))); return Ok(0); }
            if l.is_empty() { println!("{}", tr!("No notes.", "Không có ghi chú nào.")); }
            for n in l {
                println!("{} [{}] {} · {}{} · {}", s(n, "id"), s(n, "status"), s(n, "type"), if s(n, "screen").is_empty() { trf!("EVD image {}", "ảnh QC {}", s(n, "image")) } else { s(n, "screen").into() }, if s(n, "element").is_empty() { String::new() } else { format!(" › {}", s(n, "element")) }, s(n, "author"));
                println!("   {}", s(n, "text"));
                if p.screens.contains_key(s(n, "screen")) && let Some(r) = path::find_path(&p, s(n, "screen"))? { println!("{}", trf!("   Path: {}  (mflow open {})", "   Cách tới: {}  (mflow open {})", path::path_to_text(&p, &r), s(n, "screen"))); }
            }
        }
        "note-status" => { let (id, st) = (a.need(0, tr!("A note id is required.", "Cần id ghi chú."))?, a.need(1, tr!("A status is required.", "Cần trạng thái."))?); let n = edit(&a.project()?.root, |p| set_note_status(p, id, st))?; a.out(&n, || format!("{} → {}", s(&n, "id"), s(&n, "status"))); }
        "task" | "next" => {
            let p = a.project()?;
            let id = if cmd == "task" { a.need(0, tr!("A task id is required: mflow task N-1", "Cần id task: mflow task N-1"))?.to_string() } else {
                match task::next_task(&p, a.get("screen"), a.get("type")) { Some(n) => s(n, "id").into(), None => { a.out(&Value::Null, || tr!("No open tasks left.", "Không còn task nào đang mở.").into()); return Ok(0) } }
            };
            let c = task::task_context(&p, &id)?;
            a.out(&c, || task::task_to_markdown(&c, &p.root, false));
        }
        "resolve" => { let id = a.need(0, tr!("A task id is required.", "Cần id task."))?; let n = edit(&a.project()?.root, |p| task::resolve_task(p, id, &args[1..].join(" "), a.get("author")))?; a.out(&n, || trf!("{} → review. The person who reported it will check it in the viewer.", "{} → review. Người báo sẽ kiểm tra lại trên viewer.", s(&n, "id"))); }
        "graph" => {
            let t = to_pretty(&graph::build_graph(&a.project()?)?);
            match a.get("out") { Some(f) => std::fs::write(f, t + "\n")?, None => println!("{t}") }
        }
        "clean" => {
            let p = a.project()?;
            let items: Vec<String> = a.get("only").unwrap_or("twins,webp,pack,versions,logs,temp").split(',').map(str::to_string).collect();
            let (keep, runs) = (a.number("keep"), a.number("runs"));
            if a.on("yes") {
                let (freed, total) = edit(&p.root, |p| storage::clean(p, &items, keep, runs))?;
                a.out(&json!({ "freed": freed, "total": total }), || trf!("✓ Freed {}, {} left.", "✓ Đã giảm {}, còn {}.", storage::fmt_bytes(freed), storage::fmt_bytes(total)));
            } else {
                let pl = storage::plan(&p, keep, runs)?;
                a.out(&pl.to_json(), || {
                    let mut l = vec![trf!("The project data takes {}. Items marked ✓ will be cleaned:", "Dữ liệu project đang chiếm {}. Sẽ dọn mục có dấu ✓:", storage::fmt_bytes(pl.total))];
                    l.extend(pl.summary().into_iter().map(|(k, label, n, b)| format!("  {} {k:<9}{label}: {n} · {}", if items.iter().any(|i| i == k) { "✓" } else { " " }, storage::fmt_bytes(b))));
                    l.push(trf!("Keeps {} version‹s› per screen and failure logs of the last {} run‹s›. Nothing deleted yet, run again with --yes to clean.", "Giữ {} bản ảnh mỗi màn, log lỗi của {} lượt gần nhất. Chưa xóa gì, chạy lại với --yes để dọn.", pl.keep, pl.runs));
                    l.join("\n")
                });
            }
        }
        "projects" => match args.first().map(String::as_str) {
            Some("add") => { let e = registry::add_project(Path::new(args.get(1).map(String::as_str).or(a.get("dir")).unwrap_or(".")))?; a.out(&e.to_json(), || format!("✓ {} ({}) · {}", e.name, e.id, e.root.display())); }
            Some("move") => {
                let id = a.get("dir").map(str::to_string).or_else(|| args.get(1).cloned()).unwrap_or_else(|| ".".into());
                let e = match registry::get_project(&id) { Some(e) => e, None => registry::add_project(Path::new(&id))? };
                if a.on("yes") && e.leftover().is_some() {
                    let n = init::drop_old(&e)?;
                    println!("{}", trf!("✓ Deleted the old copy in the source ({}).", "✓ Đã xóa bản cũ trong source ({}).", storage::fmt_bytes(n)));
                } else {
                    let m = init::move_out(&e)?;
                    println!("{}", trf!("✓ Copied {} file‹s› ({}) to {}", "✓ Đã chép {} file ({}) sang {}", m.files, storage::fmt_bytes(m.bytes), m.entry.dir().display()));
                    for x in &m.joined { println!("{}", trf!("  {} now shares this data; its own .mflow/ is no longer used.", "  {} cũng dùng chung dữ liệu này; .mflow/ riêng ở đó không còn dùng nữa.", x.root.display())); }
                    println!("{}", trf!("The old copy is still in {}. Once you have checked, delete it: mflow projects move {} --yes", "Bản cũ vẫn còn ở {}. Kiểm tra xong thì xóa: mflow projects move {} --yes", m.entry.root.join(".mflow").display(), m.entry.id));
                }
            }
            Some("remove" | "rm") => { let e = registry::remove_project(a.need(1, tr!("An id or folder is required: mflow projects remove <id>", "Cần id hoặc thư mục: mflow projects remove <id>"))?)?; a.out(&e.to_json(), || trf!("✓ Removed {} from the list. Its data is still in {}", "✓ Đã bỏ {} khỏi danh sách. Dữ liệu vẫn ở {}", e.name, e.dir().display())); }
            Some(x) => bail!("{}", trf!("Unknown: mflow projects {x}. Use add, move or remove.", "Không rõ: mflow projects {x}. Dùng add, move hoặc remove.")),
            None => {
                let l = registry::list_projects();
                a.out(&l.iter().map(|e| { let mut v = e.to_json(); v["missing"] = json!(e.missing()); v }).collect(), || if l.is_empty() { tr!("No projects yet. Run \"mflow projects add <app folder>\" or \"mflow init\".", "Chưa có project. Chạy \"mflow projects add <thư mục app>\" hoặc \"mflow init\".").into() } else {
                    format!("{}\n\n{}/projects.json", l.iter().map(|e| format!("{} {:<20} {}  {}{}", if e.missing() { "✗" } else { "•" }, e.id, e.name, e.root.display(), if e.missing() { tr!("  (data is gone)", "  (không còn dữ liệu)") } else { "" })).collect::<Vec<_>>().join("\n"), registry::config_dir().display())
                });
            }
        },
        "mock" if args.first().is_none_or(|x| x == "list") => {
            let p = a.project()?;
            let sets = mock::list_mocks(&p)?;
            if a.on("json") { println!("{}", to_pretty(&json!({ "config": p.app.mock.as_ref().map(|m| m.to_json()), "sets": sets }))); return Ok(0); }
            if p.app.mock.is_none() { println!("{}", tr!("! app.mock is not enabled in screens.yaml: captures still call the real API.", "! Chưa bật app.mock trong screens.yaml: lúc chụp app vẫn gọi API thật.")); }
            if sets.is_empty() { println!("{}", tr!("No mock sets yet. Create mocks/base/*.json in the data folder (see mflow where) or run mflow mock record base.", "Chưa có bộ mock nào. Tạo mocks/base/*.json trong thư mục dữ liệu (xem mflow where) hoặc mflow mock record base.")); }
            for x in &sets {
                let used: Vec<&str> = x["usedBy"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
                println!("{}{}", s(x, "set"), if p.app.mock.as_ref().is_some_and(|m| m.base == s(x, "set")) { tr!(" (base set, always used)", " (bộ nền, luôn dùng)").into() } else if used.is_empty() { tr!(" (not used by any subflow)", " (chưa subflow nào dùng)").into() } else { format!(" (subflow {})", used.join(", ")) });
                for r in x["routes"].as_array().unwrap() {
                    let q = r["query"].as_object().map(|q| format!("?{}", path::query_string(q.iter().map(|(k, v)| (k.as_str(), text_of(v)))))).unwrap_or_default();
                    println!("  {:<6} {}{q} → {}   {}", s(r, "method"), s(r, "path"), r["status"], s(r, "file"));
                }
            }
        }
        "mock" => return device::mock_run(a, args),
        "open" => return device::open(a),
        "serve" => return device::serve(a),
        _ => bail!("{}", trf!("Unknown command: {cmd}\n\n{}", "Lệnh không hợp lệ: {cmd}\n\n{}", help())),
    }
    Ok(0)
}

fn capture(a: &Args, args: &[String]) -> Result<u8> {
    let p = a.project()?;
    let mut ids: Vec<String> = if a.on("all") { p.screens.keys().cloned().collect() } else { args.to_vec() };
    let add = |ids: &mut Vec<String>, more: Vec<String>| for x in more { if !ids.contains(&x) { ids.push(x); } };
    if a.on("stale") {
        let st = graph::stale(&p)?;
        add(&mut ids, st.keys().cloned().collect());
        if ids.is_empty() { println!("{}", tr!("No screens need recapturing.", "Không có màn nào cần chụp lại.")); return Ok(0); }
        for (id, why) in &st { println!("• {id}: {}", why.join("; ")); }
    }
    if a.on("changed") {
        add(&mut ids, graph::changed_screens(&p, a.get("base"))?);
        if ids.is_empty() { println!("{}", tr!("No screens are affected by the current changes.", "Không có màn hình nào bị ảnh hưởng bởi thay đổi hiện tại.")); return Ok(0); }
        println!("{}", trf!("Affected screens: {}", "Màn bị ảnh hưởng: {}", ids.join(", ")));
    }
    if ids.is_empty() { bail!("{}", tr!("A screen name, --stale, --changed or --all is required.", "Cần tên màn hình, --stale, --changed hoặc --all.")); }
    if !a.on("dry-run") { return device::run_capture(a, p, ids); }
    let (flows, skipped) = path::plan_flows(&p, &ids);
    if a.on("json") {
        println!("{}", to_pretty(&json!({ "flows": flows.iter().map(|f| json!({ "target": f.target, "screens": f.screens })).collect::<Vec<_>>(), "skipped": skipped.iter().map(|x| json!({ "screen": x.screen, "error": x.error })).collect::<Vec<_>>() })));
        return Ok(0);
    }
    let mut uniq = ids.clone();
    uniq.sort();
    uniq.dedup();
    println!("{}", trf!("{} screen‹s› → {} flow‹s›:", "{} màn → {} flow:", uniq.len(), flows.len()));
    for f in &flows { println!("  {}", f.screens.join(", ")); }
    for x in &skipped { println!("✗ {}: {}", x.screen, x.error); }
    Ok(0)
}

fn main() -> ExitCode {
    match Args::parse(std::env::args().skip(1)).and_then(|a| run(&a)) {
        Ok(c) => ExitCode::from(c),
        Err(e) => { eprintln!("✗ {e}"); ExitCode::from(1) }
    }
}
