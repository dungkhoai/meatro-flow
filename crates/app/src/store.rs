//! Tùy chọn của app trên máy này (giao diện, tên người dùng, project mở gần nhất): `~/.config/meatro-flow/app-r.json`.
use mflow_core::registry::config_dir;
use mflow_core::util::{Json, write_json};
use serde_json::{Value, json};

pub struct Store(Value);
impl Store {
    pub fn open() -> Self {
        let v = std::fs::read_to_string(config_dir().join("app-r.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).filter(Value::is_object);
        Self(v.unwrap_or_else(|| json!({})))
    }
    pub fn str(&self, k: &str) -> Option<&str> { self.0.str(k) }
    pub fn f32(&self, k: &str, default: f32) -> f32 { self.0.f64(k).map_or(default, |v| v as f32) }
    pub fn list(&self, k: &str) -> Vec<String> { self.0.arr(k).iter().filter_map(|x| x.as_str().map(str::to_string)).collect() }
    pub fn set(&mut self, k: &str, v: impl Into<Value>) {
        let v = v.into();
        if self.0.get(k) == Some(&v) { return; }
        self.0[k] = v;
        if let Err(e) = write_json(&config_dir().join("app-r.json"), &self.0) { eprintln!("{}", trf!("Could not save settings: {e}", "Không lưu được tùy chọn: {e}")); }
    }
}
