# Mock API

Lúc chụp, app gọi server mock của mflow thay cho API thật, nên ảnh không đổi theo tồn kho, giờ, trạng thái đơn,
và không cần backend hay tài khoản test. Dữ liệu là file JSON trong repo app, **viết một lần lúc đọc code**,
commit cùng code, dùng lại ở mọi lượt chụp. Không gọi API thật để lấy dữ liệu, không dựng lại mock mỗi lần chụp.

## Bật

```yaml
app:
  mock:
    target: https://staging.example.com/api   # tùy chọn: API thật, chỉ dùng cho `mflow mock record`
    # arg: api          tên launch argument chứa địa chỉ mock (mặc định api)
    # port: 4010        cổng server mock (bận thì lấy cổng trống)
    # base: base        bộ nền, luôn dùng
    # passthrough: true API chưa có mock thì gọi API thật thay vì báo thiếu (không khuyên dùng khi chụp)
    # host: 10.0.2.2    địa chỉ app gọi tới máy chạy mflow, khi không tự đoán được

subflows:
  orders_empty: { mock: true }        # bộ .mflow/mocks/orders_empty/
  server_error: { mock: true }
```

```yaml
# .mflow/screens/orders.yaml
name: Đơn hàng
requires: [login]
ready: cell_order
states:
  empty:  { name: Chưa có đơn, requires: [orders_empty], ready: txt_orders_empty }
  error:  { name: Lỗi tải,     requires: [server_error], ready: btn_retry }
```

App lấy base URL qua SDK, chỉ đổi khi mflow chạy:

| Nền tảng | Code |
|---|---|
| Android | `MeatroFlow.apiBase(intent, BuildConfig.API_URL)` đầu `onCreate` của Activity gốc; nơi tạo Retrofit dùng `MeatroFlow.apiBase(BuildConfig.API_URL)`. Debug cho phép cleartext tới `localhost` (android.md). |
| iOS | `MeatroFlow.apiBase("https://api.example.com/")`. Debug bật `NSAllowsLocalNetworking` (ios.md). |
| Web | `apiBase('/api')` từ `meatroflow.js`. Server mock bật CORS sẵn. |

mflow tự lo phần còn lại: bật server, `adb reverse` cổng cho Android, truyền địa chỉ
`http://<host>:<port>/_mflow/<bộ nền+bộ của các subflow mock>` qua launch argument `api` (web: query URL).
Mỗi flow một địa chỉ riêng nên các trạng thái chạy song song không lẫn dữ liệu.

## File mock

`.mflow/mocks/<bộ>/<METHOD> <đường dẫn>.json`, một file một API. Tên file chỉ để dễ tìm; khớp theo `method` + `path`.

```json
{
  "method": "GET",
  "path": "/orders",
  "query": { "status": "active" },
  "status": 200,
  "delay": 600,
  "body": [
    { "id": "DH-1024", "total": 498000, "status": "SHIPPING", "created_at": "2026-11-20T09:15:00Z" }
  ]
}
```

- `path`: đường dẫn **tính từ base URL của client** (Retrofit `@GET("orders")` với baseUrl `.../api/` → `/orders`).
  Mẫu: `/orders/:id`, `/files/*`. Path cố định được ưu tiên hơn mẫu.
- `query`: tùy chọn, chỉ khớp khi request có đủ các query này. Bỏ trống = mọi query (phân trang trả cùng một trang).
- `status`: mặc định 200. Lỗi: `{ "status": 500, "body": { "message": "Lỗi máy chủ" } }`.
- Body: `body` (JSON), `text` (chuỗi), hoặc `base64` (ảnh, file). `headers` để thêm header.
- `delay` (ms): giữ trạng thái loading lâu hơn khi cần chụp nó. Bình thường bỏ trống.
- Bộ sau đè bộ trước theo `method + path`: bộ `orders_empty` chỉ cần **một** file `GET orders.json` với `"body": []`,
  mọi API khác lấy từ bộ nền.
- Sửa file có tác dụng ngay, không cần khởi động lại gì.

## Viết mock từ code (cách làm chính)

Làm ngay khi khai báo/sửa một màn gọi API, trong cùng thay đổi:

1. **Tìm lời gọi API của màn.** Theo `files` của màn → ViewModel/presenter → repository/use case → client:
   - Android: interface Retrofit (`@GET("orders/{id}")`, `@Query`), Ktor `client.get("...")`, Apollo/GraphQL.
   - iOS: `URLRequest(url: base.appendingPathComponent("orders"))`, Alamofire `AF.request`, enum `Endpoint`.
   - Web: `fetch(\`${base}/orders\`)`, axios instance, React Query `queryFn`, client OpenAPI.
   Ghi lại method, path (đổi `{id}` thành `:id`), query lọc quan trọng, và mọi API màn gọi khi mở (cả API phụ:
   badge giỏ hàng, hồ sơ người dùng ở header).
2. **Đọc kiểu response.** DTO/model: tên trường khi serialize (`@SerializedName("created_at")`, `@Json(name=)`,
   `@SerialName`, `CodingKeys`, `keyDecodingStrategy = .convertFromSnakeCase`, interface TS), kiểu (số hay chuỗi,
   ngày ISO 8601 hay epoch, enum viết hoa?), trường nào bắt buộc (non-null Kotlin, non-optional Swift),
   bọc ngoài (`{ data: [...], meta: {...} }`, phân trang `{ items, next_cursor }`). Thiếu trường bắt buộc thì app
   parse lỗi và màn hiện lỗi: kiểm tra kỹ phần này.
3. **Viết dữ liệu.**
   - Trông như thật, đúng ngôn ngữ của app (tên sản phẩm, tên người, địa chỉ tiếng Việt nếu app tiếng Việt).
   - Cố định: ngày cụ thể, không "hôm nay", không số ngẫu nhiên. Ảnh: URL cố định đang dùng trong app (CDN staging),
     hoặc `null`/rỗng nếu UI có placeholder. Ảnh mạng tải chậm làm ảnh chụp lệch thì để rỗng thay vì dùng URL lạ.
   - Đủ để thấy bố cục: danh sách 3–6 phần tử, một tên dài để thấy xuống dòng/cắt chữ, đủ các trạng thái enum
     mà UI tô màu khác nhau.
   - Giữ nhất quán giữa các API (id trong danh sách khớp với chi tiết `/orders/:id`, tổng tiền khớp với các dòng).
4. **Chia bộ.** Dữ liệu "bình thường" vào `base/`. Mỗi trạng thái cần dữ liệu khác (trống, lỗi, nhiều trang,
   tài khoản hết hạn, VIP) là một bộ riêng chỉ chứa API khác đi, khai báo subflow `mock: true` cùng tên và thêm vào
   `requires` của trạng thái. Đặt tên bộ theo dữ liệu (`orders_empty`, `cart_out_of_stock`), không theo màn.
5. **Đăng nhập.** API đăng nhập/refresh token cũng là API: mock `POST /auth/login` trả token giả, `GET /me` trả hồ sơ.
   Khi đó subflow `login` (bấm UI hoặc `seed`) chạy được mà không cần tài khoản thật.
6. **Kiểm tra.** `mflow mock` liệt kê bộ và API; `mflow validate` báo JSON hỏng, thiếu `path`, subflow mock thiếu bộ.
   Chụp thử màn đó. API còn thiếu được báo trong lỗi của màn (và cuối lệnh capture):
   `API chưa có mock: GET /me (thêm .mflow/mocks/base/GET me.json)` → viết đúng file đó.

Đổi API trong code (thêm trường, đổi đường dẫn, đổi kiểu) thì sửa file mock trong cùng thay đổi, như sửa
file khai báo màn khi đổi nút.

## Ghi từ API thật (khi code không đủ)

Khi response không suy ra được từ code (API bên thứ ba, JSON động, `Map<String, Any>`), và người dùng đồng ý dùng
backend thật/staging:

```bash
mflow open orders --record base          # mở app tới màn orders, API đi qua API thật và được lưu vào mocks/base/
mflow mock record base --target https://staging.example.com/api   # chỉ chạy server ghi, tự thao tác app
```

File ghi ra là JSON thường: xem lại, xóa dữ liệu cá nhân/token, rút gọn danh sách dài trước khi commit.

## Lệnh

```
mflow mock                         # các bộ, API trong mỗi bộ, subflow dùng bộ đó
mflow mock serve [--port N]        # chạy server mock để thử tay (dev server web, app debug)
mflow mock record <bộ> [--target]  # server ghi
mflow open <màn> [--record <bộ>]   # mở app tới màn với mock (server chạy tới khi Ctrl+C)
```
