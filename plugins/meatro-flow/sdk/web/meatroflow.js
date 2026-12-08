/**
 * Meatro Flow SDK cho web (không phụ thuộc thư viện nào, dùng được với React, Vue, Svelte, Angular, DOM thuần).
 *
 * Quy ước: phần tử gốc của mỗi màn có id `screen_<tên>`, phần tử gây chuyển màn có id riêng
 * (btn_, tab_, cell_, menu_, link_, card_, fab_, input_). Maestro web đọc id của phần tử theo thứ tự:
 * thuộc tính HTML `id`, rồi aria-label, name, title, for, cuối cùng data-testid. Vì vậy SDK gắn thẳng
 * thuộc tính `id` (kèm data-testid cho công cụ test khác). Phần tử đã có `id` riêng thì bọc thêm một thẻ.
 *
 *   // React
 *   <main {...mflowScreen('checkout', { loading })}>
 *     <button {...mflowAction('btn_pay')} onClick={pay}>Đặt hàng</button>
 *   </main>
 *   // Vue
 *   <main v-bind="mflowScreen('checkout')"> <button v-bind="mflowAction('btn_pay')">…</button> </main>
 *   // DOM thuần
 *   tagScreen(document.querySelector('#app main'), 'checkout')
 */

export const SCREEN_PREFIX = 'screen_';
export const LOADING_SUFFIX = '__loading';
export const SEED_ARG = 'mflow_seed';
const STORE = 'mflow_args';
const SEEDED = 'mflow_seeded';

export const screenTag = (name) => SCREEN_PREFIX + name;

const attrs = (id) => ({ id, 'data-testid': id });

/**
 * Thuộc tính cho phần tử gốc của màn. Màn lấy dữ liệu từ API: truyền `loading`; khi đang tải id là
 * screen_<tên>__loading nên Maestro chờ dữ liệu về mới coi là đã tới màn (và mới chụp).
 */
export const mflowScreen = (name, { loading = false } = {}) => attrs(screenTag(name) + (loading ? LOADING_SUFFIX : ''));

/** Thuộc tính cho phần tử gây chuyển màn (nút, tab, ô danh sách...) hoặc phần tử `ready` của một trạng thái. */
export const mflowAction = (id) => attrs(id);

/** DOM thuần: gắn id vào phần tử có sẵn. */
export function tagScreen(el, name, { loading = false } = {}) {
  if (el) for (const [k, v] of Object.entries(mflowScreen(name, { loading }))) el.setAttribute(k, v);
  return el;
}
export function tagAction(el, id) {
  if (el) for (const [k, v] of Object.entries(mflowAction(id))) el.setAttribute(k, v);
  return el;
}

// ---- đối số khi mở trang ----
// Maestro web không đưa launch argument vào trang, nên mflow truyền seed và app.launchArgs qua query của URL
// (?mflow=1&mflow_seed=login,cart_has_item&api=...). Lần đầu đọc được thì giữ trong sessionStorage, để các trang sau
// (router đổi URL, openLink tới deep link) vẫn thấy. clearState của Maestro xóa sessionStorage theo origin.

function readArgs() {
  let stored = {};
  try { stored = JSON.parse(sessionStorage.getItem(STORE) ?? '{}') ?? {}; } catch { /* không có sessionStorage */ }
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  // Chỉ nhận query do mflow thêm (có dấu mflow=1), không lẫn với query của chính app.
  if (q?.get('mflow') === '1') {
    stored = Object.fromEntries([...q.entries()].filter(([k]) => k !== 'mflow'));
    try { sessionStorage.setItem(STORE, JSON.stringify(stored)); } catch { /* bỏ qua */ }
  }
  return stored;
}

/** Đối số mflow truyền khi mở trang (app.launchArgs trong screens.yaml), vd. arg('api') → URL server mock. */
export const arg = (key) => readArgs()[key] ?? null;

export const API_ARG = 'api';

/**
 * Địa chỉ API: lúc mflow chụp (app.mock trong screens.yaml) là server mock http://localhost:<port>/_mflow/<bộ>,
 * bình thường là `fallback`. Đọc mỗi lần gọi (rẻ), nên dùng được ở nơi tạo URL fetch:
 *   fetch(`${apiBase('/api')}/orders`)
 */
export function apiBase(fallback) {
  const v = arg(API_ARG);
  if (!v) return fallback;
  return String(fallback).endsWith('/') && !v.endsWith('/') ? v + '/' : v;
}

/** Tên các seed được yêu cầu (subflow `seed: true` trong screens.yaml). */
export const seeds = () => String(readArgs()[SEED_ARG] ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/**
 * Nạp dữ liệu test thay cho bấm qua UI. Gọi một lần lúc khởi động bản dev/staging, TRƯỚC khi render app:
 *
 *   if (import.meta.env.DEV) await seed(async (name) => {
 *     if (name === 'login') await session.signInTestUser();
 *     if (name === 'cart_has_item') await cart.add('DEMO-001');
 *   });
 *   createRoot(el).render(<App />);
 *
 * Mỗi seed chỉ chạy một lần trong phiên trình duyệt (tải lại trang không seed lại). Trả về các seed đã chạy.
 */
export async function seed(run) {
  let done = [];
  try { done = JSON.parse(sessionStorage.getItem(SEEDED) ?? '[]'); } catch { /* bỏ qua */ }
  const todo = seeds().filter((s) => !done.includes(s));
  for (const name of todo) await run(name);
  try { sessionStorage.setItem(SEEDED, JSON.stringify([...done, ...todo])); } catch { /* bỏ qua */ }
  return todo;
}
