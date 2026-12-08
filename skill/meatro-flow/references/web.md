# Web (React, Vue, Svelte, Angular, JS thuần)

App web chạy bằng Maestro web: trình duyệt Chromium do Maestro tải về, chạy headless khi chụp, không cần
thiết bị. Nhiều màn được chụp song song (`--workers N`). Ví dụ đầy đủ: `examples/web-shop` của repo kit.

## Khai báo

```yaml
# .mflow/screens.yaml
app:
  name: Shop web
  platform: web
  url: http://localhost:5173/   # trang mở đầu tiên: dev server hoặc staging. Phải đang chạy khi chụp.
  screenSize: 1280x800          # cỡ trình duyệt khi chụp (mặc định của Maestro: 1024x768)
  root: home
```

```yaml
# .mflow/screens/cart.yaml
name: Giỏ hàng
deepLink: /cart                 # đường dẫn tương đối được ghép với app.url; URL đầy đủ cũng được
```

`mflow init --platform web --url http://localhost:5173` tạo sẵn phần này. Không có `app.id`.
Ảnh web không có thanh trạng thái nên mặc định không bỏ vùng nào khi so ảnh (`shotIgnore` tự khai nếu cần).

## SDK

Chép `sdk/web/meatroflow.js` (và `meatroflow.d.ts` nếu dùng TypeScript) vào `src/`. SDK trả về thuộc tính
`{ id, 'data-testid' }` để rải vào phần tử.

**Vì sao là thuộc tính `id`:** Maestro web lấy id của phần tử theo thứ tự HTML `id` → `aria-label` → `name` →
`title` → `for` → `data-testid`. Chỉ gắn `data-testid` thì nút có `aria-label` sẽ mang id là aria-label, flow
không tìm thấy. Phần tử đã có `id` riêng (label `for`, anchor) thì bọc thêm một thẻ để gắn id của mflow.
Ô lặp trong danh sách dùng chung một id (`cell_product`) như native; trình duyệt chấp nhận id trùng.

```jsx
// React
import { mflowScreen, mflowAction } from './meatroflow.js';

export function CartPage({ items, loading }) {
  return (
    <main {...mflowScreen('cart', { loading })}>
      {items.length === 0
        ? <p {...mflowAction('txt_cart_empty')}>Giỏ hàng trống</p>
        : items.map((it) => <CartRow key={it.id} {...mflowAction('cell_cart_item')} item={it} />)}
      <button {...mflowAction('btn_checkout')} onClick={checkout}>Thanh toán</button>
    </main>
  );
}
```

Component tự viết phải chuyển `id` và `data-testid` xuống phần tử DOM (`{...rest}`), nếu không id mất.

```vue
<!-- Vue -->
<main v-bind="mflowScreen('cart', { loading })">
  <button v-bind="mflowAction('btn_checkout')" @click="checkout">Thanh toán</button>
</main>
```

```html
<!-- Angular -->
<main [attr.id]="'screen_cart'" [attr.data-testid]="'screen_cart'">
```

JS thuần: `tagScreen(el, 'cart')`, `tagAction(button, 'btn_checkout')`.

Màn tải dữ liệu từ API: truyền `loading` (`mflowScreen('orders', { loading: isLoading })`). Lúc đang tải id là
`screen_orders__loading`, Maestro chờ tới khi đủ dữ liệu.

`validate --code` nhận `mflowScreen('cart')`, `mflowScreen("cart")` hoặc chuỗi `screen_cart` trong file của màn.
Màn là một route: `files` gồm file page/route và component chính của nó.

## Dữ liệu test (seed) và đối số khi mở trang

Maestro web không đưa launch argument vào trang, nên mflow thêm chúng vào query của `app.url`:
`?mflow=1&mflow_seed=login,cart_has_item&api=...` (subflow `seed: true` và `app.launchArgs`). SDK đọc query
có dấu `mflow=1` lúc mở trang và giữ trong `sessionStorage`, nên router đổi URL hay mflow mở deep link sau đó
vẫn đọc được. `clearState` của Maestro xóa storage theo origin trước mỗi flow.

Gọi `seed` một lần lúc khởi động, **trước khi render**, chỉ trong bản dev/staging:

```js
import { seed, apiBase } from './meatroflow.js';

apiClient.baseURL = apiBase('/api');      // app.mock: server mock khi mflow chụp, bình thường là '/api'
if (import.meta.env.DEV) {
  await seed(async (name) => {
    if (name === 'login') await session.signInTestUser();
    if (name === 'cart_has_item') await cart.add('DEMO-001');
  });
}
createRoot(document.getElementById('root')).render(<App />);
```

Mỗi seed chạy một lần trong phiên trình duyệt (tải lại trang không seed lại). Đăng nhập bằng seed nhanh hơn
subflow bấm form; subflow file vẫn dùng được (`url:` thay cho `appId:` ở đầu file flow).

## Router và deep link

Mỗi route là một màn. Màn có route riêng nên khai báo `deepLink: /đường-dẫn` để mflow mở thẳng thay vì bấm qua
nhiều trang. Route có tham số (`/product/:id`) thì để một id cố định trong dữ liệu test (`/product/1`) hoặc đi
qua nút từ danh sách (`cell_product` với `steps: [ { tapOn: { id: cell_product, index: 0 } } ]`).
Modal và drawer có phần tử gốc riêng thì là màn riêng (gắn `mflowScreen` cho phần tử gốc của modal).

## Chạy

- Dev server (hoặc staging) phải đang chạy ở `app.url` khi chụp. Có thể ghi lệnh build/deploy staging vào
  `app.build` để `--build` chạy trước.
- `mflow capture --all --workers 4`: 4 trình duyệt headless chạy song song.
- `mflow open <màn>` mở trình duyệt có giao diện tới màn đó rồi dừng.
- Lần đầu Maestro tự tải Chromium. Maestro web đang là bản beta: chỉ Chromium, ngôn ngữ mặc định `en-US`.
