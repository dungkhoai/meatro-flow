// Phiên bản ảnh theo từng màn + lượt chạy (run) + so sánh ảnh theo pixel.
//
// .mflow/shots/index.json            màn → ảnh hiện tại + danh sách phiên bản
// .mflow/shots/<màn>.png             ảnh hiện tại (bản mới nhất)
// .mflow/shots/versions/<màn>/<màn>_<YYYYMMDD-HHMMSS>_vNNN.png   (giờ UTC lúc chụp, giống id lượt chạy;
//                                    bản cũ tên vNNN-<hash8>.png vẫn đọc được: tên file lấy từ index.json)
// .mflow/runs/<run>.json             kết quả từng lượt chạy capture
// .mflow/runs/<run>/<màn>/           output Maestro của lượt đó (log, ảnh lúc lỗi)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { readSnapshots } from './project.mjs';

export const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
const pad = (n) => String(n).padStart(3, '0');
const stamp = (at) => new Date(at).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/** Tên file phiên bản: <màn>_<giờ chụp>_vNNN.png, xếp theo tên là theo thời gian. Trùng thì thêm -2, -3. */
function versionFile(project, id, at, v) {
  const base = `versions/${id}/${id}_${stamp(at)}_v${pad(v)}`;
  let file = `${base}.png`;
  for (let k = 2; fs.existsSync(path.join(project.shotsDir, file)); k++) file = `${base}-${k}.png`;
  return file;
}
const runsDir = (project) => path.join(project.mflowDir, 'runs');

// Thanh trạng thái (giờ, pin, sóng) đổi liên tục nên mặc định bỏ qua khi so ảnh.
export const DEFAULT_IGNORE = [{ x: 0, y: 0, w: 1, h: 0.045 }];
export const DEFAULT_THRESHOLD = 0.001; // > 0.1% số pixel khác thì coi là ảnh mới

// ---------- git ----------
export function gitInfo(root) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return { commit: git('rev-parse', '--short', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: git('status', '--porcelain', '--', '.') !== '' };
  } catch {
    return null;
  }
}

// ---------- phiên bản ảnh ----------
/** Đọc index.json, chuyển định dạng cũ (history[]) sang versions[]. */
export function readShots(project) {
  const data = readSnapshots(project);
  for (const [id, e] of Object.entries(data)) {
    if (e.versions) continue;
    const old = (e.history ?? []).slice().reverse(); // history: mới → cũ
    const versions = [...old.map((h) => ({ hash: h.hash, file: h.file, capturedAt: h.capturedAt })), { hash: e.hash, file: e.file, capturedAt: e.capturedAt }]
      .map((v, i) => ({ v: i + 1, run: null, commit: null, diff: null, ...v }))
      .reverse();
    data[id] = { file: e.file, hash: e.hash, capturedAt: e.capturedAt, checkedAt: e.checkedAt ?? e.capturedAt, changed: e.changed ?? false, v: versions[0].v, run: null, versions };
  }
  return data;
}

/**
 * Đổi tên phiên bản kiểu cũ (vNNN-<hash8>.png) sang <màn>_<giờ>_vNNN.png. Chạy đầu mỗi lượt capture,
 * an toàn khi chạy lại: task và lượt chạy bám theo hash/số phiên bản, không theo tên file. Trả về số file đã đổi.
 */
export function migrateVersionNames(project, shots) {
  let n = 0;
  for (const [id, e] of Object.entries(shots)) {
    for (const ver of e.versions ?? []) {
      if (!/^versions\/.+\/v\d+-[0-9a-f]+\.png$/.test(ver.file ?? '')) continue;
      const from = path.join(project.shotsDir, ver.file);
      if (!fs.existsSync(from)) continue;
      const file = versionFile(project, id, ver.capturedAt ?? new Date(), ver.v);
      fs.renameSync(from, path.join(project.shotsDir, file));
      ver.file = file;
      n++;
    }
  }
  return n;
}

export const findVersion = (entry, ref) => {
  if (!entry) return null;
  if (ref === undefined || ref === null || ref === '' || ref === 'current') return entry.versions[0];
  const s = String(ref).replace(/^v/i, '');
  return entry.versions.find((x) => String(x.v) === s) ?? entry.versions.find((x) => x.hash.startsWith(s)) ?? null;
};

/** File ảnh của một phiên bản (đường dẫn tuyệt đối). */
export const versionPath = (project, ver) => path.join(project.shotsDir, ver.file);

/** Vùng bỏ qua khi so ảnh: của app (app.shotIgnore) + của màn (screens.<id>.shotIgnore). */
export function ignoreRegions(project, screenId) {
  // Web không có thanh trạng thái hệ thống: mặc định không bỏ vùng nào.
  const app = project.app.shotIgnore ?? (project.app.platform === 'web' ? [] : DEFAULT_IGNORE);
  return [...app, ...(project.screens[screenId]?.shotIgnore ?? [])];
}

/**
 * Ghi ảnh vừa chụp vào lịch sử của màn. Ảnh chỉ thành phiên bản mới khi khác bản trước
 * nhiều hơn ngưỡng (bỏ qua vùng ignore), để giờ trên thanh trạng thái không tạo bản mới mỗi lần.
 * Trả về { status: 'new'|'changed'|'same', v, from, diff }.
 */
export function recordShot(project, shots, id, srcFile, { run = null, commit = null, at = new Date().toISOString() } = {}) {
  const prev = shots[id];
  const current = path.join(project.shotsDir, `${id}.png`);
  const hash = sha1(srcFile);
  const threshold = project.app.shotThreshold ?? DEFAULT_THRESHOLD;
  let diff = null;

  if (prev && fs.existsSync(current)) {
    diff = prev.hash === hash ? { ratio: 0, box: null } : diffPng(current, srcFile, { ignore: ignoreRegions(project, id) });
    if (diff.ratio <= threshold && !diff.sizeChanged) {
      fs.rmSync(srcFile, { force: true });
      shots[id] = { ...prev, checkedAt: at, changed: false };
      return { status: 'same', v: prev.v, from: prev.v, diff };
    }
  }

  const versions = prev?.versions ?? [];
  // Bản hiện tại đang nằm ở <màn>.png (dữ liệu cũ): chép sang versions/ trước khi ghi đè.
  for (const ver of versions) {
    if (ver.file === `${id}.png` && fs.existsSync(current)) {
      const keep = versionFile(project, id, ver.capturedAt ?? at, ver.v);
      fs.mkdirSync(path.dirname(path.join(project.shotsDir, keep)), { recursive: true });
      fs.copyFileSync(current, path.join(project.shotsDir, keep));
      ver.file = keep;
    }
  }
  const v = (versions[0]?.v ?? 0) + 1;
  const file = versionFile(project, id, at, v);
  fs.mkdirSync(path.join(project.shotsDir, 'versions', id), { recursive: true });
  fs.copyFileSync(srcFile, path.join(project.shotsDir, file));
  fs.copyFileSync(srcFile, current);
  if (path.resolve(srcFile) !== path.resolve(current)) fs.rmSync(srcFile, { force: true });

  const diffInfo = diff ? { ratio: round(diff.ratio), box: diff.box, sizeChanged: diff.sizeChanged || undefined } : null;
  versions.unshift({ v, hash, file, capturedAt: at, run, commit, diff: diffInfo });
  const keep = project.app.keepVersions ?? 30;
  for (const old of versions.splice(keep)) fs.rmSync(path.join(project.shotsDir, old.file), { force: true });

  shots[id] = { file: `${id}.png`, hash, capturedAt: at, checkedAt: at, changed: Boolean(prev), v, run, versions };
  return { status: prev ? 'changed' : 'new', v, from: prev?.v ?? null, diff: diffInfo };
}

const round = (x) => Math.round(x * 100000) / 100000;

// ---------- so ảnh ----------
const inRegions = (x, y, w, h, regions) => regions.some((r) => x >= r.x * w && x < (r.x + r.w) * w && y >= r.y * h && y < (r.y + r.h) * h);

/**
 * So hai PNG theo pixel. ratio = tỉ lệ pixel khác (không tính vùng ignore), box = khung bao vùng khác (0..1).
 * regions: tính thêm tỉ lệ khác bên trong từng vùng (vd vùng của task). out: ghi ảnh diff (bản B nhạt + pixel khác màu đỏ).
 */
export function diffPng(aFile, bFile, { ignore = [], regions = [], out = null, tolerance = 40 } = {}) {
  const a = PNG.sync.read(fs.readFileSync(aFile));
  const b = PNG.sync.read(fs.readFileSync(bFile));
  const W = Math.max(a.width, b.width), H = Math.max(a.height, b.height);
  const sizeChanged = a.width !== b.width || a.height !== b.height;
  const img = out ? new PNG({ width: b.width, height: b.height }) : null;
  const regionHits = regions.map(() => 0);
  const regionArea = regions.map((r) => Math.max(1, Math.round(r.w * b.width) * Math.round(r.h * b.height)));
  let changed = 0, counted = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ignored = inRegions(x, y, W, H, ignore);
      const inA = x < a.width && y < a.height, inB = x < b.width && y < b.height;
      let diff;
      if (inA && inB) {
        const i = (a.width * y + x) << 2, j = (b.width * y + x) << 2;
        diff = Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]) > tolerance;
      } else diff = true;
      if (!ignored) {
        counted++;
        if (diff) {
          changed++;
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          regions.forEach((r, k) => { if (inRegions(x, y, b.width, b.height, [r])) regionHits[k]++; });
        }
      }
      if (img && inB) {
        const j = (b.width * y + x) << 2;
        if (diff && !ignored) { img.data[j] = 230; img.data[j + 1] = 40; img.data[j + 2] = 40; img.data[j + 3] = 255; }
        else {
          const g = 0.3 * b.data[j] + 0.59 * b.data[j + 1] + 0.11 * b.data[j + 2];
          const v = Math.round(255 - (255 - g) * 0.35);
          img.data[j] = img.data[j + 1] = img.data[j + 2] = v; img.data[j + 3] = 255;
        }
      }
    }
  }
  if (img) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, PNG.sync.write(img));
  }
  const box = maxX < 0 ? null : { x: round(minX / W), y: round(minY / H), w: round((maxX - minX + 1) / W), h: round((maxY - minY + 1) / H) };
  return {
    ratio: counted ? changed / counted : 0,
    changedPixels: changed,
    box,
    sizeChanged,
    size: { a: [a.width, a.height], b: [b.width, b.height] },
    regions: regions.map((_, k) => round(regionHits[k] / regionArea[k])),
  };
}

/** So hai phiên bản của một màn, có cache ảnh diff trong generated/diffs. */
export function diffVersions(project, screenId, refA, refB, { image = true, regions = [] } = {}) {
  const entry = readShots(project)[screenId];
  if (!entry) throw new Error(`Màn "${screenId}" chưa có ảnh nào.`);
  const b = findVersion(entry, refB ?? 'current');
  const a = refA ? findVersion(entry, refA) : entry.versions[entry.versions.indexOf(b) + 1];
  if (!a || !b) throw new Error(`Không tìm thấy phiên bản để so. Màn "${screenId}" có: ${entry.versions.map((x) => `v${x.v}`).join(', ')}`);
  for (const ver of [a, b]) if (!fs.existsSync(versionPath(project, ver))) throw new Error(`Thiếu file ảnh ${ver.file} trên máy này.`);
  const out = image ? path.join(project.generatedDir, 'diffs', `${screenId}-v${a.v}-v${b.v}.png`) : null;
  const res = diffPng(versionPath(project, a), versionPath(project, b), { ignore: ignoreRegions(project, screenId), regions, out });
  return { screen: screenId, from: a, to: b, image: out, ...res, ratio: round(res.ratio) };
}

// ---------- lượt chạy ----------
const runStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

export function startRun(project, { trigger = null, label = null, device = null } = {}) {
  const now = new Date();
  let id = `R-${runStamp(now)}`;
  for (let k = 2; fs.existsSync(path.join(runsDir(project), `${id}.json`)); k++) id = `R-${runStamp(now)}-${k}`;
  return { id, label, trigger, device, git: gitInfo(project.root), startedAt: now.toISOString(), finishedAt: null, results: [] };
}

/**
 * Output Maestro của màn lỗi (log, ảnh lúc dừng ~3MB/màn) chỉ giữ cho `keep` lượt gần nhất; kết quả lượt
 * (runs/R-*.json, vài KB) vẫn giữ hết. Trả về số thư mục đã xóa.
 */
export function pruneRunArtifacts(project, keep = 10) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return 0;
  const old = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^R-/.test(e.name)).map((e) => e.name).sort().reverse().slice(keep);
  for (const d of old) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
  return old.length;
}

/** Kết quả lượt chạy (R-*.json, được commit): chỉ giữ `keep` lượt gần nhất để repo không phình mãi. */
export function pruneRuns(project, keep = 50) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return 0;
  const old = fs.readdirSync(dir).filter((f) => /^R-.*\.json$/.test(f)).sort().reverse().slice(keep);
  for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
  return old.length;
}

export const runArtifactsDir = (project, run, screenId) => path.join(runsDir(project), run.id, screenId);

export function saveRun(project, run) {
  const r = run.results;
  run.counts = {
    total: r.length,
    failed: r.filter((x) => x.status === 'failed').length,
    changed: r.filter((x) => x.status === 'changed').length,
    new: r.filter((x) => x.status === 'new').length,
    same: r.filter((x) => x.status === 'same').length,
  };
  fs.mkdirSync(runsDir(project), { recursive: true });
  fs.writeFileSync(path.join(runsDir(project), `${run.id}.json`), JSON.stringify(run, null, 2) + '\n');
  return run;
}

export function listRuns(project, limit = 50) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^R-.*\.json$/.test(f))
    .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } })
    .filter(Boolean)
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? '') || b.id.localeCompare(a.id))
    .slice(0, limit);
}

export function readRun(project, id) {
  const file = path.join(runsDir(project), `${id}.json`);
  if (!/^R-[\w-]+$/.test(id) || !fs.existsSync(file)) throw new Error(`Không có lượt chạy ${id}.`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ---------- đọc output Maestro khi lỗi ----------
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

function describeCommand(cmd) {
  if (!cmd || typeof cmd !== 'object') return null;
  const key = Object.keys(cmd).find((k) => cmd[k]);
  if (!key) return null;
  const v = cmd[key];
  const text = v?.description ?? v?.label ?? JSON.stringify(v);
  return `${key.replace(/Command$/, '')}: ${String(text).slice(0, 200)}`;
}

/**
 * Tìm step Maestro bị lỗi (commands*.json) và ảnh chụp lúc lỗi trong output dir.
 * Đối chiếu với đường đi để biết kẹt ở chuyển màn nào. Định dạng Maestro có thể đổi giữa các bản,
 * nên mọi thứ ở đây là "nếu đọc được".
 */
const tagOf = (project, id) => project.screens[id]?.tag ?? `screen_${id}`;
/** Mọi chuỗi trong một cấu trúc (id, text của các bước Maestro). */
const stringsIn = (v) => (typeof v === 'string' ? (v.length > 1 ? [v] : []) : v && typeof v === 'object' ? Object.values(v).flatMap(stringsIn) : []);

export function readFailure(project, dir, pathInfo, { match = null } = {}) {
  // Nhiều flow chạy chung một lần Maestro: ưu tiên file có tên flow (mflow-<màn>).
  const all = walk(dir);
  const mine = match ? all.filter((x) => path.basename(x).includes(match) || path.dirname(x).includes(match)) : [];
  const files = mine.length ? mine : all;
  let step = null, error = null, raw = '';
  for (const f of files.filter((x) => /commands.*\.json$/i.test(path.basename(x)))) {
    try {
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      const list = Array.isArray(data) ? data : data.commands ?? [];
      const bad = list.find((c) => String(c?.metadata?.status ?? c?.status ?? '').toUpperCase() === 'FAILED');
      if (bad) {
        step = describeCommand(bad.command ?? bad);
        error = bad.metadata?.error?.message ?? bad.error?.message ?? null;
        raw = JSON.stringify(bad.command ?? bad);
        break;
      }
    } catch { /* bỏ qua file không đọc được */ }
  }
  const shot = files.find((x) => x.endsWith('.png'));
  let stuckAt = null;
  if (raw && pathInfo) {
    // Chờ phần tử `ready` quá lâu: màn đã mở nhưng dữ liệu API chưa về (hoặc API lỗi).
    if (!/tapOn/i.test(raw)) {
      for (const [i, id] of [pathInfo.start.screen, ...pathInfo.hops.map((h) => h.to)].entries()) {
        const ready = project.screens[id]?.ready;
        if (ready && raw.includes(`"${ready}"`) && !raw.includes(`${tagOf(project, id)}"`)) {
          const h = pathInfo.hops[i - 1];
          stuckAt = { from: h?.from ?? null, action: h?.action.id ?? null, to: id, kind: 'ready', ready };
          break;
        }
      }
    }
    for (const h of stuckAt ? [] : pathInfo.hops) {
      // Trạng thái cùng view gốc với màn cha: lỗi nằm ở một bước trong `steps` của trạng thái.
      if (h.action.state) {
        if (stringsIn(h.action.steps).some((x) => raw.includes(`"${x}"`))) { stuckAt = { from: h.from, action: h.action.label, to: h.to, kind: 'state' }; break; }
        continue;
      }
      if (raw.includes(tagOf(project, h.to))) { stuckAt = { from: h.from, action: h.action.id, to: h.to, kind: 'arrive' }; break; }
      if (raw.includes(h.action.id)) { stuckAt = { from: h.from, action: h.action.id, to: h.to, kind: 'tap' }; break; }
    }
    if (!stuckAt && raw.includes(tagOf(project, pathInfo.start.screen))) stuckAt = { from: null, action: null, to: pathInfo.start.screen, kind: 'start' };
  }
  const log = files.find((x) => /maestro\.log$/.test(x));
  const rel = (f) => (f ? path.relative(runsDir(project), f).split(path.sep).join('/') : null);
  return { step, error, stuckAt, shot: rel(shot), log: rel(log) };
}
