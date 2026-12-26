# Việc cần port sang bản web

Bản web (`viewer-src/`) đang ngang bản Rust ở v0.6.0. Từ đó về sau chỉ làm bản Rust; thay đổi nào web cũng cần thì ghi vào đây.
Quy tắc đầy đủ ở [CLAUDE.md](CLAUDE.md).

Mỗi mục một dòng, mục mới ở trên cùng:

`- [ ] YYYY-MM-DD · lỗi|tính năng · trang · app giờ làm gì, web đang thế nào · file bên Rust`

## Cần port

- [ ] 2026-12-26 · tính năng · mọi trang · app mặc định tiếng Anh, đổi Anh/Việt ngay ở thanh trạng thái; web chỉ có tiếng Việt và thông báo lỗi từ server hiện theo ngôn ngữ đã chọn (mặc định tiếng Anh) nên đang lẫn hai thứ tiếng. `/api/help` đang cố định tiếng Việt cho web, khi port thì trả theo ngôn ngữ · `crates/core/src/lang.rs`, `crates/core/src/http.rs`, `crates/app/src/frame.rs`

## Khác nhau có chủ ý, không port

- Kéo thả thư mục source để tạo project: trình duyệt không cho biết đường dẫn thật, web dùng hộp duyệt thư mục.
- Bật chế độ host từ `mflow serve`: đường kết nối do app giữ, app phải đang mở.

## Đã port

(chưa có)
