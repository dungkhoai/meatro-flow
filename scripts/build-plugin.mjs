// Đóng gói plugin Claude Code vào plugins/meatro-flow/ (thư mục này được commit để cài qua marketplace).
//
//   plugins/meatro-flow/
//     .claude-plugin/plugin.json
//     bin/mflow              lệnh mflow (script shell), Claude Code đưa vào PATH khi plugin bật
//     dist/mflow.mjs         CLI đã bundle (gồm yaml, pngjs), không cần npm install
//     skills/                skill chính + lệnh /meatro-flow:setup|capture|fix|viewer|status
//     viewer/ templates/ sdk/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'plugins', 'meatro-flow');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const cp = (src, dst) => fs.cpSync(path.join(ROOT, src), path.join(OUT, dst), { recursive: true });

if (!fs.existsSync(path.join(ROOT, 'viewer', 'index.html'))) throw new Error('Chưa build viewer: npm run build:viewer');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1. CLI bundle một file. pngjs là CommonJS nên cần require thật trong bản ESM.
await build({
  entryPoints: [path.join(ROOT, 'cli', 'mflow.mjs')],
  outfile: path.join(OUT, 'dist', 'mflow.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  banner: { js: "import { createRequire as __mflowRequire } from 'node:module'; const require = __mflowRequire(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});

// 2. bin/mflow: script shell gọi node với bản bundle (.mjs luôn là ESM, không phụ thuộc package.json xung quanh).
fs.mkdirSync(path.join(OUT, 'bin'));
fs.writeFileSync(path.join(OUT, 'bin', 'mflow'), `#!/bin/sh
# Lệnh mflow của plugin meatro-flow (Claude Code đưa thư mục bin/ vào PATH).
exec node "$(dirname "$0")/../dist/mflow.mjs" "$@"
`, { mode: 0o755 });

// 3. Tài nguyên.
cp('viewer', 'viewer');
cp('templates', 'templates');
cp('sdk', 'sdk');
cp('skill/meatro-flow', 'skills/meatro-flow');
cp('plugin-src/skills', 'skills');
for (const f of ['README.md', 'CONVENTIONS.md']) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
// Ảnh trong README nằm ở docs/ của repo, không chép vào plugin: trỏ thẳng lên GitHub.
const readme = path.join(OUT, 'README.md');
fs.writeFileSync(readme, fs.readFileSync(readme, 'utf8').replaceAll('docs/images/', 'https://github.com/dungkhoai/meatro-flow/raw/main/docs/images/'));

// Skill chính: trong plugin thì `mflow` đã có trên PATH.
const skillFile = path.join(OUT, 'skills', 'meatro-flow', 'SKILL.md');
const skill = fs.readFileSync(skillFile, 'utf8').replace(/<!-- mflow-cli -->[\s\S]*?<!-- \/mflow-cli -->/,
  'Lệnh `mflow` có sẵn khi plugin meatro-flow đang bật. Không thấy trên PATH thì chạy\n' +
  '`node "${CLAUDE_PLUGIN_ROOT}/dist/mflow.mjs" …` (cùng tham số).');
fs.writeFileSync(skillFile, skill);

// 4. Manifest.
fs.mkdirSync(path.join(OUT, '.claude-plugin'));
fs.writeFileSync(path.join(OUT, '.claude-plugin', 'plugin.json'), JSON.stringify({
  name: 'meatro-flow',
  version: pkg.version,
  description: 'Bản đồ màn hình cho app native Android/iOS (và web) dùng Maestro: đường đi tới từng màn, chụp lại đúng màn, phiên bản ảnh, task theo màn hình cho dev và QC.',
  author: { name: 'meatro-flow' },
  homepage: 'https://github.com/dungkhoai/meatro-flow',
  repository: 'https://github.com/dungkhoai/meatro-flow',
  license: pkg.license,
  keywords: ['maestro', 'android', 'ios', 'screens', 'qa', 'screenshot'],
}, null, 2) + '\n');

console.log(`✓ plugins/meatro-flow (v${pkg.version})`);
