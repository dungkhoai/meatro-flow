---
description: Tóm tắt tình trạng Meatro Flow của app - task đang mở/chờ QC, màn cần chụp lại, lỗi đường đi ở lượt chạy gần nhất, cảnh báo của bản đồ màn hình.
disable-model-invocation: true
---

# Tình trạng màn hình và task

Chạy `mflow status` (đọc dữ liệu, không điều khiển thiết bị). Lệnh in sẵn bản tóm tắt gọn: lượt chụp gần nhất và
màn lỗi, task chờ QC, task đang mở, màn cần chụp lại kèm lý do, lỗi của bản đồ. Không chạy `mflow graph`,
`notes --json` hay `runs --json` để tổng hợp (in dữ liệu của cả project). Cần chi tiết một màn lỗi thì
`mflow runs <R-id>` hoặc `mflow show <màn>`.

Trả lời ngắn, theo thứ tự ưu tiên:

1. Lỗi đường đi ở lượt gần nhất (màn nào, kẹt ở nút nào).
2. Task chờ QC (review) và task đang mở, theo màn, kèm người báo.
3. Màn cần chụp lại và lý do.
4. Lỗi/cảnh báo của `validate --code`.

Cuối cùng gợi ý lệnh tiếp theo phù hợp: `/meatro-flow:fix next`, `/meatro-flow:capture`, `/meatro-flow:viewer`.
