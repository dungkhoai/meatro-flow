// Static server for the sample web app: node examples/web-shop/serve.mjs  → http://localhost:5180
// Any path that is not a file returns index.html (SPA). /sdk/ points to sdk/web in this repo.
// /api/ plays the real backend: stock and order status change over time (that is why captures use the mocks in .mflow/mocks).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SDK = path.resolve(ROOT, '../../sdk/web');
const PORT = Number(process.env.PORT ?? 5180);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const PRODUCTS = [
  { id: 1, name: 'Basic T-shirt', price: 14.9 },
  { id: 2, name: 'Slim jeans', price: 34.9 },
  { id: 3, name: 'Sneakers', price: 89.9 },
  { id: 4, name: 'Baseball cap', price: 9.9 },
  { id: 5, name: 'Tote bag', price: 19.9 },
  { id: 6, name: 'Crew socks', price: 4.9 },
];
const STATUS = ['Awaiting confirmation', 'Shipping', 'Delivered'];
const orders = [{ id: 'SO-1024', items: 2, total: 49.8 }, { id: 'SO-1019', items: 1, total: 14.9 }];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function api(req, res, p) {
  const json = (data, status = 200) => setTimeout(() => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  }, 300 + Math.random() * 900);
  if (req.method === 'GET' && p === '/products') return json(PRODUCTS.map((x) => ({ ...x, stock: Math.floor(Math.random() * 50) })));
  if (req.method === 'GET' && p === '/orders') return json(orders.map((o) => ({ ...o, status: pick(STATUS) })));
  if (req.method === 'POST' && p === '/orders') {
    let body = '';
    req.on('data', (c) => { body += c; });
    return req.on('end', () => {
      const { items = [], total = 0 } = JSON.parse(body || '{}');
      const o = { id: `SO-${1025 + orders.length}`, items: items.length, total };
      orders.unshift(o);
      json(o, 201);
    });
  }
  json({ error: 'not found' }, 404);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname.slice(4));
  const file = url.pathname.startsWith('/sdk/')
    ? path.join(SDK, path.basename(url.pathname))
    : path.join(ROOT, 'src', path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(ROOT, 'src', 'index.html');
  res.writeHead(200, { 'content-type': `${TYPES[path.extname(target)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' });
  fs.createReadStream(target).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Shop web: http://localhost:${PORT}`));
