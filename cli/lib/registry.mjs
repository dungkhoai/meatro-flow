// Danh sách project (app) trên máy này, để mở viewer và chọn project.
// Lưu ở ~/.config/meatro-flow/projects.json (hoặc $XDG_CONFIG_HOME, $MFLOW_CONFIG_DIR).
// Chỉ là danh sách đường dẫn: dữ liệu của từng app vẫn nằm trong .mflow/ của app đó.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { findProjectRoot, loadProject } from './project.mjs';

export const configDir = () => process.env.MFLOW_CONFIG_DIR
  || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'meatro-flow');
const file = () => path.join(configDir(), 'projects.json');

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return Array.isArray(data.projects) ? data.projects : [];
  } catch {
    return [];
  }
}

function write(projects) {
  fs.mkdirSync(configDir(), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify({ projects }, null, 2) + '\n');
}

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
const idFor = (root) => `${slug(path.basename(root))}-${crypto.createHash('sha1').update(root).digest('hex').slice(0, 4)}`;

export function listProjects() {
  return read().map((p) => ({ ...p, missing: !fs.existsSync(path.join(p.root, '.mflow', 'screens.yaml')) }));
}

export const getProject = (id) => read().find((p) => p.id === id) ?? null;

/** Thêm (hoặc cập nhật) project chứa thư mục `dir`. Trả về bản ghi project. */
export function addProject(dir) {
  const root = findProjectRoot(path.resolve(dir));
  if (!root) throw new Error(`Không thấy .mflow/screens.yaml trong ${path.resolve(dir)} hay thư mục cha. Chạy "mflow init" ở app đó trước.`);
  const name = (() => { try { return loadProject(root).app.name; } catch { return path.basename(root); } })();
  const list = read();
  const now = new Date().toISOString();
  let p = list.find((x) => x.root === root);
  if (p) Object.assign(p, { name, openedAt: now });
  else list.push(p = { id: idFor(root), name, root, addedAt: now, openedAt: now });
  write(list);
  return p;
}

export function removeProject(idOrDir) {
  const list = read();
  const abs = path.resolve(idOrDir);
  const p = list.find((x) => x.id === idOrDir || x.root === abs);
  if (!p) throw new Error(`Không có project ${idOrDir} trong danh sách.`);
  write(list.filter((x) => x !== p));
  return p;
}
