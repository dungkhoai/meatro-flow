# Quy tắc khi làm việc trong repo này

## Tập trung vào bản Rust, bản web port sau

- Mọi tính năng mới và sửa lỗi làm ở bản Rust (`crates/`). Không sửa bản web (`viewer-src/`, `viewer/`), trừ khi người dùng yêu cầu.
- Sửa lỗi hoặc thêm, đổi, bỏ tính năng ở bản Rust mà bản web cũng cần: ghi một mục vào [port-todo-web.md](port-todo-web.md),
  trong cùng commit với thay đổi đó.
- Không cần ghi khi bản web không bị ảnh hưởng: phần chỉ có ở app desktop (cửa sổ, đóng gói), CLI, MCP, hoặc sửa trong
  `crates/core` mà bản web dùng chung nên có luôn.
- Đổi API trong `crates/core/src/http.rs` hoặc `web.rs` thì bản web hiện tại vẫn phải chạy được.
- Khi người dùng yêu cầu port web: làm theo `port-todo-web.md`, xong mục nào chuyển mục đó xuống phần "Đã port".
