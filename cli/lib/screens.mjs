// Màn hình theo file: tách screens.yaml thành .mflow/screens/<id>.yaml, và xem nhanh một màn (lệnh `mflow show`).
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { findPath, pathToText, requiresOnPath, stateEdges } from './path.mjs';
import { mockKey, mockSets } from './mock.mjs';
import { listRuns, readShots } from './versions.mjs';
import { staleScreens } from './graph.mjs';
import { validate } from './validate.mjs';
import { relPath } from './rel.mjs';

/**
 * Chuyển khối `screens:` trong screens.yaml thành mỗi màn một file (giữ comment).
 * opts.byGroup: đặt file vào thư mục con theo group (tên thư mục là slug của group).
 * Trả về danh sách file đã tạo.
 */
export function splitScreens(project, { byGroup = false } = {}) {
  const text = fs.readFileSync(project.screensFile, 'utf8');
  const doc = YAML.parseDocument(text);
  const node = doc.get('screens', true);
  if (!node || !YAML.isMap(node) || !node.items.length) return [];
  const slug = (g) => String(g).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'khac';
  const plan = node.items.map((pair, i) => {
    const id = String(pair.key.value ?? pair.key);
    const group = YAML.isMap(pair.value) ? pair.value.get('group') : null;
    const dir = byGroup && group ? path.join(project.screensDir, slug(group)) : project.screensDir;
    // Comment trước màn đầu tiên nằm ở map `screens`, không ở key.
    const comment = pair.key?.commentBefore ?? (i === 0 ? node.commentBefore : null) ?? null;
    return { id, pair, comment, file: path.join(dir, `${id}.yaml`) };
  });
  const exists = plan.filter((x) => fs.existsSync(x.file));
  if (exists.length) throw new Error(`Đã có file: ${exists.map((x) => relPath(project.root, x.file)).join(', ')}. Xóa hoặc gộp tay trước.`);
  for (const { id, pair, comment: before, file } of plan) {
    const d = new YAML.Document(pair.value ?? {});
    d.commentBefore = ` Màn "${id}" (id = tên file). Code gắn screen_${id} vào view gốc. Cú pháp: references/screens-yaml.md${before ? `\n${before}` : ''}`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, d.toString({ lineWidth: 0, flowCollectionPadding: false }));
  }
  doc.delete('screens');
  const out = doc.toString({ lineWidth: 0, flowCollectionPadding: false }).trimEnd() +
    '\n\n# Màn hình: mỗi màn một file .mflow/screens/<id>.yaml (cùng các trạng thái của nó).\n';
  fs.writeFileSync(project.screensFile, out);
  return plan.map((x) => relPath(project.root, x.file));
}

/** Mọi thông tin về một màn để sửa nó mà không cần đọc cả bản đồ. */
export function describeScreen(project, id) {
  const s = project.screens[id];
  if (!s) {
    const near = Object.keys(project.screens).filter((k) => k.includes(id) || id.includes(k)).slice(0, 8);
    throw new Error(`Không có màn "${id}".${near.length ? ` Gần giống: ${near.join(', ')}.` : ''}`);
  }
  const incoming = [];
  for (const o of Object.values(project.screens)) {
    for (const a of o.actions) if (a.to === id) incoming.push({ from: o.id, id: a.id, label: a.label });
    for (const e of stateEdges(project, o.id)) if (e.to === id) incoming.push({ from: o.id, id: e.id, label: e.label, state: true });
  }
  const p = findPath(project, id);
  const shot = readShots(project)[id] ?? null;
  return {
    id, name: s.name, group: s.group, source: s.source, files: s.files,
    parent: s.parent, state: s.state, from: s.from ?? null, steps: s.steps ?? null,
    requires: s.requires, deepLink: s.deepLink, ready: s.ready, timeout: s.timeout,
    path: p ? pathToText(project, p) : null,
    mock: p && project.app.mock ? mockKey(mockSets(project, requiresOnPath(project, p))) : null,
    incoming,
    actions: s.actions.map((a) => ({ id: a.id, label: a.label, to: a.to, custom: Boolean(a.steps) })),
    states: s.states.map((sid) => ({ id: sid, name: project.screens[sid].stateName, from: project.screens[sid].from, requires: project.screens[sid].requires, steps: project.screens[sid].steps.length, ready: project.screens[sid].ready })),
    shot: shot ? { v: shot.v ?? null, file: shot.file ?? null, at: shot.checkedAt ?? shot.capturedAt ?? null } : null,
    apis: shot?.apis ?? null, // ghi ở lần chụp gần nhất có mock
    notes: project.notes.filter((n) => n.screen === id && n.status !== 'done').map((n) => ({ id: n.id, status: n.status, text: n.text })),
  };
}

export function screenToText(d) {
  const L = [];
  L.push(`${d.id} · ${d.name}${d.source ? `   (${d.source})` : ''}`);
  if (d.parent) L.push(`Trạng thái "${d.state}" của màn ${d.parent}${d.from ? `, đi tiếp từ ${d.parent}@${d.from}` : ''}${d.steps?.length ? `, ${d.steps.length} bước` : ''}`);
  const meta = [d.group && `nhóm ${d.group}`, d.requires.length && `requires ${d.requires.join(', ')}`, d.deepLink && `deepLink ${d.deepLink}`, d.ready && `ready ${d.ready}`, d.mock && `mock ${d.mock}`].filter(Boolean);
  if (meta.length) L.push(meta.join(' · '));
  L.push(`Đường đi: ${d.path ?? 'KHÔNG CÓ (không màn nào trỏ tới, không deepLink)'}`);
  L.push(`Vào từ: ${d.incoming.length ? d.incoming.map((x) => `${x.from} [${x.state ? `trạng thái "${x.label}"` : `${x.id} "${x.label}"`}]`).join(', ') : '—'}`);
  if (d.actions.length) L.push(`Đi tới: ${d.actions.map((a) => `${a.id} "${a.label}" → ${a.to ?? '?'}${a.custom ? ' (steps)' : ''}`).join(', ')}`);
  if (d.states.length) L.push(`Trạng thái: ${d.states.map((x) => `${x.id} "${x.name}"${x.requires.length ? ` requires ${x.requires.join(',')}` : ''}${x.steps ? ` ${x.steps} bước` : ''}`).join(' · ')}`);
  if (d.files.length) L.push(`Code: ${d.files.join(', ')}`);
  if (d.apis) L.push(`API (lần chụp gần nhất): ${d.apis.length ? d.apis.map((a) => `${a.method} ${a.path} → ${a.mock ?? 'CHƯA CÓ MOCK'}`).join(' · ') : 'không gọi API nào'}`);
  L.push(`Ảnh: ${d.shot ? `v${d.shot.v ?? '?'}${d.shot.at ? ` (${d.shot.at.slice(0, 16).replace('T', ' ')})` : ''}` : 'chưa có'}`);
  if (d.notes.length) L.push(`Task: ${d.notes.map((n) => `${n.id} [${n.status}] ${n.text}`).join(' | ')}`);
  return L.join('\n');
}

/** Tóm tắt tình trạng cả project trong vài dòng (lệnh `mflow status`), thay cho đọc graph/notes/runs đầy đủ. */
export function projectStatus(project, { limit = 15 } = {}) {
  const runs = listRuns(project, 20);
  const last = runs[0] ?? null;
  const issues = validate(project, { code: true });
  const notes = project.notes.filter((n) => n.status !== 'done');
  const stale = staleScreens(project, readShots(project), runs);
  return {
    screens: Object.keys(project.screens).length,
    lastRun: last && {
      id: last.id, at: last.startedAt, counts: last.counts ?? null,
      failed: last.results.filter((r) => r.status === 'failed').map((r) => ({ screen: r.screen, error: r.error })),
      flaky: last.results.filter((r) => r.retried && r.status !== 'failed').map((r) => r.screen),
    },
    review: notes.filter((n) => n.status === 'review').map((n) => ({ id: n.id, screen: n.screen ?? n.image, author: n.author ?? null, text: n.text })),
    open: notes.filter((n) => n.status !== 'review').map((n) => ({ id: n.id, screen: n.screen ?? n.image, status: n.status, author: n.author ?? null, text: n.text })),
    stale: Object.entries(stale).map(([screen, why]) => ({ screen, why })),
    errors: issues.filter((i) => i.level === 'error').map((i) => ({ screen: i.screen, message: i.message, file: i.file ?? null })),
    warnings: issues.filter((i) => i.level !== 'error').length,
    limit,
  };
}

export function statusToText(st) {
  const L = [], cut = (t, n = 90) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
  const more = (list) => (list.length > st.limit ? [`  … và ${list.length - st.limit} mục nữa (--json để xem hết)`] : []);
  const r = st.lastRun;
  if (r) {
    const c = r.counts;
    L.push(`Lượt gần nhất ${r.id}${c ? `: ${c.total - c.failed}/${c.total} màn chụp được, ${c.changed} đổi, ${c.failed} lỗi` : ''}`);
    for (const f of r.failed.slice(0, st.limit)) L.push(`  ✗ ${f.screen}: ${cut(f.error ?? '', 140)}`);
    L.push(...more(r.failed));
    if (r.flaky.length) L.push(`  ↻ chập chờn: ${r.flaky.join(', ')}`);
  } else L.push('Chưa có lượt chụp nào.');
  L.push(`Task chờ QC: ${st.review.length}`);
  for (const n of st.review.slice(0, st.limit)) L.push(`  ${n.id} [${n.screen}] ${cut(n.text)}${n.author ? ` · ${n.author}` : ''}`);
  L.push(...more(st.review));
  L.push(`Task đang mở: ${st.open.length}`);
  for (const n of st.open.slice(0, st.limit)) L.push(`  ${n.id} [${n.screen}] ${n.status === 'in_progress' ? '(đang làm) ' : ''}${cut(n.text)}${n.author ? ` · ${n.author}` : ''}`);
  L.push(...more(st.open));
  L.push(`Cần chụp lại: ${st.stale.length}`);
  for (const s of st.stale.slice(0, st.limit)) L.push(`  ${s.screen}: ${s.why.join('; ')}`);
  L.push(...more(st.stale));
  L.push(`Bản đồ: ${st.screens} màn · ${st.errors.length} lỗi · ${st.warnings} cảnh báo`);
  for (const e of st.errors.slice(0, st.limit)) L.push(`  ✗ ${e.screen ? `[${e.screen}] ` : ''}${e.message}${e.file && !e.file.endsWith('screens.yaml') ? ` (${e.file})` : ''}`);
  L.push(...more(st.errors));
  return L.join('\n');
}

/** Kết quả một lượt chụp dạng chữ: mỗi màn một dòng. */
export function runToText(r) {
  return [
    `${r.id}${r.label ? ` · ${r.label}` : ''} · ${new Date(r.startedAt).toLocaleString('vi-VN')}${r.git ? ` · ${r.git.branch}@${r.git.commit}${r.git.dirty ? '*' : ''}` : ''}${r.device ? ` · ${r.device}` : ''}`,
    `  ${r.trigger ?? ''}`,
    ...r.results.map((x) => {
      const head = { new: '+ mới   ', changed: '~ đổi   ', same: '= giữ   ', failed: '✗ lỗi   ' }[x.status] + x.screen;
      if (x.status === 'failed') return `${head}: ${x.error}${x.failure?.step ? `\n           step: ${x.failure.step}` : ''}${x.failure?.shot ? `\n           ảnh lúc dừng: .mflow/runs/${x.failure.shot}` : ''}`;
      const flaky = x.retried ? ' (chập chờn: lần đầu lỗi, chạy lại thì qua)' : '';
      if (x.status === 'changed') return `${head}: v${x.from} → v${x.v} (${((x.diff?.ratio ?? 0) * 100).toFixed(2)}% pixel khác)${flaky}`;
      return `${head}: v${x.v}${flaky}`;
    }),
  ].join('\n');
}
