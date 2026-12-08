// Server tĩnh cho app web mẫu: node examples/web-shop/serve.mjs  → http://localhost:5180
// Đường dẫn nào không phải file thì trả index.html (SPA). /sdk/ trỏ tới sdk/web của repo.
// /api/ giả làm backend thật: tồn kho và trạng thái đơn đổi theo thời gian (vì vậy lúc chụp dùng mock trong .mflow/mocks).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SDK = path.resolve(ROOT, '../../sdk/web');
const PORT = Number(process.env.PORT ?? 5180);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const PRODUCTS = [
  { id: 1, name: 'Áo thun basic', price: 149000 },
  { id: 2, name: 'Quần jean slim', price: 349000 },
  { id: 3, name: 'Giày sneaker', price: 899000 },
  { id: 4, name: 'Mũ lưỡi trai', price: 99000 },
  { id: 5, name: 'Túi tote', price: 199000 },
  { id: 6, name: 'Tất cổ cao', price: 49000 },
];
const STATUS = ['Chờ xác nhận', 'Đang giao', 'Đã giao'];
const orders = [{ id: 'DH-1024', items: 2, total: 498000 }, { id: 'DH-1019', items: 1, total: 149000 }];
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
      const o = { id: `DH-${1025 + orders.length}`, items: items.length, total };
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
