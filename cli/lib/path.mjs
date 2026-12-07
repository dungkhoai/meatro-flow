// Tìm đường đi ngắn nhất tới một màn hình và sinh flow Maestro tương ứng.
import path from 'node:path';
import YAML from 'yaml';
import { screenTag } from './project.mjs';

/**
 * BFS từ điểm xuất phát ảo. Có hai cách vào app: mở app (tới màn gốc)
 * hoặc mở deep link (tới thẳng màn có deepLink).
 * Trả về { start: {kind, screen}, hops: [{from, action, to}] } hoặc null.
 */
export function findPath(project, target) {
  const { screens, app } = project;
  if (!screens[target]) throw new Error(`Không có màn hình "${target}" trong screens.yaml.`);

  const prev = new Map();
  const queue = [];
  const visit = (id, info) => {
    if (!screens[id] || prev.has(id)) return;
    prev.set(id, info);
    queue.push(id);
  };

  if (app.root) visit(app.root, { kind: 'launch' });
  for (const s of Object.values(screens)) if (s.deepLink) visit(s.id, { kind: 'deeplink' });

  while (queue.length) {
    const cur = queue.shift();
    if (cur === target) break;
    for (const action of screens[cur].actions) {
      if (action.to) visit(action.to, { kind: 'action', from: cur, action });
    }
  }
  if (!prev.has(target)) return null;

  const hops = [];
  let node = target;
  for (;;) {
    const info = prev.get(node);
    if (info.kind !== 'action') return { start: { kind: info.kind, screen: node }, hops };
    hops.unshift({ from: info.from, action: info.action, to: node });
    node = info.from;
  }
}

export function screensOnPath(p) {
  return [p.start.screen, ...p.hops.map((h) => h.to)];
}

/** Subflow cần chạy: gộp `requires` của mọi màn trên đường đi, giữ thứ tự, bỏ trùng. */
export function requiresOnPath(project, p) {
  const out = [];
  for (const id of screensOnPath(p)) {
    for (const r of project.screens[id].requires) if (!out.includes(r)) out.push(r);
  }
  return out;
}

/** Đường đi dạng dữ liệu, cho viewer và lệnh `mflow path`. */
export function describePath(project, p) {
  const { screens } = project;
  const parts = [];
  if (p.start.kind === 'deeplink') parts.push({ type: 'deeplink', url: screens[p.start.screen].deepLink });
  else parts.push({ type: 'launch' });
  parts.push({ type: 'screen', id: p.start.screen, name: screens[p.start.screen].name });
  for (const h of p.hops) {
    parts.push({ type: 'tap', id: h.action.id, label: h.action.label, custom: Boolean(h.action.steps) });
    parts.push({ type: 'screen', id: h.to, name: screens[h.to].name });
  }
  return { requires: requiresOnPath(project, p), parts };
}

export function pathToText(project, p) {
  const d = describePath(project, p);
  const text = d.parts
    .map((x) => {
      if (x.type === 'launch') return 'Mở app';
      if (x.type === 'deeplink') return `Mở deep link ${x.url}`;
      if (x.type === 'screen') return `${x.name} (${x.id})`;
      return `bấm "${x.label}" [${x.id}]`;
    })
    .join(' → ');
  return d.requires.length ? `[chạy trước: ${d.requires.join(', ')}] ${text}` : text;
}

/** Sinh nội dung file flow Maestro. `screenshot` = đường dẫn ảnh (không đuôi .png) hoặc null. */
export function buildFlow(project, p, { screenshot = null } = {}) {
  const { screens, app, subflows } = project;
  if (!app.id) throw new Error('Thiếu app.id trong screens.yaml.');

  const steps = [];
  steps.push(app.clearState ? { launchApp: { clearState: true } } : 'launchApp');
  for (const name of requiresOnPath(project, p)) {
    const sf = subflows[name];
    if (!sf?.file) throw new Error(`Màn hình cần subflow "${name}" nhưng subflows.${name} chưa được khai báo.`);
    steps.push({ runFlow: path.resolve(project.mflowDir, sf.file) });
  }
  if (p.start.kind === 'deeplink') steps.push({ openLink: screens[p.start.screen].deepLink });
  steps.push({ assertVisible: { id: screenTag(p.start.screen) } });
  for (const h of p.hops) {
    if (h.action.steps) steps.push(...h.action.steps);
    else steps.push({ tapOn: { id: h.action.id } });
    steps.push({ assertVisible: { id: screenTag(h.to) } });
  }
  if (screenshot) steps.push({ takeScreenshot: screenshot });

  const target = screensOnPath(p).at(-1);
  return (
    `# Sinh tự động bởi mflow cho màn "${target}". Không sửa tay: sửa .mflow/screens.yaml rồi chạy lại.\n` +
    `appId: ${app.id}\n---\n` +
    YAML.stringify(steps)
  );
}
