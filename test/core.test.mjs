import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject } from '../cli/lib/project.mjs';
import { buildFlow, findPath, pathToText } from '../cli/lib/path.mjs';
import { validate } from '../cli/lib/validate.mjs';
import os from 'node:os';
import fsSync from 'node:fs';

// Không đụng danh sách project thật của máy (~/.config/meatro-flow).
process.env.MFLOW_CONFIG_DIR = fsSync.mkdtempSync(path.join(os.tmpdir(), 'mflow-cfg-'));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../examples/shop');
const project = loadProject(root);

test('đường đi ngắn nhất qua tab Giỏ hàng', () => {
  const p = findPath(project, 'checkout');
  assert.equal(p.start.kind, 'launch');
  // Nút Thanh toán chỉ có khi giỏ có hàng: đi qua trạng thái cart@has_item (kéo theo seed cart_has_item).
  assert.deepEqual(p.hops.map((h) => h.action.id), ['tab_cart', '@has_item', 'btn_checkout']);
  assert.match(pathToText(project, p), /chạy trước: login, cart_has_item/);
});

test('dùng deep link khi ngắn hơn', () => {
  const p = findPath(project, 'forgot_password');
  assert.equal(p.start.kind, 'deeplink');
  assert.equal(p.start.screen, 'login');
});

test('màn không có đường vào trả về null', () => {
  assert.equal(findPath(project, 'promo_legacy'), null);
});

test('flow có assert từng bước, steps riêng và screenshot', () => {
  const yaml = buildFlow(project, findPath(project, 'product_detail'), { screenshot: '/tmp/x' });
  assert.match(yaml, /appId: com\.example\.shop\n---/);
  assert.match(yaml, /id: screen_home/);
  assert.match(yaml, /index: 0/);
  assert.match(yaml, /id: screen_product_detail/);
  assert.match(yaml, /takeScreenshot: \/tmp\/x/);
});

test('validate --code của ví dụ: không lỗi, đúng 2 cảnh báo', () => {
  const issues = validate(project, { code: true });
  assert.equal(issues.filter((i) => i.level === 'error').length, 0);
  assert.deepEqual(issues.map((i) => i.screen).sort(), ['order_success', 'promo_legacy']);
});

test('validate bắt action trỏ tới màn không tồn tại', () => {
  const broken = structuredClone(project);
  broken.screens.cart.actions.push({ id: 'btn_x', label: 'X', to: 'nowhere', steps: null });
  assert.ok(validate(broken).some((i) => i.level === 'error' && /nowhere/.test(i.message)));
});

test('task context: tìm đúng file:dòng và cắt vùng ảnh', async () => {
  const { taskContext } = await import('../cli/lib/task.mjs');
  const fs = await import('node:fs');
  const ctx = taskContext(project, 'N-1');
  assert.equal(ctx.element.id, 'btn_pay');
  assert.ok(ctx.code.some((c) => c.file.endsWith('CheckoutScreen.kt') && c.match === 'btn_pay'));
  assert.ok(fs.existsSync(ctx.images.crop));
  assert.deepEqual(ctx.images.size, { width: 360, height: 720 });
  assert.ok(ctx.images.pixels.w > 300);
});

test('next ưu tiên task đang làm', async () => {
  const { nextTask } = await import('../cli/lib/task.mjs');
  const fake = { ...project, notes: [
    { id: 'N-1', screen: 'home', status: 'open', created: '2026-01-01T00:00:00Z' },
    { id: 'N-2', screen: 'cart', status: 'in_progress', created: '2026-01-02T00:00:00Z' },
    { id: 'N-3', screen: 'settings', status: 'open', created: '2026-01-03T00:00:00Z' },
    { id: 'N-4', screen: 'settings', status: 'review', created: '2025-01-01T00:00:00Z' },
  ] };
  assert.equal(nextTask(fake).id, 'N-2');
  assert.equal(nextTask(fake, { screen: 'settings' }).id, 'N-3');
});

test('capture: lưu phiên bản theo lượt chạy, bỏ qua thanh trạng thái, ghi lỗi đường đi', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { PNG } = await import('pngjs');
  const { capture } = await import('../cli/lib/maestro.mjs');
  const { readShots, listRuns, diffVersions } = await import('../cli/lib/versions.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(root, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const p = loadProject(tmp);
  // Ảnh 100x200: nền trắng, "thanh trạng thái" 4px trên cùng, một khối màu ở giữa.
  const png = (status, block) => {
    const img = new PNG({ width: 100, height: 200 });
    for (let y = 0; y < 200; y++) for (let x = 0; x < 100; x++) {
      const i = (100 * y + x) << 2;
      const c = y < 4 ? status : (y >= 80 && y < 100 && x >= 10 && x < 90 ? block : [255, 255, 255]);
      img.data.set([...c, 255], i);
    }
    return PNG.sync.write(img);
  };
  let frame = {};
  // Runner giả thay Maestro: mỗi flow chụp lần lượt các màn dọc đường, màn không có trong frame = kẹt.
  const runner = async (files, opts, { flows, shotsAt }) => {
    let ok = true;
    for (const f of flows) {
      for (const s of f.screens) {
        if (!frame[s]) {
          ok = false;
          fs.mkdirSync(opts.outputDir, { recursive: true });
          fs.writeFileSync(path.join(opts.outputDir, `commands-mflow-${f.target}.json`), JSON.stringify([{ command: { tapOnElement: { description: 'Tap on id: tab_cart' } }, metadata: { status: 'FAILED' } }]));
          break;
        }
        fs.writeFileSync(`${shotsAt(f, s)}.png`, frame[s]);
      }
    }
    return ok;
  };
  const log = console.log, err = console.error;
  console.log = console.error = () => {};
  try {
    frame = { home: png([0, 0, 0], [0, 0, 255]) };
    const r1 = await capture(p, ['home', 'cart'], { runner, label: 'một' });
    frame = { home: png([90, 90, 90], [0, 0, 255]), cart: png([0, 0, 0], [0, 0, 0]) }; // chỉ đổi giờ
    const r2 = await capture(p, ['home', 'cart'], { runner });
    frame = { home: png([0, 0, 0], [255, 0, 0]) };
    const r3 = await capture(p, ['home'], { runner });
    const st = (r) => Object.fromEntries(r.results.map((x) => [x.screen, x.status]));
    assert.deepEqual(st(r1), { home: 'new', cart: 'failed' });
    assert.equal(r1.results.find((x) => x.screen === 'cart').failure.stuckAt.action, 'tab_cart');
    assert.deepEqual(st(r2), { home: 'same', cart: 'new' });
    assert.equal(r3.results[0].status, 'changed');
    const shots = readShots(p);
    assert.deepEqual(shots.home.versions.map((x) => x.v), [2, 1]);
    assert.equal(shots.home.versions[0].run, r3.id);
    // Bản mới nhất chỉ nằm ở <màn>.png; bản cũ: <màn>_<giờ chụp UTC>_vNNN.png
    assert.equal(shots.home.versions[0].file, 'home.png');
    assert.match(shots.home.versions[1].file, /^versions\/home\/home_\d{8}-\d{6}_v001\.png$/);
    assert.ok(fs.existsSync(path.join(p.shotsDir, shots.home.versions[1].file)));
    assert.equal(listRuns(p).length, 3);
    const d = diffVersions(p, 'home', 'v1', 'v2');
    assert.equal(d.changedPixels, 80 * 20); // tỉ lệ tính trên phần không bị bỏ qua
    assert.deepEqual(d.box, { x: 0.1, y: 0.4, w: 0.8, h: 0.1 });
    assert.ok(fs.existsSync(d.image));
  } finally {
    console.log = log; console.error = err;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('gộp màn dọc đường vào một flow, không gộp khi cần subflow khác', async () => {
  const { planFlows } = await import('../cli/lib/path.mjs');
  const { flows, skipped } = planFlows(project, ['home', 'profile', 'order_history', 'order_detail', 'cart', 'checkout', 'promo_legacy']);
  const byTarget = Object.fromEntries(flows.map((f) => [f.target, f.screens]));
  assert.deepEqual(byTarget.order_detail, ['home', 'profile', 'order_history', 'order_detail']);
  assert.deepEqual(byTarget.checkout, ['checkout']); // checkout cần cart_has_item, cart thì không
  assert.deepEqual(byTarget.cart, ['cart']);
  assert.deepEqual(skipped.map((x) => x.screen), ['promo_legacy']);
  const yaml = buildFlow(project, flows.find((f) => f.target === 'order_detail').path, { shots: { home: '/t/home', order_detail: '/t/od' } });
  assert.equal((yaml.match(/takeScreenshot/g) ?? []).length, 2);
});

test('hàng đợi job: gộp yêu cầu, bỏ màn đang chờ chụp, màn cần chụp lại', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { createJobQueue } = await import('../cli/lib/jobs.mjs');
  const { staleScreens } = await import('../cli/lib/graph.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(root, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const png = fs.readFileSync(path.join(root, '.mflow/shots/home.png'));
  const runner = async (files, opts, { flows, shotsAt }) => {
    await new Promise((r) => setTimeout(r, 30));
    for (const f of flows) for (const s of f.screens) fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
    return true;
  };
  const q = createJobQueue(tmp, { runner, log: () => {} });
  const err = console.error; console.error = () => {};
  try {
    const a = q.enqueue({ mode: 'screens', screens: ['home'] });
    await new Promise((r) => setTimeout(r, 5)); // a đang chạy
    const b = q.enqueue({ mode: 'screens', screens: ['cart'] });
    const c = q.enqueue({ mode: 'screens', screens: ['settings', 'cart'] });
    assert.equal(c.merged, true);
    assert.equal(c.job.id, b.job.id);
    assert.deepEqual(c.job.screens, ['cart', 'settings']);
    const d = q.enqueue({ mode: 'screens', screens: ['home'] }); // home đang chờ chụp trong job a
    assert.equal(d.job.id, a.job.id);
    for (let i = 0; i < 100 && q.list().some((j) => j.status !== 'done'); i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(q.list().map((j) => [j.id, j.status]), [[b.job.id, 'done'], [a.job.id, 'done']]);
    const p = loadProject(tmp);
    const stale = staleScreens(p);
    assert.equal(stale.home, undefined);
    assert.deepEqual(stale.login, ['chưa có ảnh']);
    assert.equal(stale.promo_legacy, undefined); // không có đường vào thì không chụp được
  } finally {
    console.error = err;
    q.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('danh sách project + server nhiều project: /p/<id>/, API tương đối, khóa chụp chung', async () => {
  const fs = await import('node:fs');
  const { addProject, listProjects, removeProject } = await import('../cli/lib/registry.mjs');
  const { serve } = await import('../cli/lib/serve.mjs');
  const { createLock } = await import('../cli/lib/jobs.mjs');
  const p = addProject(path.join(root, 'app')); // thư mục con vẫn tìm ra gốc app
  assert.equal(p.root, root);
  assert.match(p.id, /^shop-[0-9a-f]{4}$/);
  assert.equal(addProject(root).id, p.id); // thêm lại không nhân đôi
  assert.equal(listProjects().length, 1);
  assert.throws(() => addProject(os.tmpdir()), /mflow init/);

  const log = console.log; console.log = () => {};
  const server = serve(null, { port: 0 });
  await new Promise((r) => server.once('listening', r));
  console.log = log;
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const list = await (await fetch(`${base}/api/projects`)).json();
    assert.equal(list.projects[0].name, 'Shop demo');
    assert.equal(list.projects[0].screens, 17); // 13 màn + 4 trạng thái
    const redirect = await fetch(`${base}/p/${p.id}`, { redirect: 'manual' });
    assert.equal(redirect.headers.get('location'), `/p/${p.id}/`);
    const g = await (await fetch(`${base}/p/${p.id}/api/graph`)).json();
    const shot = g.screens.find((s) => s.id === 'home').shot.url;
    assert.match(shot, /^shots\/home\.png\?v=/); // tương đối với /p/<id>/
    assert.equal((await fetch(`${base}/p/${p.id}/${shot}`)).headers.get('content-type'), 'image/png');
    assert.equal((await fetch(`${base}/p/nope/api/graph`)).status, 404);
    assert.equal((await fetch(`${base}/p/${p.id}/shots/../../screens.yaml`)).status, 404);
    assert.equal((await fetch(`${base}/p/${p.id}/api/jobs`)).status, 403); // không --jobs
  } finally {
    server.close();
  }
  removeProject(p.id);
  assert.equal(listProjects().length, 0);

  // Khóa chung: job của project thứ hai chờ project thứ nhất xong.
  const lock = createLock();
  const order = [];
  await Promise.all(['a', 'b'].map(async (who) => {
    await lock.acquire(who);
    order.push(`${who}+`);
    await new Promise((r) => setTimeout(r, 10));
    order.push(`${who}-`);
    lock.release();
  }));
  assert.deepEqual(order, ['a+', 'a-', 'b+', 'b-']);
  assert.equal(lock.holder, null);
  void fs;
});

test('bỏ qua bước lặp: keep giữ phiên đăng nhập, seed qua launch argument, shell chạy một lần', async () => {
  const fs = await import('node:fs');
  const { planFlows, requiresOnPath } = await import('../cli/lib/path.mjs');
  const { capture, orderForSessions } = await import('../cli/lib/maestro.mjs');
  const { flows } = planFlows(project, Object.keys(project.screens));
  const lane = [...flows];
  const reused = orderForSessions(project, lane);
  const onlyLogin = lane.filter((f) => requiresOnPath(project, f.path).join() === 'login');
  assert.ok(onlyLogin.length >= 2);
  assert.equal(reused, onlyLogin.length - 1); // chỉ flow đầu của nhóm đăng nhập
  assert.equal(lane.indexOf(onlyLogin.at(-1)) - lane.indexOf(onlyLogin[0]), onlyLogin.length - 1); // đứng liền nhau
  const first = buildFlow(project, onlyLogin[0].path, { continueSession: onlyLogin[0].continueSession });
  const next = buildFlow(project, onlyLogin[1].path, { continueSession: onlyLogin[1].continueSession });
  assert.match(first, /clearState: true[\s\S]*login\.yaml/);
  assert.doesNotMatch(next, /clearState|login\.yaml/);
  const checkout = lane.find((f) => f.screens.includes('checkout'));
  assert.equal(checkout.continueSession, false); // cần seed → luôn clearState
  assert.match(buildFlow(project, checkout.path), /clearState: true\n\s+arguments:\n\s+mflow_seed: cart_has_item/);

  // shell: chạy một lần cho cả lượt; lỗi thì chỉ màn cần nó báo lỗi.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(root, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const p2 = loadProject(tmp);
  p2.subflows.orders = { name: 'orders', shell: 'echo seeded >> seed.log' };
  p2.subflows.broken = { name: 'broken', shell: 'exit 3' };
  p2.screens.order_history.requires = ['login', 'orders'];
  p2.screens.settings.requires = ['login', 'broken'];
  const png = fs.readFileSync(path.join(root, '.mflow/shots/home.png'));
  const seen = [];
  const runner = async (files, opts, { flows: fl, shotsAt }) => {
    seen.push(...files.map((f) => path.basename(f)));
    for (const f of fl) for (const s of f.screens) fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
    return true;
  };
  try {
    const run = await capture(p2, ['order_history', 'settings', 'home'], { runner, trigger: 'test' });
    assert.equal(fs.readFileSync(path.join(tmp, 'seed.log'), 'utf8').trim(), 'seeded'); // một dòng = chạy đúng một lần
    assert.match(run.results.find((r) => r.screen === 'settings').error, /subflows\.broken lỗi/);
    assert.ok(['new'].includes(run.results.find((r) => r.screen === 'order_history').status));
    assert.ok(seen.every((f, i) => f.startsWith(String(i + 1).padStart(2, '0') + '-'))); // file đánh số theo thứ tự chạy
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('màn gọi API: chờ ready + timeout, chạy lại flow chập chờn, báo dữ liệu chưa tải', async () => {
  const fs = await import('node:fs');
  const { capture } = await import('../cli/lib/maestro.mjs');
  const p = loadProject(root);
  p.app.timeout = 15000;
  p.app.launchArgs = { api: 'http://10.0.2.2:4010' };
  const yaml = buildFlow(p, findPath(p, 'order_history'));
  assert.match(yaml, /extendedWaitUntil:\n\s+visible:\n\s+id: screen_order_history\n\s+timeout: 15000\n- extendedWaitUntil:\n\s+visible:\n\s+id: cell_order/);
  assert.match(yaml, /arguments:\n\s+api: http:\/\/10\.0\.2\.2:4010/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(root, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const png = fs.readFileSync(path.join(root, '.mflow/shots/home.png'));
  let calls = 0;
  // Lần 1: cart lỗi (API chậm); order_history luôn kẹt chờ cell_order. Lần 2: cart qua.
  const runner = async (files, opts, { flows, shotsAt }) => {
    calls++;
    for (const f of flows) {
      for (const s of f.screens) {
        if (s === 'order_history' || s === 'order_detail' || (s === 'cart' && calls === 1)) {
          if (s !== 'order_detail') {
            const cmd = s === 'cart' ? { assertConditionCommand: { condition: { visible: { idRegex: 'screen_cart' } } } }
              : { assertConditionCommand: { condition: { visible: { idRegex: 'cell_order' } } } };
            fs.writeFileSync(path.join(opts.outputDir, `commands-(mflow-${f.target}).json`), JSON.stringify([{ command: cmd, metadata: { status: 'FAILED' } }]));
          }
          break;
        }
        fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
      }
    }
    return false;
  };
  const err = console.error; console.error = () => {};
  try {
    const run = await capture(loadProject(tmp), ['cart', 'order_history'], { runner, trigger: 'test' });
    const by = Object.fromEntries(run.results.map((r) => [r.screen, r]));
    assert.equal(calls, 2);
    assert.equal(by.cart.status, 'new');
    assert.equal(by.cart.retried, true); // chập chờn
    assert.equal(by.order_history.status, 'failed');
    assert.equal(by.order_history.failure.stuckAt.kind, 'ready');
    assert.match(by.order_history.error, /dữ liệu chưa tải xong \(không thấy cell_order\)/);
  } finally {
    console.error = err;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('trạng thái của màn: dữ liệu (seed), thao tác (steps), nối tiếp (from), ảnh và task riêng', async () => {
  const fs = await import('node:fs');
  const { planFlows } = await import('../cli/lib/path.mjs');
  const { capture } = await import('../cli/lib/maestro.mjs');
  const { addNote } = await import('../cli/lib/project.mjs');
  const { taskContext, taskToMarkdown } = await import('../cli/lib/task.mjs');
  const { buildGraph } = await import('../cli/lib/graph.mjs');
  const p = loadProject(root);
  assert.deepEqual(p.screens.cart.states, ['cart@has_item', 'cart@coupon_invalid']);
  const st = p.screens['cart@coupon_invalid'];
  assert.equal(st.parent, 'cart');
  assert.equal(st.tag, 'screen_cart');
  assert.equal(st.name, 'Giỏ hàng · Mã giảm giá sai');

  // Trạng thái trống: không chờ ready (cell_order) của màn cha, chờ ready của trạng thái.
  const empty = buildFlow(p, findPath(p, 'order_history@empty'));
  assert.match(empty, /mflow_seed: orders_empty/);
  assert.doesNotMatch(empty, /cell_order/);
  assert.match(empty, /id: screen_order_history\n- assertVisible:\n\s+id: txt_orders_empty/);
  // Trạng thái do thao tác: steps chạy sau khi tới màn cha.
  const search = buildFlow(p, findPath(p, 'product_list@search_empty'));
  assert.match(search, /id: screen_product_list\n- tapOn:\n\s+id: input_search\n- inputText: zzzz\n- assertVisible:\n\s+id: screen_product_list\n- assertVisible:\n\s+id: txt_no_result/);
  // Nối tiếp: coupon_invalid đi qua has_item (seed giỏ có hàng).
  assert.match(pathToText(p, findPath(p, 'cart@coupon_invalid')), /chạy trước: login, cart_has_item.*"Có hàng".*"Mã giảm giá sai"/);

  // Ảnh mặc định của màn không gộp chung flow với trạng thái cần dữ liệu khác; trạng thái chỉ do thao tác thì gộp.
  const { flows } = planFlows(p, ['cart', 'cart@has_item', 'product_list', 'product_list@search_empty']);
  const of = (id) => flows.find((f) => f.screens.includes(id));
  assert.notEqual(of('cart'), of('cart@has_item'));
  assert.equal(of('product_list'), of('product_list@search_empty'));

  // validate: from sai, trạng thái giống hệt mặc định.
  const bad = loadProject(root);
  bad.screens['cart@coupon_invalid'].from = 'nope';
  bad.screens['cart@has_item'].requires = [];
  bad.screens['cart@has_item'].steps = [];
  const issues = validate(bad).map((i) => i.message).join('\n');
  assert.match(issues, /from: "nope" không có trong states/);
  assert.match(issues, /giống hệt màn mặc định/);

  // Chụp: mỗi trạng thái một ảnh + task riêng; lỗi ở bước của trạng thái báo đúng chỗ.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(root, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const png = fs.readFileSync(path.join(root, '.mflow/shots/home.png'));
  const runner = async (files, opts, { flows, shotsAt }) => {
    for (const f of flows) for (const s of f.screens) {
      if (s === 'cart@coupon_invalid') {
        const cmd = { tapOnElement: { selector: { idRegex: 'btn_apply_coupon' } } };
        fs.writeFileSync(path.join(opts.outputDir, `commands-(mflow-${f.target}).json`), JSON.stringify([{ command: cmd, metadata: { status: 'FAILED' } }]));
        break;
      }
      fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
    }
    return false;
  };
  const err = console.error; console.error = () => {};
  try {
    const tp = loadProject(tmp);
    tp.app.retries = 0;
    const run = await capture(tp, ['cart', 'cart@has_item', 'cart@coupon_invalid'], { runner, trigger: 'test' });
    const by = Object.fromEntries(run.results.map((r) => [r.screen, r]));
    assert.equal(by['cart@has_item'].status, 'new');
    assert.ok(fs.existsSync(path.join(tmp, '.mflow/shots/cart@has_item.png')));
    assert.equal(by['cart@coupon_invalid'].failure.stuckAt.kind, 'state');
    assert.match(by['cart@coupon_invalid'].error, /không vào được trạng thái "Mã giảm giá sai"/);
    const note = addNote(loadProject(tmp), { screen: 'cart@has_item', text: 'Giá bị tràn dòng' });
    const md = taskToMarkdown(taskContext(loadProject(tmp), note.id), tmp);
    assert.match(md, /Trạng thái: "Có hàng" của màn `cart`/);
    assert.match(md, /view gốc `screen_cart`/);
    const g = buildGraph(loadProject(tmp));
    assert.equal(g.screens.find((s) => s.id === 'cart@has_item').shot.url.startsWith('shots/cart%40has_item.png'), true);
  } finally {
    console.error = err;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('app web: seed/launchArgs qua query URL, deep link tương đối, không bỏ vùng thanh trạng thái, init --platform web', async () => {
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { ignoreRegions } = await import('../cli/lib/versions.mjs');
  const { detectDevices } = await import('../cli/lib/maestro.mjs');
  const p = loadProject(root);
  Object.assign(p.app, { platform: 'web', url: 'http://localhost:5173/', launchArgs: { api: 'http://localhost:4010' }, screenSize: '1280x800' });
  p.screens.forgot_password.deepLink = '/forgot-password';
  const yaml = buildFlow(p, findPath(p, 'cart@has_item'));
  assert.match(yaml, /^url: http:\/\/localhost:5173\/\?mflow=1&api=http%3A%2F%2Flocalhost%3A4010&mflow_seed=cart_has_item$/m);
  assert.doesNotMatch(yaml, /arguments:/);
  assert.match(buildFlow(p, findPath(p, 'forgot_password')), /openLink: http:\/\/localhost:5173\/forgot-password/);
  assert.deepEqual(ignoreRegions(p, 'home'), []);
  assert.deepEqual(detectDevices('web'), []);
  const msgs = validate(p).map((i) => i.message).join('\n');
  assert.doesNotMatch(msgs, /không giống một URL|app\.url|seed qua/);

  // App web mẫu: khai báo khớp code (SDK web, mflowScreen('...') nháy đơn).
  const ws = loadProject(path.resolve(root, '../web-shop'));
  assert.deepEqual(validate(ws, { code: true }), []);
  assert.match(buildFlow(ws, findPath(ws, 'cart@has_item')), /^url: http:\/\/localhost:5180\/\?mflow=1&mflow_seed=login%2Ccart_has_item&api=http%3A%2F%2Flocalhost%3A4010%2F_mflow%2Fbase$/m);

  // validate --code nhận mflowScreen('id') nháy đơn (JS/TS).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-web-'));
  try {
    const cli = path.resolve(root, '../../cli/mflow.mjs');
    execFileSync('node', [cli, 'init', '--platform', 'web', '--url', 'http://localhost:5173', '--name', 'Web', '--no-skill', '--dir', tmp], { encoding: 'utf8' });
    const yml = fs.readFileSync(path.join(tmp, '.mflow/screens.yaml'), 'utf8');
    assert.match(yml, /^  url: http:\/\/localhost:5173/m);
    assert.doesNotMatch(yml, /__APP_ID__|^  id:/m);
    assert.match(fs.readFileSync(path.join(tmp, '.mflow/subflows/login.yaml'), 'utf8'), /^url: http:\/\/localhost:5173$/m);
    assert.match(fs.readFileSync(path.join(tmp, '.mflow/screens/home.yaml'), 'utf8'), /^name: Trang chủ$/m);
    fs.mkdirSync(path.join(tmp, 'src'));
    fs.writeFileSync(path.join(tmp, 'src/Home.jsx'), "export const Home = () => <main {...mflowScreen('home')} />;\n");
    const wp = loadProject(tmp);
    wp.screens.home.files = ['src/Home.jsx'];
    wp.screens.home.requires = [];
    const issues = validate(wp, { code: true }).filter((i) => i.level === 'error');
    assert.deepEqual(issues, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('mock API: bộ theo trạng thái, bộ sau đè bộ trước, báo API thiếu, ghi từ API thật', async () => {
  const fs = await import('node:fs');
  const http = await import('node:http');
  const { startMockServer, fixtureFile, listMocks } = await import('../cli/lib/mock.mjs');
  const { capture } = await import('../cli/lib/maestro.mjs');
  const webRoot = path.resolve(root, '../web-shop');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  fs.cpSync(path.join(webRoot, '.mflow'), path.join(tmp, '.mflow'), { recursive: true });
  for (const d of ['shots', 'runs', 'generated']) fs.rmSync(path.join(tmp, '.mflow', d), { recursive: true, force: true });
  const p = loadProject(tmp);
  assert.deepEqual(p.app.mock, { arg: 'api', port: 4010, base: 'base', target: 'http://localhost:5180/api', passthrough: false, host: null });
  assert.equal(p.subflows.orders_empty.mock, 'orders_empty');

  // Mỗi flow nhận địa chỉ API gồm các bộ cần cho đường đi của nó.
  const url = (id) => decodeURIComponent(/api=([^&\n]+)/.exec(buildFlow(p, findPath(p, id), { mockBase: 'http://localhost:9999' }))[1]);
  assert.equal(url('orders'), 'http://localhost:9999/_mflow/base');
  assert.equal(url('orders@empty'), 'http://localhost:9999/_mflow/base+orders_empty');
  assert.deepEqual(listMocks(p).map((x) => [x.set, x.usedBy]), [['base', []], ['orders_empty', ['orders_empty']]]);
  assert.equal(fixtureFile('get', '/orders/12'), 'GET orders__12.json');
  assert.match(fixtureFile('GET', '/search', { q: 'áo' }), /^GET search@[0-9a-f]{6}\.json$/);

  // API thật để ghi.
  const real = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ path: req.url, n: 42 })); });
  await new Promise((r) => real.listen(0, '127.0.0.1', r));
  const target = `http://127.0.0.1:${real.address().port}/api`;
  const server = await startMockServer(p, { port: 0, target });
  try {
    const get = (key, api) => fetch(server.url('127.0.0.1', key) + api).then(async (r) => [r.status, await r.json()]);
    assert.deepEqual((await get('base', '/orders'))[1].map((o) => o.status), ['Đang giao', 'Đã giao']);
    assert.deepEqual(await get('base+orders_empty', '/orders'), [200, []]); // bộ sau đè
    assert.equal((await get('base+orders_empty', '/products'))[1].length, 6); // còn lại lấy từ bộ nền
    const [st] = await get('base', '/profile');
    assert.equal(st, 404);
    assert.equal(server.misses[0].suggest, path.posix.join('.mflow', 'mocks', 'base', 'GET profile.json'));
    // Ghi: chuyển tiếp tới API thật, lưu thành file sửa tay được, lần sau phát lại.
    assert.deepEqual(await get('rec~profile_vip', '/profile'), [200, { path: '/api/profile', n: 42 }]);
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, '.mflow/mocks/profile_vip/GET profile.json'), 'utf8'));
    assert.deepEqual(saved, { method: 'GET', path: '/profile', status: 200, body: { path: '/api/profile', n: 42 } });
    assert.deepEqual(await get('profile_vip', '/profile'), [200, { path: '/api/profile', n: 42 }]);
    // Mẫu đường dẫn và CORS cho app web.
    fs.writeFileSync(path.join(tmp, '.mflow/mocks/base/GET order.json'), JSON.stringify({ path: '/orders/:id', body: { one: true } }));
    assert.deepEqual(await get('base', '/orders/DH-1'), [200, { one: true }]);
    const pre = await fetch(server.url('127.0.0.1', 'base') + '/orders', { method: 'OPTIONS' });
    assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  } finally {
    await server.close();
    real.close();
  }

  // Lúc chụp: mflow tự bật server, flow lỗi vì thiếu mock thì lý do ghi rõ API và file cần thêm.
  fs.rmSync(path.join(tmp, '.mflow/mocks/orders_empty'), { recursive: true });
  fs.mkdirSync(path.join(tmp, '.mflow/mocks/orders_empty'));
  fs.writeFileSync(path.join(tmp, '.mflow/mocks/orders_empty/GET coupons.json'), JSON.stringify({ path: '/coupons', body: [] }));
  const png = fs.readFileSync(path.join(webRoot, '.mflow/shots/home.png'));
  const runner = async (files, opts, { flows, shotsAt }) => {
    for (const [i, f] of flows.entries()) {
      const api = decodeURIComponent(/api=([^&\n]+)/.exec(fs.readFileSync(files[i], 'utf8'))[1]);
      const r = await fetch(`${api}/orders`).then((x) => x.json());
      if (f.target === 'orders@empty' && r.length) {
        fs.writeFileSync(path.join(opts.outputDir, `commands-(mflow-${f.target}).json`), JSON.stringify([{ command: { assertConditionCommand: { condition: { visible: { idRegex: 'txt_orders_empty' } } } }, metadata: { status: 'FAILED' } }]));
        continue;
      }
      for (const s of f.screens) fs.writeFileSync(`${shotsAt(f, s)}.png`, png);
    }
    return true;
  };
  // Bộ orders_empty giờ thiếu GET /orders → app nhận dữ liệu của bộ nền, trạng thái trống không hiện.
  fs.writeFileSync(path.join(tmp, '.mflow/mocks/base/GET orders.json'), JSON.stringify({ path: '/orders', body: [{ id: 1 }] }));
  const lines = [];
  const run = await capture(loadProject(tmp), ['orders', 'orders@empty'], { runner, trigger: 'test', onLog: (l) => lines.push(l) });
  const by = Object.fromEntries(run.results.map((r) => [r.screen, r]));
  assert.equal(by.orders.status, 'new');
  assert.equal(by['orders@empty'].status, 'failed');
  assert.ok(run.mock.hits >= 2);
  // Màn nào gọi API nào, dùng file mock nào: ghi vào shots/index.json, mflow show in ra.
  const idx = JSON.parse(fs.readFileSync(path.join(tmp, '.mflow/shots/index.json'), 'utf8'));
  assert.deepEqual(idx.orders.apis, [{ method: 'GET', path: '/orders', mock: '.mflow/mocks/base/GET orders.json' }]);
  const { describeScreen, screenToText } = await import('../cli/lib/screens.mjs');
  assert.match(screenToText(describeScreen(loadProject(tmp), 'orders')), /API \(lần chụp gần nhất\): GET \/orders → \.mflow\/mocks\/base\/GET orders\.json/);
  assert.ok(lines.some((l) => /^Mock API: http:\/\/localhost:\d+/.test(l)));

  // Thiếu hẳn API: báo trong lỗi của màn.
  fs.rmSync(path.join(tmp, '.mflow/mocks/base/GET orders.json'));
  const run2 = await capture(loadProject(tmp), ['orders@empty'], { runner: async (files, opts, { flows }) => {
    const api = decodeURIComponent(/api=([^&\n]+)/.exec(fs.readFileSync(files[0], 'utf8'))[1]);
    await fetch(`${api}/orders`);
    return false;
  }, trigger: 'test' });
  assert.match(run2.results[0].error, /API chưa có mock: GET \/orders \(thêm \.mflow\/mocks\/orders_empty\/GET orders\.json\)/);

  // validate: subflow mock cần app.mock; JSON hỏng báo tên file.
  fs.writeFileSync(path.join(tmp, '.mflow/mocks/base/GET bad.json'), '{ nope');
  const q = loadProject(tmp);
  assert.ok(validate(q).some((i) => i.level === 'error' && /GET bad\.json/.test(i.message)));
  q.app.mock = null;
  assert.ok(validate(q).some((i) => /subflows\.orders_empty: mock cần bật app\.mock/.test(i.message)));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('mỗi màn một file: đọc .mflow/screens/, nhóm theo thư mục, tách screens.yaml cũ, mflow show', async () => {
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { splitScreens, describeScreen, screenToText } = await import('../cli/lib/screens.mjs');
  const { staleScreens } = await import('../cli/lib/graph.mjs');
  const cli = path.resolve(root, '../../cli/mflow.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mflow-'));
  try {
    fs.mkdirSync(path.join(tmp, '.mflow/screens/account'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.mflow/screens.yaml'), [
      'app: { id: com.x, platform: android, root: home }',
      'screens:',
      '  # màn đầu tiên',
      '  home:',
      '    name: Trang chủ',
      '    actions: [{ id: btn_login, label: Đăng nhập, to: login }]   # nút ở góc phải',
      '',
    ].join('\n'));
    // File riêng, trong thư mục con (nhóm = tên thư mục), lỡ bọc thêm tầng <id>: vẫn đọc được.
    fs.writeFileSync(path.join(tmp, '.mflow/screens/account/login.yaml'), [
      'login:',
      '  name: Đăng nhập',
      '  states:',
      '    fail: { name: Sai mật khẩu, steps: [{ tapOn: { id: btn_submit } }], ready: txt_login_error }',
    ].join('\n'));
    let p = loadProject(tmp);
    assert.equal(p.screens.login.group, 'account');
    assert.equal(p.screens.login.source, '.mflow/screens/account/login.yaml');
    assert.equal(p.screens['login@fail'].source, '.mflow/screens/account/login.yaml');
    assert.equal(p.screens.home.source, '.mflow/screens.yaml');

    const d = describeScreen(p, 'login@fail');
    assert.deepEqual(d.incoming, [{ from: 'login', id: '@fail', label: 'Sai mật khẩu', state: true }]);
    assert.match(screenToText(describeScreen(p, 'login')), /Vào từ: home \[btn_login "Đăng nhập"\]\nTrạng thái: login@fail "Sai mật khẩu" 1 bước/);
    assert.throws(() => describeScreen(p, 'logi'), /Gần giống: login/);
    assert.match(execFileSync('node', [cli, 'show', 'login', '--dir', tmp], { encoding: 'utf8' }), /^login · Đăng nhập   \(\.mflow\/screens\/account\/login\.yaml\)/);

    // Khai báo trùng ở hai nơi: lỗi chỉ rõ hai file.
    fs.writeFileSync(path.join(tmp, '.mflow/screens/home.yaml'), 'name: Trùng\n');
    assert.ok(validate(loadProject(tmp)).some((i) => i.level === 'error' && /"home" khai báo hai lần: \.mflow\/screens\.yaml và \.mflow\/screens\/home\.yaml/.test(i.message)));
    fs.rmSync(path.join(tmp, '.mflow/screens/home.yaml'));

    // Tách screens.yaml cũ: giữ comment, dữ liệu như cũ, không ghi đè file đã có.
    const before = JSON.stringify(loadProject(tmp).screens.home.actions);
    assert.deepEqual(splitScreens(loadProject(tmp)), ['.mflow/screens/home.yaml']);
    const home = fs.readFileSync(path.join(tmp, '.mflow/screens/home.yaml'), 'utf8');
    assert.match(home, /# màn đầu tiên/);
    assert.match(home, /# nút ở góc phải/);
    assert.doesNotMatch(fs.readFileSync(path.join(tmp, '.mflow/screens.yaml'), 'utf8'), /^screens:/m);
    p = loadProject(tmp);
    assert.equal(JSON.stringify(p.screens.home.actions), before);
    assert.equal(p.screens.home.source, '.mflow/screens/home.yaml');
    assert.deepEqual(splitScreens(p), []);

    // Khai báo của màn đổi sau lần chụp (so nội dung, không so giờ sửa file) → chỉ màn đó cần chụp lại.
    const { declHash } = await import('../cli/lib/project.mjs');
    const now = new Date().toISOString();
    const shots = Object.fromEntries(['home', 'login', 'login@fail'].map((id) => [id, { checkedAt: now, decl: declHash(p.screens[id]) }]));
    assert.deepEqual(staleScreens(p, shots, []), {}); // vừa tách file (mtime mới) nhưng nội dung như cũ
    const lf = path.join(tmp, '.mflow/screens/account/login.yaml');
    fs.writeFileSync(lf, fs.readFileSync(lf, 'utf8').replace('ready: txt_login_error }', 'ready: txt_login_error, timeout: 9000 }'));
    p = loadProject(tmp);
    const st = staleScreens(p, shots, []);
    assert.deepEqual(Object.keys(st), ['login@fail']);
    assert.match(st['login@fail'][0], /sửa khai báo: \.mflow\/screens\/account\/login\.yaml/);

    // validate <màn>: mọi lỗi, nhưng cảnh báo chỉ của màn đó (và trạng thái của nó).
    fs.writeFileSync(path.join(tmp, '.mflow/screens/orphan.yaml'), 'name: Lạc\n');
    const all = execFileSync('node', [cli, 'validate', '--dir', tmp], { encoding: 'utf8' });
    assert.match(all, /\[orphan\] Không có đường vào/);
    const one = execFileSync('node', [cli, 'validate', 'login@fail', '--dir', tmp], { encoding: 'utf8' });
    assert.doesNotMatch(one, /orphan/);
    assert.match(one, /cảnh báo của màn khác không in/);

    // capture --dry-run: kế hoạch chụp, không chạy Maestro.
    assert.match(execFileSync('node', [cli, 'capture', 'login@fail', 'home', '--dry-run', '--dir', tmp], { encoding: 'utf8' }), /^2 màn → 1 flow:\n  home, login@fail$/m);

    // Chỉ giữ N lượt chạy gần nhất (R-*.json được commit).
    const { pruneRuns } = await import('../cli/lib/versions.mjs');
    fs.mkdirSync(path.join(tmp, '.mflow/runs'), { recursive: true });
    for (let i = 1; i <= 5; i++) fs.writeFileSync(path.join(tmp, `.mflow/runs/R-2026120${i}-000000.json`), '{}');
    assert.equal(pruneRuns(p, 3), 2);
    assert.deepEqual(fs.readdirSync(path.join(tmp, '.mflow/runs')).sort(), ['R-20261203-000000.json', 'R-20261204-000000.json', 'R-20261205-000000.json']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('plugin đã đóng gói chạy được và khớp mã nguồn skill', async () => {
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const plugin = path.resolve(root, '../../plugins/meatro-flow');
  const args = ['validate', '--dir', root];
  // bin/mflow là script sh, Windows không chạy trực tiếp được.
  const out = process.platform === 'win32'
    ? execFileSync(process.execPath, [path.join(plugin, 'dist/mflow.mjs'), ...args], { encoding: 'utf8' })
    : execFileSync(path.join(plugin, 'bin/mflow'), args, { encoding: 'utf8' });
  assert.match(out, /0 lỗi/);
  const manifest = JSON.parse(fs.readFileSync(path.join(plugin, '.claude-plugin/plugin.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.resolve(root, '../../package.json'), 'utf8'));
  assert.equal(manifest.version, pkg.version, 'chạy npm run build:plugin');
  for (const f of ['references/screens-yaml.md', 'references/android.md']) {
    assert.equal(fs.readFileSync(path.join(plugin, 'skills/meatro-flow', f), 'utf8'),
      fs.readFileSync(path.resolve(root, '../../skill/meatro-flow', f), 'utf8'), `${f} cũ, chạy npm run build:plugin`);
  }
});

test('trang Hướng dẫn: đủ mọi lệnh và tham số của mflow', async () => {
  const { COMMAND_GROUPS, COMMON_OPTS } = await import('../cli/lib/commands.mjs');
  const src = fsSync.readFileSync(new URL('../cli/mflow.mjs', import.meta.url), 'utf8');
  const items = COMMAND_GROUPS.flatMap((g) => g.items);
  const cases = [...src.slice(src.indexOf('switch (cmd)'), src.indexOf('default:\n      throw new Error(`Lệnh không hợp lệ')).matchAll(/^    case '([\w-]+)'/gm)].map((m) => m[1]);
  assert.ok(cases.length > 15);
  assert.deepEqual([...new Set(items.map((c) => c.cmd.split(' ')[0]))].sort(), [...cases].sort());

  const block = src.slice(src.indexOf('options: {'), src.indexOf('const [cmd, ...args]'));
  const flags = new Set([...block.matchAll(/^      '?([\w-]+)'?: \{ type/gm)].map((m) => `--${m[1]}`));
  const hidden = new Set(['--no-skill']); // còn nhận cho script cũ, không làm gì
  const documented = new Set([...COMMON_OPTS, ...items.flatMap((c) => c.opts ?? [])].map(([k]) => k));
  assert.deepEqual([...flags].filter((f) => !documented.has(f) && !hidden.has(f)), []);
  assert.deepEqual([...documented].filter((f) => !flags.has(f)), []);
  // Ví dụ chỉ dùng tham số có thật.
  for (const c of items) for (const [ex] of c.ex) for (const f of ex.match(/--[\w-]+/g) ?? []) assert.ok(flags.has(f), `${ex}: ${f}`);
});
