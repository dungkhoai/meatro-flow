//! Hướng dẫn cho agent. Nội dung lấy thẳng từ skill/ để chỉ có một bản gốc; tài liệu viết theo lệnh CLI `mflow …`,
//! nên bản cho MCP có bảng đổi sang tool ở đầu mục chính.
use crate::kit::{cli_file, sdk_dir, skill};
use crate::{Result, bail};
use regex::Regex;

pub const TOPICS: [(&str, &str); 9] = [
    ("overview", "main rules for adding or changing screens, buttons, states and mocks; read this first"),
    ("setup", "integrate into an app that has no project yet"),
    ("screens-yaml", "full syntax of the screen map"),
    ("mocks", "writing API mocks"),
    ("android", "Android code samples"),
    ("ios", "iOS code samples"),
    ("web", "web code samples"),
    ("capture", "capturing, reading failures, flaky screens"),
    ("tasks", "fixing an assigned task"),
];

/// Tài liệu gốc viết theo `.mflow/` trong repo (bản cũ); ở đây dữ liệu nằm ngoài source nên đổi thành đường dẫn trong thư mục dữ liệu.
fn place(cli: bool) -> &'static str {
    if cli { "> The paths `screens/…`, `subflows/…`, `mocks/…`, `runs/…` below are relative to the project's data folder: `mflow where` prints it. The folder is outside the source code, shared by every worktree of the repo, and not committed.\n\n" }
    else { "> The paths `screens/…`, `subflows/…`, `mocks/…`, `runs/…` below are relative to the project's data folder (first line of `project_status`). The folder is outside the source code, shared by every worktree of the repo, and not committed. Read and edit it with `read_file` and `write_file`.\n\n" }
}

fn table() -> String {
    format!(r#"> You are using Meatro Flow through MCP. The docs are written for the `mflow` command; use the matching tool:
>
> | In the docs | Tool |
> |---|---|
> | `mflow init` | `init_project` |
> | `mflow show X`, `mflow path X` | `show_screen` (add `image: true` to see the image) |
> | `grep`/`ls` in `screens/` | `find_screens` |
> | open, edit, create, delete `screens/…`, `subflows/…`, `mocks/…` files | `read_file`, `write_file` |
> | `mflow validate [screen] --code` | `validate` |
> | `mflow capture …` (`--stale`, `--all`, `--build`, `--dry-run`) | `capture`, then `wait` |
> | `mflow runs R-…`, `mflow diff X` | `get_run`, `diff_screen` |
> | `mflow note`, `mflow notes`, `mflow task`, `mflow next`, `mflow resolve` | `create_task`, `list_tasks`, `get_task`, `resolve_task` |
> | `mflow status` | `project_status` |
> | "ask the user" | `ask_user` (shown in the app), or ask in the chat if the user is there |
>
> Permission to capture: the app asks the user when you call `capture`, you do not need to ask as well.
> Commands without a tool (`split`, `open`, `mock record`): run `"{}" <command> --dir <app folder>`.
> SDK to copy into the app: `{}`.

"#, cli_file(), sdk_dir().display())
}

/// cli: bản cho người đọc bằng `mflow guide`.
pub fn read_guide(topic: &str, cli: bool) -> Result<String> {
    let text = match topic {
        "overview" => skill("SKILL.md"),
        t if TOPICS.iter().any(|(k, _)| *k == t) => skill(&format!("references/{t}.md")),
        _ => bail!("No topic \"{topic}\". Available: {}.", TOPICS.map(|t| t.0).join(", ")),
    };
    let mut s = text.unwrap_or_default().replace("\r\n", "\n");
    let mut re = |pat: &str, to: &str| s = Regex::new(pat).unwrap().replace_all(&s, to).into_owned();
    re(r"`(?:references/)?(overview|screens-yaml|mocks|android|ios|web|capture|tasks)\.md`", "`guide(\"$1\")`");
    re(r"references/(overview|screens-yaml|mocks|android|ios|web|capture|tasks)\.md", "guide(\"$1\")");
    re(r"`\.mflow/`", "the data folder");
    re(r"\.mflow/", "");
    re(r"Create \.mflow:", "Create the project:");
    re(r"committed with the\s+(?:code|repo)", "shared by every worktree");
    re(r" before committing\.", ".");
    if cli { re(r#"guide\("([\w-]+)"\)"#, "mflow guide $1"); }
    let s = s.replace("{SDK}", &sdk_dir().to_string_lossy());
    let s = if matches!(topic, "android" | "ios") { s } else { place(cli).to_string() + &s };
    Ok(if !cli && matches!(topic, "overview" | "setup") { table() + &s } else { s })
}
