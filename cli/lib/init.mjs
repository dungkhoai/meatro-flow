// Tạo .mflow/ trong thư mục app. Dùng chung cho `mflow init` và tool MCP init_project.
import fs from 'node:fs';
import path from 'node:path';
import { SDK_DIR, TEMPLATES_DIR } from './kit.mjs';
import { addProject } from './registry.mjs';
import { relPath } from './rel.mjs';

export function initProject(root, { platform = 'android', appId = 'com.example.app', url = null, name = null } = {}) {
  if (!['android', 'ios', 'web'].includes(platform)) throw new Error('platform phải là android, ios hoặc web.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`Không có thư mục ${root}.`);
  const web = platform === 'web';
  if (web && !url) throw new Error('App web cần url (trang mở đầu tiên, vd http://localhost:5173).');
  const mflowDir = path.join(root, '.mflow');
  // Web: flow Maestro dùng `url:` thay cho `appId:`.
  const fill = (s) => (web
    ? s.replace(/^( *)id: __APP_ID__.*$/m, `$1url: ${url}   # trang mở đầu tiên (dev server hoặc staging)\n$1# screenSize: 1280x800   # cỡ trình duyệt khi chụp (mặc định 1024x768)`)
      .replace(/^appId: __APP_ID__$/m, `url: ${url}`)
    : s)
    .replaceAll('__APP_ID__', appId).replaceAll('__PLATFORM__', platform).replaceAll('__APP_NAME__', name ?? path.basename(root));

  const files = [];
  for (const [src, dst] of [
    ['screens.yaml', 'screens.yaml'],
    ['screens/home.yaml', 'screens/home.yaml'],
    ['notes.yaml', 'notes.yaml'],
    ['subflows/login.yaml', 'subflows/login.yaml'],
    ['gitignore', '.gitignore'],
  ]) {
    const target = path.join(mflowDir, dst);
    const created = !fs.existsSync(target);
    if (created) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, fill(fs.readFileSync(path.join(TEMPLATES_DIR, src), 'utf8')));
    }
    files.push({ path: relPath(root, target), created });
  }
  let project = null;
  try { project = addProject(root); } catch { /* không ghi được cấu hình thì thôi */ }
  return {
    root, project, files,
    next: [
      `Thêm SDK: ${{
        android: `copy ${path.join(SDK_DIR, 'android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt')} vào app`,
        ios: `thêm Swift package ${path.join(SDK_DIR, 'ios')}`,
        web: `copy ${path.join(SDK_DIR, 'web/meatroflow.js')} (và meatroflow.d.ts nếu dùng TypeScript) vào src/`,
      }[platform]}.`,
      'Gắn mflowScreen("home") vào màn gốc, khai báo mỗi màn một file .mflow/screens/<id>.yaml.',
      'mflow validate --code, rồi mflow capture home.',
      'Agent: nối vào app Meatro Flow qua MCP (xem trang đầu của app), hoặc dùng CLI: mflow guide.',
    ],
  };
}
