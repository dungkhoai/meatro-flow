// Web viewer chạy local cho mọi project trên máy: đọc lại .mflow mỗi lần gọi API nên sửa yaml là thấy ngay.
//
//   /                         trang chọn project
//   /p/<id>/                  viewer của một project (URL trong viewer đều tương đối với đây)
//   /p/<id>/api/...  /p/<id>/shots/...  /p/<id>/runs/...
//   /api/projects             danh sách project (GET), thêm (POST {root}), bỏ khỏi danh sách (DELETE /api/projects/<id>)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { addNote, deleteNote, loadProject, updateNote } from './project.mjs';
import { buildGraph } from './graph.mjs';
import { diffVersions, listRuns, readRun } from './versions.mjs';
import { createJobQueue, createLock } from './jobs.mjs';
import { addProject, getProject, listProjects, removeProject } from './registry.mjs';
import { VIEWER_DIR } from './kit.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sendFile(res, file) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'not found' });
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

const isLoopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

/** Tóm tắt một project cho trang chọn project. */
function summary(p) {
  if (p.missing) return { ...p };
  try {
    const project = loadProject(p.root);
    const run = listRuns(project, 1)[0];
    const open = project.notes.filter((n) => ['open', 'in_progress'].includes(n.status)).length;
    const review = project.notes.filter((n) => n.status === 'review').length;
    return {
      ...p, name: project.app.name, platform: project.app.platform, appId: project.app.id ?? project.app.url,
      screens: Object.keys(project.screens).length, open, review,
      lastRun: run ? { id: run.id, label: run.label, startedAt: run.startedAt, counts: run.counts } : null,
    };
  } catch (e) {
    return { ...p, error: e.message };
  }
}

/**
 * root: project mở sẵn (thêm vào danh sách nếu chưa có), hoặc null = chỉ mở trang chọn project.
 */
export function serve(root, { port = 4600, host = '127.0.0.1', jobs = false, watch = false, devices = null, workers = null } = {}) {
  const first = root ? addProject(root) : null;
  // Job chụp ảnh điều khiển thiết bị và xóa dữ liệu app, nên chỉ bật khi được yêu cầu (--jobs).
  // Mỗi project một hàng đợi; các project dùng chung thiết bị nên chạy lần lượt (lock chung).
  const lock = createLock();
  const queues = new Map();
  const queueFor = (p) => {
    if (!jobs) return null;
    if (!queues.has(p.id)) queues.set(p.id, createJobQueue(p.root, { devices, workers, watch, lock, name: p.name }));
    return queues.get(p.id);
  };
  if (jobs) for (const p of listProjects()) if (!p.missing) queueFor(p);

  const index = path.join(VIEWER_DIR, 'index.html');
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
        return sendFile(res, safeJoin(VIEWER_DIR, url.pathname.slice(1))); // viewer/assets/* do Vite build ra
      }
      if (req.method === 'GET' && url.pathname === '/') {
        if (!fs.existsSync(index)) return send(res, 500, 'Viewer chưa được build. Chạy: npm run build:viewer', 'text/plain; charset=utf-8');
        return sendFile(res, index);
      }

      // ---- danh sách project ----
      if (url.pathname === '/api/projects' && req.method === 'GET') {
        return send(res, 200, { projects: listProjects().map(summary), canEdit: isLoopback(req), jobs });
      }
      if (url.pathname === '/api/projects' && req.method === 'POST') {
        if (!isLoopback(req)) return send(res, 403, { error: 'Chỉ thêm project được từ chính máy chạy server.' });
        const p = addProject(String((await readBody(req)).root ?? '').trim() || '.');
        queueFor(p);
        return send(res, 201, summary(p));
      }
      const del = /^\/api\/projects\/([\w-]+)$/.exec(url.pathname);
      if (del && req.method === 'DELETE') {
        if (!isLoopback(req)) return send(res, 403, { error: 'Chỉ bỏ project được từ chính máy chạy server.' });
        queues.get(del[1])?.close();
        queues.delete(del[1]);
        return send(res, 200, removeProject(del[1]));
      }

      // ---- một project: /p/<id>/... ----
      const pm = /^\/p\/([\w-]+)(\/.*)?$/.exec(url.pathname);
      if (!pm) return send(res, 404, { error: 'not found' });
      const entry = getProject(pm[1]);
      if (!entry) return send(res, 404, { error: `Không có project ${pm[1]}. Mở / để chọn project.` });
      const sub = pm[2] ?? '';
      if (req.method === 'GET' && (sub === '' || sub === '/')) {
        if (sub === '') { res.writeHead(302, { location: `/p/${entry.id}/` }); return res.end(); }
        return sendFile(res, index);
      }
      const root = entry.root;
      const queue = queueFor(entry);

      if (req.method === 'GET' && sub === '/api/graph') {
        return send(res, 200, {
          ...buildGraph(loadProject(root)), project: { id: entry.id, root },
          jobs: queue?.list() ?? [], jobsEnabled: Boolean(queue), watch: Boolean(queue && watch),
        });
      }
      if (sub === '/api/jobs' || sub.startsWith('/api/jobs/')) {
        if (!queue) return send(res, 403, { error: 'Job chụp ảnh đang tắt. Chạy: mflow serve --jobs' });
        if (req.method === 'GET') return send(res, 200, queue.list());
        if (req.method === 'POST' && sub === '/api/jobs') return send(res, 202, queue.enqueue(await readBody(req)));
        const j = /^\/api\/jobs\/(J-\d+)$/.exec(sub);
        if (req.method === 'DELETE' && j) return send(res, 200, queue.cancel(j[1]));
      }
      if (req.method === 'GET' && sub.startsWith('/shots/')) {
        return sendFile(res, safeJoin(path.join(root, '.mflow', 'shots'), decodeURIComponent(sub.slice('/shots/'.length))));
      }
      if (req.method === 'GET' && sub.startsWith('/runs/')) {
        return sendFile(res, safeJoin(path.join(root, '.mflow', 'runs'), decodeURIComponent(sub.slice('/runs/'.length))));
      }
      const run = /^\/api\/runs\/(R-[\w-]+)$/.exec(sub);
      if (req.method === 'GET' && run) return send(res, 200, readRun(loadProject(root), run[1]));
      // So 2 phiên bản: api/diff?screen=cart&a=3&b=5 (JSON), api/diff.png?... (ảnh)
      if (req.method === 'GET' && (sub === '/api/diff' || sub === '/api/diff.png')) {
        const q = url.searchParams;
        const d = diffVersions(loadProject(root), q.get('screen'), q.get('a'), q.get('b'), { image: true });
        if (sub.endsWith('.png')) return sendFile(res, d.image);
        const { image, ...rest } = d;
        return send(res, 200, { ...rest, from: { v: d.from.v, capturedAt: d.from.capturedAt, run: d.from.run }, to: { v: d.to.v, capturedAt: d.to.capturedAt, run: d.to.run } });
      }
      if (req.method === 'POST' && sub === '/api/notes') return send(res, 201, addNote(loadProject(root), await readBody(req)));
      const m = /^\/api\/notes\/([A-Za-z0-9-]+)$/.exec(sub);
      if (req.method === 'PATCH' && m) return send(res, 200, updateNote(loadProject(root), m[1], await readBody(req)));
      if (req.method === 'DELETE' && m) return send(res, 200, deleteNote(loadProject(root), m[1]));
      send(res, 404, { error: 'not found' });
    } catch (e) {
      send(res, 400, { error: e.message });
    }
  });

  server.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    // Đã có viewer chạy ở cổng này: thêm project vào đó thay vì mở server thứ hai.
    const base = `http://127.0.0.1:${port}`;
    try {
      const r = await fetch(`${base}/api/projects`, { method: first ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: first ? JSON.stringify({ root: first.root }) : undefined });
      if (!r.ok) throw new Error(await r.text());
      console.log(`Viewer đã chạy ở cổng ${port}.${first ? ` Mở: ${base.replace('127.0.0.1', 'localhost')}/p/${first.id}/` : ` Mở: ${base.replace('127.0.0.1', 'localhost')}/`}`);
    } catch {
      console.error(`✗ Cổng ${port} đang bận. Dùng --port khác.`);
      process.exitCode = 1;
    }
  });

  server.listen(port, host, () => {
    const base = `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`;
    console.log(`Meatro Flow viewer: ${base}/  (chọn project)`);
    if (first) console.log(`Project ${first.name}: ${base}/p/${first.id}/`);
    console.log(`${listProjects().length} project trong danh sách · Ctrl+C để dừng`);
    if (jobs) {
      console.log(`Job chụp ảnh: BẬT${watch ? ' · tự chụp khi sửa code' : ''}${devices ? ` · thiết bị: ${Array.isArray(devices) ? devices.join(', ') : devices}` : ''}. Mỗi lần chụp sẽ xóa dữ liệu app trên thiết bị.`);
      if (host === '0.0.0.0') console.log('Lưu ý: mọi máy trong mạng LAN mở được viewer đều bấm chụp được.');
      if (first) {
        const app = loadProject(first.root).app;
        if (watch && !app.build && app.platform !== 'web') console.log('Lưu ý: chưa khai báo app.build, --watch sẽ chụp bản app đang cài (chưa có code vừa sửa).');
      }
    }
  });
  return server;
}
