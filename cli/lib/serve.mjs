// Web viewer chạy local cho mọi project trên máy: đọc lại .mflow mỗi lần gọi API nên sửa yaml là thấy ngay.
//
//   /                         trang chọn project
//   /p/<id>/                  viewer của một project (URL trong viewer đều tương đối với đây)
//   /p/<id>/api/...  /p/<id>/shots/...  /p/<id>/runs/...
//   /mcp                      cổng MCP cho agent (chỉ từ chính máy này)
//   /api/info                 phiên bản, đang chụp hay không (app dùng để nhận ra server của mình)
//   /api/projects             danh sách project (GET), thêm (POST {root}), bỏ khỏi danh sách (DELETE /api/projects/<id>)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { addNote, deleteNote, loadProject, updateNote } from './project.mjs';
import { buildGraph } from './graph.mjs';
import { diffVersions, listRuns, readRun } from './versions.mjs';
import { createJobQueue, createLock } from './jobs.mjs';
import { addProject, getProject, listProjects, removeProject } from './registry.mjs';
import * as qc from './qc.mjs';
import * as storage from './storage.mjs';
import { COMMAND_GROUPS, COMMON_OPTS } from './commands.mjs';
import { CLI_FILE, VERSION, VIEWER_DIR } from './kit.mjs';
import { createHub } from './agent.mjs';
import { detectDevices, deviceNames } from './maestro.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sendFile(res, file) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'not found' });
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
}

/** Ảnh/video bằng chứng: trả theo khoảng byte (Range) để video tua được, không nạp cả file vào bộ nhớ. */
function sendMedia(req, res, file) {
  const type = qc.QC_TYPES[path.extname(file ?? '').toLowerCase()];
  if (!type || !fs.existsSync(file)) return send(res, 404, { error: 'not found' });
  const { size } = fs.statSync(file);
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0, end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, size - Number(m[2]));
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(headers['content-range'] ? 206 : 200, { ...headers, 'content-length': end - start + 1 });
  const s = fs.createReadStream(file, { start, end });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  s.pipe(res);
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

const LOCAL_NAMES = ['localhost', '127.0.0.1', '[::1]'];
const hostName = (h) => { try { return new URL(`http://${h}`).hostname; } catch { return ''; } };
/** Request tới đúng tên máy này từ chính máy này (chặn trang web lạ trỏ tên miền về 127.0.0.1). */
const isLocal = (req) => isLoopback(req) && LOCAL_NAMES.includes(hostName(req.headers.host));
/** Trình duyệt gửi kèm Origin: chỉ nhận từ chính viewer (cùng tên máy), để trang web khác không bấm chụp hộ được. */
function originOk(req) {
  const { origin } = req.headers;
  if (!origin) return true;
  try {
    const from = new URL(origin).hostname, to = hostName(req.headers.host);
    return from === to || (LOCAL_NAMES.includes(from) && LOCAL_NAMES.includes(to));
  } catch { return false; }
}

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
export function serve(root, { port = 4600, host = '127.0.0.1', jobs = false, watch = false, devices = null, workers = null, onEvent = (e) => process.parentPort?.postMessage(e), runner = undefined, listDevices = detectDevices } = {}) {
  const first = root ? addProject(root) : null;
  // Job chụp ảnh điều khiển thiết bị và xóa dữ liệu app, nên chỉ bật khi được yêu cầu (--jobs).
  // Mỗi project một hàng đợi; các project dùng chung thiết bị nên chạy lần lượt (lock chung).
  const lock = createLock();
  const queues = new Map();
  const queueFor = (p) => {
    if (!jobs) return null;
    if (!queues.has(p.id)) queues.set(p.id, createJobQueue(p.root, { devices, workers, watch, lock, runner, name: p.name }));
    return queues.get(p.id);
  };
  if (jobs) for (const p of listProjects()) if (!p.missing) queueFor(p);

  const hub = createHub({ onEvent: (e) => onEvent({ ...e, projectName: getProject(e.project)?.name ?? e.project }) });

  const enqueueFor = (entry, { mode, screens, build, label }, device) =>
    queueFor(entry).enqueue({ mode, screens, build, label, source: 'agent', devices: device ? [device] : null }).job.id;

  /** Agent xin chụp: web chạy luôn (không đụng thiết bị); app native hỏi người dùng, trừ khi họ đã cho phép máy đó. */
  function requestCapture(entry, project, params, agent) {
    if (!jobs) throw new Error('Chụp ảnh đang tắt (server chạy không có --jobs). Nhờ người dùng mở app Meatro Flow, hoặc chạy: mflow serve --jobs');
    const { platform } = project.app;
    if (platform === 'web') return { job: enqueueFor(entry, params) };
    const list = Array.isArray(devices) ? devices : listDevices(platform);
    if (!list.length) throw new Error(`Không thấy thiết bị ${platform === 'ios' ? 'iOS' : 'Android'} nào. Nhờ người dùng mở emulator/simulator hoặc cắm máy rồi gọi lại.`);
    const device = hub.allow.get(entry.id);
    if (device && list.includes(device)) return { job: enqueueFor(entry, params, device) };
    const { count, reason, ...capture } = params;
    return { message: hub.ask(entry.id, { kind: 'approval', text: reason ? String(reason) : '', capture, count, devices: list, agent }) };
  }

  /** Người dùng trả lời câu hỏi hoặc duyệt chụp trên app. */
  function answerMessage(entry, id, body) {
    const m = hub.get(entry.id, id);
    if (m?.kind !== 'approval' || body.decline || m.status !== 'pending') return hub.answer(entry.id, id, body);
    if (!jobs) throw new Error('Chụp ảnh đang tắt. Mở app Meatro Flow hoặc chạy: mflow serve --jobs');
    if (!m.devices.includes(body.answer)) throw new Error('Chọn một thiết bị trong danh sách.');
    const job = enqueueFor(entry, m.capture, body.answer);
    hub.update(entry.id, id, { job });
    if (body.remember) hub.allow.set(entry.id, body.answer);
    return hub.answer(entry.id, id, body);
  }

  // SDK MCP chỉ nạp khi có agent nối vào, để mflow serve mở nhanh.
  let mcp = null;
  const mcpHandler = () => (mcp ??= import('./mcp.mjs').then((m) => m.createMcp({ hub, queueFor, requestCapture })));

  const index = path.join(VIEWER_DIR, 'index.html');
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/mcp') {
        if (!isLocal(req) || !originOk(req)) return send(res, 403, { error: 'MCP chỉ dùng được từ chính máy chạy app.' });
        return await (await mcpHandler())(req, res);
      }
      if (req.method !== 'GET' && !originOk(req)) return send(res, 403, { error: 'Yêu cầu từ trang web khác bị chặn.' });
      if (url.pathname === '/api/info' && req.method === 'GET') {
        return send(res, 200, { app: 'meatro-flow', version: VERSION, jobs, mcp: '/mcp', capturing: lock.holder, local: isLocal(req) });
      }
      if (url.pathname === '/api/help' && req.method === 'GET') {
        // AppImage (và app macOS chưa kéo vào Applications) chạy từ thư mục tạm, đổi sau mỗi lần mở: báo để trang Hướng dẫn nói rõ.
        const cli = isLocal(req) ? { file: CLI_FILE, temporary: /\/\.mount_|\/AppTranslocation\//.test(CLI_FILE) } : null;
        return send(res, 200, { cli, commands: COMMAND_GROUPS, common: COMMON_OPTS, ...(await mcpHandler()).describe() });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
        return sendFile(res, safeJoin(VIEWER_DIR, url.pathname.slice(1))); // viewer/assets/* do Vite build ra
      }
      if (req.method === 'GET' && url.pathname === '/') {
        if (!fs.existsSync(index)) return send(res, 500, 'Viewer chưa được build. Chạy: npm run build:viewer', 'text/plain; charset=utf-8');
        return sendFile(res, index);
      }

      // ---- danh sách project ----
      if (url.pathname === '/api/projects' && req.method === 'GET') {
        return send(res, 200, { projects: listProjects().map((p) => ({
            ...summary(p),
            pending: hub.pending(p.id).map(({ id, kind, text, count, agent }) => ({ id, kind, text, count, agent })),
            job: queues.get(p.id)?.list().find((j) => j.status === 'running' || j.status === 'queued') ?? null,
            agents: hub.clients(p.id),
          })),
          canEdit: isLoopback(req), jobs,
        });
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
          agent: { messages: hub.list(entry.id), clients: hub.clients(entry.id), allowed: hub.allow.get(entry.id), canWrite: isLocal(req) },
        });
      }
      // ---- agent ↔ người dùng ----
      if (sub.startsWith('/api/agent/')) {
        // Tin gửi agent là chỉ thị cho một chương trình sửa được code trên máy này: không nhận từ máy khác trong LAN.
        if (!isLocal(req)) return send(res, 403, { error: 'Chỉ nhắn được cho agent từ chính máy chạy app.' });
        const am = /^\/api\/agent\/messages\/(M-\d+)$/.exec(sub);
        if (req.method === 'POST' && sub === '/api/agent/messages') {
          const body = await readBody(req);
          if (body.task && !loadProject(root).notes.some((n) => n.id === body.task)) throw new Error(`Không có task ${body.task}.`);
          return send(res, 201, hub.send(entry.id, body));
        }
        if (req.method === 'POST' && am) return send(res, 200, answerMessage(entry, am[1], await readBody(req)));
        if (req.method === 'DELETE' && am) return send(res, 200, hub.withdraw(entry.id, am[1]));
        if (req.method === 'DELETE' && sub === '/api/agent/allow') { hub.allow.clear(entry.id); return send(res, 200, {}); }
        return send(res, 404, { error: 'not found' });
      }
      // ---- ảnh QC ----
      if (req.method === 'GET' && sub.startsWith('/qc/files/')) {
        return sendMedia(req, res, safeJoin(path.join(root, '.mflow', 'qc', 'files'), decodeURIComponent(sub.slice('/qc/files/'.length))));
      }
      if (sub === '/api/qc' && req.method === 'POST') {
        const q = url.searchParams;
        const from = q.get('from') ? { image: q.get('from'), t: q.get('t') } : null;
        return send(res, 201, await qc.addImage(loadProject(root), req, { name: q.get('name'), version: q.get('version'), screen: q.get('screen'), author: q.get('author'), from }));
      }
      if (sub === '/api/qc' && req.method === 'PATCH') { const { ids, ...patch } = await readBody(req); return send(res, 200, qc.updateImages(loadProject(root), ids ?? [], patch)); }
      if (sub === '/api/qc' && req.method === 'DELETE') return send(res, 200, qc.deleteImages(loadProject(root), (await readBody(req)).ids ?? []));
      // ---- dung lượng ----
      if (sub === '/api/storage' && req.method === 'GET') {
        const q = url.searchParams;
        return send(res, 200, storage.summarize(storage.plan(loadProject(root), { keep: q.get('keep') ?? undefined, runs: q.get('runs') ?? undefined })));
      }
      if (sub === '/api/storage' && req.method === 'POST') {
        if (!isLocal(req)) return send(res, 403, { error: 'Chỉ dọn được từ chính máy chạy app.' });
        if (queue?.list().some((j) => j.status === 'running' || j.status === 'queued')) throw new Error('Project này đang chụp hoặc chờ chụp. Chụp xong rồi dọn.');
        const body = await readBody(req);
        const r = storage.clean(loadProject(root), body);
        if (body.remember) storage.rememberLimits(loadProject(root), body);
        return send(res, 200, r);
      }
      if (req.method === 'GET' && sub === '/api/devices') {
        const { platform } = loadProject(root).app;
        const names = platform === 'web' ? {} : deviceNames(platform);
        const list = platform === 'web' ? [] : Array.isArray(devices) ? devices : listDevices(platform);
        return send(res, 200, { platform, devices: list.map((id) => ({ id, name: names[id] ?? id })) });
      }
      if (sub === '/api/jobs' || sub.startsWith('/api/jobs/')) {
        if (!queue) return send(res, 403, { error: 'Job chụp ảnh đang tắt. Chạy: mflow serve --jobs' });
        if (req.method === 'GET') return send(res, 200, queue.list());
        if (req.method === 'POST' && sub === '/api/jobs') {
          const body = await readBody(req);
          const { platform } = loadProject(root).app;
          // Chụp xóa dữ liệu app: nhiều máy đang nối thì phải nói rõ máy nào, không để Maestro tự chọn.
          if (platform !== 'web' && !devices) {
            const list = listDevices(platform);
            if (!body.devices?.length && list.length > 1) throw new Error('Có nhiều máy đang nối. Chọn máy để chụp.');
            if (body.devices?.some((d) => !list.includes(d))) throw new Error('Máy đã chọn không còn kết nối.');
          }
          return send(res, 202, queue.enqueue(body));
        }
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
      if (!res.headersSent) send(res, 400, { error: e.message });
      else res.end();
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
    onEvent({ type: 'listening', port: server.address().port });
    console.log(`Meatro Flow viewer: ${base}/  (chọn project)`);
    console.log(`MCP cho agent: http://127.0.0.1:${server.address().port}/mcp`);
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
