# Web (React, Vue, Svelte, Angular, plain JS)

Web apps run with Maestro web: a Chromium browser downloaded by Maestro, headless during capture, no
device needed. Several screens are captured in parallel (`--workers N`). Full example: `examples/web-shop` in the kit's repo.

## Declaring

```yaml
# .mflow/screens.yaml
app:
  name: Shop web
  platform: web
  url: http://localhost:5173/   # first page to open: dev server or staging. It must be running during capture.
  screenSize: 1280x800          # browser size during capture (Maestro's default: 1024x768)
  root: home
```

```yaml
# .mflow/screens/cart.yaml
name: Cart
deepLink: /cart                 # a relative path is joined to app.url; a full URL also works
```

`mflow init --platform web --url http://localhost:5173` creates this for you. There is no `app.id`.
Web images have no status bar, so by default no area is ignored when comparing (declare `shotIgnore` if you need it).

## SDK

Copy `sdk/web/meatroflow.js` (and `meatroflow.d.ts` for TypeScript) into `src/`. The SDK returns the attributes
`{ id, 'data-testid' }` to spread onto an element.

**Why the `id` attribute:** Maestro web takes an element's id in this order: HTML `id` → `aria-label` → `name` →
`title` → `for` → `data-testid`. With only `data-testid`, a button that has an `aria-label` gets the aria-label as its id and the flow
cannot find it. If an element already has its own `id` (label `for`, anchor), wrap it in another tag for the mflow id.
Repeated list items share one id (`cell_product`) as in native apps; browsers accept duplicate ids.

```jsx
// React
import { mflowScreen, mflowAction } from './meatroflow.js';

export function CartPage({ items, loading }) {
  return (
    <main {...mflowScreen('cart', { loading })}>
      {items.length === 0
        ? <p {...mflowAction('txt_cart_empty')}>Your cart is empty</p>
        : items.map((it) => <CartRow key={it.id} {...mflowAction('cell_cart_item')} item={it} />)}
      <button {...mflowAction('btn_checkout')} onClick={checkout}>Checkout</button>
    </main>
  );
}
```

Custom components must pass `id` and `data-testid` down to the DOM element (`{...rest}`), otherwise the id is lost.

```vue
<!-- Vue -->
<main v-bind="mflowScreen('cart', { loading })">
  <button v-bind="mflowAction('btn_checkout')" @click="checkout">Checkout</button>
</main>
```

```html
<!-- Angular -->
<main [attr.id]="'screen_cart'" [attr.data-testid]="'screen_cart'">
```

Plain JS: `tagScreen(el, 'cart')`, `tagAction(button, 'btn_checkout')`.

Screens that load data from an API: pass `loading` (`mflowScreen('orders', { loading: isLoading })`). While loading the id is
`screen_orders__loading`, so Maestro waits until the data is there.

`validate --code` recognizes `mflowScreen('cart')`, `mflowScreen("cart")` or the string `screen_cart` in the screen's files.
A screen is a route: `files` contains the page/route file and its main component.

## Test data (seed) and arguments when opening the page

Maestro web does not pass launch arguments to the page, so mflow adds them to the query of `app.url`:
`?mflow=1&mflow_seed=login,cart_has_item&api=...` (`seed: true` subflows and `app.launchArgs`). The SDK reads a query
marked `mflow=1` when the page opens and keeps it in `sessionStorage`, so it can still be read after the router changes the URL or mflow opens a deep link.
Maestro's `clearState` clears storage per origin before every flow.

Call `seed` once at startup, **before rendering**, only in dev/staging builds:

```js
import { seed, apiBase } from './meatroflow.js';

apiClient.baseURL = apiBase('/api');      // app.mock: the mock server while mflow captures, normally '/api'
if (import.meta.env.DEV) {
  await seed(async (name) => {
    if (name === 'login') await session.signInTestUser();
    if (name === 'cart_has_item') await cart.add('DEMO-001');
  });
}
createRoot(document.getElementById('root')).render(<App />);
```

Each seed runs once per browser session (reloading the page does not seed again). Signing in with a seed is faster than
a subflow that fills in the form; file subflows still work (`url:` instead of `appId:` at the top of the flow file).

## Router and deep links

Each route is a screen. A screen with its own route should declare `deepLink: /path` so mflow opens it directly instead of tapping through
several pages. For a route with a parameter (`/product/:id`) use a fixed id from the test data (`/product/1`), or go
through the list item (`cell_product` with `steps: [ { tapOn: { id: cell_product, index: 0 } } ]`).
Modals and drawers with their own root element are separate screens (put `mflowScreen` on the modal's root element).

## Running

- The dev server (or staging) must be running at `app.url` during capture. You can put a build/deploy-to-staging command in
  `app.build` so `--build` runs it first.
- `mflow capture --all --workers 4`: 4 headless browsers in parallel.
- `mflow open <screen>` opens a visible browser at that screen and stops.
- Maestro downloads Chromium the first time. Maestro web is in beta: Chromium only, default language `en-US`.
