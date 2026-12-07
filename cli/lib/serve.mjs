// Web viewer chạy local: đọc lại .mflow mỗi lần gọi API nên sửa yaml là thấy ngay.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addNote, deleteNote, loadProject, updateNote } from './project.mjs';
import { buildGraph } from './graph.mjs';
import { diffVersions, readRun } from './versions.mjs';
import { createJobQueue } from './jobs.mjs';

const VIEWER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../viewer');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sendFile(res, file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'not found' });
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
}

/** Chỉ cho phép đọc file nằm trong `base`, chặn ../ */
function safeJoin(base, rel) {
  const abs = path.resolve(base, rel);
  return abs.startsWith(base + path.sep) ? abs : null;
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 100_000) throw new Error('Body quá lớn.');
  }
  return data ? JSON.parse(data) : {};
}

export function serve(root, { port = 4600, host = '127.0.0.1', jobs = false, watch = false, devices = null, workers = null } = {}) {
  // Job chụp ảnh điều khiển thiết bị và xóa dữ liệu app, nên chỉ bật khi được yêu cầu (--jobs).
  const queue = jobs ? createJobQueue(root, { devices, workers, watch }) : null;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        const index = path.join(VIEWER_DIR, 'index.html');
        if (!fs.existsSync(index)) return send(res, 500, 'Viewer chưa được build. Chạy: npm run build:viewer', 'text/plain; charset=utf-8');
        return sendFile(res, index);
      }
      if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
        const file = safeJoin(VIEWER_DIR, url.pathname.slice(1)); // viewer/assets/* do Vite build ra
        return file ? sendFile(res, file) : send(res, 404, { error: 'not found' });
      }
      if (req.method === 'GET' && url.pathname === '/api/graph') {
        return send(res, 200, { ...buildGraph(loadProject(root)), jobs: queue?.list() ?? [], jobsEnabled: Boolean(queue), watch: Boolean(queue && watch) });
      }
      if (url.pathname === '/api/jobs' || url.pathname.startsWith('/api/jobs/')) {
        if (!queue) return send(res, 403, { error: 'Job chụp ảnh đang tắt. Chạy: mflow serve --jobs' });
        if (req.method === 'GET') return send(res, 200, queue.list());
        if (req.method === 'POST' && url.pathname === '/api/jobs') return send(res, 202, queue.enqueue(await readBody(req)));
        const j = /^\/api\/jobs\/(J-\d+)$/.exec(url.pathname);
        if (req.method === 'DELETE' && j) return send(res, 200, queue.cancel(j[1]));
      }
      if (req.method === 'GET' && url.pathname.startsWith('/shots/')) {
        const project = loadProject(root);
        const file = safeJoin(project.shotsDir, decodeURIComponent(url.pathname.slice('/shots/'.length)));
        return file ? sendFile(res, file) : send(res, 404, { error: 'not found' });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/runs/')) {
        const project = loadProject(root);
        const file = safeJoin(path.join(project.mflowDir, 'runs'), decodeURIComponent(url.pathname.slice('/runs/'.length)));
        return file ? sendFile(res, file) : send(res, 404, { error: 'not found' });
      }
      const run = /^\/api\/runs\/(R-[\w-]+)$/.exec(url.pathname);
      if (req.method === 'GET' && run) return send(res, 200, readRun(loadProject(root), run[1]));
      // So 2 phiên bản: /api/diff?screen=cart&a=3&b=5 (JSON), /api/diff.png?... (ảnh)
      if (req.method === 'GET' && (url.pathname === '/api/diff' || url.pathname === '/api/diff.png')) {
        const q = url.searchParams;
        const d = diffVersions(loadProject(root), q.get('screen'), q.get('a'), q.get('b'), { image: true });
        if (url.pathname.endsWith('.png')) return sendFile(res, d.image);
        const { image, ...rest } = d;
        return send(res, 200, { ...rest, from: { v: d.from.v, capturedAt: d.from.capturedAt, run: d.from.run }, to: { v: d.to.v, capturedAt: d.to.capturedAt, run: d.to.run } });
      }
      if (req.method === 'POST' && url.pathname === '/api/notes') {
        const body = await readBody(req);
        return send(res, 201, addNote(loadProject(root), body));
      }
      const m = /^\/api\/notes\/([A-Za-z0-9-]+)$/.exec(url.pathname);
      if (req.method === 'PATCH' && m) {
        const body = await readBody(req);
        return send(res, 200, updateNote(loadProject(root), m[1], body));
      }
      if (req.method === 'DELETE' && m) return send(res, 200, deleteNote(loadProject(root), m[1]));
      send(res, 404, { error: 'not found' });
    } catch (e) {
      send(res, 400, { error: e.message });
    }
  });
  server.listen(port, host, () => {
    console.log(`Meatro Flow viewer: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    console.log(`Đang đọc ${path.join(root, '.mflow')} (Ctrl+C để dừng)`);
    if (queue) {
      console.log(`Job chụp ảnh: BẬT${watch ? ' · tự chụp khi sửa code' : ''}${devices ? ` · thiết bị: ${Array.isArray(devices) ? devices.join(', ') : devices}` : ''}. Mỗi lần chụp sẽ xóa dữ liệu app trên thiết bị.`);
      if (host === '0.0.0.0') console.log('Lưu ý: mọi máy trong mạng LAN mở được viewer đều bấm chụp được.');
      const app = loadProject(root).app;
      if (watch && !app.build && app.platform !== 'web') console.log('Lưu ý: chưa khai báo app.build, --watch sẽ chụp bản app đang cài (chưa có code vừa sửa).');
    }
  });
  return server;
}
