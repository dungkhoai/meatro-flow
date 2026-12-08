---
description: Tích hợp Meatro Flow vào app Android/iOS/web đang mở - tạo .mflow/, thêm SDK, khai báo các màn hình và nút chuyển màn từ code.
argument-hint: "[android|ios|web] [app id hoặc url]"
disable-model-invocation: true
---

# Tích hợp Meatro Flow vào app này

Tham số người dùng đưa: `$ARGUMENTS` (có thể trống).

Mục tiêu: sau khi xong, `mflow validate --code` không còn lỗi, và mở được viewer thấy đủ các màn chính.
Trước khi bắt đầu chỉ đọc: `${CLAUDE_PLUGIN_ROOT}/skills/meatro-flow/SKILL.md`, `references/screens-yaml.md` và file của **đúng nền tảng**
(`references/android.md`, `ios.md` hoặc `web.md`). `references/mocks.md` chỉ đọc khi người dùng chọn mock API.
Không đọc các reference khác (chụp ảnh, task): chưa cần cho setup.

1. **Xác định nền tảng và app id.** Android: `applicationId` trong `app/build.gradle(.kts)`.
   iOS: `PRODUCT_BUNDLE_IDENTIFIER` trong project. Web (`package.json` có react/vue/svelte/angular/next...):
   URL dev server (cổng trong `vite.config`, script `dev`) hoặc staging. Có nhiều nền tảng hoặc không chắc thì hỏi.
   Đã có `.mflow/screens.yaml` thì không init lại, chuyển sang bước 3. Còn khối `screens:` trong đó (bản cũ)
   thì chạy `mflow split` để tách mỗi màn một file.
2. **Tạo .mflow:** `mflow init --platform <android|ios> --app-id <id> --name "<tên app>"`,
   web: `mflow init --platform web --url <http://localhost:5173> --name "<tên app>"`.
3. **Thêm SDK** (chỉ vài dòng, không phụ thuộc gì):
   - Android Compose: chép `${CLAUDE_PLUGIN_ROOT}/sdk/android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt`
     vào module app (giữ package `dev.meatroflow` hoặc đổi theo package của app).
   - iOS: thêm Swift package ở `${CLAUDE_PLUGIN_ROOT}/sdk/ios` (local package), hoặc chép
     `Sources/MeatroFlow/MeatroFlow.swift` vào target.
   - Web: chép `${CLAUDE_PLUGIN_ROOT}/sdk/web/meatroflow.js` (và `.d.ts` nếu TypeScript) vào `src/`.
     Cách gắn theo framework, seed qua query URL: `references/web.md`.
4. **Tìm các màn hình trong code.** Android: route của `NavHost`/`composable(...)`, Activity/Fragment,
   `@Composable fun *Screen`, dialog/bottom sheet có nội dung riêng. iOS: `NavigationStack`/`navigationDestination`,
   `.sheet`/`.fullScreenCover`, các `View` màn hình, UIViewController. Web: route trong React Router/
   `app/` hoặc `pages/` của Next/Nuxt/SvelteKit, `vue-router`, Angular `Routes`; modal/drawer có nội dung riêng.
   Route có trang riêng thì khai báo `deepLink: /đường-dẫn`.
   Liệt kê cho người dùng: id đề xuất, tên, file, nhóm. **Hỏi xác nhận danh sách trước khi sửa code hàng loạt.**
5. **Gắn id và khai báo.** Mỗi màn: `mflowScreen("<id>")` ở view gốc. Mỗi nút/tab/ô gây chuyển màn:
   `mflowAction("<id>")` và một dòng trong `actions:` với `to:` là màn đích. Mỗi màn một file
   `.mflow/screens/<id>.yaml`. Trên khoảng 30 màn thì chia thư mục con theo nhóm/module của code
   (`screens/<nhóm>/<id>.yaml`, tên thư mục snake_case; thư mục là `group` nên bỏ `group` trong file); ít hơn thì để phẳng.
   Làm theo từng nhóm: đọc code của nhóm → gắn id → viết file các màn của nhóm (và mock của chúng) → sang nhóm khác,
   không dựng cả bản đồ trong một lần ghi và không giữ code của mọi màn trong đầu cùng lúc. Màn cần đăng nhập hoặc dữ liệu:
   `requires:` + subflow trong `.mflow/subflows/` (hỏi tài khoản test, không tự bịa mật khẩu).
   Màn có deep link thì khai báo `deepLink`.
   Màn có nhánh UI khác nhau (empty view, error view, kết quả tìm rỗng, form lỗi): khai báo `states:` của màn
   (`requires`/`steps` + `ready`), gắn id cho phần tử riêng của từng nhánh. Liệt kê các trạng thái tìm được
   cùng danh sách màn ở bước 4 để người dùng chọn trạng thái nào cần chụp.
   Màn tải dữ liệu từ API: truyền trạng thái tải vào `mflowScreen(..., loading = ...)` (hoặc `ready:` nếu không
   dùng SDK) để không chụp lúc còn loading.
   **Đăng nhập / dữ liệu mẫu:** hỏi người dùng rồi chọn cho từng subflow: đăng nhập còn sau khi mở lại app →
   `keep: true`; được sửa code khởi động bản debug → `seed: true` + `MeatroFlow.seed` (nhanh nhất);
   dữ liệu ở backend → `shell:`. Chi tiết trong `references/screens-yaml.md` và `references/android.md` / `ios.md`.
   **Mock API** (hỏi người dùng có muốn chụp bằng dữ liệu cố định không; nên dùng khi màn gọi API): bật `app.mock`,
   gắn `apiBase(...)` của SDK vào chỗ tạo client API (bản debug), rồi **ngay lúc đọc code mỗi màn** viết file
   `.mflow/mocks/base/<METHOD> <path>.json` theo lời gọi API và model/DTO của màn đó; trạng thái cần dữ liệu khác
   (trống, lỗi) có bộ riêng + subflow `mock: true`. Không gọi API thật để lấy dữ liệu. Cách viết:
   `references/mocks.md`.
6. **Kiểm tra:** `mflow validate --code` (lần này cần xem toàn bộ), sửa đến hết lỗi. Báo các cảnh báo còn lại và lý do.
7. **Build & cài app cho job chụp:** hỏi lệnh build + cài app (vd `./gradlew installDebug`) rồi ghi vào `app.build`.
8. Kết thúc: tóm tắt số màn/nút đã khai báo, đề xuất `/meatro-flow:capture` để chụp lần đầu
   (cần thiết bị, sẽ xóa dữ liệu app) và `/meatro-flow:viewer` để xem sơ đồ.
