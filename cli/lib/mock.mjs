// Mock API: dữ liệu cố định cho từng màn / trạng thái, lưu trong repo app để ảnh chụp không lệch theo dữ liệu thật.
//
// .mflow/mocks/<bộ>/<METHOD> <đường dẫn>.json     một API (request + response), sửa tay được
//
//   { "method": "GET", "path": "/orders", "query": { "page": "1" },     ← query: tùy chọn, khớp tập con
//     "status": 200, "body": [ ... ],                                   ← body JSON | "text": "..." | "base64": "..."
//     "headers": { "content-type": "application/json" }, "delay": 800 } ← tùy chọn
//
// path có thể dùng mẫu: /orders/:id, /search/*.
//
// Server mock nhận request ở /_mflow/<bộ1+bộ2+...>/<đường dẫn API>. Bộ sau đè bộ trước (cùng method + path).
// mflow truyền http://<host>:<port>/_mflow/<khóa> cho app qua launch argument (mặc định "api"), mỗi flow một
// khóa riêng nên nhiều flow chạy song song với dữ liệu khác nhau vẫn không lẫn.
// Khóa có thể kèm "!<mã flow>" (base+orders_empty!f3): mflow ghi lại flow nào gọi API nào để biết mỗi màn dùng mock nào.
// Khóa "rec~<bộ>": ghi lại — chuyển tiếp tới API thật (app.mock.target) và lưu response vào bộ đó.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { relPath } from './rel.mjs';

export const MOCK_PREFIX = '/_mflow/';
export const mocksDir = (project) => path.join(project.mflowDir, 'mocks');
export const setDir = (project, name) => path.join(mocksDir(project), name);

/** Tên các bộ mock cho một danh sách subflow (requires trên đường đi): bộ nền + bộ của các subflow `mock`. */
export function mockSets(project, reqs) {
  const m = project.app.mock;
  if (!m) return [];
  const sets = [];
  if (m.base && fs.existsSync(setDir(project, m.base))) sets.push(m.base);
  for (const r of reqs) {
    const name = project.subflows[r]?.mock;
    if (name && !sets.includes(name)) sets.push(name);
  }
  return sets;
}

export const mockKey = (sets) => (sets.length ? sets.join('+') : '_');

/** Tên file cho một API: "GET orders__12.json", có query thì thêm hash ngắn. */
export function fixtureFile(method, apiPath, query = {}) {
  const slug = apiPath.replace(/^\/+|\/+$/g, '').replace(/[^\w.@-]+/g, '__') || 'root';
  const q = Object.keys(query).length ? `@${crypto.createHash('sha1').update(new URLSearchParams(query).toString()).digest('hex').slice(0, 6)}` : '';
  return `${method.toUpperCase()} ${slug}${q}.json`;
}

/** Đọc các API của một bộ. Lỗi cú pháp JSON thì báo tên file. */
export function loadSet(project, name) {
  const dir = setDir(project, name);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const file = path.join(dir, f);
    let fx;
    try { fx = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`Mock lỗi JSON: ${relPath(project.root, file)}: ${e.message}`); }
    if (!fx.path) continue;
    out.push({ ...fx, method: String(fx.method ?? 'GET').toUpperCase(), set: name, file: relPath(project.root, file), re: pathRe(fx.path) });
  }
  return out;
}

function pathRe(p) {
  const src = p.split('/').map((seg) => (seg === '*' ? '.*' : seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/');
  return new RegExp(`^${src}/?$`);
}

/** Tìm API khớp: bộ sau đè bộ trước; trong một bộ, path cố định và khớp nhiều query hơn được ưu tiên. */
export function findFixture(fixtures, method, apiPath, query) {
  let best = null, bestScore = -1;
  fixtures.forEach((fx, i) => {
    if (fx.method !== method || !fx.re.test(apiPath)) return;
    const q = fx.query ?? {};
    if (!Object.entries(q).every(([k, v]) => String(query[k]) === String(v))) return;
    const score = i * 1000 + (fx.path.includes(':') || fx.path.includes('*') ? 0 : 500) + Object.keys(q).length;
    if (score > bestScore) { best = fx; bestScore = score; }
  });
  return best;
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': '*',
};

async function readAll(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

function bodyOf(fx) {
  if (fx.base64 !== undefined) return [Buffer.from(fx.base64, 'base64'), 'application/octet-stream'];
  if (fx.text !== undefined) return [Buffer.from(String(fx.text)), 'text/plain; charset=utf-8'];
  if (fx.body === undefined) return [Buffer.alloc(0), null];
  return [Buffer.from(JSON.stringify(fx.body)), 'application/json; charset=utf-8'];
}

/** Response thật → bản ghi mock (JSON giữ nguyên cấu trúc để dễ sửa tay). */
function toFixture(method, apiPath, query, status, headers, buf) {
  const type = String(headers['content-type'] ?? '');
  const fx = { method, path: apiPath, ...(Object.keys(query).length ? { query } : {}), status };
  if (/json/.test(type)) { try { fx.body = JSON.parse(buf.toString('utf8') || 'null'); } catch { fx.text = buf.toString('utf8'); } }
  else if (/^text\/|xml|javascript/.test(type)) fx.text = buf.toString('utf8');
  else if (buf.length) fx.base64 = buf.toString('base64');
  if (type && !/json/.test(type)) fx.headers = { 'content-type': type };
  return fx;
}

/**
 * Bật server mock. opts: { port, target, passthrough, log(line), onMiss(miss) }.
 * Trả về { port, url(host, key), close(), misses, hits, recorded }.
 */
export function startMockServer(project, { port = 4010, target = null, passthrough = false, log = () => {} } = {}) {
  const misses = [], recorded = [];
  const calls = []; // { tag, method, path, mock: file | null, status, at } — chỉ khi khóa có !<mã flow>
  let hits = 0;
  const fixturesFor = (sets) => sets.flatMap((s) => loadSet(project, s)); // đọc lại mỗi lần: sửa file là có tác dụng ngay

  const forward = async (req, apiPath, search, body) => {
    const url = target.replace(/\/+$/, '') + apiPath + search;
    const headers = { ...req.headers };
    delete headers.host; delete headers.origin; delete headers.referer; delete headers['accept-encoding'];
    const res = await fetch(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, redirect: 'manual' });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()), buf };
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (!url.pathname.startsWith(MOCK_PREFIX)) { res.writeHead(404, cors); return res.end('mflow mock'); }
    const rest = url.pathname.slice(MOCK_PREFIX.length);
    const slash = rest.indexOf('/');
    const [key, tag = null] = decodeURIComponent(slash < 0 ? rest : rest.slice(0, slash)).split('!');
    const at = Date.now();
    const apiPath = slash < 0 ? '/' : rest.slice(slash);
    const query = Object.fromEntries(url.searchParams.entries());
    const method = req.method.toUpperCase();
    try {
      const body = await readAll(req);
      // Ghi lại: chuyển tiếp tới API thật, lưu response vào bộ.
      if (key.startsWith('rec~')) {
        const set = key.slice(4);
        if (!target) throw new Error('Ghi mock cần app.mock.target (địa chỉ API thật) hoặc --target.');
        const r = await forward(req, apiPath, url.search, body);
        const fx = toFixture(method, apiPath, query, r.status, r.headers, r.buf);
        const file = path.join(setDir(project, set), fixtureFile(method, apiPath, query));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(fx, null, 2) + '\n');
        recorded.push({ set, method, path: apiPath, file: relPath(project.root, file) });
        log(`● ghi ${method} ${apiPath}${url.search} → ${relPath(project.root, file)}`);
        res.writeHead(r.status, { ...cors, 'content-type': r.headers['content-type'] ?? 'application/octet-stream' });
        return res.end(r.buf);
      }
      const sets = key === '_' ? [] : key.split('+');
      const fx = findFixture(fixturesFor(sets), method, apiPath, query);
      if (tag) calls.push({ tag, method, path: apiPath, mock: fx?.file ?? null, status: fx ? fx.status ?? 200 : null, at });
      if (fx) {
        hits++;
        if (fx.delay) await new Promise((r) => setTimeout(r, Number(fx.delay)));
        const [buf, type] = bodyOf(fx);
        res.writeHead(fx.status ?? 200, { ...cors, ...(type ? { 'content-type': type } : {}), ...(fx.headers ?? {}) });
        return res.end(buf);
      }
      if (passthrough && target) {
        const r = await forward(req, apiPath, url.search, body);
        res.writeHead(r.status, { ...cors, 'content-type': r.headers['content-type'] ?? 'application/octet-stream' });
        return res.end(r.buf);
      }
      const miss = { key, tag, method, path: apiPath, query, suggest: path.posix.join('.mflow', 'mocks', sets.at(-1) ?? project.app.mock?.base ?? 'base', fixtureFile(method, apiPath, query)) };
      if (!misses.some((m) => m.key === key && m.method === method && m.path === apiPath)) {
        misses.push(miss);
        log(`⚠ Thiếu mock ${method} ${apiPath} (bộ ${sets.join('+') || 'không có'}) → thêm ${miss.suggest}`);
      }
      res.writeHead(404, { ...cors, 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `mflow mock: không có ${method} ${apiPath} trong ${sets.join('+') || '(không bộ nào)'}` }));
    } catch (e) {
      log(`✗ mock ${method} ${apiPath}: ${e.message}`);
      res.writeHead(502, { ...cors, 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: e.message }));
    }
  });

  return new Promise((resolve, reject) => {
    const ready = () => {
      const actual = server.address().port;
      resolve({
        port: actual,
        url: (host, key) => `http://${host}:${actual}${MOCK_PREFIX}${encodeURIComponent(key).replace(/%2B/g, '+')}`,
        close: () => new Promise((r) => server.close(() => r())),
        misses, recorded, calls,
        get hits() { return hits; },
      });
    };
    server.once('error', (e) => {
      if (e.code !== 'EADDRINUSE' || port === 0) return reject(e);
      server.listen(0, '127.0.0.1', ready); // cổng bận (server mock khác đang chạy): lấy cổng trống
    });
    server.listen(port, '127.0.0.1', ready);
  });
}

/**
 * Địa chỉ app dùng để gọi server mock trên máy chạy mflow.
 * Android: `adb reverse` cổng (cả máy thật lẫn máy ảo) rồi gọi localhost; không được thì máy ảo dùng 10.0.2.2.
 * iOS simulator và web: localhost. Trả về { host, cleanup() }.
 */
export function mockHost(project, port, devices = [null]) {
  if (project.app.mock?.host) return { host: project.app.mock.host, cleanup: () => {} };
  if (project.app.platform !== 'android') return { host: 'localhost', cleanup: () => {} };
  const done = [];
  for (const d of devices) {
    try {
      execFileSync('adb', [...(d ? ['-s', d] : []), 'reverse', `tcp:${port}`, `tcp:${port}`], { windowsHide: true, stdio: 'ignore' });
      done.push(d);
    } catch { /* không có adb hoặc máy không hỗ trợ */ }
  }
  if (done.length !== devices.length) return { host: '10.0.2.2', cleanup: () => {} };
  return {
    host: 'localhost',
    cleanup: () => { for (const d of done) { try { execFileSync('adb', [...(d ? ['-s', d] : []), 'reverse', '--remove', `tcp:${port}`], { windowsHide: true, stdio: 'ignore' }); } catch { /* bỏ qua */ } } },
  };
}

/** Danh sách bộ mock và các API trong đó (lệnh `mflow mock`). */
export function listMocks(project) {
  const dir = mocksDir(project);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => ({
    set: e.name,
    routes: loadSet(project, e.name).map((f) => ({ method: f.method, path: f.path, query: f.query ?? null, status: f.status ?? 200, file: f.file })),
    usedBy: Object.values(project.subflows).filter((s) => s.mock === e.name).map((s) => s.name),
  }));
}
