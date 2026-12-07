import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject } from '../cli/lib/project.mjs';
import { buildFlow, findPath, pathToText } from '../cli/lib/path.mjs';
import { validate } from '../cli/lib/validate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../examples/shop');
const project = loadProject(root);

test('đường đi ngắn nhất qua tab Giỏ hàng', () => {
  const p = findPath(project, 'checkout');
  assert.equal(p.start.kind, 'launch');
  assert.deepEqual(p.hops.map((h) => h.action.id), ['tab_cart', 'btn_checkout']);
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
  assert.equal(nextTask(project).id, 'N-2');
  assert.equal(nextTask(project, { screen: 'settings' }).id, 'N-3');
});
