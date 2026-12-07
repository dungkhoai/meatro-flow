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

/** Cách chạy subflow: shell (1 lần mỗi lượt), seed (app tự nạp qua launch argument), ui (chạy file flow). */
export const subflowKind = (sf) => (sf?.shell ? 'shell' : sf?.seed ? 'seed' : 'ui');

/**
 * Khóa phiên: các flow chỉ cần cùng một nhóm subflow `keep` (vd. login) dùng chung phiên trên một máy:
 * flow đầu chạy login, flow sau mở lại app không clearState và bỏ qua login. null = luôn clearState.
 */
export function sessionKey(project, p) {
  const reqs = requiresOnPath(project, p).filter((r) => subflowKind(project.subflows[r]) !== 'shell');
  if (!reqs.length || !reqs.every((r) => subflowKind(project.subflows[r]) === 'ui' && project.subflows[r].keep)) return null;
  return reqs.slice().sort().join(',');
}

/** Subflow shell cần chạy trước các flow (mỗi lệnh một lần). */
export const shellSubflows = (project, paths) =>
  [...new Set(paths.flatMap((p) => requiresOnPath(project, p)))].filter((r) => subflowKind(project.subflows[r]) === 'shell');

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

/**
 * Sinh nội dung file flow Maestro.
 * - screenshot: đường dẫn ảnh (không đuôi .png) chụp ở màn cuối, hoặc null.
 * - shots: { <màn>: đường dẫn } chụp thêm ở các màn dọc đường (gộp nhiều màn vào một flow).
 * - continueSession: flow trước trên cùng máy đã chạy các subflow `keep` này → không clearState, bỏ qua chúng.
 */
export function buildFlow(project, p, { screenshot = null, shots = {}, name = null, continueSession = false } = {}) {
  const { screens, app, subflows } = project;
  const web = app.platform === 'web';
  if (!web && !app.id) throw new Error('Thiếu app.id trong screens.yaml.');
  if (web && !app.url) throw new Error('App web cần app.url trong screens.yaml.');

  const target = screensOnPath(p).at(-1);
  const at = { ...shots, ...(screenshot ? { [target]: screenshot } : {}) };
  const snap = (id) => (at[id] ? [{ takeScreenshot: at[id] }] : []);

  const steps = [];
  const reqs = requiresOnPath(project, p);
  for (const sub of reqs) if (!subflows[sub]) throw new Error(`Màn hình cần subflow "${sub}" nhưng subflows.${sub} chưa được khai báo.`);
  const seeds = reqs.filter((r) => subflowKind(subflows[r]) === 'seed').map((r) => subflows[r].seed);
  const launch = {};
  if (app.clearState && !continueSession) launch.clearState = true;
  const args = { ...(app.launchArgs ?? {}), ...(seeds.length ? { mflow_seed: seeds.join(',') } : {}) };
  if (Object.keys(args).length) launch.arguments = args;
  steps.push(Object.keys(launch).length ? { launchApp: launch } : 'launchApp');
  for (const sub of reqs) {
    const sf = subflows[sub];
    if (subflowKind(sf) !== 'ui' || (continueSession && sf.keep)) continue; // shell chạy ngoài, seed qua launch argument
    if (!sf.file) throw new Error(`subflows.${sub} cần file, seed hoặc shell.`);
    steps.push({ runFlow: path.resolve(project.mflowDir, sf.file) });
  }
  // Tới màn: chờ id màn (SDK chỉ gắn khi hết loading) và phần tử `ready` (dữ liệu API đã về).
  const arrive = (id) => {
    const s = screens[id], t = s.timeout ?? app.timeout;
    const wait = (el) => (t ? { extendedWaitUntil: { visible: { id: el }, timeout: t } } : { assertVisible: { id: el } });
    return [wait(screenTag(id)), ...(s.ready ? [wait(s.ready)] : [])];
  };
  if (p.start.kind === 'deeplink') steps.push({ openLink: screens[p.start.screen].deepLink });
  steps.push(...arrive(p.start.screen), ...snap(p.start.screen));
  for (const h of p.hops) {
    if (h.action.steps) steps.push(...h.action.steps);
    else steps.push({ tapOn: { id: h.action.id } });
    steps.push(...arrive(h.to), ...snap(h.to));
  }

  const head = [web ? `url: ${app.url}` : `appId: ${app.id}`, ...(name ? [`name: ${name}`] : [])].join('\n');
  return (
    `# Sinh tự động bởi mflow cho màn "${target}". Không sửa tay: sửa .mflow/screens.yaml rồi chạy lại.\n` +
    `${head}\n---\n` +
    YAML.stringify(steps)
  );
}

const pathKey = (p) => [p.start.kind, p.start.screen, ...p.hops.map((h) => `${h.action.id}>${h.to}`)].join('|');

/**
 * Gộp các màn cần chụp thành ít flow nhất: màn nằm trên đường đi tới một màn sâu hơn được chụp luôn
 * dọc đường, miễn là đường đi riêng của nó trùng đoạn đầu và cần đúng các subflow như nhau
 * (để ảnh giống hệt khi chụp riêng). Trả về { flows: [{target, path, screens}], skipped: [{screen, error}] }.
 */
export function planFlows(project, ids) {
  const paths = {}, skipped = [];
  for (const id of [...new Set(ids)]) {
    try {
      const p = findPath(project, id);
      if (p) paths[id] = p;
      else skipped.push({ screen: id, error: `Màn "${id}" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong screens.yaml.` });
    } catch (e) {
      skipped.push({ screen: id, error: e.message });
    }
  }
  const req = (p) => requiresOnPath(project, p).slice().sort().join(',');
  const order = Object.keys(paths).sort((a, b) => paths[b].hops.length - paths[a].hops.length);
  const covered = new Set();
  const flows = [];
  for (const id of order) {
    if (covered.has(id)) continue;
    const p = paths[id];
    const full = pathKey(p), r = req(p);
    const screens = screensOnPath(p).filter((y) => {
      if (y === id) return true;
      const q = paths[y];
      return q && !covered.has(y) && full.startsWith(pathKey(q) + '|') && req(q) === r;
    });
    screens.forEach((y) => covered.add(y));
    flows.push({ target: id, path: p, screens });
  }
  return { flows, skipped };
}
