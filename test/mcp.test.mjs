import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

process.env.MFLOW_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-cfg-'));
const { serve } = await import('../cli/lib/serve.mjs');
const { addProject, listProjects } = await import('../cli/lib/registry.mjs');
const { loadProject } = await import('../cli/lib/project.mjs');
const { GUIDE_TOPICS, readGuide } = await import('../cli/lib/guide.mjs');
const { createHub } = await import('../cli/lib/agent.mjs');

const shop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../examples/shop');
const png = fs.readFileSync(path.join(shop, '.mflow/shots/home.png'));
const sleep = (n) => new Promise((r) => setTimeout(r, n));

async function setup(t, opts = {}) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-mcp-')));
  fs.cpSync(shop, tmp, { recursive: true });
  for (const d of ['runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const entry = addProject(tmp);
  const events = [];
  const ran = [];
  const runner = async (files, o, { flows, shotsAt }) => {
    ran.push(o.device);
    await sleep(30);
    for (const f of flows) for (const s of f.screens) fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
    return true;
  };
  const log = console.log; console.log = () => {};
  const server = serve(null, { port: 0, jobs: true, runner, listDevices: () => ['emulator-5554', 'phone'], onEvent: (e) => events.push(e), ...opts });
  await new Promise((r) => server.once('listening', r));
  console.log = log;
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { 'user-agent': 'claude-code/2.0 (cli)' } } }));
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { ...r, text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), images: r.content.filter((c) => c.type === 'image') };
  };
  const api = async (sub, method = 'GET', body, headers = {}) => {
    const r = await fetch(`${base}/p/${entry.id}/${sub}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  t.after(async () => { await client.close(); server.closeAllConnections(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  return { tmp, entry, events, ran, base, client, call, api };
}

/** Chờ agent gửi tin `kind` lên app. */
async function pendingOf(api, kind) {
  for (let i = 0; i < 100; i++) {
    const m = (await api('api/graph')).data.agent.messages.find((x) => x.kind === kind && x.status === 'pending');
    if (m) return m;
    await sleep(10);
  }
  throw new Error(`không thấy ${kind}`);
}

test('MCP: nối vào, tool, prompt, hướng dẫn, tìm project theo đường dẫn', async (t) => {
  const { tmp, client, call } = await setup(t);
  assert.ok(client.getInstructions().length < 2048, 'Claude Code cắt instructions dài hơn 2 KB');
  const { tools } = await client.listTools();
  assert.ok(tools.every((x) => x.description && x.inputSchema.type === 'object'));
  assert.ok((await client.listPrompts()).prompts.some((p) => p.name === 'work'));
  assert.match((await client.getPrompt({ name: 'fix', arguments: { task: 'N-1' } })).messages[0].content.text, /N-1/);
  for (const k of Object.keys(GUIDE_TOPICS)) {
    const g = readGuide(k);
    assert.doesNotMatch(g, /CLAUDE_PLUGIN_ROOT|references\/\w+\.md|ARGUMENTS/, k);
    assert.doesNotMatch(readGuide(k, { cli: true }), /guide\("/, k);
  }
  assert.match((await call('guide', { topic: 'overview' })).text, /show_screen/);

  assert.match((await call('show_screen', { project: path.join(tmp, 'app'), screen: 'cart' })).text, /cart/);
  const shot = await call('show_screen', { project: tmp, screen: 'home', image: true });
  assert.equal(shot.images[0].mimeType, 'image/png');
  assert.match((await call('find_screens', { project: tmp, query: 'btn_checkout' })).text, /^cart/m);
  assert.match((await call('validate', { project: tmp, screens: ['cart'] })).text, /0 lỗi/);
  assert.equal((await call('show_screen', { project: tmp })).isError, true); // thiếu screen
  assert.match((await call('project_status', { project: os.tmpdir() })).text, /chưa có \.mflow|nhiều project|Màn|màn/);
  assert.equal((await call('constructor', { project: tmp })).isError, true);

  // Project mới: init_project tạo .mflow/ và vào danh sách của app, không chép skill vào repo.
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-new-'));
  t.after(() => fs.rmSync(fresh, { recursive: true, force: true }));
  assert.match((await call('project_status', { project: fresh })).text, /init_project/);
  await call('init_project', { root: fresh, platform: 'web', url: 'http://localhost:5173', name: 'Mới' });
  assert.ok(listProjects().some((p) => p.name === 'Mới'));
  assert.equal(fs.existsSync(path.join(fresh, '.claude')), false);
});

test('MCP: chụp trên thiết bị phải được người dùng duyệt trên app', async (t) => {
  const { tmp, call, api, events, ran } = await setup(t);
  assert.match((await call('capture', { project: tmp, screens: ['home'], dryRun: true })).text, /1 màn → 1 flow/);

  // Chưa duyệt: trả về id để chờ, không chạy gì.
  const first = await call('capture', { project: tmp, screens: ['home'], reason: 'vừa sửa trang chủ', seconds: 0 });
  assert.match(first.text, /M-1: người dùng chưa trả lời/);
  assert.equal(ran.length, 0);
  const ask = await pendingOf(api, 'approval');
  assert.deepEqual(ask.devices, ['emulator-5554', 'phone']);
  assert.equal(ask.agent, 'Claude Code');
  assert.equal(events.at(-1).message.id, 'M-1');
  assert.equal(events.at(-1).projectName, 'Shop demo');

  assert.equal((await api('api/agent/messages/M-1', 'POST', { answer: 'may-la' })).status, 400);
  assert.equal(ran.length, 0);
  const waiting = call('wait', { project: tmp, id: 'M-1', seconds: 20 });
  assert.equal((await api('api/agent/messages/M-1', 'POST', { answer: 'phone', remember: true })).status, 200);
  assert.match((await waiting).text, /J-1: xong[\s\S]*1\/1 màn chụp được/);
  assert.deepEqual(ran, ['phone']);
  assert.equal((await api('api/agent/messages/M-1', 'POST', { answer: 'phone' })).status, 400); // không duyệt hai lần

  // Đã nhớ máy: lần sau chạy luôn; thu hồi thì hỏi lại; từ chối thì không chạy.
  assert.match((await call('capture', { project: tmp, screens: ['cart'], seconds: 20 })).text, /J-2: xong/);
  await api('api/agent/allow', 'DELETE');
  const denied = call('capture', { project: tmp, screens: ['home'], seconds: 20 });
  const m = await pendingOf(api, 'approval');
  await api(`api/agent/messages/${m.id}`, 'POST', { decline: true });
  assert.match((await denied).text, /KHÔNG cho chụp/);
  assert.equal(ran.length, 2);
});

test('MCP: app tắt chụp hoặc không có thiết bị thì báo rõ', async (t) => {
  const off = await setup(t, { jobs: false });
  assert.match((await off.call('capture', { project: off.tmp, screens: ['home'] })).text, /Chụp ảnh đang tắt/);
  const none = await setup(t, { listDevices: () => [] });
  const r = await none.call('capture', { project: none.tmp, screens: ['home'] });
  assert.equal(r.isError, true);
  assert.match(r.text, /Không thấy thiết bị Android/);
});

test('MCP: người dùng giao việc và trả lời câu hỏi trên app', async (t) => {
  const { tmp, call, api } = await setup(t);
  assert.match((await call('wait_for_user', { project: tmp, seconds: 0 })).text, /Chưa có việc mới/);

  const waiting = call('wait_for_user', { project: tmp, seconds: 20 });
  await sleep(50);
  assert.equal((await api('api/graph')).data.agent.clients[0].waiting, true);
  await api('api/agent/messages', 'POST', { task: 'N-1', text: 'làm trước nhé' });
  const got = await waiting;
  assert.match(got.text, /giao task N-1, dặn thêm: làm trước nhé/);
  assert.match(got.text, /resolve_task \{ id: "N-1"/);
  assert.ok(got.images.length >= 1);
  assert.equal(loadProject(tmp).notes.find((n) => n.id === 'N-1').status, 'in_progress');
  assert.match((await call('wait_for_user', { project: tmp, seconds: 0 })).text, /Chưa có việc mới/); // mỗi tin nhận một lần
  assert.equal((await api('api/agent/messages', 'POST', { task: 'N-999' })).status, 400);

  await call('resolve_task', { project: tmp, id: 'N-1', resolution: 'Sửa màu nút' });
  assert.equal(loadProject(tmp).notes.find((n) => n.id === 'N-1').status, 'review');

  const asked = call('ask_user', { project: tmp, question: 'Dùng màu nào?', options: ['Xanh', 'Đỏ'], seconds: 20 });
  const q = await pendingOf(api, 'question');
  await api(`api/agent/messages/${q.id}`, 'POST', { answer: 'Đỏ' });
  assert.match((await asked).text, /người dùng trả lời: Đỏ/);
});

test('MCP: client ngắt giữa chừng thì tin của người dùng không bị mất', async (t) => {
  const { tmp, base, call, api } = await setup(t);
  const ctl = new AbortController();
  const p = fetch(`${base}/mcp`, {
    method: 'POST', signal: ctl.signal,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wait_for_user', arguments: { project: tmp, seconds: 30 } } }),
  }).then((r) => r.text()).catch(() => null);
  await sleep(80);
  ctl.abort();
  await p;
  await sleep(50);
  await api('api/agent/messages', 'POST', { text: 'còn đây không' });
  assert.match((await call('wait_for_user', { project: tmp, seconds: 1 })).text, /còn đây không/);
});

test('chỉ nhận MCP và lệnh gửi agent từ chính máy này', async (t) => {
  const { base, api, entry } = await setup(t);
  const evil = { origin: 'https://evil.example' };
  assert.equal((await fetch(`${base}/mcp`, { method: 'POST', headers: { ...evil, 'content-type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await api('api/jobs', 'POST', { mode: 'all' }, evil)).status, 403);
  assert.equal((await api('api/agent/messages', 'POST', { text: 'x' }, evil)).status, 403);
  assert.equal((await api('api/agent/messages', 'POST', { text: 'x' }, { origin: 'http://localhost:5173' })).status, 201);
  // Tên miền lạ trỏ về 127.0.0.1 (DNS rebinding).
  const { port } = new URL(base);
  const status = await new Promise((resolve) => http.request({ port, path: `/p/${entry.id}/api/agent/messages`, method: 'POST', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end('{"text":"x"}'));
  assert.equal(status, 403);
});

test('tin giao cho agent còn nguyên sau khi mở lại app', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-hub-'));
  createHub({ dir }).send('p1', { text: 'việc 1' });
  const hub = createHub({ dir });
  assert.equal(hub.list('p1')[0].text, 'việc 1');
  assert.equal(hub.send('p1', { text: 'việc 2' }).id, 'M-2');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('api/help: lệnh CLI, tool và câu lệnh mẫu cho trang Hướng dẫn', async (t) => {
  const { base } = await setup(t);
  const h = await (await fetch(`${base}/api/help`)).json();
  assert.ok(h.commands.length && h.cli.file.endsWith('mflow.mjs'));
  const shown = h.tools.find((x) => x.name === 'show_screen');
  assert.deepEqual(shown.params.filter((p) => p.required).map((p) => p.name), ['project', 'screen']);
  assert.ok(h.prompts.some((p) => p.name === 'fix'));
});
