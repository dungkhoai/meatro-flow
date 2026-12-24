// Kiểm tra screens.yaml (và tùy chọn: đối chiếu với source code).
import fs from 'node:fs';
import path from 'node:path';
import { ID_RE, NOTE_STATUSES, NOTE_TYPES, parseRegion, screenTag } from './project.mjs';
import { findPath } from './path.mjs';
import { loadSet, setDir } from './mock.mjs';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function validate(project, { code = false } = {}) {
  const issues = [];
  const err = (message, screen = null) => issues.push({ level: 'error', screen, message });
  const warn = (message, screen = null) => issues.push({ level: 'warn', screen, message });
  const { app, screens, subflows } = project;
  for (const i of project.loadIssues ?? []) err(i.message, i.screen);

  if (app.platform === 'web') {
    if (!app.url) err('App web cần app.url (trang mở đầu tiên).');
    else { try { new URL(app.url); } catch { err(`app.url "${app.url}" không phải URL đầy đủ (vd http://localhost:5173).`); } }
  }
  else if (!app.id) err('Thiếu app.id (applicationId của Android hoặc bundle id của iOS).');
  if (!['android', 'ios', 'web'].includes(app.platform)) err(`app.platform phải là android, ios hoặc web, đang là "${app.platform}".`);
  if (!app.root) err('Thiếu app.root (màn hình hiện ra đầu tiên sau khi mở app).');
  else if (!screens[app.root]) err(`app.root = "${app.root}" không có trong screens.`);

  for (const [name, sf] of Object.entries(subflows)) {
    if (sf.file && !fs.existsSync(path.resolve(project.mflowDir, sf.file))) err(`subflows.${name}: không thấy file ${sf.file}.`);
    if (!sf.file && !sf.seed && !sf.shell && !sf.mock) err(`subflows.${name} cần file (flow Maestro), seed (app tự nạp qua SDK), mock (bộ mock API) hoặc shell (lệnh chạy một lần).`);
    if (sf.mock) {
      if (!app.mock) err(`subflows.${name}: mock cần bật app.mock trong screens.yaml.`);
      else if (!fs.existsSync(setDir(project, sf.mock))) warn(`subflows.${name}: chưa có bộ mock .mflow/mocks/${sf.mock}/ (viết file JSON theo code gọi API, hoặc mflow mock record ${sf.mock}).`);
    }
    if (sf.keep && (sf.seed || sf.shell)) warn(`subflows.${name}: keep chỉ có tác dụng với subflow chạy bằng file.`);
    if (sf.seed && sf.shell) warn(`subflows.${name}: có cả seed và shell, chỉ dùng shell.`);
  }

  if (app.mock) {
    const dir = path.join(project.mflowDir, 'mocks');
    for (const set of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []) {
      try {
        for (const fx of loadSet(project, set)) {
          if (!fx.path.startsWith('/')) err(`${fx.file}: path phải bắt đầu bằng / (đường dẫn API, không gồm host).`);
          if (fx.status !== undefined && !Number.isInteger(fx.status)) err(`${fx.file}: status phải là số.`);
        }
        const bad = fs.readdirSync(setDir(project, set)).filter((f) => f.endsWith('.json')).filter((f) => {
          try { return !JSON.parse(fs.readFileSync(path.join(setDir(project, set), f), 'utf8')).path; } catch { return false; }
        });
        for (const f of bad) err(`.mflow/mocks/${set}/${f}: thiếu path.`);
      } catch (e) { err(e.message); }
    }
    if (!fs.existsSync(setDir(project, app.mock.base))) warn(`Chưa có bộ mock nền .mflow/mocks/${app.mock.base}/: lúc chụp API nào cũng báo thiếu mock.`);
  }

  for (const s of Object.values(screens)) {
    if (s.parent) {
      if (!ID_RE.test(s.state)) err(`Tên trạng thái "${s.state}" phải là snake_case chữ thường.`, s.id);
      const sibling = s.from && screens[`${s.parent}@${s.from}`];
      if (s.from && !sibling) err(`Trạng thái from: "${s.from}" không có trong states của màn ${s.parent}.`, s.id);
      if (!s.requires.length && !s.steps.length && !s.from) {
        warn('Trạng thái giống hệt màn mặc định: thêm requires (dữ liệu khác, vd. seed giỏ trống) hoặc steps (thao tác trên màn, vd. mở bộ lọc).', s.id);
      }
      if (!Array.isArray(s.steps)) err('steps của trạng thái phải là danh sách lệnh Maestro.', s.id);
    } else if (!ID_RE.test(s.id)) err(`Id màn hình "${s.id}" phải là snake_case chữ thường.`, s.id);
    for (const r of s.requires) if (!subflows[r]) err(`requires "${r}" chưa khai báo trong subflows.`, s.id);
    const relWeb = app.platform === 'web' && /^\//.test(s.deepLink ?? '');
    if (s.deepLink && !relWeb && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s.deepLink)) warn(`deepLink "${s.deepLink}" không giống một URL${app.platform === 'web' ? ' hay đường dẫn /...' : ''}.`, s.id);

    const seen = new Set();
    for (const a of s.actions) {
      if (!a.id) { err('Có action thiếu id.', s.id); continue; }
      if (!ID_RE.test(a.id)) err(`Id nút "${a.id}" phải là snake_case chữ thường.`, s.id);
      if (seen.has(a.id) && !a.steps) err(`Nút "${a.id}" khai báo hai lần mà không có steps riêng.`, s.id);
      seen.add(a.id);
      if (a.to && !screens[a.to]) err(`Nút "${a.id}" trỏ tới màn "${a.to}" không tồn tại.`, s.id);
      if (a.steps && !Array.isArray(a.steps)) err(`Nút "${a.id}": steps phải là danh sách lệnh Maestro.`, s.id);
    }
    if (s.id !== app.root && screens[app.root] && !(s.parent && screens[s.parent] && !findPath(project, s.parent)) && !findPath(project, s.id)) {
      warn('Không có đường vào: không màn nào trỏ tới và không có deepLink.', s.id);
    }
    if (!s.files.length && !s.parent) warn('Chưa khai báo files (file code của màn hình).', s.id);
  }

  for (const n of project.notes) {
    if (!screens[n.screen] && !(n.image && !n.screen)) err(`Ghi chú ${n.id} gắn với màn "${n.screen}" không tồn tại.`);
    if (n.status && !NOTE_STATUSES.includes(n.status)) err(`Ghi chú ${n.id}: status "${n.status}" không hợp lệ.`, n.screen);
    if (n.type && !NOTE_TYPES.includes(n.type)) err(`Ghi chú ${n.id}: type "${n.type}" không hợp lệ.`, n.screen);
    if (n.region) { try { parseRegion(n.region); } catch (e) { err(`Ghi chú ${n.id}: ${e.message}`, n.screen); } }
  }

  if (code) checkCode(project, err, warn);
  // Màn khai báo ở file riêng: kèm tên file để sửa đúng chỗ, không phải đọc cả bản đồ.
  for (const i of issues) if (i.screen && screens[i.screen]?.source) i.file = screens[i.screen].source;
  return issues;
}

/** Đối chiếu id trong screens.yaml với code: màn hình có gắn screen_<id>, nút có gắn id. */
function checkCode(project, err, warn) {
  for (const s of Object.values(project.screens)) {
    if (!s.files.length) continue;
    let source = '';
    for (const f of s.files) {
      const abs = path.resolve(project.root, f);
      if (!fs.existsSync(abs)) { err(`File ${f} không tồn tại.`, s.id); continue; }
      source += fs.readFileSync(abs, 'utf8') + '\n';
    }
    if (!source) continue;
    const screenRe = new RegExp(`mflowScreen\\(\\s*["'\`]${escapeRe(s.id)}["'\`]\\s*[,)]|\\b${escapeRe(screenTag(s.id))}\\b`);
    if (!s.parent && !screenRe.test(source)) err(`Code chưa gắn id màn hình: thêm mflowScreen("${s.id}") hoặc id ${screenTag(s.id)} vào view gốc.`, s.id);
    if (s.ready && !new RegExp(`\\b${escapeRe(s.ready)}\\b`).test(source)) {
      warn(s.parent
        ? `Không thấy id ready "${s.ready}" trong files của màn. Gắn id đó vào phần tử chỉ có ở trạng thái này (vd. ô "Giỏ hàng trống").`
        : `Không thấy id ready "${s.ready}" trong files của màn. Gắn id đó vào phần tử chỉ hiện khi dữ liệu đã tải.`, s.id);
    }
    for (const a of s.actions) {
      if (!a.id || a.steps) continue;
      if (!new RegExp(`\\b${escapeRe(a.id)}\\b`).test(source)) {
        warn(`Không thấy id nút "${a.id}" trong files của màn. Gắn mflowAction("${a.id}") hoặc thêm file chứa nút vào files.`, s.id);
      }
    }
  }
}

/**
 * Kiểm tra gọn cho app lớn: có `ids` thì vẫn báo mọi LỖI (xóa/đổi tên màn làm hỏng màn khác), còn cảnh báo chỉ của
 * các màn này và trạng thái của chúng. Trả về { issues, hidden: số cảnh báo không in }.
 */
export function validateScreens(project, ids = [], { code = false } = {}) {
  const all = validate(project, { code });
  if (!ids.length) return { issues: all, hidden: 0 };
  for (const id of ids) if (!project.screens[id]) throw new Error(`Không có màn "${id}".`);
  const base = (id) => project.screens[id]?.parent ?? id;
  const want = new Set(ids.map(base));
  const issues = all.filter((i) => i.level === 'error' || (i.screen && want.has(base(i.screen))));
  return { issues, hidden: all.length - issues.length };
}
