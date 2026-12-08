---
description: Sửa một task/ghi chú trên màn hình (N-1) hoặc task tiếp theo - lấy vị trí code, ảnh vùng lỗi, sửa, chụp lại, báo đã sửa.
argument-hint: "[N-id | next]"
disable-model-invocation: true
---

# Sửa task trên màn hình

Task: `$ARGUMENTS` (trống hoặc `next` = task tiếp theo).

Làm theo `${CLAUDE_PLUGIN_ROOT}/skills/meatro-flow/references/tasks.md` (mục "Sửa task được giao"). Trống hoặc `next`: `mflow next`.
Không còn task mở thì báo và dừng. Chụp lại cần thiết bị và người dùng đồng ý (xóa dữ liệu app).
