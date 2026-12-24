// Ngữ cảnh đầy đủ của một task cho agent: nội dung, màn hình, vị trí trong code,
// đường đi tới màn, ảnh có khung vùng lỗi và ảnh cắt đúng vùng đó.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { saveNotes, screenTag } from './project.mjs';
import { readShots, versionPath } from './versions.mjs';
import { findPath, pathToText } from './path.mjs';
import { findImage, imageFile } from './qc.mjs';
import { relPath } from './rel.mjs';

const OPEN = ['open', 'in_progress'];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tìm `term` (nguyên từ) trong các file; trả về [{file, line, text}]. */
function grepFiles(root, files, term, limit = 10) {
  const re = new RegExp(`\\b${escapeRe(term)}\\b`);
  const hits = [];
  for (const f of files) {
    const abs = path.resolve(root, f);
    if (!fs.existsSync(abs)) continue;
    fs.readFileSync(abs, 'utf8').split('\n').forEach((text, i) => {
      if (hits.length < limit && re.test(text)) hits.push({ file: f, line: i + 1, text: text.trim() });
    });
  }
  return hits;
}

/** Không thấy trong files của màn thì tìm cả repo bằng git grep (nếu có git). */
function grepRepo(root, term, limit = 10) {
  try {
    const out = execFileSync('git', ['-C', root, 'grep', '-n', '-w', '-I', '--', term, ':!.mflow'], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').filter(Boolean).slice(0, limit).map((l) => {
      const m = /^(.*?):(\d+):(.*)$/.exec(l);
      return m ? { file: m[1], line: Number(m[2]), text: m[3].trim() } : null;
    }).filter(Boolean);
  } catch {
    return [];
  }
}

function toPixels(region, width, height) {
  const x = Math.round(region.x * width), y = Math.round(region.y * height);
  return { x, y, w: Math.max(1, Math.round(region.w * width)), h: Math.max(1, Math.round(region.h * height)) };
}

/** Vẽ khung đỏ 4px lên ảnh toàn màn, và cắt vùng (thêm lề) ra một ảnh riêng. */
function renderImages(shotFile, region, outBase) {
  const src = PNG.sync.read(fs.readFileSync(shotFile));
  const { width, height } = src;
  const px = toPixels(region, width, height);

  // Ảnh cắt: vùng + lề 25% mỗi phía (tối thiểu 24px) để thấy ngữ cảnh xung quanh.
  const padX = Math.max(24, Math.round(px.w * 0.25)), padY = Math.max(24, Math.round(px.h * 0.25));
  const cx = Math.max(0, px.x - padX), cy = Math.max(0, px.y - padY);
  const cw = Math.min(width, px.x + px.w + padX) - cx, ch = Math.min(height, px.y + px.h + padY) - cy;
  const crop = new PNG({ width: cw, height: ch });
  PNG.bitblt(src, crop, cx, cy, cw, ch, 0, 0);

  const stroke = (img, rx, ry, rw, rh, t = 4) => {
    const put = (x, y) => {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
      const i = (y * img.width + x) * 4;
      img.data[i] = 230; img.data[i + 1] = 40; img.data[i + 2] = 40; img.data[i + 3] = 255;
    };
    for (let k = 0; k < t; k++) {
      for (let x = rx - k; x <= rx + rw + k; x++) { put(x, ry - k); put(x, ry + rh + k); }
      for (let y = ry - k; y <= ry + rh + k; y++) { put(rx - k, y); put(rx + rw + k, y); }
    }
  };
  stroke(src, px.x, px.y, px.w, px.h);
  stroke(crop, px.x - cx, px.y - cy, px.w, px.h, 2);

  fs.mkdirSync(path.dirname(outBase), { recursive: true });
  fs.writeFileSync(`${outBase}.png`, PNG.sync.write(src));
  fs.writeFileSync(`${outBase}.crop.png`, PNG.sync.write(crop));
  return { annotated: `${outBase}.png`, crop: `${outBase}.crop.png`, pixels: px, size: { width, height } };
}

/** Ảnh QC của task: file gốc, và bản có khung đỏ + ảnh cắt nếu là PNG. */
function qcContext(project, note) {
  const e = findImage(project, note.image);
  const file = e && imageFile(project, e);
  if (!file || !fs.existsSync(file)) return { id: note.image, missing: true };
  const out = { id: e.id, file, version: e.version ?? null, note: e.note ?? null, from: e.from ?? null, region: note.region ?? null };
  if (note.region && /\.png$/i.test(file)) {
    try { Object.assign(out, renderImages(file, note.region, path.join(project.generatedDir, 'tasks', note.id))); } catch { /* PNG lạ: agent xem file gốc + vùng theo % */ }
  }
  return out;
}

export function taskContext(project, id) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Không có task ${id}.`);
  const screen = project.screens[note.screen];
  const qc = note.image ? qcContext(project, note) : null;
  if (qc && !screen) return { task: note, screen: null, element: null, code: [], path: null, apis: null, commands: { resolve: `mflow resolve ${note.id} "<đã sửa gì>"` }, images: null, qc };
  if (!screen) throw new Error(`Task ${id} gắn với màn "${note.screen}" không còn trong bản đồ màn hình.`);

  const element = note.element ? screen.actions.find((a) => a.id === note.element) ?? { id: note.element, label: null, to: null } : null;
  const p = findPath(project, screen.id);

  // Vị trí trong code: id phần tử trước, rồi id màn hình.
  const code = [];
  if (element) {
    const hits = grepFiles(project.root, screen.files, element.id);
    code.push(...(hits.length ? hits : grepRepo(project.root, element.id)).map((h) => ({ ...h, match: element.id })));
  }
  // Trạng thái dùng chung view gốc với màn cha; phần tử `ready` của trạng thái chỉ ra đúng chỗ vẽ trạng thái đó.
  const base = screen.parent ?? screen.id;
  if (screen.parent && screen.ready) code.push(...grepFiles(project.root, screen.files, screen.ready).map((h) => ({ ...h, match: screen.ready })));
  const screenHits = grepFiles(project.root, screen.files, screen.tag ?? screenTag(base));
  const markerHits = screenHits.length ? screenHits : grepFiles(project.root, screen.files, base).filter((h) => /mflowScreen/.test(h.text));
  code.push(...markerHits.map((h) => ({ ...h, match: `mflowScreen("${base}")` })));

  // Ảnh.
  const snap = readShots(project)[screen.id];
  const shotFile = snap ? path.join(project.shotsDir, snap.file) : null;
  let images = null;
  if (shotFile && fs.existsSync(shotFile)) {
    images = { screenshot: shotFile, capturedAt: snap.capturedAt, version: snap.v };
    // Ảnh lúc báo task (nếu màn đã được chụp lại sau đó): để so trước/sau.
    const reported = note.shot ? snap.versions.find((x) => x.hash.startsWith(note.shot)) : null;
    if (reported && reported.v !== snap.v && fs.existsSync(versionPath(project, reported))) {
      images.reported = { version: reported.v, file: versionPath(project, reported), compare: `mflow diff ${screen.id} v${reported.v} v${snap.v}` };
    }
    if (note.region && !qc) {
      Object.assign(images, renderImages(shotFile, note.region, path.join(project.generatedDir, 'tasks', note.id)));
      images.regionOnOldShot = Boolean(note.shot && snap.hash && !snap.hash.startsWith(note.shot));
    }
  }

  return {
    task: note,
    screen: {
      id: screen.id, name: screen.name, group: screen.group, files: screen.files, deepLink: screen.deepLink, requires: screen.requires, tag: screen.tag, source: screen.source ?? null,
      ...(screen.parent ? { parent: screen.parent, state: screen.state, stateName: screen.stateName, description: screen.description, ready: screen.ready } : {}),
    },
    element,
    code,
    path: p ? pathToText(project, p) : null,
    apis: snap?.apis ?? null,
    commands: { open: `mflow open ${screen.id}`, capture: `mflow capture ${screen.id}`, resolve: `mflow resolve ${note.id} "<đã sửa gì>"` },
    images,
    ...(qc ? { qc } : {}),
  };
}

/** Task tiếp theo cần làm: đang làm trước, rồi mở; cũ nhất trước. */
export function nextTask(project, { screen, type } = {}) {
  const rank = (s) => (s === 'in_progress' ? 0 : 1);
  return project.notes
    .filter((n) => OPEN.includes(n.status) && (!screen || n.screen === screen) && (!type || n.type === type))
    .sort((a, b) => rank(a.status) - rank(b.status) || String(a.created).localeCompare(String(b.created)))[0] ?? null;
}

export function resolveTask(project, id, resolution, author) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Không có task ${id}.`);
  if (!resolution || !String(resolution).trim()) throw new Error('Cần mô tả đã sửa gì.');
  note.status = 'review';
  note.resolution = String(resolution).trim();
  note.resolvedBy = author || process.env.USER || 'agent';
  note.updated = new Date().toISOString().slice(0, 19) + 'Z';
  saveNotes(project, project.notes);
  return note;
}

const TYPE_VI = { bug: 'Lỗi', design: 'Thiết kế', copy: 'Nội dung chữ', question: 'Câu hỏi' };

/** Bản tóm tắt dạng Markdown cho agent đọc. mcp: ghi tên tool thay cho lệnh CLI. */
export function taskToMarkdown(ctx, root, { mcp = false } = {}) {
  const { task: t, screen: s, element: e, images } = ctx;
  const rel = (f) => relPath(root, f);
  const q = ctx.qc;
  const cmd = !s ? { resolve: mcp ? `resolve_task { id: "${t.id}", resolution: "<đã sửa gì>" }` : ctx.commands.resolve } : mcp ? {
    capture: `capture { screens: ["${s.id}"], build: true }`,
    resolve: `resolve_task { id: "${t.id}", resolution: "<đã sửa gì>" }`,
    validate: `validate { screens: ["${s.id}"], code: true }`,
    compare: images?.reported && `diff_screen { screen: "${s.id}", a: "v${images.reported.version}", b: "v${images.version}" }`,
  } : { ...ctx.commands, validate: 'mflow validate --code', compare: images?.reported?.compare };
  const L = [];
  L.push(`# ${t.id} · ${TYPE_VI[t.type] ?? t.type} · ${t.status}`);
  L.push('', `**Cần sửa:** ${t.text}`, '');
  const pct = (v) => `${Math.round(v * 100)}%`;
  const qcLines = () => {
    if (!q) return [];
    if (q.missing) return ['', '## Ảnh của QC', `- Không thấy ảnh ${q.id} trên máy này.`];
    return ['', '## Ảnh của QC (chỗ lỗi nằm ở đây)',
      ...(q.crop ? [`- Vùng lỗi (ảnh cắt): \`${rel(q.crop)}\``, `- Toàn ảnh có khung đỏ: \`${rel(q.annotated)}\``] : [`- Ảnh gốc: \`${rel(q.file)}\``]),
      ...(q.region && !q.crop ? [`- Vùng lỗi: trái ${pct(q.region.x)}, trên ${pct(q.region.y)}, rộng ${pct(q.region.w)}, cao ${pct(q.region.h)} của ảnh`] : []),
      ...(q.version ? [`- Bản build: ${q.version}`] : []), ...(q.note ? [`- Ghi chú ảnh: ${q.note}`] : []),
      ...(q.from ? [`- Lấy từ giây ${q.from.t} của video ${q.from.image}`] : [])];
  };
  if (!s) {
    L.push(`- Người báo: ${t.author}, lúc ${t.created}`);
    if (t.resolution) L.push(`- Đã sửa trước đó: ${t.resolution}`);
    L.push('- QC chưa gắn màn: nhìn ảnh, tìm màn theo chữ trên ảnh (find_screens hoặc grep code). Không chắc là màn nào thì hỏi lại.');
    L.push(...qcLines(), '', '## Sau khi sửa', `\`${cmd.resolve}\``);
    return L.join('\n');
  }
  L.push(`- Màn hình: ${s.name} (\`${s.id}\`, view gốc \`${s.tag ?? screenTag(s.id)}\`)`);
  if (s.source) L.push(`- Khai báo màn (nút, trạng thái, ready): \`${s.source}\``);
  if (ctx.apis?.length) L.push(`- API của màn (mock): ${ctx.apis.map((a) => `${a.method} ${a.path} → ${a.mock ? `\`${a.mock}\`` : 'chưa có mock'}`).join(', ')}`);
  if (s.parent) {
    L.push(`- Trạng thái: "${s.stateName}" của màn \`${s.parent}\`${s.description ? `: ${s.description}` : ''}. Chỉ sửa phần giao diện của trạng thái này, không làm hỏng trạng thái khác của màn.`);
    if (s.requires?.length) L.push(`- Dữ liệu của trạng thái: ${s.requires.map((r) => `\`${r}\``).join(', ')}`);
    if (s.ready) L.push(`- Phần tử chỉ có ở trạng thái này: \`${s.ready}\``);
  }
  if (e) L.push(`- Phần tử: ${e.label ? `"${e.label}" ` : ''}\`${e.id}\`${e.to ? ` (mở màn \`${e.to}\`)` : ''}`);
  L.push(`- Người báo: ${t.author}, lúc ${t.created}`);
  if (t.resolution) L.push(`- Đã sửa trước đó: ${t.resolution}`);
  L.push(...qcLines());
  L.push('', '## Vị trí trong code');
  if (ctx.code.length) for (const c of ctx.code) L.push(`- \`${c.file}:${c.line}\` ${c.match}: \`${c.text.slice(0, 140)}\``);
  else L.push(`- Không tìm thấy id trong code. Files khai báo của màn: ${s.files.map((f) => `\`${f}\``).join(', ') || '(chưa khai báo)'}`);
  if (images) {
    L.push('', q ? '## Ảnh app tự chụp của màn (để so)' : '## Ảnh');
    if (images.crop) {
      L.push(`- Vùng cần sửa (ảnh cắt): \`${rel(images.crop)}\``);
      L.push(`- Toàn màn có khung đỏ: \`${rel(images.annotated)}\``);
      L.push(`- Vùng: x=${images.pixels.x}, y=${images.pixels.y}, rộng ${images.pixels.w}, cao ${images.pixels.h} px trên ảnh ${images.size.width}×${images.size.height}`);
      if (images.regionOnOldShot) L.push('- Lưu ý: vùng được khoanh trên ảnh cũ; màn đã được chụp lại sau đó, vị trí có thể lệch.');
      if (images.reported) L.push(`- Ảnh lúc báo (v${images.reported.version}): \`${rel(images.reported.file)}\`, so với bản hiện tại: \`${cmd.compare}\``);
    } else {
      L.push(`- Ảnh màn hình: \`${rel(images.screenshot)}\` ${q ? '' : '(task không khoanh vùng)'}`);
    }
  } else {
    L.push('', '## Ảnh', `- Màn chưa có ảnh. Chạy \`${cmd.capture}\` để chụp.`);
  }
  L.push('', '## Cách tới màn hình', ctx.path ?? 'Không có đường vào màn này.');
  L.push('', '## Sau khi sửa');
  L.push(`1. \`${cmd.validate}\``);
  L.push(`2. \`${cmd.capture}\` (cần thiết bị; xóa dữ liệu app)`);
  L.push(`3. \`${cmd.resolve}\``);
  return L.join('\n');
}
