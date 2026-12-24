// Gom những gì app desktop cần vào app/kit/ (không commit): CLI đã bundle, viewer, SDK, mẫu, hướng dẫn cho agent.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, bundleCli } from './bundle.mjs';

const OUT = path.join(ROOT, 'app', 'kit');
if (!fs.existsSync(path.join(ROOT, 'viewer', 'index.html'))) throw new Error('Chưa build viewer: npm run build:viewer');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
fs.rmSync(OUT, { recursive: true, force: true });
await bundleCli(path.join(OUT, 'dist', 'mflow.mjs'));
for (const d of ['viewer', 'templates', 'sdk', 'skill', 'plugin-src']) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version, type: 'module' }, null, 2) + '\n');

// App dùng chung số phiên bản với CLI.
const appPkg = path.join(ROOT, 'app', 'package.json');
const cur = fs.readFileSync(appPkg, 'utf8');
const next = cur.replace(/"version": "[^"]+"/, `"version": "${pkg.version}"`);
if (next !== cur) fs.writeFileSync(appPkg, next);
console.log(`✓ app/kit (v${pkg.version})`);
