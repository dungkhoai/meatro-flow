//! Tìm đường đi ngắn nhất tới một màn hình và sinh flow Maestro tương ứng.
use crate::mock::{MOCK_PREFIX, mock_key, mock_sets};
use crate::project::{Action, App, Project, Screen};
use crate::util::*;
use crate::{Result, anyhow, bail, yaml};
use indexmap::IndexMap;
use regex::Regex;
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::LazyLock;

#[derive(Clone, Debug, PartialEq)]
pub struct Hop {
    pub from: String,
    pub action: Action,
    pub to: String,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Route {
    /// true: mở deep link tới thẳng màn; false: mở app.
    pub deep_link: bool,
    pub start: String,
    pub hops: Vec<Hop>,
}
impl Route {
    pub fn screens(&self) -> Vec<&str> {
        std::iter::once(self.start.as_str()).chain(self.hops.iter().map(|h| h.to.as_str())).collect()
    }
    pub fn target(&self) -> &str {
        self.hops.last().map_or(&self.start, |h| &h.to)
    }
    pub fn kind(&self) -> &str {
        if self.deep_link { "deeplink" } else { "launch" }
    }
    fn key(&self) -> String {
        [self.kind().to_string(), self.start.clone()].into_iter().chain(self.hops.iter().map(|h| format!("{}>{}", h.action.id(), h.to))).collect::<Vec<_>>().join("|")
    }
}

/// Cạnh ẩn từ một màn tới các trạng thái của nó: màn cha → trạng thái (không `from`), trạng thái X → trạng thái có `from: X`.
pub fn state_edges(p: &Project, id: &str) -> Vec<Action> {
    let Some(s) = p.screens.get(id) else { return vec![] };
    let Some(base) = p.screens.get(s.parent.as_deref().unwrap_or(id)) else { return vec![] };
    base.states.iter().filter_map(|k| p.screens.get(k)).filter(|st| st.from == s.state && st.id != id).map(|st| Action {
        id: Some(format!("@{}", st.state.as_deref().unwrap_or(""))),
        label: st.state_name.clone(),
        to: Some(st.id.clone()),
        steps: Some(st.steps.clone().unwrap_or_else(|| json!([]))),
        state: true,
    }).collect()
}

/// BFS từ điểm xuất phát: mở app (tới màn gốc) hoặc mở deep link (tới thẳng màn có deepLink).
pub fn find_path(p: &Project, target: &str) -> Result<Option<Route>> {
    if !p.screens.contains_key(target) { bail!("{}", trf!("No screen \"{target}\" in the screen map.", "Không có màn hình \"{target}\" trong bản đồ màn hình.")); }
    Ok(Paths::new(p).to(target))
}

/// Mọi đường đi ngắn nhất của bản đồ, tính một lần dùng cho nhiều màn.
pub struct Paths {
    prev: HashMap<String, Info>,
}
enum Info {
    Start(bool),
    Via(String, Action),
}
impl Paths {
    pub fn new(p: &Project) -> Self {
        let mut prev: HashMap<String, Info> = HashMap::new();
        let mut queue = VecDeque::new();
        let mut visit = |id: &str, info: Info, queue: &mut VecDeque<String>| {
            if p.screens.contains_key(id) && !prev.contains_key(id) {
                prev.insert(id.into(), info);
                queue.push_back(id.to_string());
            }
        };
        if let Some(r) = &p.app.root { visit(r, Info::Start(false), &mut queue); }
        for s in p.screens.values() { if s.deep_link.as_ref().is_some_and(|d| !d.is_empty()) { visit(&s.id, Info::Start(true), &mut queue); } }
        while let Some(cur) = queue.pop_front() {
            for a in p.screens[&cur].actions.iter().cloned().chain(state_edges(p, &cur)) {
                if let Some(to) = a.to.clone() { visit(&to, Info::Via(cur.clone(), a), &mut queue); }
            }
        }
        Self { prev }
    }
    pub fn to(&self, target: &str) -> Option<Route> {
        let mut hops = VecDeque::new();
        let mut node = target.to_string();
        loop {
            match self.prev.get(&node)? {
                Info::Start(deep_link) => return Some(Route { deep_link: *deep_link, start: node, hops: hops.into() }),
                Info::Via(from, action) => {
                    hops.push_front(Hop { from: from.clone(), action: action.clone(), to: node });
                    node = from.clone();
                }
            }
        }
    }
    pub fn has(&self, id: &str) -> bool {
        self.prev.contains_key(id)
    }
}

/// `encodeURIComponent` cho query theo kiểu URLSearchParams (khoảng trắng thành +).
pub fn query_string<'a>(it: impl IntoIterator<Item = (&'a str, String)>) -> String {
    let mut s = url::form_urlencoded::Serializer::new(String::new());
    for (k, v) in it { s.append_pair(k, &v); }
    s.finish()
}

/// Web: Maestro không đưa launch argument vào trang, nên seed và launchArgs đi theo query của URL.
pub fn web_url(base: &str, args: &Map<String, Value>) -> Result<String> {
    let mut u = url::Url::parse(base).map_err(|_| anyhow!("Invalid URL"))?;
    if args.is_empty() { return Ok(u.to_string()); }
    let mut q: IndexMap<String, String> = u.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
    q.insert("mflow".into(), "1".into()); // dấu để SDK biết query này do mflow thêm
    for (k, v) in args { q.insert(k.clone(), text_of(v)); }
    u.set_query(Some(&query_string(q.iter().map(|(k, v)| (k.as_str(), v.clone())))));
    Ok(u.to_string())
}
static SCHEME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^[a-z][a-z0-9+.-]*:").unwrap());
/// Deep link của web có thể là đường dẫn tương đối (/cart): ghép với app.url.
pub fn resolve_deep_link(app: &App, link: &str) -> String {
    if app.is_web() && !SCHEME.is_match(link) && let Some(u) = app.url.as_deref().and_then(|u| url::Url::parse(u).ok()?.join(link).ok()) { return u.to_string(); }
    link.into()
}

/// Subflow cần chạy: gộp `requires` của mọi màn trên đường đi, giữ thứ tự, bỏ trùng.
pub fn requires_on_path(p: &Project, r: &Route) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for id in r.screens() { for q in &p.screens[id].requires { if !out.contains(q) { out.push(q.clone()) } } }
    out
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind { Shell, Seed, Mock, Ui }
/// shell: chạy một lần mỗi lượt; seed: app tự nạp; mock: bộ mock API; ui: chạy file flow.
pub fn subflow_kind(p: &Project, name: &str) -> Kind {
    match p.subflows.get(name) {
        Some(s) if s.shell.is_some() => Kind::Shell,
        Some(s) if s.seed.is_some() => Kind::Seed,
        Some(s) if s.mock.is_some() => Kind::Mock,
        _ => Kind::Ui,
    }
}

/// Địa chỉ API mock cho một đường đi: `<server>/_mflow/<bộ nền+bộ của các subflow mock>`.
pub fn mock_url(p: &Project, r: &Route, base: Option<&str>, tag: Option<&str>) -> String {
    let port = p.app.mock.as_ref().map_or(4010, |m| m.port);
    let base = base.map_or_else(|| format!("http://localhost:{port}"), str::to_string);
    format!("{base}{MOCK_PREFIX}{}{}", mock_key(&mock_sets(p, &requires_on_path(p, r))), tag.map(|t| format!("!{t}")).unwrap_or_default())
}

/// Các flow chỉ cần cùng một nhóm subflow `keep` (vd. login) dùng chung phiên trên một máy. None = luôn xóa dữ liệu app.
pub fn session_key(p: &Project, r: &Route) -> Option<String> {
    let mut reqs: Vec<String> = requires_on_path(p, r).into_iter().filter(|q| !matches!(subflow_kind(p, q), Kind::Shell | Kind::Mock)).collect();
    if reqs.is_empty() || !reqs.iter().all(|q| subflow_kind(p, q) == Kind::Ui && p.subflows.get(q).is_some_and(|s| s.keep)) { return None; }
    reqs.sort();
    Some(reqs.join(","))
}
pub fn shell_subflows<'a>(p: &Project, routes: impl IntoIterator<Item = &'a Route>) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for r in routes { for q in requires_on_path(p, r) { if subflow_kind(p, &q) == Kind::Shell && !out.contains(&q) { out.push(q) } } }
    out
}

/// Đường đi dạng dữ liệu, cho giao diện.
pub fn describe_path(p: &Project, r: &Route) -> Value {
    let screen = |id: &str| json!({ "type": "screen", "id": id, "name": p.screens[id].name });
    let mut parts = vec![if r.deep_link { json!({ "type": "deeplink", "url": p.screens[&r.start].deep_link }) } else { json!({ "type": "launch" }) }, screen(&r.start)];
    for h in &r.hops {
        parts.push(if h.action.state { json!({ "type": "state", "id": h.to, "label": h.action.label, "steps": h.action.steps_len() }) }
            else { json!({ "type": "tap", "id": h.action.id, "label": h.action.label, "custom": truthy(h.action.steps.as_ref()) }) });
        parts.push(screen(&h.to));
    }
    json!({ "requires": requires_on_path(p, r), "parts": parts })
}
pub fn path_to_text(p: &Project, r: &Route) -> String {
    let name = |id: &str| format!("{} ({id})", p.screens[id].name);
    let mut out = vec![if r.deep_link { trf!("Open deep link {}", "Mở deep link {}", p.screens[&r.start].deep_link.as_deref().unwrap_or("")) } else { tr!("Open the app", "Mở app").into() }, name(&r.start)];
    for h in &r.hops {
        let l = h.action.label();
        out.push(match (h.action.state, h.action.steps_len()) {
            (true, 0) => trf!("state \"{l}\"", "trạng thái \"{l}\""),
            (true, _) => trf!("enter state \"{l}\"", "vào trạng thái \"{l}\""),
            _ => trf!("tap \"{l}\" [{}]", "bấm \"{l}\" [{}]", h.action.id()),
        });
        out.push(name(&h.to));
    }
    let reqs = requires_on_path(p, r);
    let text = out.join(" → ");
    if reqs.is_empty() { text } else { trf!("[runs first: {}] {text}", "[chạy trước: {}] {text}", reqs.join(", ")) }
}

#[derive(Default, Clone)]
pub struct FlowOpts<'a> {
    /// màn → tên ảnh (không đuôi .png) chụp khi tới màn đó.
    pub shots: HashMap<String, String>,
    pub name: Option<String>,
    /// Flow trước trên cùng máy đã chạy các subflow `keep` này: không xóa dữ liệu, bỏ qua chúng.
    pub continue_session: bool,
    pub mock_base: Option<&'a str>,
    /// Mã flow gắn vào địa chỉ mock, để biết màn nào gọi API nào.
    pub mock_tag: Option<&'a str>,
}

/// Nội dung file flow Maestro đi tới màn cuối của `r`.
pub fn build_flow(p: &Project, r: &Route, o: &FlowOpts) -> Result<String> {
    let (app, web) = (&p.app, p.app.is_web());
    if !web && app.id.is_none() { bail!("{}", tr!("app.id is missing in screens.yaml.", "Thiếu app.id trong screens.yaml.")); }
    let url = app.url.as_deref();
    if web && url.is_none() { bail!("{}", tr!("A web app needs app.url in screens.yaml.", "App web cần app.url trong screens.yaml.")); }
    let snap = |id: &str| o.shots.get(id).map(|f| json!({ "takeScreenshot": f }));

    let mut steps: Vec<Value> = vec![];
    let reqs = requires_on_path(p, r);
    for q in &reqs { if !p.subflows.contains_key(q) { bail!("{}", trf!("The screen needs the subflow \"{q}\" but subflows.{q} is not declared.", "Màn hình cần subflow \"{q}\" nhưng subflows.{q} chưa được khai báo.")); } }
    let seeds: Vec<&str> = reqs.iter().filter(|q| subflow_kind(p, q) == Kind::Seed).filter_map(|q| p.subflows[q].seed.as_deref()).collect();
    let mut launch = Map::new();
    if truthy(Some(&app.clear_state)) && !o.continue_session { launch.insert("clearState".into(), json!(true)); }
    let mut args = app.launch_args.clone().unwrap_or_default();
    if !seeds.is_empty() { args.insert("mflow_seed".into(), json!(seeds.join(","))); }
    if let Some(m) = &app.mock { args.insert(m.arg.clone(), json!(mock_url(p, r, o.mock_base, o.mock_tag))); }
    if !args.is_empty() && !web { launch.insert("arguments".into(), Value::Object(args.clone())); }
    steps.push(if launch.is_empty() { json!("launchApp") } else { json!({ "launchApp": launch }) });
    for q in &reqs {
        let sf = &p.subflows[q];
        if subflow_kind(p, q) != Kind::Ui || (o.continue_session && sf.keep) { continue; }
        let Some(f) = &sf.file else { bail!("{}", trf!("subflows.{q} needs file, seed or shell.", "subflows.{q} cần file, seed hoặc shell.")) };
        steps.push(json!({ "runFlow": resolve(&p.dir, f).to_string_lossy() }));
    }

    // Tới màn: chờ id màn và phần tử `ready` (dữ liệu API đã về). Màn chỉ đi qua để vào một trạng thái thì không chờ `ready`
    // của nó; trạng thái chỉ khác dữ liệu thì đã đứng sẵn trên view gốc, chỉ chờ phần tử `ready` của nó.
    let arrive = |id: &str, next: Option<&Hop>, via: Option<&Action>, steps: &mut Vec<Value>| {
        let s: &Screen = &p.screens[id];
        let wait = |el: &str| match s.timeout.or(app.timeout) {
            Some(t) => json!({ "extendedWaitUntil": { "visible": { "id": el }, "timeout": num(t) } }),
            None => json!({ "assertVisible": { "id": el } }),
        };
        let skip_ready = next.is_some_and(|h| h.action.state) && !o.shots.contains_key(id);
        let same_view = via.is_some_and(|a| a.state && a.steps_len() == 0);
        if !same_view { steps.push(wait(&s.tag)); }
        if let Some(el) = &s.ready && !skip_ready { steps.push(wait(el)); }
        steps.extend(snap(id));
    };
    if r.deep_link { steps.push(json!({ "openLink": resolve_deep_link(app, p.screens[&r.start].deep_link.as_deref().unwrap_or("")) })); }
    arrive(&r.start, r.hops.first(), None, &mut steps);
    for (i, h) in r.hops.iter().enumerate() {
        match &h.action.steps {
            Some(Value::Array(l)) => steps.extend(l.iter().cloned()),
            Some(v) if truthy(Some(v)) => steps.push(v.clone()),
            _ => steps.push(json!({ "tapOn": { "id": h.action.id } })),
        }
        arrive(&h.to, r.hops.get(i + 1), Some(&h.action), &mut steps);
    }

    let mut head = if web { format!("url: {}", web_url(url.unwrap(), &args)?) } else { format!("appId: {}", app.id.as_deref().unwrap()) };
    if let Some(n) = &o.name { head += &format!("\nname: {n}"); }
    Ok(format!(
        "# Generated by mflow for screen \"{}\". Do not edit: change the screen's declaration in screens/ and run again.\n{head}\n---\n{}",
        r.target(), yaml::stringify(&Value::Array(steps), 80),
    ))
}

#[derive(Clone, Debug)]
pub struct Flow {
    pub target: String,
    pub route: Route,
    /// Các màn chụp được trong một lần chạy flow này.
    pub screens: Vec<String>,
}
#[derive(Clone, Debug)]
pub struct Skipped {
    pub screen: String,
    pub error: String,
}

/// Gộp các màn cần chụp thành ít flow nhất: màn nằm trên đường tới một màn sâu hơn được chụp luôn dọc đường,
/// miễn là đường riêng của nó trùng đoạn đầu và cần đúng các subflow như nhau (để ảnh giống hệt khi chụp riêng).
pub fn plan_flows(p: &Project, ids: &[String]) -> (Vec<Flow>, Vec<Skipped>) {
    let all = Paths::new(p);
    let mut routes: IndexMap<String, Route> = IndexMap::new();
    let mut skipped = vec![];
    for id in ids {
        if routes.contains_key(id) || skipped.iter().any(|s: &Skipped| &s.screen == id) { continue; }
        let error = match all.to(id) {
            Some(r) => { routes.insert(id.clone(), r); continue; }
            None if p.screens.contains_key(id) => trf!("Screen \"{id}\" cannot be reached. Add an action that points to it, or a deepLink to its declaration.", "Màn \"{id}\" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong khai báo màn."),
            None => trf!("No screen \"{id}\" in the screen map.", "Không có màn hình \"{id}\" trong bản đồ màn hình."),
        };
        skipped.push(Skipped { screen: id.clone(), error });
    }
    let info: HashMap<&str, (String, String)> = routes.iter().map(|(id, r)| {
        let mut q = requires_on_path(p, r);
        q.sort();
        (id.as_str(), (r.key(), q.join(",")))
    }).collect();
    let mut order: Vec<&String> = routes.keys().collect();
    order.sort_by_key(|id| std::cmp::Reverse(routes[*id].hops.len()));
    let mut covered = HashSet::new();
    let mut flows = vec![];
    for id in order {
        if covered.contains(id) { continue; }
        let (full, req) = &info[id.as_str()];
        let screens: Vec<String> = routes[id].screens().into_iter().filter(|y| {
            y == id || (!covered.contains(*y) && info.get(y).is_some_and(|(k, q)| full.starts_with(&format!("{k}|")) && q == req))
        }).map(str::to_string).collect();
        covered.extend(screens.iter().cloned());
        flows.push(Flow { target: id.clone(), route: routes[id].clone(), screens });
    }
    (flows, skipped)
}
