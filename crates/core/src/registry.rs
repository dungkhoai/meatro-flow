//! Danh sách project (app) trên máy này và chỗ để dữ liệu của chúng.
//! - `~/.config/meatro-flow/projects.json` (hoặc $XDG_CONFIG_HOME, $MFLOW_CONFIG_DIR): danh sách.
//! - `~/.meatro-flow/projects/<id>/` (hoặc $MFLOW_DATA_DIR/projects/<id>/): dữ liệu của từng project, nằm ngoài source code.
//!
//! Mọi worktree và bản clone của cùng một repo dùng chung một bộ dữ liệu. Dữ liệu cũ trong `.mflow/` của source vẫn dùng được tại chỗ.
use crate::project::base_name;
use crate::util::*;
use crate::{Result, bail};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

pub fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_else(std::env::temp_dir)
}
fn env(k: &str) -> Option<PathBuf> { std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from) }
pub fn config_dir() -> PathBuf {
    env("MFLOW_CONFIG_DIR").unwrap_or_else(|| env("XDG_CONFIG_HOME").unwrap_or_else(|| home().join(".config")).join("meatro-flow"))
}
/// Nơi để dữ liệu mọi project. Đổi thư mục cấu hình (chạy thử) thì dữ liệu cũng theo sang đó.
pub fn projects_dir() -> PathBuf {
    env("MFLOW_DATA_DIR").or_else(|| env("MFLOW_CONFIG_DIR")).unwrap_or_else(|| home().join(".meatro-flow")).join("projects")
}

/// Đường dẫn để hiện: thư mục home viết là `~`.
pub fn tilde(p: &Path) -> String { p.strip_prefix(home()).map_or_else(|_| p.display().to_string(), |r| Path::new("~").join(r).display().to_string()) }

#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub id: String,
    pub name: String,
    /// Thư mục source code đang dùng.
    pub root: PathBuf,
    /// Thư mục dữ liệu ngoài source. None: dữ liệu cũ, còn nằm trong `.mflow/` của source.
    pub data: Option<PathBuf>,
    /// Project của máy khác (máy host). None: ở máy này.
    pub host: Option<std::sync::Arc<crate::remote::Host>>,
    /// Dấu nhận ra repo (xem `Repo::keys`), để các worktree và bản clone khác tìm về đây.
    repo: Vec<String>,
    raw: Value,
}
impl Entry {
    /// Project mà máy host chia sẻ. Ảnh đã xem giữ tạm ở `dir()`.
    pub fn remote(host: &std::sync::Arc<crate::remote::Host>, v: &Value) -> Option<Self> {
        let id = v.str("id")?;
        Some(Self { id: format!("{}~{id}", host.id), name: v.str("name").unwrap_or(id).into(), root: PathBuf::new(), data: Some(host.cache(id)), host: Some(host.clone()), repo: vec![], raw: v.clone() })
    }
    /// Máy host và id của project ở máy đó.
    pub fn far(&self) -> Option<(&crate::remote::Host, &str)> { Some((self.host.as_deref()?, self.id.split_once('~')?.1)) }
    fn from_json(v: &Value) -> Option<Self> {
        Some(Self { id: v.str("id")?.into(), name: v.str("name").unwrap_or("").into(), root: v.str("root")?.into(), data: v.str("data").map(PathBuf::from), host: None, repo: v.arr("repo").iter().map(text_of).collect(), raw: v.clone() })
    }
    pub fn dir(&self) -> PathBuf { self.data.clone().unwrap_or_else(|| self.root.join(".mflow")) }
    /// Dữ liệu không còn (đổi chỗ, xóa).
    pub fn missing(&self) -> bool { self.host.is_none() && !has_map(&self.dir()) }
    /// `.mflow/` cũ còn trong source sau khi đã chuyển dữ liệu ra ngoài.
    pub fn leftover(&self) -> Option<PathBuf> { if self.host.is_some() { return None; } self.data.as_ref().map(|_| self.root.join(".mflow")).filter(|d| has_map(d)) }
    pub fn to_json(&self) -> Value { self.raw.clone() }
    /// Cùng project, đọc source ở chỗ khác (worktree, bản clone).
    pub fn at(self, root: PathBuf) -> Self { Self { root, ..self } }
    fn owns(&self, dir: &Path, repo: Option<&Repo>) -> bool { self.root == dir || repo.is_some_and(|r| r.keys(dir).iter().any(|k| self.repo.contains(k))) }
}
fn has_map(dir: &Path) -> bool { dir.join("screens.yaml").exists() }

// ---------- repo ----------
/// Repo git chứa một thư mục. Đọc thẳng file trong .git nên không tốn tiến trình con.
struct Repo { top: PathBuf, ids: Vec<String> }
impl Repo {
    fn find(start: &Path) -> Option<Self> {
        let top = start.ancestors().find(|d| d.join(".git").exists())?;
        let git = top.join(".git");
        // Worktree: `.git` là file trỏ tới thư mục riêng, trong đó `commondir` trỏ về .git chung.
        let common = if git.is_dir() { git } else {
            let own = resolve(top, std::fs::read_to_string(&git).ok()?.strip_prefix("gitdir:")?.trim());
            std::fs::read_to_string(own.join("commondir")).map_or(own.clone(), |c| resolve(&own, c.trim()))
        };
        let mut ids = vec![std::fs::canonicalize(&common).unwrap_or(common.clone()).to_string_lossy().into_owned()];
        ids.extend(std::fs::read_to_string(common.join("config")).ok().and_then(|c| origin(&c)));
        Some(Self { top: top.into(), ids })
    }
    /// `<repo>#<thư mục con>`: monorepo có nhiều app thì mỗi app một project.
    fn keys(&self, dir: &Path) -> Vec<String> {
        if !dir.starts_with(&self.top) { return vec![]; }
        let sub = rel_path(&self.top, dir);
        self.ids.iter().map(|i| format!("{i}#{sub}")).collect()
    }
}
/// `git@github.com:a/b.git`, `https://user:token@github.com/a/b` → `github.com/a/b` (không giữ tài khoản, token).
fn origin(config: &str) -> Option<String> {
    let mut here = false;
    let url = config.lines().map(str::trim).find_map(|l| {
        if l.starts_with('[') { here = l == "[remote \"origin\"]"; return None; }
        l.split_once('=').filter(|(k, _)| here && k.trim() == "url").map(|(_, v)| v.trim().trim_matches('"').to_string())
    })?;
    let (scheme, rest) = url.split_once("://").map_or((false, url.as_str()), |(_, r)| (true, r));
    let host_end = rest.find('/').unwrap_or(rest.len());
    let rest = rest[..host_end].rfind('@').map_or(rest, |k| &rest[k + 1..]);
    let (host, path) = match rest.split_once(':') {
        // ssh://host:22/a/b: bỏ số cổng; host:a/b: dấu hai chấm là dấu ngăn.
        Some((h, p)) if !h.contains('/') => (h, if scheme { p.split_once('/').map_or("", |x| x.1) } else { p }),
        _ => rest.split_once('/').unwrap_or((rest, "")),
    };
    let s = format!("{host}/{}", path.trim_matches('/')).to_lowercase();
    Some(s.strip_suffix(".git").unwrap_or(&s).to_string())
}

// ---------- danh sách ----------
fn read() -> Vec<Value> {
    let f = config_dir().join("projects.json");
    std::fs::read_to_string(f).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).map(|v| v.arr("projects").to_vec()).unwrap_or_default()
}
/// Sửa danh sách; các luồng trong tiến trình này đi lần lượt.
fn change<T>(f: impl FnOnce(&mut Vec<Value>) -> Result<T>) -> Result<T> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    std::fs::create_dir_all(config_dir())?;
    let guard = crate::project::open_lock(&config_dir().join("projects.lock"));
    let _file = guard.filter(|f| f.lock().is_ok()); // app và CLI cùng sửa danh sách
    let (file, mut l) = (config_dir().join("projects.json"), read());
    // File có mà không đúng dạng: dừng, đừng ghi đè mất danh sách.
    if l.is_empty() && std::fs::read_to_string(&file).is_ok_and(|t| !t.trim().is_empty() && !serde_json::from_str::<Value>(&t).is_ok_and(|v| v["projects"].is_array())) { bail!("{}", trf!("{} is damaged. Fix or delete the file, then try again.", "{} bị hỏng. Sửa hoặc xóa file này rồi thử lại.", file.display())); }
    let out = f(&mut l)?;
    let tmp = config_dir().join(format!("projects.json.{}.tmp", std::process::id()));
    write_json(&tmp, &json!({ "projects": l }))?;
    std::fs::rename(tmp, file)?;
    Ok(out)
}
pub fn list_projects() -> Vec<Entry> {
    read().iter().filter_map(Entry::from_json).collect()
}
pub fn get_project(id: &str) -> Option<Entry> {
    list_projects().into_iter().find(|p| p.id == id)
}

/// Project ứng với một thư mục: source ở đâu, dữ liệu ở đâu.
pub struct Place { pub root: PathBuf, pub dir: PathBuf, pub entry: Option<Entry> }
fn place_in(l: &[Entry], repo: Option<&Repo>, d: &Path) -> Option<Place> {
    // Đã chuyển ra ngoài thì `.mflow/` còn sót trong các worktree không được dùng nữa.
    if let Some(e) = l.iter().filter(|e| e.data.is_some() && !e.missing()).find(|e| e.owns(d, repo)) { return Some(Place { root: d.into(), dir: e.dir(), entry: Some(e.clone()) }); }
    let dir = d.join(".mflow");
    has_map(&dir).then(|| Place { root: d.into(), dir, entry: l.iter().find(|e| e.data.is_none() && e.root == d).cloned() })
}
/// Đi ngược từ `start` lên tới thư mục thuộc một project.
pub fn locate(start: &Path) -> Option<Place> {
    let (start, l) = (absolute(start), list_projects());
    if let Some(e) = l.iter().find(|e| e.data.as_ref().is_some_and(|d| start.starts_with(d))) { return Some(Place { root: e.root.clone(), dir: e.dir(), entry: Some(e.clone()) }); }
    let repo = Repo::find(&start);
    start.ancestors().find_map(|d| place_in(&l, repo.as_ref(), d))
}
/// Project có đúng thư mục source này (không tìm lên thư mục cha).
pub fn place_at(root: &Path) -> Option<Place> {
    place_in(&list_projects(), Repo::find(root).as_ref(), root)
}
/// Thư mục dữ liệu của app có source ở `root`.
pub fn data_dir(root: &Path) -> PathBuf { place_at(root).map_or_else(|| root.join(".mflow"), |p| p.dir) }
/// Các project nằm bên trong `base` (gốc monorepo), kể cả khi `base` là worktree khác.
pub fn inside(base: &Path) -> Vec<Entry> {
    let repo = Repo::find(base);
    list_projects().into_iter().filter(|e| !e.missing()).filter_map(|mut e| {
        if e.root != base && e.root.starts_with(base) { return Some(e); }
        let r = repo.as_ref()?;
        let root = e.repo.iter().filter_map(|k| k.rsplit_once('#')).find(|(i, _)| r.ids.iter().any(|x| x == i)).map(|(_, sub)| resolve(&r.top, sub))?;
        (root != base && root.starts_with(base) && root.is_dir()).then(|| { e.root = root; e })
    }).collect()
}

/// Ghi vào thư mục dữ liệu để thêm lại project (kể cả từ bản clone khác) là thấy dữ liệu cũ.
fn write_card(e: &Value) -> Result<()> {
    let Some(dir) = e.str("data") else { return Ok(()) };
    let f = Path::new(dir).join("project.json");
    let mut card = std::fs::read_to_string(&f).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).filter(Value::is_object).unwrap_or_else(|| json!({}));
    for k in ["id", "name", "root", "repo"] { card[k] = e[k].clone(); }
    Ok(write_json(&f, &card)?)
}
fn forgotten(dir: &Path) -> Option<Value> {
    let (known, repo) = (list_projects(), Repo::find(dir));
    let cards = std::fs::read_dir(projects_dir()).into_iter().flatten().flatten().map(|d| d.path()).filter(|d| has_map(d) && !known.iter().any(|e| e.data.as_ref() == Some(d)));
    let cards: Vec<Value> = cards.filter_map(|d| { let mut v: Value = serde_json::from_str(&std::fs::read_to_string(d.join("project.json")).ok()?).ok()?; v["data"] = json!(d); Entry::from_json(&v).map(|_| v) }).collect();
    dir.ancestors().find_map(|d| cards.iter().find(|v| Entry::from_json(v).is_some_and(|e| e.owns(d, repo.as_ref()))).map(|v| { let mut v = v.clone(); v["root"] = json!(d); v }))
}

/// Thêm project chứa thư mục `dir`, hoặc đánh dấu vừa mở nếu đã có. Chọn worktree khác của project đã có: dùng source ở đó từ giờ.
pub fn add_project(dir: &Path) -> Result<Entry> {
    let abs = absolute(dir);
    if let Some(p) = locate(&abs) {
        return match p.entry {
            Some(e) => save(&e.id, |v| v["root"] = json!(p.root)),
            None => register(&p.root, None),
        };
    }
    let Some(mut v) = forgotten(&abs) else { bail!("{}", trf!("{} is not a project yet. Add the folder in the Meatro Flow app or run \"mflow init\" there.", "{} chưa phải là project. Thêm thư mục này trong app Meatro Flow hoặc chạy \"mflow init\" ở đó.", abs.display())) };
    v["addedAt"] = json!(now_iso());
    let id = v.str("id").unwrap_or("").to_string();
    change(|l| { l.push(v); Ok(()) })?;
    save(&id, |_| {})
}
/// Ghi một project mới vào danh sách. `data`: thư mục dữ liệu ngoài source.
pub(crate) fn register(root: &Path, data: Option<(&str, &Path)>) -> Result<Entry> {
    let id = data.map_or_else(|| new_id(root), |d| d.0.to_string());
    change(|l| {
        let mut v = json!({ "id": id, "name": base_name(root), "root": root, "addedAt": now_iso() });
        if let Some((_, d)) = data { v["data"] = json!(d); }
        l.push(v);
        Ok(())
    })?;
    save(&id, |_| {})
}
/// Cập nhật một mục: tên, dấu repo, giờ mở, và thay đổi của `f`.
pub(crate) fn save(id: &str, f: impl FnOnce(&mut Value)) -> Result<Entry> {
    change(|l| {
        let Some(v) = l.iter_mut().find(|x| x.str("id") == Some(id)) else { bail!("{}", trf!("No project {id} in the list.", "Không có project {id} trong danh sách.")) };
        f(v);
        let e = Entry::from_json(v).ok_or_else(|| crate::anyhow!("{}", tr!("projects.json is damaged", "projects.json hỏng")))?;
        if let Ok(p) = crate::project::load_from(&e.root, &e.dir()) { v["name"] = json!(p.app.name); }
        v["openedAt"] = json!(now_iso());
        if e.data.is_some() {
            let mut keys = e.repo.clone();
            if let Some(r) = Repo::find(&e.root) { for k in r.keys(&e.root) { if !keys.contains(&k) { keys.push(k); } } }
            v["repo"] = json!(keys);
            write_card(v)?;
        }
        Ok(Entry::from_json(v).unwrap())
    })
}
/// Id mới, không trùng project nào trong danh sách hay thư mục dữ liệu đã có.
pub(crate) fn new_id(root: &Path) -> String {
    let slug = slug(&base_name(root), '-');
    let id = format!("{}-{}", if slug.is_empty() { "app" } else { &slug }, &sha1_hex(root.to_string_lossy().as_ref())[..4]);
    let used = |i: &str| get_project(i).is_some() || projects_dir().join(i).exists();
    if !used(&id) { return id; }
    (2..).map(|n| format!("{id}-{n}")).find(|i| !used(i)).unwrap()
}
/// Các project khác cũng thuộc repo và thư mục này (bản clone từng thêm riêng).
pub(crate) fn twins(e: &Entry) -> Vec<Entry> {
    let Some(keys) = Repo::find(&e.root).map(|r| r.keys(&e.root)) else { return vec![] };
    list_projects().into_iter().filter(|x| x.id != e.id && x.data.is_none() && Repo::find(&x.root).is_some_and(|r| r.keys(&x.root).iter().any(|k| keys.contains(k)))).collect()
}
/// Bỏ khỏi danh sách; dữ liệu vẫn giữ nguyên.
pub fn remove_project(id_or_dir: &str) -> Result<Entry> {
    let abs = absolute(id_or_dir).to_string_lossy().into_owned();
    change(|l| {
        let Some(k) = l.iter().position(|x| x.str("id") == Some(id_or_dir) || x.str("root") == Some(&abs)) else { bail!("{}", trf!("No project {id_or_dir} in the list.", "Không có project {id_or_dir} trong danh sách.")) };
        Entry::from_json(&l.remove(k)).ok_or_else(|| crate::anyhow!("{}", tr!("projects.json is damaged", "projects.json hỏng")))
    })
}

#[cfg(test)]
mod tests {
    use super::origin;
    #[test]
    fn cung_repo_du_viet_url_kieu_nao() {
        for u in ["git@github.com:Team/App.git", "https://github.com/team/app", "https://me:tok@github.com/team/app.git/", "ssh://git@github.com:22/team/app.git"] {
            assert_eq!(origin(&format!("[core]\n\tbare = false\n[remote \"up\"]\n\turl = x\n[remote \"origin\"]\n\turl = {u}\n")).as_deref(), Some("github.com/team/app"), "{u}");
        }
        assert_eq!(origin("[remote \"up\"]\n\turl = a:b\n"), None);
    }
}
