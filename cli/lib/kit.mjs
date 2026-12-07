// Vị trí bộ kit (templates/, viewer/, skill, sdk/). Chạy từ repo nguồn hoặc từ plugin Claude Code
// (bản bundle ở dist/), nên tìm ngược lên thư mục có templates/ và viewer/.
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

export const KIT_DIR = findKit();
/** true khi đang chạy từ plugin đã cài (có .claude-plugin/plugin.json). */
export const IS_PLUGIN = fs.existsSync(path.join(KIT_DIR, '.claude-plugin', 'plugin.json'));
export const VIEWER_DIR = path.join(KIT_DIR, 'viewer');
export const TEMPLATES_DIR = path.join(KIT_DIR, 'templates');
export const SKILL_DIR = path.join(KIT_DIR, IS_PLUGIN ? 'skills' : 'skill', 'meatro-flow');
export const SDK_DIR = path.join(KIT_DIR, 'sdk');
