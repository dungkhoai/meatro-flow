# Cú pháp .mflow/screens.yaml

```yaml
app:
  id: com.example.shop      # applicationId (Android) hoặc bundle id (iOS). Bắt buộc.
  name: Shop                # tên hiển thị trên viewer
  platform: android         # android | ios
  root: home                # màn hiện ra đầu tiên khi mở app (sau splash). Bắt buộc.
  clearState: true          # xóa dữ liệu app trước mỗi lần chạy (mặc định true)
  build: ./gradlew installDebug   # lệnh build + cài app, chạy khi capture --build hoặc job từ viewer/--watch
  # platform: web + url: https://staging.example.com   → app web, chụp song song nhiều trình duyệt headless
  shotIgnore:               # vùng bỏ qua khi so ảnh, tỉ lệ 0..1 (mặc định: thanh trạng thái)
    - { x: 0, y: 0, w: 1, h: 0.045 }
  shotThreshold: 0.001      # tỉ lệ pixel khác tối thiểu để thành phiên bản mới
  keepVersions: 30          # số phiên bản ảnh giữ lại mỗi màn

subflows:                   # flow Maestro dùng chung, đường dẫn tính từ .mflow/
  login:
    file: subflows/login.yaml
    description: Đăng nhập tài khoản test, kết thúc ở màn home

screens:
  <id>:                     # snake_case; code gắn screen_<id> vào view gốc
    name: Thanh toán        # tên người dùng gọi
    group: Mua hàng         # nhóm/tab/module, để lọc và tô trên viewer
    description: ...        # tùy chọn
    files:                  # file code dựng nên màn (dùng cho --changed và validate --code)
      - app/src/main/java/.../CheckoutScreen.kt
    requires: [login]       # subflow chạy ngay sau launchApp khi đường đi qua màn này
    deepLink: shop://checkout   # có deep link thì mflow mở thẳng, không bấm qua nhiều màn
    shotIgnore:             # vùng nội dung tự đổi của riêng màn này (giờ, banner chạy, số ngẫu nhiên)
      - { x: 0, y: 0.1, w: 1, h: 0.25 }
    actions:                # phần tử gây chuyển màn
      - id: btn_pay         # id gắn trong code (mflowAction / android:id / accessibilityIdentifier)
        label: Đặt hàng     # chữ trên nút, hiện trên mũi tên của sơ đồ
        to: order_success   # id màn đích
      - id: cell_product
        label: Sản phẩm
        to: product_detail
        steps:              # tùy chọn: thay cho tapOn mặc định, viết bằng lệnh Maestro
          - tapOn: { id: cell_product, index: 0 }
```

## mflow ghép đường đi như thế nào

1. Tìm đường ngắn nhất, xuất phát từ `app.root` (mở app) hoặc từ một màn có `deepLink`.
2. Gộp `requires` của mọi màn trên đường đi, chạy theo thứ tự ngay sau `launchApp`.
3. Mỗi bước: chạy `steps` (hoặc `tapOn: {id}`) rồi `assertVisible: {id: screen_<đích>}`.
4. `capture` thêm `takeScreenshot` ở cuối. Flow sinh ra nằm ở `.mflow/generated/paths/`.

## .mflow/notes.yaml

```yaml
notes:
  - id: N-1               # mflow tự cấp
    screen: checkout
    element: btn_pay      # tùy chọn: id phần tử bị lỗi
    region: { x: 0.03, y: 0.4, w: 0.94, h: 0.075 }  # tùy chọn: vùng khoanh trên ảnh, tỉ lệ 0..1
    shot: 2e1e5397        # mflow tự ghi: phiên bản ảnh lúc khoanh vùng
    type: bug             # bug | design | copy | question
    status: open          # open | in_progress | review | done
    text: Nút Đặt hàng bị bàn phím che
    author: qa.lan
    created: 2026-12-07T09:12:00Z
```

`mflow capture` chuyển task `open`/`in_progress` của màn sang `review` khi ảnh thay đổi.
