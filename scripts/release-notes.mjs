// In ghi chú phát hành của phiên bản trong package.json, lấy từ CHANGELOG.md.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './bundle.mjs';

const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const section = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').split(/^## /m).find((s) => s.startsWith(`${version}\n`) || s.startsWith(`${version} `));
if (!section) throw new Error(`CHANGELOG.md chưa có mục ${version}.`);
console.log(`| Máy | File |
|---|---|
| Mac chip M (Apple Silicon) | \`Meatro-Flow-${version}-mac-arm64.dmg\` |
| Mac chip Intel | \`Meatro-Flow-${version}-mac-x64.dmg\` |
| Windows 10/11 | \`Meatro-Flow-${version}-win-x64.exe\` |
| Linux | \`Meatro-Flow-${version}-linux-x86_64.AppImage\` hoặc \`Meatro-Flow-${version}-linux-amd64.deb\` |

App chưa ký bằng chứng chỉ trả phí nên hệ điều hành cảnh báo ở lần mở đầu:
- **macOS**: kéo app vào Applications, mở app, rồi vào System Settings → Privacy & Security → **Open Anyway**.
- **Windows**: SmartScreen hiện ra thì bấm **More info → Run anyway**.

## Thay đổi
${section.slice(section.indexOf('\n')).trimEnd()}`);
