// Tìm đường đi ngắn nhất tới một màn hình và sinh flow Maestro tương ứng.
import path from 'node:path';
import YAML from 'yaml';
import { screenTag } from './project.mjs';
import { mockSets, mockKey, MOCK_PREFIX } from './mock.mjs';

/**
 * Cạnh ẩn từ một màn tới các trạng thái của nó: màn cha → trạng thái (không `from`),
 * trạng thái X → trạng thái có `from: X`. Bước đi là `steps` của trạng thái (rỗng = chỉ khác dữ liệu).
 */
export function stateEdges(project, id) {
  const s = project.screens[id];
  if (!s) return [];
  const base = project.screens[s.parent ?? id];
  return base.states.map((sid) => project.screens[sid])
    .filter((st) => st && (st.from ?? null) === (s.state ?? null) && st.id !== id)
    .map((st) => ({ id: `@${st.state}`, label: st.stateName, to: st.id, steps: st.steps ?? [], state: true }));
}

/**
 * BFS từ điểm xuất phát ảo. Có hai cách vào app: mở app (tới màn gốc)
 * hoặc mở deep link (tới thẳng màn có deepLink).
 * Trả về { start: {kind, screen}, hops: [{from, action, to}] } hoặc null.
 */
export function findPath(project, target) {
  const { screens, app } = project;
  if (!screens[target]) throw new Error(`Không có màn hình "${target}" trong bản đồ màn hình (.mflow/screens/).`);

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
    for (const action of [...screens[cur].actions, ...stateEdges(project, cur)]) {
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

/**
 * Web: Maestro không đưa launch argument vào trang, nên seed và app.launchArgs đi theo query của URL
 * (?mflow=1&mflow_seed=...&api=...). SDK web đọc query lúc mở trang và giữ trong sessionStorage cho các trang sau.
 */
export function webUrl(base, args = {}) {
  const u = new URL(base);
  if (Object.keys(args).length) u.searchParams.set('mflow', '1'); // dấu để SDK biết query này do mflow thêm
  for (const [k, v] of Object.entries(args)) u.searchParams.set(k, String(v));
  return u.toString();
}

/** Deep link của web có thể là đường dẫn tương đối (/cart) → ghép với app.url. */
export const resolveDeepLink = (app, link) => (app.platform === 'web' && link && !/^[a-z][a-z0-9+.-]*:/i.test(link) ? new URL(link, app.url).toString() : link);

/** Subflow cần chạy: gộp `requires` của mọi màn trên đường đi, giữ thứ tự, bỏ trùng. */
export function requiresOnPath(project, p) {
  const out = [];
  for (const id of screensOnPath(p)) {
    for (const r of project.screens[id].requires) if (!out.includes(r)) out.push(r);
  }
  return out;
}

/**
 * Cách chạy subflow: shell (1 lần mỗi lượt), seed (app tự nạp qua launch argument), mock (bộ mock API,
 * đi theo địa chỉ server mock), ui (chạy file flow).
 */
export const subflowKind = (sf) => (sf?.shell ? 'shell' : sf?.seed ? 'seed' : sf?.mock ? 'mock' : 'ui');

/** Địa chỉ API mock cho một đường đi: <server>/_mflow/<bộ nền+bộ của các subflow mock>. */
export const mockUrl = (project, p, base, tag = null) =>
  `${base ?? `http://localhost:${project.app.mock.port}`}${MOCK_PREFIX}${mockKey(mockSets(project, requiresOnPath(project, p)))}${tag ? `!${tag}` : ''}`;

/**
 * Khóa phiên: các flow chỉ cần cùng một nhóm subflow `keep` (vd. login) dùng chung phiên trên một máy:
 * flow đầu chạy login, flow sau mở lại app không clearState và bỏ qua login. null = luôn clearState.
 */
export function sessionKey(project, p) {
  const reqs = requiresOnPath(project, p).filter((r) => !['shell', 'mock'].includes(subflowKind(project.subflows[r])));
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
    if (h.action.state) parts.push({ type: 'state', id: h.to, label: h.action.label, steps: h.action.steps.length });
    else parts.push({ type: 'tap', id: h.action.id, label: h.action.label, custom: Boolean(h.action.steps) });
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
      if (x.type === 'state') return x.steps ? `vào trạng thái "${x.label}"` : `trạng thái "${x.label}"`;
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
 * - mockBase: địa chỉ server mock app gọi được (http://localhost:4010); có app.mock thì app nhận API qua launch argument.
 * - mockTag: mã flow gắn vào địa chỉ mock, để biết màn nào gọi API nào.
 */
export function buildFlow(project, p, { screenshot = null, shots = {}, name = null, continueSession = false, mockBase = null, mockTag = null } = {}) {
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
  const args = {
    ...(app.launchArgs ?? {}),
    ...(seeds.length ? { mflow_seed: seeds.join(',') } : {}),
    ...(app.mock ? { [app.mock.arg]: mockUrl(project, p, mockBase, mockTag) } : {}),
  };
  if (Object.keys(args).length && !web) launch.arguments = args;
  steps.push(Object.keys(launch).length ? { launchApp: launch } : 'launchApp');
  for (const sub of reqs) {
    const sf = subflows[sub];
    if (subflowKind(sf) !== 'ui' || (continueSession && sf.keep)) continue; // shell chạy ngoài, seed/mock qua launch argument
    if (!sf.file) throw new Error(`subflows.${sub} cần file, seed hoặc shell.`);
    steps.push({ runFlow: path.resolve(project.mflowDir, sf.file) });
  }
  // Tới màn: chờ id màn (SDK chỉ gắn khi hết loading) và phần tử `ready` (dữ liệu API đã về).
  // Màn chỉ đi qua để vào một trạng thái (vd. danh sách trống) thì không chờ `ready` của nó: trạng thái đó có thể không có.
  // Trạng thái chỉ khác dữ liệu (không steps) thì đã đứng sẵn trên view gốc: chỉ chờ phần tử `ready` của nó.
  const arrive = (id, next, via = null) => {
    const s = screens[id], t = s.timeout ?? app.timeout;
    const wait = (el) => (t ? { extendedWaitUntil: { visible: { id: el }, timeout: t } } : { assertVisible: { id: el } });
    const skipReady = next?.action.state && !at[id];
    const sameView = via?.state && !via.steps?.length;
    return [...(sameView ? [] : [wait(s.tag ?? screenTag(id))]), ...(s.ready && !skipReady ? [wait(s.ready)] : [])];
  };
  if (p.start.kind === 'deeplink') steps.push({ openLink: resolveDeepLink(app, screens[p.start.screen].deepLink) });
  steps.push(...arrive(p.start.screen, p.hops[0]), ...snap(p.start.screen));
  p.hops.forEach((h, i) => {
    if (h.action.steps) steps.push(...h.action.steps);
    else steps.push({ tapOn: { id: h.action.id } });
    steps.push(...arrive(h.to, p.hops[i + 1], h.action), ...snap(h.to));
  });

  const head = [web ? `url: ${webUrl(app.url, args)}` : `appId: ${app.id}`, ...(name ? [`name: ${name}`] : [])].join('\n');
  return (
    `# Sinh tự động bởi mflow cho màn "${target}". Không sửa tay: sửa khai báo màn trong .mflow/screens/ rồi chạy lại.\n` +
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
      else skipped.push({ screen: id, error: `Màn "${id}" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong khai báo màn.` });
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
