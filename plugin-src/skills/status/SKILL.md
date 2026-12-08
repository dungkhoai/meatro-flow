---
description: Tóm tắt tình trạng Meatro Flow của app - task đang mở/chờ QC, màn cần chụp lại, lỗi đường đi ở lượt chạy gần nhất, cảnh báo của bản đồ màn hình.
disable-model-invocation: true
---

# Tình trạng màn hình và task

Chạy (đọc dữ liệu, không điều khiển thiết bị):

- `mflow validate --code --json`
- `mflow notes --json`
- `mflow runs --json` rồi `mflow runs <R-id mới nhất> --json`
- `mflow graph` (chỉ cần trường `stale` và `lastResult` của từng màn)

Trả lời ngắn, theo thứ tự ưu tiên:

1. Lỗi đường đi ở lượt gần nhất (màn nào, kẹt ở nút nào).
2. Task chờ QC (review) và task đang mở, theo màn, kèm người báo.
3. Màn cần chụp lại và lý do.
4. Lỗi/cảnh báo của `validate --code`.

Cuối cùng gợi ý lệnh tiếp theo phù hợp: `/meatro-flow:fix next`, `/meatro-flow:capture`, `/meatro-flow:viewer`.
