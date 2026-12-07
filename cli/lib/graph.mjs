// Gộp screens.yaml + ảnh + ghi chú + cảnh báo thành một JSON cho web viewer.
import { execFileSync } from 'node:child_process';
import { describePath, findPath } from './path.mjs';
import { readSnapshots } from './project.mjs';
import { validate } from './validate.mjs';

export function buildGraph(project) {
  const snapshots = readSnapshots(project);
  const issues = validate(project, { code: true });
  const screens = Object.values(project.screens).map((s) => {
    const p = findPath(project, s.id);
    const snap = snapshots[s.id];
    return {
      ...s,
      path: p ? describePath(project, p) : null,
      shot: snap
        ? { url: `/shots/${encodeURIComponent(snap.file)}?v=${snap.hash.slice(0, 8)}`, capturedAt: snap.capturedAt, changed: snap.changed, history: snap.history ?? [] }
        : null,
    };
  });
  return {
    app: project.app,
    subflows: project.subflows,
    screens,
    notes: project.notes,
    issues,
  };
}

/** Các màn bị ảnh hưởng bởi file đã sửa (so với `base`, mặc định là HEAD = thay đổi chưa commit). */
export function changedScreens(project, base = 'HEAD') {
  let out;
  try {
    out = execFileSync('git', ['-C', project.root, 'diff', '--name-only', '--relative', base], { encoding: 'utf8' });
    out += execFileSync('git', ['-C', project.root, 'ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
  } catch {
    throw new Error('Không đọc được git diff. --changed chỉ dùng được trong git repo.');
  }
  const changed = new Set(out.split('\n').map((l) => l.trim()).filter(Boolean));
  return Object.values(project.screens)
    .filter((s) => s.files.some((f) => changed.has(f.replace(/^\.\//, ''))))
    .map((s) => s.id);
}
