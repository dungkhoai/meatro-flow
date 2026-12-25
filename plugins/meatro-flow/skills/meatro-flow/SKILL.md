---
name: meatro-flow
description: Giữ bản đồ màn hình Meatro Flow khớp với code app Android/iOS native hoặc app web. Dùng khi tạo, sửa, đổi tên hoặc xóa một màn hình, trang/route, dialog, bottom sheet, modal; khi thêm hoặc đổi nút, tab, ô danh sách gây chuyển màn; khi đổi navigation, deep link, điều kiện vào màn (đăng nhập, dữ liệu); khi người dùng báo lỗi hoặc muốn ghi chú trên một màn hình; khi cần chụp lại ảnh màn hình, mở app tới một màn, hoặc hỏi "màn X vào từ đâu". Chỉ áp dụng cho app đã có project Meatro Flow - code có mflowScreen/mflowAction, repo có .mflow/, hoặc lệnh `mflow where` in ra thư mục.
---

# Meatro Flow

1. Chạy `mflow where` trong repo để biết thư mục dữ liệu của project.
   - Báo chưa thuộc project nào: app này không dùng Meatro Flow, bỏ qua skill và làm tiếp việc đang làm. Người dùng
     đang muốn tích hợp thì chỉ `/meatro-flow:setup`.
   - Báo chưa có lệnh `mflow`: đưa người dùng link cài app trong thông báo, không tự cài.
2. Chạy `mflow guide overview` và làm theo. Đọc một lần mỗi phiên, trước khi sửa màn hình hay bản đồ.
3. Mục khác chỉ đọc khi cần tới:

| Việc | Lệnh |
| --- | --- |
| Cú pháp file màn, trạng thái, subflow | `mflow guide screens-yaml` |
| Mẫu code gắn id | `mflow guide android`, `ios` hoặc `web` |
| Mock API | `mflow guide mocks` |
| Chụp ảnh, đọc lỗi, màn chập chờn | `mflow guide capture` |
| Sửa task được giao | `mflow guide tasks` |

Phiên này có tool MCP của Meatro Flow (`find_screens`, `show_screen`, `capture`…) thì dùng tool thay cho lệnh, và lấy hướng dẫn bằng
tool `guide`.
