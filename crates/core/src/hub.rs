//! Trao đổi giữa agent (qua MCP) và người dùng (trên app/viewer), mỗi project một luồng tin.
//!
//! - `message`: người dùng nhắn agent, hoặc agent báo cho người dùng
//! - `task`: người dùng giao một task (N-1) cho agent
//! - `question`: agent hỏi, người dùng trả lời trên app
//! - `approval`: agent xin chụp trên thiết bị (xóa dữ liệu app), người dùng chọn máy hoặc từ chối
//!
//! Tin của người dùng: new → delivered (agent đã nhận). Câu hỏi/xin phép: pending → answered | declined.
//! Lưu ở <configDir>/agent/<project>.json để tắt app mở lại không mất việc đã giao.
use crate::proc::Signal;
use crate::util::*;
use crate::{Result, bail};
use serde_json::{Map, Value, json};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

const KEEP: usize = 200;
const CLIENT_TTL: Duration = Duration::from_secs(600); // agent im lặng quá 10 phút thì coi như đã ngắt

#[derive(Default)]
struct Thread { seq: u64, messages: Vec<Value> }
struct Client { project: String, name: String, at: String, seen: Instant, waiting: bool }
#[derive(Default)]
struct Inner { threads: HashMap<String, Thread>, clients: Vec<Client>, allowed: HashMap<String, String> }

/// Gọi khi có tin mới hoặc tin đổi trạng thái: (project, tin).
pub type OnMessage = Arc<dyn Fn(&str, &Value) + Send + Sync>;
pub struct Hub { dir: PathBuf, on: Option<OnMessage>, i: Mutex<Inner>, cv: Condvar }

impl Hub {
    pub fn new(dir: PathBuf, on: Option<OnMessage>) -> Self { Self { dir, on, i: Mutex::default(), cv: Condvar::new() } }
    fn thread<'a>(&self, i: &'a mut MutexGuard<Inner>, project: &str) -> &'a mut Thread {
        i.threads.entry(project.into()).or_insert_with(|| {
            let d: Value = std::fs::read_to_string(self.dir.join(format!("{project}.json"))).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            // Số job chỉ có nghĩa trong một phiên app.
            let messages = d.arr("messages").iter().cloned().map(|mut m| { if let Some(o) = m.as_object_mut() { o.shift_remove("job"); } m }).collect();
            Thread { seq: d.f64("seq").unwrap_or(0.0) as u64, messages }
        })
    }
    fn save(&self, i: &mut MutexGuard<Inner>, project: &str) -> Result<()> {
        let t = self.thread(i, project);
        let over = t.messages.len().saturating_sub(KEEP);
        t.messages.drain(..over);
        let tmp = self.dir.join(format!("{project}.json.tmp"));
        write_json(&tmp, &json!({ "seq": t.seq, "messages": t.messages }))?;
        std::fs::rename(&tmp, self.dir.join(format!("{project}.json")))?;
        self.cv.notify_all();
        Ok(())
    }
    fn tell(&self, project: &str, m: &Value) { if let Some(f) = &self.on { f(project, m) } }
    fn add(&self, project: &str, body: Value) -> Result<Value> {
        let mut i = self.i.lock().unwrap();
        let t = self.thread(&mut i, project);
        t.seq += 1;
        let mut m = Map::from_iter([("id".to_string(), json!(format!("M-{}", t.seq))), ("at".to_string(), json!(now_iso()))]);
        m.extend(compact(body).as_object().cloned().unwrap_or_default());
        let m = Value::Object(m);
        t.messages.push(m.clone());
        self.save(&mut i, project)?;
        drop(i);
        self.tell(project, &m);
        Ok(m)
    }
    /// Kiểm tra bằng `ok` và sửa trong cùng một lần khóa, để hai người không cùng trả lời một câu hỏi.
    fn change(&self, project: &str, id: &str, ok: impl FnOnce(&Value) -> Result<()>, patch: Value) -> Result<Value> {
        let mut i = self.i.lock().unwrap();
        let Some(m) = self.thread(&mut i, project).messages.iter_mut().find(|m| m.str("id") == Some(id)) else { bail!("{}", trf!("No message {id}.", "Không có tin {id}.")) };
        ok(m)?;
        for (k, v) in patch.as_object().into_iter().flatten() { m[k] = v.clone(); }
        let m = m.clone();
        self.save(&mut i, project)?;
        drop(i);
        self.tell(project, &m);
        Ok(m)
    }

    pub fn get(&self, project: &str, id: &str) -> Option<Value> { self.thread(&mut self.i.lock().unwrap(), project).messages.iter().find(|m| m.str("id") == Some(id)).cloned() }
    pub fn list(&self, project: &str) -> Vec<Value> { let mut i = self.i.lock().unwrap(); let m = &self.thread(&mut i, project).messages; m[m.len().saturating_sub(100)..].to_vec() }
    pub fn pending(&self, project: &str) -> Vec<Value> { self.thread(&mut self.i.lock().unwrap(), project).messages.iter().filter(|m| m.str("status") == Some("pending")).cloned().collect() }
    pub fn update(&self, project: &str, id: &str, patch: Value) -> Result<Value> { self.change(project, id, |_| Ok(()), patch) }

    /// Người dùng nhắn hoặc giao task cho agent.
    pub fn send(&self, project: &str, text: &str, task: Option<&str>, screen: Option<&str>) -> Result<Value> {
        let (text, task) = (text.trim(), task.filter(|t| !t.is_empty()));
        if text.is_empty() && task.is_none() { bail!("{}", tr!("The text is required.", "Cần nội dung.")); }
        if let Some(t) = task && let Some(m) = self.thread(&mut self.i.lock().unwrap(), project).messages.iter().find(|m| m.str("kind") == Some("task") && m.str("task") == Some(t) && m.str("status") == Some("new")) { return Ok(m.clone()); }
        self.add(project, json!({ "from": "user", "kind": if task.is_some() { "task" } else { "message" }, "text": text, "task": task, "screen": screen.filter(|s| !s.is_empty()), "status": "new" }))
    }
    /// Agent hỏi hoặc xin phép.
    pub fn ask(&self, project: &str, m: Value) -> Result<Value> {
        let mut b = json!({ "from": "agent", "status": "pending" });
        for (k, v) in m.as_object().into_iter().flatten() { b[k] = v.clone(); }
        self.add(project, b)
    }
    /// Agent báo tin, không cần trả lời.
    pub fn notify(&self, project: &str, m: Value) -> Result<Value> {
        let mut b = json!({ "from": "agent", "kind": "message" });
        for (k, v) in m.as_object().into_iter().flatten() { b[k] = v.clone(); }
        self.add(project, b)
    }
    pub fn answer(&self, project: &str, id: &str, answer: &str, decline: bool) -> Result<Value> {
        let text = answer.trim();
        self.change(project, id, |m| {
            if m.str("status") != Some("pending") { bail!("{}", trf!("{id} has already been answered.", "{id} đã được trả lời.")); }
            if !decline && text.is_empty() { bail!("{}", tr!("An answer is required.", "Cần câu trả lời.")); }
            Ok(())
        }, json!({ "status": if decline { "declined" } else { "answered" }, "answer": (!text.is_empty()).then_some(text), "answeredAt": now_iso() }))
    }
    /// Thu hồi tin chưa được agent nhận.
    pub fn withdraw(&self, project: &str, id: &str) -> Result<Value> {
        self.change(project, id, |m| if m.str("from") != Some("user") || m.str("status") != Some("new") { bail!("{}", tr!("The agent already picked up this message, so it cannot be withdrawn.", "Agent đã nhận tin này, không thu hồi được.")) } else { Ok(()) }, json!({ "status": "withdrawn" }))
    }

    /// Chờ tới khi `check` trả về giá trị, hết giờ, hoặc client ngắt kết nối (None).
    fn wait<T>(&self, limit: Duration, signal: &Signal, mut check: impl FnMut(&mut MutexGuard<Inner>) -> Result<Option<T>>) -> Result<Option<T>> {
        let end = Instant::now() + limit;
        let mut i = self.i.lock().unwrap();
        loop {
            if signal.aborted() { return Ok(None); }
            if let Some(v) = check(&mut i)? { return Ok(Some(v)); }
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() { return Ok(None); }
            i = self.cv.wait_timeout(i, left.min(Duration::from_millis(50))).unwrap().0;
        }
    }
    pub fn wait_answer(&self, project: &str, id: &str, limit: Duration, signal: &Signal) -> Result<Option<Value>> {
        self.wait(limit, signal, |i| match self.thread(i, project).messages.iter().find(|m| m.str("id") == Some(id)) {
            None => bail!("{}", trf!("No message {id}.", "Không có tin {id}.")),
            Some(m) => Ok((m.str("status") != Some("pending")).then(|| m.clone())),
        })
    }
    /// Lấy mọi tin mới của người dùng (đánh dấu đã nhận). Chưa có thì chờ.
    pub fn take_new(&self, project: &str, limit: Duration, signal: &Signal) -> Result<Vec<Value>> {
        let l = self.wait(limit, signal, |i| {
            let mut got = vec![];
            for m in self.thread(i, project).messages.iter_mut().filter(|m| m.str("from") == Some("user") && m.str("status") == Some("new")) {
                (m["status"], m["deliveredAt"]) = (json!("delivered"), json!(now_iso()));
                got.push(m.clone());
            }
            if got.is_empty() { return Ok(None); }
            self.save(i, project)?;
            Ok(Some(got))
        })?.unwrap_or_default();
        for m in &l { self.tell(project, m); }
        Ok(l)
    }

    /// Máy được chụp không cần hỏi lại, chỉ trong phiên app này.
    pub fn allowed(&self, project: &str) -> Option<String> { self.i.lock().unwrap().allowed.get(project).cloned() }
    pub fn allow(&self, project: &str, device: Option<&str>) {
        let a = &mut self.i.lock().unwrap().allowed;
        match device { Some(d) => { a.insert(project.into(), d.into()); } None => { a.remove(project); } }
    }

    pub fn seen(&self, project: &str, name: &str, waiting: bool) {
        let c = &mut self.i.lock().unwrap().clients;
        c.retain(|c| c.project != project || c.name != name);
        c.push(Client { project: project.into(), name: name.into(), at: now_iso(), seen: Instant::now(), waiting });
    }
    pub fn clients(&self, project: &str) -> Vec<Value> {
        let c = &mut self.i.lock().unwrap().clients;
        c.retain(|c| c.seen.elapsed() < CLIENT_TTL);
        c.iter().filter(|c| c.project == project).map(|c| json!({ "name": c.name, "lastSeen": c.at, "waiting": c.waiting })).collect()
    }
}
