import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

process.env.MFLOW_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-cfg-'));
const { serve } = await import('../cli/lib/serve.mjs');
const { addProject } = await import('../cli/lib/registry.mjs');
const { loadProject, addNote, setNoteStatus, writeSnapshots } = await import('../cli/lib/project.mjs');
const { taskContext, taskToMarkdown } = await import('../cli/lib/task.mjs');
const { validate } = await import('../cli/lib/validate.mjs');
const { readShots, recordShot, saveRun, startRun } = await import('../cli/lib/versions.mjs');
const qc = await import('../cli/lib/qc.mjs');
const storage = await import('../cli/lib/storage.mjs');

const shop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../examples/shop');
const png = (r, g, b) => { const i = new PNG({ width: 60, height: 120 }); for (let k = 0; k < i.data.length; k += 4) i.data.set([r, g, b, 255], k); return PNG.sync.write(i); };
function copy(t) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-qc-')));
  fs.cpSync(shop, tmp, { recursive: true });
  for (const d of ['runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  return tmp;
}
const quiet = (f) => { const l = console.log; console.log = () => {}; try { return f(); } finally { console.log = l; } };

test('ảnh QC: thêm qua server, khoanh lỗi thành task chung, xóa ảnh còn task thì bị chặn', async (t) => {
  const root = copy(t);
  const entry = addProject(root);
  const server = quiet(() => serve(null, { port: 0, jobs: true, listDevices: () => ['a', 'b'], runner: async () => { throw new Error('không được chụp'); } }));
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}/p/${entry.id}/`;
  const api = async (sub, method = 'GET', body, headers) => { const r = await fetch(base + sub, { method, body: body instanceof Buffer ? body : body && JSON.stringify(body), headers }); return { status: r.status, data: await r.json() }; };

  const up = await api(`api/qc?name=${encodeURIComponent('Đăng nhập lỗi.png')}&version=1.4.2`, 'POST', png(9, 9, 9));
  assert.equal(up.status, 201);
  assert.equal(up.data.id, 'E-1');
  assert.equal(up.data.file, 'E-1-dang-nhap-loi.png');
  assert.equal((await api('api/qc?name=x.png', 'POST', Buffer.from('không phải ảnh'))).status, 400);
  assert.equal((await api('api/qc?name=x.sh', 'POST', png(1, 1, 1))).status, 400);
  assert.equal((await api('api/qc?name=y.png', 'POST', png(1, 1, 1), { origin: 'https://evil.example' })).status, 403);
  const part = await fetch(`${base}qc/files/${up.data.file}`, { headers: { range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(Buffer.from(await part.arrayBuffer()).toString('latin1'), '\x89PNG');
  assert.equal((await fetch(`${base}qc/files/..%2Fimages.yaml`)).status, 404);

  // Chưa biết là màn nào vẫn ghi được task; gắn màn sau thì agent có vị trí trong code.
  const n = (await api('api/notes', 'POST', { image: 'E-1', build: '1.4.2', text: 'Chữ bị cắt', region: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 } })).data;
  assert.equal(n.screen, undefined);
  let p = loadProject(root);
  assert.ok(!validate(p).some((i) => i.message.includes(n.id)));
  let md = taskToMarkdown(taskContext(p, n.id), root);
  assert.match(md, /Ảnh của QC/); assert.match(md, /1\.4\.2/); assert.match(md, /chưa gắn màn/); assert.match(md, /crop\.png/);
  assert.equal((await api(`api/notes/${n.id}`, 'PATCH', { screen: 'khong_co' })).status, 400);
  await api(`api/notes/${n.id}`, 'PATCH', { screen: 'home' });
  p = loadProject(root);
  md = taskToMarkdown(taskContext(p, n.id), root, { mcp: true });
  assert.match(md, /Vị trí trong code/); assert.match(md, /Ảnh của QC/); assert.match(md, /Ảnh app tự chụp/);
  assert.equal(p.notes.find((x) => x.id === n.id).shot, undefined); // vùng thuộc ảnh QC, không phải ảnh app chụp

  assert.equal((await api('api/qc', 'PATCH', { ids: ['E-1'], version: '1.4.3', screen: 'home' })).data[0].version, '1.4.3');
  assert.equal((await api('api/graph')).data.qc.length, 1);
  assert.match((await api('api/qc', 'DELETE', { ids: ['E-1'] })).data.error, new RegExp(n.id));
  await api(`api/notes/${n.id}`, 'PATCH', { status: 'done' });
  assert.deepEqual((await api('api/qc', 'DELETE', { ids: ['E-1'] })).data, ['E-1']);
  assert.equal(fs.readdirSync(path.join(root, '.mflow/qc/files')).length, 0);

  // Hai máy đang nối: không cho chụp khi chưa chọn máy.
  assert.match((await api('api/jobs', 'POST', { mode: 'screens', screens: ['home'] })).data.error, /Chọn máy/);
  assert.match((await api('api/jobs', 'POST', { mode: 'screens', screens: ['home'], devices: ['c'] })).data.error, /không còn kết nối/);
});

test('dọn dung lượng: giữ N bản, giữ bản task còn cần, không động tới mục không chọn', async (t) => {
  const root = copy(t);
  let p = loadProject(root);
  // Bắt đầu lại từ đầu: 6 bản ảnh của màn home, bản 2 đang có task mở.
  fs.rmSync(p.shotsDir, { recursive: true });
  fs.mkdirSync(p.shotsDir, { recursive: true });
  p.notes.splice(0);
  const shots = {};
  for (let i = 1; i <= 6; i++) {
    const f = path.join(p.shotsDir, 'in.png');
    fs.writeFileSync(f, png(i * 42, 0, 0));
    recordShot(p, shots, 'home', f, { at: `2026-01-0${i}T00:00:00.000Z` });
    writeSnapshots(p, shots);
    if (i === 2) addNote(p, { screen: 'home', text: 'x', region: '0.1,0.1,0.2,0.2' });
  }
  for (let i = 1; i <= 4; i++) fs.mkdirSync(path.join(root, `.mflow/runs/R-2026010${i}-000000/home`), { recursive: true });
  fs.writeFileSync(path.join(root, '.mflow/runs/R-20260101-000000/home/maestro.log'), 'x'.repeat(5000));

  // Dữ liệu cũ: bản mới nhất còn nằm thêm trong versions/.
  const top = shots.home.versions[0];
  top.file = 'versions/home/home_20260106-000000_v006.png';
  fs.copyFileSync(path.join(p.shotsDir, 'home.png'), path.join(p.shotsDir, top.file));
  writeSnapshots(p, shots);

  const pl = storage.plan(p, { keep: 2, runs: 2 });
  assert.deepEqual(pl.items.versions.list.map((x) => x.v), [4, 3, 1]); // bản 2 còn task mở nên giữ
  assert.equal(pl.items.twins.count, 1);
  assert.equal(pl.items.logs.count, 2);
  assert.equal(pl.items.unused.count, 0);
  assert.throws(() => storage.clean(p, { items: [] }));

  const run = startRun(p); saveRun(p, run);
  assert.throws(() => storage.clean(p, { items: ['versions'] }), /Đang có lượt chụp/);
  run.finishedAt = new Date().toISOString(); saveRun(p, run);

  const r = storage.clean(p, { keep: 2, runs: 2, items: ['versions', 'twins'] });
  assert.ok(r.freed > 0);
  const after = readShots(p).home;
  assert.deepEqual(after.versions.map((x) => x.v), [6, 5, 2]);
  for (const v of after.versions) assert.ok(fs.existsSync(path.join(p.shotsDir, v.file)), v.file);
  assert.equal(after.versions[0].file, 'home.png');
  assert.ok(fs.existsSync(path.join(root, '.mflow/runs/R-20260101-000000')), 'log không được chọn thì giữ');

  // Chụp tiếp sau khi dọn: bản 6 được chép sang versions/ trước khi ghi đè.
  const f = path.join(p.shotsDir, 'in.png');
  fs.writeFileSync(f, png(0, 200, 0));
  const s2 = readShots(p);
  assert.equal(recordShot(p, s2, 'home', f).v, 7);
  assert.ok(fs.existsSync(path.join(p.shotsDir, s2.home.versions[1].file)));

  // Ảnh QC chỉ được dọn khi mọi task trên ảnh đã xong.
  const e = await qc.addImage(p, Readable.from([png(5, 5, 5)]), { name: 'a.png' });
  const n = addNote(p, { image: e.id, text: 'y' });
  assert.equal(storage.plan(p).items.qc.count, 0);
  setNoteStatus(p, n.id, 'done');
  assert.equal(storage.plan(p).items.qc.count, 1);

  const before = fs.readFileSync(p.screensFile, 'utf8');
  storage.rememberLimits(p, { keep: 4, runs: 1 });
  p = loadProject(root);
  assert.equal(p.app.keepVersions, 4);
  assert.equal(p.app.keepRunArtifacts, 1);
  const comments = (x) => x.split('\n').filter((l) => l.trim().startsWith('#')).length;
  assert.equal(comments(fs.readFileSync(p.screensFile, 'utf8')), comments(before));
});
