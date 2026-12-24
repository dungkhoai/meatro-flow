// Ảnh/video QC tự thêm (chụp từ bản build đang test). Lỗi khoanh trên ảnh là task bình thường trong notes.yaml
// (có `image: E-1`), nên QC, dev và agent cùng làm trên một bảng Task.
//
//   .mflow/qc/images.yaml          danh sách ảnh: bản build, màn liên quan, ghi chú
//   .mflow/qc/files/E-1-login.png  file gốc
//
// Video: dừng ở chỗ lỗi rồi lấy khung hình; khung hình là một ảnh riêng (có `from`), khoanh như ảnh thường.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import YAML from 'yaml';

const MEDIA = {
  '.png': ['image', 'image/png'], '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'], '.webp': ['image', 'image/webp'], '.gif': ['image', 'image/gif'],
  '.mp4': ['video', 'video/mp4'], '.m4v': ['video', 'video/mp4'], '.mov': ['video', 'video/quicktime'], '.webm': ['video', 'video/webm'],
};
export const QC_TYPES = Object.fromEntries(Object.entries(MEDIA).map(([k, v]) => [k, v[1]]));
const LIMIT = { image: 30 * 1024 * 1024, video: 500 * 1024 * 1024 };

export const qcDir = (project) => path.join(project.mflowDir, 'qc');
const listFile = (project) => path.join(qcDir(project), 'images.yaml');
export const imageFile = (project, e) => path.join(qcDir(project), 'files', path.basename(e.file));
const now = () => new Date().toISOString().slice(0, 19) + 'Z';
const num = (id) => Number(/^E-(\d+)/.exec(id)?.[1] ?? 0);

export function listImages(project) {
  if (!fs.existsSync(listFile(project))) return [];
  return (YAML.parse(fs.readFileSync(listFile(project), 'utf8'))?.images ?? []).filter((e) => e?.id && e.file);
}
export const findImage = (project, id) => listImages(project).find((e) => e.id === id) ?? null;

function save(project, images) {
  const f = listFile(project);
  fs.mkdirSync(path.join(qcDir(project), 'files'), { recursive: true });
  const ignore = path.join(qcDir(project), '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# Video thường nặng nên không commit. Bỏ các dòng này nếu muốn chia sẻ video qua git.\n*.mp4\n*.m4v\n*.mov\n*.webm\n*.part\n');
  fs.writeFileSync(`${f}.tmp`, `# Ảnh QC thêm. Lỗi khoanh trên ảnh nằm ở .mflow/notes.yaml (image: E-…).\n${YAML.stringify({ images }, { lineWidth: 0 })}`);
  fs.renameSync(`${f}.tmp`, f);
}

function clean(project, patch) {
  const out = {};
  if ('screen' in patch) {
    if (patch.screen && !project.screens[patch.screen]) throw new Error(`Không có màn "${patch.screen}".`);
    out.screen = patch.screen || undefined;
  }
  for (const k of ['version', 'note', 'author']) if (k in patch) out[k] = String(patch[k] ?? '').trim().slice(0, 500) || undefined;
  return out;
}

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).toLowerCase();

/** Đầu file có đúng là loại đã khai không (đổi đuôi file không qua được). */
function sniff(head, mime) {
  const a = head.toString('latin1');
  if (mime === 'image/png') return a.startsWith('\x89PNG');
  if (mime === 'image/jpeg') return a.startsWith('\xff\xd8\xff');
  if (mime === 'image/gif') return a.startsWith('GIF8');
  if (mime === 'image/webp') return a.startsWith('RIFF') && a.slice(8, 12) === 'WEBP';
  if (mime === 'video/webm') return a.startsWith('\x1a\x45\xdf\xa3');
  return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(a.slice(4, 8)); // mp4, mov
}

async function saveStream(stream, file, max) {
  let size = 0;
  const part = `${file}.${process.pid}-${Date.now()}.part`;
  const guard = new Transform({
    transform(chunk, _, cb) {
      size += chunk.length;
      cb(size > max ? new Error(`File quá lớn (tối đa ${Math.round(max / 1024 / 1024)} MB).`) : null, chunk);
    },
  });
  try {
    await pipeline(stream, guard, fs.createWriteStream(part));
    if (!size) throw new Error('File rỗng.');
    return { part, size };
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

function headOf(file) {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); return b; } finally { fs.closeSync(fd); }
}

/** Thêm một ảnh/video. from: { image, t } khi ảnh là khung hình lấy từ video (giữ bản build và màn của video). */
export async function addImage(project, stream, { name, version, screen, author, from = null }) {
  const ext = path.extname(String(name ?? '')).toLowerCase();
  const [type, mime] = MEDIA[ext] ?? [];
  if (!type) throw new Error(`Không nhận file ${ext || 'không có đuôi'}. Dùng: ${Object.keys(MEDIA).join(' ')}`);
  const meta = clean(project, { version, screen, author });
  const dir = path.join(qcDir(project), 'files');
  fs.mkdirSync(dir, { recursive: true });
  const { part, size } = await saveStream(stream, path.join(dir, 'upload'), LIMIT[type]);
  try {
    if (!sniff(headOf(part), mime)) throw new Error(`"${name}" không phải file ${ext.slice(1)} hợp lệ.`);
    const images = listImages(project); // đọc sau khi tải xong: danh sách có thể đã đổi
    const src = from && images.find((e) => e.id === from.image && e.type === 'video');
    if (from && !src) throw new Error('Không thấy video của khung hình này.');
    // Số tiếp theo tính cả file còn trên đĩa, để không ghi đè.
    const id = `E-${Math.max(0, ...images.map((e) => num(e.id)), ...fs.readdirSync(dir).map(num)) + 1}`;
    const base = slug(path.basename(String(name), path.extname(String(name))));
    const item = JSON.parse(JSON.stringify({
      id, type, file: `${id}${base ? `-${base}` : ''}${ext}`, name: path.basename(String(name)), size, added: now(),
      ...(src ? { version: src.version, screen: src.screen } : {}), ...meta, author: meta.author ?? process.env.USER ?? 'qc',
      ...(src ? { version: src.version, screen: src.screen, from: { image: src.id, t: Math.round(Number(from.t) * 100) / 100 || 0 } } : {}),
    }));
    fs.renameSync(part, path.join(dir, item.file));
    save(project, [...images, item]);
    return item;
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

/** Sửa bản build, màn, ghi chú của một hoặc nhiều ảnh. */
export function updateImages(project, ids, patch) {
  const c = clean(project, patch);
  const images = listImages(project);
  const miss = ids.filter((id) => !images.some((e) => e.id === id));
  if (!ids.length || miss.length) throw new Error(`Không có ảnh ${miss.join(', ')}.`);
  const next = images.map((e) => (ids.includes(e.id) ? JSON.parse(JSON.stringify({ ...e, ...c })) : e));
  save(project, next);
  return next.filter((e) => ids.includes(e.id));
}

/** Xóa ảnh. Ảnh còn task chưa xong thì giữ, vì dev và agent cần nó để sửa. */
export function deleteImages(project, ids) {
  const busy = project.notes.filter((n) => ids.includes(n.image) && n.status !== 'done');
  if (busy.length) throw new Error(`Còn task chưa xong trên ảnh: ${busy.map((n) => n.id).join(', ')}. Đóng hoặc xóa task trước.`);
  const images = listImages(project);
  save(project, images.filter((e) => !ids.includes(e.id)));
  const gone = images.filter((e) => ids.includes(e.id));
  for (const e of gone) fs.rmSync(imageFile(project, e), { force: true });
  return gone.map((e) => e.id);
}
