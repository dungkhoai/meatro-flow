//! Bộ kit đi kèm (mẫu .mflow, viewer web, hướng dẫn, SDK). Nhúng sẵn trong file chạy nên chỉ cần chép một file là dùng được;
//! thứ gì cần nằm trên đĩa (SDK để chép vào app) thì giải ra thư mục dữ liệu khi cần.
use include_dir::{Dir, include_dir};
use std::path::PathBuf;
use std::sync::LazyLock;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub static TEMPLATES: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../templates");
pub static VIEWER: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../viewer");
static SKILL: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../skill/meatro-flow");
static COMMANDS: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../plugin-src/skills");
static SDK: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../sdk");

pub fn skill(file: &str) -> Option<&'static str> {
    SKILL.get_file(file)?.contents_utf8()
}
pub fn command_doc(file: &str) -> Option<&'static str> {
    COMMANDS.get_file(file)?.contents_utf8()
}

/// Thư mục dữ liệu của app trên máy này.
pub fn data_dir() -> PathBuf {
    let env = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    env("MFLOW_DATA_DIR").unwrap_or_else(|| {
        if cfg!(windows) { env("LOCALAPPDATA").unwrap_or_else(std::env::temp_dir).join("meatro-flow") }
        else { env("XDG_DATA_HOME").unwrap_or_else(|| crate::registry::home().join(".local/share")).join("meatro-flow") }
    })
}

/// SDK trên đĩa: của repo nguồn khi đang phát triển, còn lại là bản nhúng được giải ra (một lần mỗi phiên bản).
pub fn sdk_dir() -> PathBuf {
    static DIR: LazyLock<PathBuf> = LazyLock::new(|| {
        let dir = data_dir().join(format!("sdk-{VERSION}"));
        if !dir.join(".ok").exists() && std::fs::create_dir_all(&dir).is_ok() && SDK.extract(&dir).is_ok() { let _ = std::fs::write(dir.join(".ok"), ""); }
        dir
    });
    DIR.clone()
}

/// File `mflow` để chỉ cho agent chạy lệnh. App desktop đặt MFLOW_CLI vì file chạy của nó là app, không phải CLI.
pub fn cli_file() -> String {
    std::env::var("MFLOW_CLI").ok().or_else(|| std::env::current_exe().ok().map(|p| p.to_string_lossy().into_owned())).unwrap_or_else(|| "mflow".into())
}
