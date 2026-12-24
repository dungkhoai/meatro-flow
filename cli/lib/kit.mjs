// Vị trí bộ kit (templates/, viewer/, skill, sdk/). Chạy từ repo nguồn, từ plugin Claude Code hoặc từ app
// đã đóng gói (bản bundle ở dist/), nên tìm ngược lên thư mục có templates/ và viewer/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function findKit() {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (fs.existsSync(path.join(dir, 'templates')) && fs.existsSync(path.join(dir, 'viewer'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error('Không tìm thấy thư mục kit (templates/ và viewer/).');
    dir = up;
  }
}

const firstExisting = (...files) => files.find((f) => fs.existsSync(f)) ?? files[0];
const readVersion = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).version ?? null; } catch { return null; } };

export const KIT_DIR = findKit();
/** true khi đang chạy từ plugin đã cài (có .claude-plugin/plugin.json). */
export const IS_PLUGIN = fs.existsSync(path.join(KIT_DIR, '.claude-plugin', 'plugin.json'));
export const VIEWER_DIR = path.join(KIT_DIR, 'viewer');
export const TEMPLATES_DIR = path.join(KIT_DIR, 'templates');
export const SKILL_DIR = path.join(KIT_DIR, IS_PLUGIN ? 'skills' : 'skill', 'meatro-flow');
/** Hướng dẫn từng việc (setup, ...): plugin để chung trong skills/. */
export const COMMANDS_DIR = IS_PLUGIN ? path.join(KIT_DIR, 'skills') : path.join(KIT_DIR, 'plugin-src', 'skills');
export const SDK_DIR = path.join(KIT_DIR, 'sdk');
export const CLI_FILE = firstExisting(path.join(KIT_DIR, 'cli', 'mflow.mjs'), path.join(KIT_DIR, 'dist', 'mflow.mjs'));
export const VERSION = readVersion(path.join(KIT_DIR, 'package.json')) ?? readVersion(path.join(KIT_DIR, '.claude-plugin', 'plugin.json')) ?? '0.0.0';
