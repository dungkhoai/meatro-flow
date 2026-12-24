// Mở thử bản app vừa đóng gói (app/dist/) và gọi lõi của nó, để không phát hành bản không khởi động được.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './bundle.mjs';

const PORT = 4656;
const BASE = `http://127.0.0.1:${PORT}`;
const dist = path.join(ROOT, 'app', 'dist');
const EXE = { linux: ['linux-unpacked/meatro-flow-app'], win32: ['win-unpacked/Meatro Flow.exe'], darwin: ['mac-arm64', 'mac'].map((d) => `${d}/Meatro Flow.app/Contents/MacOS/Meatro Flow`) }[process.platform];
const exe = EXE.map((f) => path.join(dist, f)).find((f) => fs.existsSync(f));
if (!exe) throw new Error(`Không thấy app trong ${dist}. Chạy: npm run build:app`);

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-smoke-')));
fs.cpSync(path.join(ROOT, 'examples', 'shop'), path.join(tmp, 'shop'), { recursive: true });
const child = spawn(exe, [`--user-data-dir=${path.join(tmp, 'data')}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, MFLOW_APP_PORT: String(PORT), MFLOW_CONFIG_DIR: path.join(tmp, 'config') } });
let log = '';
let exited = null;
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
child.on('error', (e) => { exited = e.message; });
child.on('exit', (code, signal) => { exited = `mã ${code ?? signal}`; });

const get = async (url, init) => {
  const r = await fetch(BASE + url, { signal: AbortSignal.timeout(10_000), ...init });
  if (!r.ok) throw new Error(`${url}: ${r.status} ${await r.text()}`);
  return r;
};
const json = async (...a) => (await get(...a)).json();

try {
  const until = Date.now() + 60_000;
  let info = null;
  while (!info) {
    if (exited) throw new Error(`App dừng khi khởi động (${exited}).`);
    if (Date.now() > until) throw new Error('App không trả lời sau 60 giây.');
    info = await json('/api/info').catch(() => null);
    if (!info) await new Promise((r) => setTimeout(r, 500));
  }
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (info.version !== version) throw new Error(`App là bản ${info.version}, cần ${version}.`);
  const js = /assets\/[^"]+\.js/.exec(await (await get('/')).text())[0];
  await get(`/${js}`);
  const p = await json('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ root: path.join(tmp, 'shop') }) });
  const graph = await json(`/p/${p.id}/api/graph`);
  await get(`/p/${p.id}/${graph.screens.find((s) => s.shot).shot.url}`);
  const help = await json('/api/help');
  if (!graph.screens.length || !help.tools.length) throw new Error('Thiếu dữ liệu màn hình hoặc tool MCP.');
  await new Promise((r) => setTimeout(r, 1500));
  if (exited) throw new Error(`App dừng sau khi mở (${exited}).`);
  console.log(`✓ ${path.basename(exe)} ${info.version} trên ${process.platform}/${process.arch}: ${graph.screens.length} màn, ${help.tools.length} tool MCP`);
} catch (e) {
  console.error(`✗ ${e.message}\n${log.slice(-3000)}`);
  process.exitCode = 1;
} finally {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 1500));
  child.kill('SIGKILL');
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* Windows còn giữ file: thư mục tạm */ }
  process.exit();
}
