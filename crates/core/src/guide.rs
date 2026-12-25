//! Hướng dẫn cho agent. Nội dung lấy thẳng từ skill/ để chỉ có một bản gốc; tài liệu viết theo lệnh CLI `mflow …`,
//! nên bản cho MCP có bảng đổi sang tool ở đầu mục chính.
use crate::kit::{cli_file, command_doc, sdk_dir, skill};
use crate::{Result, bail};
use regex::Regex;

pub const TOPICS: [(&str, &str); 9] = [
    ("overview", "quy tắc chính khi thêm/sửa màn, nút, trạng thái, mock; đọc trước tiên"),
    ("setup", "tích hợp vào app chưa có project"),
    ("screens-yaml", "cú pháp đầy đủ của bản đồ màn hình"),
    ("mocks", "viết mock API"),
    ("android", "mẫu code Android"),
    ("ios", "mẫu code iOS"),
    ("web", "mẫu code web"),
    ("capture", "chụp ảnh, đọc lỗi, chập chờn"),
    ("tasks", "sửa task được giao"),
];

/// Tài liệu gốc viết theo `.mflow/` trong repo (bản cũ); ở đây dữ liệu nằm ngoài source nên đổi thành đường dẫn trong thư mục dữ liệu.
fn place(cli: bool) -> &'static str {
    if cli { "> Các đường dẫn `screens/…`, `subflows/…`, `mocks/…`, `runs/…` bên dưới tính từ thư mục dữ liệu của project: `mflow where` in ra. Thư mục này nằm ngoài source code, mọi worktree của repo dùng chung, và không commit.\n\n" }
    else { "> Các đường dẫn `screens/…`, `subflows/…`, `mocks/…`, `runs/…` bên dưới tính từ thư mục dữ liệu của project (dòng đầu của `project_status`). Thư mục này nằm ngoài source code, mọi worktree của repo dùng chung, và không commit. Đọc và sửa bằng `read_file`, `write_file`.\n\n" }
}

fn table() -> String {
    format!(r#"> Bạn đang dùng Meatro Flow qua MCP. Tài liệu viết theo lệnh `mflow`; dùng tool tương ứng:
>
> | Trong tài liệu | Tool |
> |---|---|
> | `mflow init` | `init_project` |
> | `mflow show X`, `mflow path X` | `show_screen` (thêm `image: true` để xem ảnh) |
> | `grep`/`ls` trong `screens/` | `find_screens` |
> | mở, sửa, tạo, xóa file `screens/…`, `subflows/…`, `mocks/…` | `read_file`, `write_file` |
> | `mflow validate [màn] --code` | `validate` |
> | `mflow capture …` (`--stale`, `--all`, `--build`, `--dry-run`) | `capture`, rồi `wait` |
> | `mflow runs R-…`, `mflow diff X` | `get_run`, `diff_screen` |
> | `mflow note`, `mflow notes`, `mflow task`, `mflow next`, `mflow resolve` | `create_task`, `list_tasks`, `get_task`, `resolve_task` |
> | `mflow status` | `project_status` |
> | "hỏi người dùng" | `ask_user` (hiện trên app), hoặc hỏi trong khung chat nếu người dùng đang ở đó |
>
> Xin phép chụp: app tự hỏi người dùng khi bạn gọi `capture`, không cần hỏi thêm.
> Lệnh chưa có tool (`split`, `open`, `mock record`): chạy `"{}" <lệnh> --dir <thư mục app>`.
> SDK để chép vào app: `{}`.

"#, cli_file(), sdk_dir().display())
}

/// cli: bản cho người đọc bằng `mflow guide`.
pub fn read_guide(topic: &str, cli: bool) -> Result<String> {
    let text = match topic {
        "overview" => skill("SKILL.md"),
        "setup" => command_doc("setup/SKILL.md"),
        t if TOPICS.iter().any(|(k, _)| *k == t) => skill(&format!("references/{t}.md")),
        _ => bail!("Không có mục \"{topic}\". Có: {}.", TOPICS.map(|t| t.0).join(", ")),
    };
    let mut s = text.unwrap_or_default().replace("\r\n", "\n");
    let mut re = |pat: &str, to: &str, all: bool| {
        let r = Regex::new(pat).unwrap();
        s = if all { r.replace_all(&s, to) } else { r.replace(&s, to) }.into_owned();
    };
    re(r"\A---\n(?s:.*?)\n---\n+", "", false);
    re(r"<!-- mflow-cli -->(?s:.*?)<!-- /mflow-cli -->\n*", "", false);
    re(r"(?m)^Lệnh `mflow` có sẵn khi plugin(?s:.*?)\(cùng tham số\)\.\n*", "", false);
    re(r"(?m)^Tham số người dùng đưa: `\$ARGUMENTS`.*\n+", "", false);
    re(r"\$\{CLAUDE_PLUGIN_ROOT\}/skills/meatro-flow/SKILL\.md", "guide(\"overview\")", true);
    re(r"\$\{CLAUDE_PLUGIN_ROOT\}/skills/meatro-flow/", "", true);
    re(r"`(?:references/)?(screens-yaml|mocks|android|ios|web|capture|tasks)\.md`", "`guide(\"$1\")`", true);
    re(r"references/(screens-yaml|mocks|android|ios|web|capture|tasks)\.md", "guide(\"$1\")", true);
    re(r"`/meatro-flow:capture`", if cli { "`mflow capture`" } else { "tool `capture`" }, true);
    re(r"`/meatro-flow:viewer`", "app Meatro Flow", true);
    re(r"`\.mflow/`", "thư mục dữ liệu", true);
    re(r"\.mflow/", "", true);
    re(r"Tạo \.mflow:", "Tạo project:", true);
    re(r"commit cùng\s+(?:code|repo)", "dùng chung cho mọi worktree", true);
    re(r" trước khi commit\.", ".", true);
    if cli { re(r#"guide\("([\w-]+)"\)"#, "mflow guide $1", true); }
    let s = s.replace("${CLAUDE_PLUGIN_ROOT}/sdk", &sdk_dir().to_string_lossy());
    let s = if matches!(topic, "android" | "ios") { s } else { place(cli).to_string() + &s };
    Ok(if !cli && matches!(topic, "overview" | "setup") { table() + &s } else { s })
}
