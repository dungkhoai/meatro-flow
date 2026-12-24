// Dung lượng của .mflow và dọn bớt. Luôn tính trước (plan) rồi mới xóa (clean), chỉ xóa đúng các mục được chọn.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { writeSnapshots } from './project.mjs';
import { listRuns, readShots, sha1 } from './versions.mjs';
import { deleteImages, imageFile, listImages } from './qc.mjs';

const FRESH = 10 * 60 * 1000; // file tạm vừa ghi có thể đang được dùng

function files(dir) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return list.flatMap((d) => {
    const f = path.join(dir, d.name);
    if (d.isDirectory()) return files(f);
    try { const s = fs.lstatSync(f); return [{ file: f, size: s.size, at: s.mtimeMs }]; } catch { return []; }
  });
}
const sum = (l) => l.reduce((t, x) => t + x.size, 0);
const sizeOf = (f) => { try { return fs.lstatSync(f).size; } catch { return 0; } };

/** Ảnh phải giữ cho task chưa xong: bản lúc khoanh và hai bản đang so ở bước kiểm tra. */
function neededBy(project) {
  const need = {};
  for (const n of project.notes) if (n.status !== 'done' && n.screen) (need[n.screen] ??= []).push(n);
  return (id, ver) => (need[id] ?? []).some((n) => (n.shot && ver.hash?.startsWith(n.shot)) || n.review?.from === ver.v || n.review?.to === ver.v);
}

/**
 * keep: số bản ảnh giữ lại mỗi màn; runs: số lượt giữ log lỗi.
 * Trả về { total, parts, items: { <mục>: { count, bytes, ...việc cần làm } } }.
 */
export function plan(project, { keep = 3, runs = 3 } = {}) {
  keep = Math.max(1, Math.trunc(Number(keep)) || 3);
  runs = Math.max(0, Math.trunc(Number(runs) >= 0 ? Number(runs) : 3));
  const shots = readShots(project);
  const needed = neededBy(project);
  const at = (rel) => path.join(project.shotsDir, rel);
  const inVersions = (rel) => /^versions\//.test(rel ?? '');

  const old = [], twins = [];
  const used = new Set([path.join(project.shotsDir, 'index.json')]);
  const unused = [];
  for (const [id, e] of Object.entries(shots)) {
    const known = Boolean(project.screens[id]);
    used.add(at(e.file));
    for (const [i, ver] of e.versions.entries()) {
      used.add(at(ver.file));
      if (known && i >= keep && ver.file !== e.file && !needed(id, ver)) old.push({ id, v: ver.v, file: at(ver.file), size: sizeOf(at(ver.file)) });
    }
    // Bản mới nhất nằm ở hai nơi giống hệt nhau: <màn>.png và versions/. Giữ một.
    const top = e.versions[0];
    if (known && top && inVersions(top.file) && fs.existsSync(at(top.file)) && fs.existsSync(at(e.file)) && sha1(at(e.file)) === top.hash) twins.push({ id, file: at(top.file), size: sizeOf(at(top.file)) });
    if (!known && !project.notes.some((n) => n.screen === id && n.status !== 'done')) unused.push(...[...new Set([e.file, ...e.versions.map((x) => x.file)])].filter((f) => fs.existsSync(at(f))).map((f) => ({ id, file: at(f), size: sizeOf(at(f)) })));
  }
  const shotFiles = files(project.shotsDir);
  // Không đọc được danh sách ảnh thì không kết luận file nào là thừa.
  if (Object.keys(shots).length) unused.push(...shotFiles.filter((x) => !used.has(x.file) && x.at < Date.now() - FRESH));

  const runsDir = path.join(project.mflowDir, 'runs');
  let dirs = [];
  try { dirs = fs.readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && /^R-/.test(d.name)).map((d) => d.name).sort().reverse(); } catch { /* chưa chụp lần nào */ }
  const logs = dirs.slice(runs).map((d) => ({ file: path.join(runsDir, d), size: sum(files(path.join(runsDir, d))) }));

  const temp = files(project.generatedDir).filter((x) => x.at < Date.now() - FRESH);
  const images = listImages(project);
  const done = images.filter((e) => {
    const l = project.notes.filter((n) => n.image === e.id);
    const frames = images.filter((x) => x.from?.image === e.id).map((x) => x.id);
    return l.every((n) => n.status === 'done') && (l.length > 0 || (frames.length > 0 && project.notes.some((n) => frames.includes(n.image)))) && !project.notes.some((n) => frames.includes(n.image) && n.status !== 'done');
  }).map((e) => ({ id: e.id, file: imageFile(project, e), size: sizeOf(imageFile(project, e)) }));

  const item = (list) => ({ count: list.length, bytes: sum(list), list });
  return {
    keep, runs,
    total: sum(files(project.mflowDir)),
    parts: { shots: sum(shotFiles), runs: sum(files(runsDir)), temp: sum(files(project.generatedDir)), qc: sum(files(path.join(project.mflowDir, 'qc'))) },
    items: { twins: item(twins), versions: item(old), logs: item(logs), temp: item(temp), qc: item(done), unused: item(unused) },
  };
}

/** Bản gửi cho giao diện: không kèm danh sách file. */
export const summarize = (p) => ({ ...p, items: Object.fromEntries(Object.entries(p.items).map(([k, { list, ...x }]) => [k, x])) });

/** Dọn các mục trong `items`. Đang có lượt chụp thì không dọn, vì lượt đó đang ghi vào cùng thư mục. */
export function clean(project, { items = [], ...opts } = {}) {
  const busy = listRuns(project, 5).find((r) => !r.finishedAt && Date.now() - new Date(r.startedAt) < 60 * 60 * 1000);
  if (busy) throw new Error('Đang có lượt chụp của project này. Chờ chụp xong rồi dọn.');
  const p = plan(project, opts);
  const bad = items.filter((k) => !p.items[k]);
  if (!items.length || bad.length) throw new Error(`Chọn mục cần dọn: ${Object.keys(p.items).join(', ')}.`);
  const before = p.total;
  const shots = readShots(project);
  const remove = [];
  if (items.includes('twins')) for (const x of p.items.twins.list) { shots[x.id].versions[0].file = shots[x.id].file; remove.push(x.file); }
  if (items.includes('versions')) for (const x of p.items.versions.list) { shots[x.id].versions = shots[x.id].versions.filter((v) => v.v !== x.v); remove.push(x.file); }
  if (items.includes('unused')) for (const x of p.items.unused.list) { if (x.id) delete shots[x.id]; remove.push(x.file); }
  // Ghi danh sách trước khi xóa file: dừng giữa chừng thì chỉ thừa file, không mất ảnh đang được trỏ tới.
  if (['twins', 'versions', 'unused'].some((k) => items.includes(k)) && Object.keys(shots).length) writeSnapshots(project, shots);
  if (items.includes('logs')) remove.push(...p.items.logs.list.map((x) => x.file));
  if (items.includes('temp')) remove.push(...p.items.temp.list.map((x) => x.file));
  for (const f of remove) fs.rmSync(f, { recursive: true, force: true });
  if (items.includes('qc') && p.items.qc.count) deleteImages(project, p.items.qc.list.map((x) => x.id));
  const after = sum(files(project.mflowDir));
  return { freed: Math.max(0, before - after), total: after };
}

/** Ghi giới hạn vào screens.yaml để các lần chụp sau tự dọn. Giữ nguyên comment trong file. */
export function rememberLimits(project, { keep, runs }) {
  const doc = YAML.parseDocument(fs.readFileSync(project.screensFile, 'utf8'));
  doc.setIn(['app', 'keepVersions'], Math.max(1, Math.trunc(Number(keep))));
  doc.setIn(['app', 'keepRunArtifacts'], Math.max(0, Math.trunc(Number(runs))));
  fs.writeFileSync(project.screensFile, doc.toString({ lineWidth: 0 }));
}

export const fmtBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB` : `${Math.ceil(n / 1024)} KB`);
export const ITEM_LABEL = {
  twins: 'Bản trùng của ảnh mới nhất', versions: 'Bản ảnh cũ', logs: 'Log của màn chụp lỗi', temp: 'Tệp tạm', qc: 'Ảnh QC đã xong', unused: 'Ảnh không còn dùng',
};
