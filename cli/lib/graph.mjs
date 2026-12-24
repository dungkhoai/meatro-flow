// Gộp screens.yaml + ảnh + ghi chú + cảnh báo thành một JSON cho web viewer.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describePath, findPath } from './path.mjs';
import { listRuns, readShots } from './versions.mjs';
import { listImages } from './qc.mjs';
import { validate } from './validate.mjs';
import { declHash } from './project.mjs';

/**
 * Màn cần chụp lại và lý do: chưa có ảnh, lượt trước lỗi, file code sửa sau lần chụp gần nhất,
 * dev báo đã sửa task sau lần chụp. Màn không có đường vào thì không tính (không chụp được).
 */
export function staleScreens(project, shots = readShots(project), runs = listRuns(project, 20)) {
  const last = {};
  for (const r of runs) for (const x of r.results) if (!last[x.screen]) last[x.screen] = x;
  const out = {};
  for (const s of Object.values(project.screens)) {
    if (!findPath(project, s.id)) continue;
    const e = shots[s.id];
    const reasons = [];
    if (!e) reasons.push('chưa có ảnh');
    if (last[s.id]?.status === 'failed') reasons.push('lượt trước lỗi');
    if (e) {
      const since = new Date(e.checkedAt ?? e.capturedAt).getTime();
      const edited = s.files.filter((f) => {
        try { return fs.statSync(path.resolve(project.root, f)).mtimeMs > since; } catch { return false; }
      });
      if (edited.length) reasons.push(`sửa code: ${edited.map((f) => path.basename(f)).join(', ')}`);
      // Khai báo của màn (requires, steps, ready, nút...) khác lúc chụp: so nội dung, không so giờ sửa file.
      if (e.decl && e.decl !== declHash(s)) reasons.push(`sửa khai báo${s.source ? `: ${s.source}` : ''}`);
      const fixed = project.notes.filter((n) => n.screen === s.id && n.resolution && n.status === 'review' && new Date(n.updated ?? 0).getTime() > since);
      if (fixed.length) reasons.push(`dev báo đã sửa ${fixed.map((n) => n.id).join(', ')}`);
    }
    if (reasons.length) out[s.id] = reasons;
  }
  return out;
}

const shotUrl = (file, hash) => `shots/${file.split('/').map(encodeURIComponent).join('/')}?v=${hash.slice(0, 8)}`;

export function buildGraph(project) {
  const shots = readShots(project);
  const issues = validate(project, { code: true });
  const runs = listRuns(project, 50);
  // Kết quả gần nhất của mỗi màn (lượt chạy mới nhất có màn đó).
  const last = {};
  for (const r of runs) for (const x of r.results) if (!last[x.screen]) last[x.screen] = { run: r.id, at: r.startedAt, ...x };
  const stale = staleScreens(project, shots, runs);

  const screens = Object.values(project.screens).map((s) => {
    const p = findPath(project, s.id);
    const e = shots[s.id];
    return {
      ...s,
      path: p ? describePath(project, p) : null,
      lastResult: last[s.id] ?? null,
      stale: stale[s.id] ?? null,
      shot: e
        ? {
          url: shotUrl(e.file, e.hash), capturedAt: e.capturedAt, checkedAt: e.checkedAt, changed: e.changed, v: e.v, run: e.run,
          versions: e.versions.map((x) => ({ v: x.v, hash: x.hash.slice(0, 8), url: shotUrl(x.file, x.hash), capturedAt: x.capturedAt, run: x.run, commit: x.commit, diff: x.diff })),
        }
        : null,
    };
  });
  return {
    app: project.app,
    subflows: project.subflows,
    screens,
    notes: project.notes,
    qc: listImages(project),
    issues,
    runs: runs.map(({ results, ...r }) => r),
  };
}

/** Các màn bị ảnh hưởng bởi file đã sửa (so với `base`, mặc định là HEAD = thay đổi chưa commit). */
export function changedScreens(project, base = 'HEAD') {
  let out;
  try {
    out = execFileSync('git', ['-C', project.root, 'diff', '--name-only', '--relative', base], { windowsHide: true, encoding: 'utf8' });
    out += execFileSync('git', ['-C', project.root, 'ls-files', '--others', '--exclude-standard'], { windowsHide: true, encoding: 'utf8' });
  } catch {
    throw new Error('Không đọc được git diff. --changed chỉ dùng được trong git repo.');
  }
  const changed = new Set(out.split('\n').map((l) => l.trim()).filter(Boolean));
  return Object.values(project.screens)
    .filter((s) => s.files.some((f) => changed.has(f.replace(/^\.\//, ''))) || (s.source && !s.source.endsWith('screens.yaml') && changed.has(s.source)))
    .map((s) => s.id);
}
