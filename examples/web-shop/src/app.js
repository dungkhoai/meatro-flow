// Sample web app for meatro-flow: plain JS with a URL router. Products and orders come from an API (/api, see serve.mjs);
// sign-in and the cart are in localStorage.
// Ids for Maestro come from the web SDK (sdk/web/meatroflow.js): mflowScreen on each screen's root element, mflowAction on buttons.
import { mflowScreen, mflowAction, seed, apiBase } from '/sdk/meatroflow.js';

const at = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const A = (id) => at(mflowAction(id));

// While mflow captures (app.mock in screens.yaml), apiBase returns the mock server: http://localhost:4010/_mflow/<sets>.
const api = (p, init) => fetch(`${apiBase('/api')}${p}`, init).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${p}`))));
const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

// Test data: mflow opens the page with ?mflow=1&mflow_seed=... (`seed: true` subflows in screens.yaml).
await seed((name) => {
  if (name === 'login') store.set('user', { email: 'test@example.com' });
  if (name === 'cart_has_item') store.set('cart', [1, 2]);
});

const PRODUCTS = await api('/products').catch(() => []);

const root = document.getElementById('root');
const go = (to) => { history.pushState(null, '', to); render(); };
window.addEventListener('popstate', render);
root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-go]');
  if (el) { e.preventDefault(); go(el.dataset.go); }
});

const header = () => `
  <header>
    <b>Shop web</b>
    <button ${A('tab_products')} data-go="/products">Products</button>
    <button ${A('tab_cart')} data-go="/cart">Cart (${store.get('cart', []).length})</button>
    <button ${A('tab_orders')} data-go="/orders">Orders</button>
  </header>`;

const pages = {
  login: () => `
    <main ${at(mflowScreen('login'))} style="max-width:420px">
      <h1>Sign in</h1>
      <form class="card" id="login-form">
        <div class="field"><input ${A('input_email')} type="email" placeholder="Email"></div>
        <div class="field"><input ${A('input_password')} type="password" placeholder="Password"></div>
        <button class="btn" ${A('btn_login')} type="submit">Sign in</button>
      </form>
    </main>`,

  home: () => `${header()}
    <main ${at(mflowScreen('home'))}>
      <h1>Hello 👋</h1>
      <div class="card" style="display:flex;gap:16px;align-items:center">
        <div class="grow" style="flex:1"><b>New collection</b><div style="color:#667085">20% off your first order</div></div>
        <button class="btn" ${A('card_products')} data-go="/products">Shop now</button>
      </div>
    </main>`,

  products: (q = '') => {
    const list = PRODUCTS.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
    return `${header()}
    <main ${at(mflowScreen('products'))}>
      <h1>Products</h1>
      <div class="field"><input ${A('input_search')} placeholder="Search products" value="${q}"></div>
      <div id="results">${results(list)}</div>
    </main>`;
  },

  product: (id) => {
    const p = PRODUCTS.find((x) => x.id === Number(id)) ?? PRODUCTS[0];
    return `${header()}
    <main ${at(mflowScreen('product'))}>
      <div class="split">
        <div class="tile"><div class="img" style="height:280px"></div></div>
        <div class="card"><h1>${p.name}</h1><div class="price" style="font-size:22px">${money(p.price)}</div><div style="color:#667085">${p.stock} in stock</div>
          <p style="color:#667085">Cotton, regular fit.</p>
          <button class="btn" ${A('btn_add_to_cart')} data-add="${p.id}">Add to cart</button></div>
      </div>
    </main>`;
  },

  cart: () => {
    const items = store.get('cart', []).map((id) => PRODUCTS.find((p) => p.id === id)).filter(Boolean);
    if (!items.length) return `${header()}
      <main ${at(mflowScreen('cart'))}>
        <h1>Cart</h1>
        <div class="card empty"><div class="dot"></div><b ${A('txt_cart_empty')}>Your cart is empty</b>Add a product to start shopping
          <div style="margin-top:16px"><button class="btn ghost" ${A('btn_browse')} data-go="/products">Browse products</button></div></div>
      </main>`;
    const total = items.reduce((t, p) => t + p.price, 0);
    return `${header()}
      <main ${at(mflowScreen('cart'))}>
        <h1>Cart</h1>
        <div class="split">
          <div class="card">${items.map((p) => `<div class="row" ${A('cell_cart_item')}><div class="img"></div><div class="grow"><b>${p.name}</b></div><span class="price">${money(p.price)}</span></div>`).join('')}</div>
          <div class="card">
            <div style="display:flex;gap:8px"><input ${A('input_coupon')} placeholder="Coupon code"><button class="btn ghost" ${A('btn_apply_coupon')}>Apply</button></div>
            <div id="coupon-msg"></div>
            <div class="total"><span>Total</span><span>${money(total)}</span></div>
            <button class="btn" style="width:100%" ${A('btn_checkout')} data-go="/checkout">Checkout</button>
          </div>
        </div>
      </main>`;
  },

  checkout: () => `${header()}
    <main ${at(mflowScreen('checkout'))} style="max-width:560px">
      <h1>Checkout</h1>
      <div class="card">
        <div class="field"><input placeholder="Delivery address" value="12 Market Street"></div>
        <button class="btn" style="width:100%" ${A('btn_pay')}>Place order</button>
      </div>
    </main>`,

  order_success: () => `${header()}
    <main ${at(mflowScreen('order_success'))}>
      <div class="card ok"><div class="dot"></div><h1>Order placed</h1>
        <button class="btn" ${A('btn_view_orders')} data-go="/orders">View orders</button></div>
    </main>`,

  // Orders come from an API: while loading the id is screen_orders__loading.
  orders: (orders) => {
    if (!orders) return `${header()}<main ${at(mflowScreen('orders', { loading: true }))}><h1>Orders</h1><div class="card"><div class="skeleton"></div><div class="skeleton"></div></div></main>`;
    return `${header()}
      <main ${at(mflowScreen('orders'))}>
        <h1>Orders</h1>
        <div class="card">${orders.length
          ? orders.map((o) => `<div class="row" ${A('cell_order')}><div class="grow"><b>${o.id}</b><div style="color:#667085">${o.status} · ${o.items} item${o.items === 1 ? '' : 's'}</div></div><span class="price">${money(o.total)}</span></div>`).join('')
          : `<div class="empty"><div class="dot"></div><b ${A('txt_orders_empty')}>You have no orders yet</b>Your orders will appear here after you place one</div>`}</div>
      </main>`;
  },
};

function results(list) {
  if (!list.length) return `<div class="card empty"><div class="dot"></div><b ${A('txt_no_result')}>No products found</b>Try another word</div>`;
  return `<div class="grid">${list.map((p) => `<div class="tile" ${A('cell_product')} data-go="/product/${p.id}"><div class="img"></div><b>${p.name}</b><div class="price">${money(p.price)}</div></div>`).join('')}</div>`;
}

let renderId = 0;
function render() {
  const path = location.pathname;
  if (!store.get('user') && path !== '/login') { history.replaceState(null, '', '/login'); return render(); }
  const id = ++renderId;
  const m = /^\/product\/(\d+)/.exec(path);
  if (path === '/login') root.innerHTML = pages.login();
  else if (path === '/products') root.innerHTML = pages.products();
  else if (m) root.innerHTML = pages.product(m[1]);
  else if (path === '/cart') root.innerHTML = pages.cart();
  else if (path === '/checkout') root.innerHTML = pages.checkout();
  else if (path === '/order-success') root.innerHTML = pages.order_success();
  else if (path === '/orders') {
    root.innerHTML = pages.orders(null);
    api('/orders').then((orders) => { if (id === renderId) root.innerHTML = pages.orders(orders); });
  } else root.innerHTML = pages.home();
}

root.addEventListener('submit', (e) => {
  if (e.target.id !== 'login-form') return;
  e.preventDefault();
  store.set('user', { email: e.target.querySelector('input').value });
  go('/');
});
root.addEventListener('input', (e) => {
  if (e.target.id !== 'input_search') return;
  const q = e.target.value;
  document.getElementById('results').innerHTML = results(PRODUCTS.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())));
});
root.addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) { store.set('cart', [...store.get('cart', []), Number(add.dataset.add)]); go('/cart'); }
  if (e.target.closest('#btn_apply_coupon')) {
    document.getElementById('coupon-msg').innerHTML = `<div class="error" ${A('txt_coupon_error')}>The coupon is invalid or has expired</div>`;
  }
  if (e.target.closest('#btn_pay')) {
    const cart = store.get('cart', []);
    const total = cart.reduce((t, id) => t + (PRODUCTS.find((p) => p.id === id)?.price ?? 0), 0);
    api('/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: cart, total }) })
      .finally(() => { store.set('cart', []); go('/order-success'); });
  }
});

render();
