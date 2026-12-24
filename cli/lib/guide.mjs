// Hướng dẫn cho agent qua MCP (tool `guide`). Nội dung lấy thẳng từ skill/ để chỉ có một bản gốc;
// tài liệu viết theo lệnh CLI `mflow …`, nên mỗi mục có bảng đổi sang tool ở đầu mục chính.
import fs from 'node:fs';
import path from 'node:path';
import { CLI_FILE, COMMANDS_DIR, SDK_DIR, SKILL_DIR } from './kit.mjs';

const ref = (name) => () => path.join(SKILL_DIR, 'references', `${name}.md`);
export const GUIDE_TOPICS = {
  overview: { file: () => path.join(SKILL_DIR, 'SKILL.md'), about: 'quy tắc chính khi thêm/sửa màn, nút, trạng thái, mock; đọc trước tiên' },
  setup: { file: () => path.join(COMMANDS_DIR, 'setup', 'SKILL.md'), about: 'tích hợp vào app chưa có .mflow/' },
  'screens-yaml': { file: ref('screens-yaml'), about: 'cú pháp đầy đủ của bản đồ màn hình' },
  mocks: { file: ref('mocks'), about: 'viết mock API' },
  android: { file: ref('android'), about: 'mẫu code Android' },
  ios: { file: ref('ios'), about: 'mẫu code iOS' },
  web: { file: ref('web'), about: 'mẫu code web' },
  capture: { file: ref('capture'), about: 'chụp ảnh, đọc lỗi, chập chờn' },
  tasks: { file: ref('tasks'), about: 'sửa task được giao' },
};

const TABLE = `> Bạn đang dùng Meatro Flow qua MCP. Tài liệu viết theo lệnh \`mflow\`; dùng tool tương ứng:
>
> | Trong tài liệu | Tool |
> |---|---|
> | \`mflow init\` | \`init_project\` |
> | \`mflow show X\`, \`mflow path X\` | \`show_screen\` (thêm \`image: true\` để xem ảnh) |
> | \`grep\`/\`ls\` trong \`.mflow/screens\` | \`find_screens\` |
> | \`mflow validate [màn] --code\` | \`validate\` |
> | \`mflow capture …\` (\`--stale\`, \`--all\`, \`--build\`, \`--dry-run\`) | \`capture\`, rồi \`wait\` |
> | \`mflow runs R-…\`, \`mflow diff X\` | \`get_run\`, \`diff_screen\` |
> | \`mflow note\`, \`mflow notes\`, \`mflow task\`, \`mflow next\`, \`mflow resolve\` | \`create_task\`, \`list_tasks\`, \`get_task\`, \`resolve_task\` |
> | \`mflow status\` | \`project_status\` |
> | "hỏi người dùng" | \`ask_user\` (hiện trên app), hoặc hỏi trong khung chat nếu người dùng đang ở đó |
>
> Xin phép chụp: app tự hỏi người dùng khi bạn gọi \`capture\`, không cần hỏi thêm.
> Lệnh chưa có tool (\`split\`, \`open\`, \`mock record\`): chạy \`node "${CLI_FILE}" <lệnh> --dir <thư mục app>\`.
> SDK để chép vào app: \`${SDK_DIR}\`.

`;

export function readGuide(topic = 'overview', { cli = false } = {}) {
  const t = GUIDE_TOPICS[topic];
  if (!t) throw new Error(`Không có mục "${topic}". Có: ${Object.keys(GUIDE_TOPICS).join(', ')}.`);
  const text = fs.readFileSync(t.file(), 'utf8')
    .replace(/^---\n[\s\S]*?\n---\n+/, '')
    .replace(/<!-- mflow-cli -->[\s\S]*?<!-- \/mflow-cli -->\n*/, '')
    .replace(/^Lệnh `mflow` có sẵn khi plugin[\s\S]*?\(cùng tham số\)\.\n*/m, '') // đoạn thay thế trong bản plugin
    .replace(/^Tham số người dùng đưa: `\$ARGUMENTS`.*\n+/m, '')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}/skills/meatro-flow/SKILL.md', 'guide("overview")')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}/skills/meatro-flow/', '')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}/sdk', SDK_DIR)
    .replace(/`(?:references\/)?(screens-yaml|mocks|android|ios|web|capture|tasks)\.md`/g, '`guide("$1")`')
    .replace(/references\/(screens-yaml|mocks|android|ios|web|capture|tasks)\.md/g, 'guide("$1")')
    .replace(/`\/meatro-flow:capture`/g, 'tool `capture`')
    .replace(/`\/meatro-flow:viewer`/g, 'app Meatro Flow');
  if (cli) return text.replace(/guide\("([\w-]+)"\)/g, 'mflow guide $1').replace(/tool `capture`/g, '`mflow capture`');
  return topic === 'overview' || topic === 'setup' ? TABLE + text : text;
}
