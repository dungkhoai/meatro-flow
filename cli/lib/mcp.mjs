// Cổng MCP của app (Streamable HTTP ở /mcp): agent xem bản đồ màn, lấy task, xin chụp, hỏi người dùng.
//
// Không giữ phiên: mỗi request tạo một Server riêng, nên tắt/mở lại app thì agent dùng tiếp được, không phải nối lại.
// Mọi tool nhận `project` (thư mục app agent đang làm, hoặc id) vì một app quản lý nhiều project.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { NOTE_STATUSES, NOTE_TYPES, addNote, findProjectRoot, loadProject, setNoteStatus } from './project.mjs';
import { addProject, getProject, listProjects } from './registry.mjs';
import { describeScreen, projectStatus, runToText, screenToText, statusToText } from './screens.mjs';
import { QC_TYPES } from './qc.mjs';
import { diffVersions, findVersion, listRuns, readRun, readShots, versionPath } from './versions.mjs';
import { nextTask, resolveTask, taskContext, taskToMarkdown } from './task.mjs';
import { validateScreens } from './validate.mjs';
import { staleScreens } from './graph.mjs';
import { findPath, planFlows } from './path.mjs';
import { detectDevices } from './maestro.mjs';
import { initProject } from './init.mjs';
import { GUIDE_TOPICS, readGuide } from './guide.mjs';
import { VERSION } from './kit.mjs';

const WAIT_DEFAULT = 50; // nhiều client cắt request ở 60 giây
const WAIT_MAX = 600;

// Client có thể cắt bớt phần này (Claude Code giữ khoảng 2 KB), nên chỉ ghi điều cần để bắt đầu đúng.
const INSTRUCTIONS = `Meatro Flow: app trên máy người dùng, quản lý bản đồ màn hình (.mflow/) của các app Android/iOS/web, chụp màn bằng Maestro, và là nơi người dùng giao việc cho bạn.

Dùng khi repo có thư mục .mflow/ và bạn: tạo/sửa/đổi tên/xóa màn hình, route, dialog, bottom sheet; thêm hoặc đổi nút gây chuyển màn; đổi điều hướng, deep link, điều kiện vào màn; đổi API của màn; được giao sửa task (N-1); cần ảnh màn hình hoặc hỏi "màn X vào từ đâu".

- Luôn truyền \`project\` = đường dẫn tuyệt đối thư mục app bạn đang làm.
- Lần đầu trong phiên có sửa màn hình: gọi \`guide\` (topic overview) rồi làm theo. App chưa có .mflow/ và người dùng muốn tích hợp: \`guide\` topic setup.
- Code và bản đồ phải đổi trong cùng một thay đổi; bạn sửa file .mflow/ trực tiếp, rồi \`validate\`.
- Không đọc cả .mflow/screens hay .mflow/mocks: dùng \`find_screens\`, \`show_screen\`.
- \`capture\` xóa dữ liệu app trên thiết bị; app tự xin phép người dùng. Kết quả lấy bằng \`wait\`.
- Người dùng bảo "nhận việc từ app" / "chờ việc": gọi \`wait_for_user\`, làm xong thì \`notify_user\` hoặc \`resolve_task\`, rồi gọi lại \`wait_for_user\`. Hết giờ mà chưa có việc thì gọi lại.
- Hỏi người dùng khi họ đang ở app: \`ask_user\`.
- Sửa xong task thì \`resolve_task\` (sang chờ kiểm tra); không tự coi là xong.`;

const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const project = S('Đường dẫn tuyệt đối thư mục app đang làm (hoặc id project trong app)');
const seconds = { type: 'number', description: `Chờ tối đa bao nhiêu giây (mặc định ${WAIT_DEFAULT}, tối đa ${WAIT_MAX}). Hết giờ thì gọi lại.` };
const list = (description) => ({ type: 'array', items: { type: 'string' }, description });
const RO = { readOnlyHint: true };

/** Thu nhỏ PNG (lấy trung bình ô) để ảnh gửi cho agent không quá nặng. */
function pngForAgent(file, max = 1200) {
  const src = PNG.sync.read(fs.readFileSync(file));
  const k = Math.max(src.width, src.height) / max;
  if (k <= 1) return fs.readFileSync(file).toString('base64');
  const out = new PNG({ width: Math.round(src.width / k), height: Math.round(src.height / k) });
  for (let y = 0; y < out.height; y++) {
    const y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.min(src.height, Math.floor((y + 1) * k)));
    for (let x = 0; x < out.width; x++) {
      const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.min(src.width, Math.floor((x + 1) * k)));
      const sum = [0, 0, 0, 0];
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let c = 0; c < 4; c++) sum[c] += src.data[(j * src.width + i) * 4 + c];
      const n = (y1 - y0) * (x1 - x0);
      for (let c = 0; c < 4; c++) out.data[(y * out.width + x) * 4 + c] = Math.round(sum[c] / n);
    }
  }
  return PNG.sync.write(out).toString('base64');
}
const image = (file) => ({ type: 'image', data: pngForAgent(file), mimeType: 'image/png' });
const text = (t) => ({ type: 'text', text: t });

/** Tìm project theo id hoặc đường dẫn. Đường dẫn chưa có trong danh sách của app thì tự thêm vào. */
export function resolveProject(ref) {
  const all = listProjects().filter((p) => !p.missing);
  if (!ref) {
    if (all.length === 1) return all[0];
    throw new Error(`Cần \`project\` (đường dẫn thư mục app).${all.length ? ` Đang có: ${all.map((p) => p.root).join(', ')}` : ''}`);
  }
  const byId = getProject(ref);
  if (byId) return byId;
  if (!path.isAbsolute(ref)) throw new Error(`Không có project "${ref}". Truyền đường dẫn tuyệt đối tới thư mục app, hoặc id từ list_projects.`);
  const root = findProjectRoot(ref);
  if (root) return all.find((p) => p.root === root) ?? addProject(root);
  // Agent mở ở gốc monorepo, .mflow/ nằm trong thư mục con đã có trong danh sách.
  const inside = all.filter((p) => p.root.startsWith(path.resolve(ref) + path.sep));
  if (inside.length === 1) return inside[0];
  if (inside.length) throw new Error(`Trong ${ref} có nhiều project, chọn một: ${inside.map((p) => p.root).join(', ')}`);
  throw new Error(`${ref} chưa có .mflow/. Người dùng muốn tích hợp Meatro Flow thì đọc guide topic "setup" rồi gọi init_project.`);
}

/**
 * ctx: { hub, queueFor(entry) → hàng đợi job hoặc null, requestCapture(entry, params, agent) }
 * Mỗi tool: { description, input, annotations?, run(args, { entry, load, agent, signal }) } trả về chuỗi hoặc mảng content.
 * global: tool không gắn với một project.
 */
function createTools({ hub, queueFor, requestCapture }) {
  const ms = (s) => Math.min(WAIT_MAX, Math.max(0, Number(s ?? WAIT_DEFAULT))) * 1000;

  function runWithImages(p, runId) {
    const r = readRun(p, runId);
    const failed = r.results.filter((x) => x.status === 'failed');
    const c = r.counts ?? {};
    const lines = [runToText(r), '', `${c.total - c.failed}/${c.total} màn chụp được · ${c.changed} đổi · ${c.new} mới · ${c.same} giữ nguyên · ${c.failed} lỗi.`];
    const misses = failed.flatMap((x) => x.mockMisses ?? []);
    if (misses.length) lines.push(`API thiếu mock: ${[...new Set(misses.map((m) => `${m.method} ${m.path}`))].join(', ')} (guide "mocks").`);
    if (failed.length) lines.push(`Xem ảnh lúc dừng: get_run { run: "${r.id}", screen: "${failed[0].screen}" }. Cách đọc lỗi: guide "capture".`);
    if (c.changed) lines.push('Xem phần đổi: diff_screen.');
    return lines.join('\n');
  }

  async function waitJob(entry, load, jobId, until, signal) {
    const queue = queueFor(entry);
    for (;;) {
      const j = queue?.get(jobId);
      if (!j) throw new Error(`Không có job ${jobId} (app có thể đã khởi động lại). Gọi capture lại, hoặc xem project_status.`);
      if (['done', 'failed', 'cancelled'].includes(j.status)) {
        if (j.status === 'failed') return `${jobId} lỗi: ${j.error}\n${j.log.slice(-15).join('\n')}`;
        if (!j.runId) return `${jobId}: ${j.status === 'cancelled' ? 'người dùng đã hủy.' : j.log.at(-1) ?? 'xong, không có màn nào cần chụp.'}`;
        return `${jobId}: ${j.status === 'cancelled' ? 'người dùng đã hủy giữa chừng' : 'xong'}.\n${runWithImages(load(), j.runId)}`;
      }
      if (Date.now() >= until || signal.aborted) {
        const g = j.progress;
        return `${jobId}: ${j.status === 'queued' ? `đang chờ tới lượt${j.waitingFor ? ` (${j.waitingFor} đang chụp)` : ''}` : `đang chạy${g ? `, ${g.done + g.failed}/${g.total} màn` : ''}`}. Gọi wait { id: "${jobId}" } để chờ tiếp.`;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  async function waitMessage(entry, load, id, limit, signal) {
    const until = Date.now() + limit;
    const m = await hub.waitAnswer(entry.id, id, limit, signal);
    if (!m) return `${id}: người dùng chưa trả lời. Gọi wait { id: "${id}" } để chờ tiếp, hoặc làm việc khác trước.`;
    if (m.kind === 'approval') {
      if (m.status === 'declined') return `${id}: người dùng KHÔNG cho chụp${m.answer ? `: ${m.answer}` : ''}. Không chụp bằng cách khác.`;
      if (!m.job) return `${id}: đã được duyệt nhưng app đã khởi động lại. Gọi capture lại.`;
      return waitJob(entry, load, m.job, until, signal);
    }
    return m.status === 'declined' ? `${id}: người dùng bỏ qua câu hỏi này. Tự chọn cách hợp lý hoặc dừng lại, nói rõ bạn đã chọn gì.` : `${id}: người dùng trả lời: ${m.answer}`;
  }

  return {
    list_projects: {
      global: true, annotations: RO,
      description: 'Các project app đang quản lý: id, thư mục, số màn, task.',
      input: {},
      run: () => {
        const all = listProjects();
        if (!all.length) return 'App chưa có project nào. Gọi init_project với thư mục app.';
        return all.map((p) => `${p.id}  ${p.name}  ${p.root}${p.missing ? '  (không còn .mflow/)' : ''}`).join('\n');
      },
    },
    guide: {
      global: true, annotations: RO,
      description: `Hướng dẫn làm việc với bản đồ màn hình. Đọc "overview" trước khi sửa màn đầu tiên trong phiên; mục khác chỉ đọc khi cần. ${Object.entries(GUIDE_TOPICS).map(([k, t]) => `${k}: ${t.about}`).join('; ')}.`,
      input: { topic: { type: 'string', enum: Object.keys(GUIDE_TOPICS) } },
      run: ({ topic }) => readGuide(topic ?? 'overview'),
    },
    init_project: {
      global: true, annotations: { idempotentHint: true },
      description: 'Tạo .mflow/ trong thư mục app và thêm vào app Meatro Flow. File đã có thì giữ nguyên. Chỉ gọi khi người dùng muốn tích hợp; đọc guide "setup" trước.',
      input: {
        root: S('Đường dẫn tuyệt đối thư mục app'), platform: { type: 'string', enum: ['android', 'ios', 'web'] },
        appId: S('applicationId / bundle id (android, ios)'), url: S('Trang mở đầu tiên (web), vd http://localhost:5173'), name: S('Tên app'),
      },
      required: ['root', 'platform'],
      run: ({ root, ...o }) => {
        if (!path.isAbsolute(root)) throw new Error('root phải là đường dẫn tuyệt đối.');
        if (o.platform !== 'web' && !o.appId) throw new Error('Cần appId (applicationId hoặc bundle id).');
        const r = initProject(root, o);
        return `${r.files.map((f) => `${f.created ? '+' : '= giữ nguyên'} ${f.path}`).join('\n')}\n\nTiếp theo: ${r.next[0]}\nRồi khai báo các màn theo guide "setup", kiểm tra bằng validate { code: true }.`;
      },
    },
    project_status: {
      annotations: RO,
      description: 'Tóm tắt project: lượt chụp gần nhất, task chờ kiểm tra/đang mở, màn cần chụp lại, lỗi bản đồ.',
      input: {},
      run: (_, { load }) => statusToText(projectStatus(load())),
    },
    find_screens: {
      annotations: RO,
      description: 'Tìm màn theo id, tên, nhóm, file code hoặc id nút. Không có query thì liệt kê các màn.',
      input: { query: S('vd checkout, "Giỏ hàng", CartScreen.kt, btn_pay') },
      run: ({ query }, { load }) => {
        const p = load();
        const q = String(query ?? '').trim().toLowerCase();
        const hit = Object.values(p.screens).filter((s) => !q || [s.id, s.name, s.group, ...s.files, ...s.actions.flatMap((a) => [a.id, a.label])].some((v) => String(v ?? '').toLowerCase().includes(q)));
        if (!hit.length) return `Không có màn nào khớp "${query}".`;
        return hit.slice(0, 80).map((s) => `${s.id}  ${s.name}${s.group ? `  [${s.group}]` : ''}  ${s.source ?? ''}`).join('\n') + (hit.length > 80 ? `\n… còn ${hit.length - 80} màn, thu hẹp query.` : '');
      },
    },
    show_screen: {
      annotations: RO,
      description: 'Một màn hoặc trạng thái (cart, cart@empty): file khai báo, file code, đường đi, vào từ đâu, nút, trạng thái, API/mock đã dùng, task.',
      input: { screen: S('id màn'), image: { type: 'boolean', description: 'Kèm ảnh chụp' }, version: S('Phiên bản ảnh, vd v2 (mặc định bản mới nhất)') },
      required: ['screen'],
      run: ({ screen, image: withImage, version }, { load }) => {
        const p = load();
        const out = [text(screenToText(describeScreen(p, screen)))];
        if (withImage || version) {
          const e = readShots(p)[screen];
          const v = e && (version ? findVersion(e, version) : null);
          if (version && !v) throw new Error(`Màn "${screen}" không có phiên bản ${version}.`);
          const file = v ? versionPath(p, v) : e && path.join(p.shotsDir, e.file);
          out.push(file && fs.existsSync(file) ? image(file) : text('Màn chưa có ảnh: gọi capture.'));
        }
        return out;
      },
    },
    validate: {
      annotations: RO,
      description: 'Kiểm tra bản đồ màn hình. Gọi sau mỗi lần sửa, với các màn vừa sửa: báo mọi lỗi, cảnh báo chỉ của các màn đó.',
      input: { screens: list('Các màn vừa sửa (bỏ trống = tất cả)'), code: { type: 'boolean', description: 'Đối chiếu id trong source code (mặc định true)' } },
      run: ({ screens, code = true }, { load }) => {
        const { issues, hidden } = validateScreens(load(), screens ?? [], { code });
        const errors = issues.filter((i) => i.level === 'error').length;
        return [
          ...issues.map((i) => `${i.level === 'error' ? '✗ lỗi' : '! cảnh báo'} ${i.screen ? `[${i.screen}] ` : ''}${i.message}${i.file ? `  (${i.file})` : ''}`),
          `${errors} lỗi, ${issues.length - errors} cảnh báo${hidden ? ` (${hidden} cảnh báo của màn khác không in)` : ''}.`,
        ].join('\n');
      },
    },
    capture: {
      annotations: { destructiveHint: true },
      description: 'Chụp màn bằng Maestro. Android/iOS: xóa dữ liệu app trên thiết bị nên app hỏi người dùng trước và để họ chọn máy. Gom mọi màn cần chụp vào một lần gọi. Chưa xong trong thời gian chờ thì trả về id để gọi wait.',
      input: {
        screens: list('Các màn/trạng thái cần chụp'),
        mode: { type: 'string', enum: ['screens', 'stale', 'all'], description: 'stale: chỉ màn cần chụp lại (sửa code sau lần chụp, chưa có ảnh, lượt trước lỗi). Mặc định: screens' },
        build: { type: 'boolean', description: 'Build và cài app trước (app.build). Dùng khi vừa sửa code' },
        label: S('Tên lượt chụp, vd "Sửa N-3"'), reason: S('Vì sao cần chụp, hiện cho người dùng khi xin phép'),
        dryRun: { type: 'boolean', description: 'Chỉ xem sẽ chụp màn nào, không chạy' }, seconds,
      },
      run: async ({ screens, mode, build, label, reason, dryRun, seconds: sec }, { entry, load, agent, signal }) => {
        const p = load();
        const m = mode ?? 'screens';
        for (const id of screens ?? []) if (!p.screens[id]) throw new Error(`Không có màn "${id}".`);
        const ids = m === 'all' ? Object.keys(p.screens).filter((id) => findPath(p, id)) : m === 'stale' ? Object.keys(staleScreens(p)) : [...new Set(screens ?? [])];
        if (!ids.length) { if (m === 'stale') return 'Không có màn nào cần chụp lại.'; throw new Error('Cần screens, hoặc mode "stale"/"all".'); }
        const { flows, skipped } = planFlows(p, ids);
        if (dryRun) return [`${ids.length} màn → ${flows.length} flow:`, ...flows.map((f) => `  ${f.screens.join(', ')}`), ...skipped.map((s) => `✗ ${s.screen}: ${s.error}`)].join('\n');
        if (!flows.length) throw new Error(skipped.map((s) => `${s.screen}: ${s.error}`).join('\n'));
        const limit = ms(sec);
        const r = requestCapture(entry, p, { mode: m, screens: m === 'screens' ? ids : null, build: Boolean(build), label, reason, count: ids.length }, agent);
        if (r.job) return waitJob(entry, load, r.job, Date.now() + limit, signal);
        return waitMessage(entry, load, r.message.id, limit, signal);
      },
    },
    wait: {
      annotations: RO,
      description: 'Chờ kết quả một lượt chụp (J-…), câu trả lời hoặc xin phép (M-…).',
      input: { id: S('J-1 hoặc M-1'), seconds }, required: ['id'],
      run: ({ id, seconds: sec }, { entry, load, signal }) => (/^J-/.test(id)
        ? waitJob(entry, load, id, Date.now() + ms(sec), signal)
        : waitMessage(entry, load, id, ms(sec), signal)),
    },
    get_run: {
      annotations: RO,
      description: 'Kết quả một lượt chụp (mặc định lượt mới nhất). Có screen thì kèm chi tiết lỗi và ảnh lúc dừng của màn đó.',
      input: { run: S('R-…'), screen: S('id màn') },
      run: ({ run, screen }, { load }) => {
        const p = load();
        const id = run ?? listRuns(p, 1)[0]?.id;
        if (!id) return 'Chưa có lượt chụp nào.';
        if (!screen) return runWithImages(p, id);
        const x = readRun(p, id).results.find((r) => r.screen === screen);
        if (!x) throw new Error(`Lượt ${id} không chụp màn "${screen}".`);
        const out = [text(JSON.stringify(x, null, 2))];
        const shot = x.failure?.shot && path.join(p.mflowDir, 'runs', x.failure.shot);
        if (shot && fs.existsSync(shot)) out.push(image(shot));
        return out;
      },
    },
    diff_screen: {
      annotations: RO,
      description: 'So hai phiên bản ảnh của màn (mặc định bản trước với bản hiện tại): tỉ lệ khác, vùng khác, ảnh diff tô đỏ.',
      input: { screen: S('id màn'), a: S('vd v1'), b: S('vd v2') }, required: ['screen'],
      run: ({ screen, a, b }, { load }) => {
        const d = diffVersions(load(), screen, a, b);
        return [
          text(`${screen}: v${d.from.v} → v${d.to.v} · ${(d.ratio * 100).toFixed(2)}% pixel khác${d.box ? ` · vùng khác x=${d.box.x}, y=${d.box.y}, w=${d.box.w}, h=${d.box.h} (tỉ lệ 0..1)` : ''}`),
          ...(d.image && fs.existsSync(d.image) ? [image(d.image)] : []),
        ];
      },
    },
    list_tasks: {
      annotations: RO,
      description: 'Task/ghi chú trên màn hình. Mặc định các task chưa xong.',
      input: { screen: S('id màn'), status: { type: 'string', enum: NOTE_STATUSES } },
      run: ({ screen, status }, { load }) => {
        const l = load().notes.filter((n) => (!screen || n.screen === screen) && (status ? n.status === status : n.status !== 'done'));
        return l.length ? l.map((n) => `${n.id} [${n.status}] ${n.type} · ${n.screen ?? `ảnh QC ${n.image}`}${n.element ? ` › ${n.element}` : ''} · ${n.author}: ${n.text}`).join('\n') : 'Không có task nào.';
      },
    },
    get_task: {
      annotations: RO,
      description: 'Ngữ cảnh đầy đủ để sửa một task: nội dung, file:dòng trong code, đường đi, ảnh vùng lỗi. Không có id thì lấy task tiếp theo cần làm.',
      input: { id: S('N-1') },
      run: ({ id }, { load }) => {
        const p = load();
        const n = id ?? nextTask(p)?.id;
        if (!n) return 'Không còn task nào đang mở.';
        return taskContent(p, n);
      },
    },
    create_task: {
      description: 'Ghi lỗi hoặc việc cần sửa lên một màn khi người dùng yêu cầu.',
      input: {
        screen: S('id màn hoặc trạng thái'), text: S('Nội dung'), element: S('id nút/phần tử'), type: { type: 'string', enum: NOTE_TYPES },
        region: S('Vùng trên ảnh x,y,w,h theo tỉ lệ 0..1'),
      },
      required: ['screen', 'text'],
      run: (a, { load, agent }) => { const n = addNote(load(), { ...a, author: agent }); return `Đã tạo ${n.id} cho màn ${n.screen}.`; },
    },
    resolve_task: {
      description: 'Báo đã sửa xong task: chuyển sang chờ kiểm tra (review). Người dùng là người đóng task.',
      input: { id: S('N-1'), resolution: S('Đã sửa gì, file nào') }, required: ['id', 'resolution'],
      run: ({ id, resolution }, { entry, load, agent }) => {
        const n = resolveTask(load(), id, resolution, agent);
        hub.notify(entry.id, { text: `Đã sửa ${n.id}: ${n.resolution}`, task: n.id, screen: n.screen, agent });
        return `${n.id} → chờ kiểm tra.`;
      },
    },
    wait_for_user: {
      description: 'Chờ người dùng giao việc hoặc nhắn từ app. Trả về tin mới ngay khi có; hết giờ thì gọi lại nếu người dùng muốn bạn tiếp tục chờ.',
      input: { seconds },
      run: async ({ seconds: sec }, { entry, load, agent, signal }) => {
        const seen = (waiting) => hub.seen(entry.id, agent, waiting);
        seen(true);
        const msgs = await hub.takeNew(entry.id, ms(sec), signal);
        seen(false);
        if (!msgs.length) return 'Chưa có việc mới. Người dùng đang muốn bạn chờ thì gọi lại wait_for_user.';
        const out = [];
        for (const m of msgs) {
          if (m.kind === 'task') {
            const p = load();
            const n = p.notes.find((x) => x.id === m.task);
            if (!n) { out.push(text(`Người dùng giao ${m.task} nhưng task đã bị xóa, bỏ qua.`)); continue; }
            if (n.status !== 'in_progress') setNoteStatus(p, n.id, 'in_progress');
            out.push(text(`Người dùng giao task ${n.id}${m.text ? `, dặn thêm: ${m.text}` : ''}. Sửa theo guide "tasks".`), ...taskContent(load(), n.id));
          } else out.push(text(`Người dùng nhắn${m.screen ? ` (về màn ${m.screen})` : ''}: ${m.text}`));
        }
        out.push(text('Làm xong thì báo lại bằng notify_user (hoặc resolve_task), rồi gọi lại wait_for_user.'));
        return out;
      },
    },
    ask_user: {
      description: 'Hỏi người dùng trên app khi cần họ quyết định. Có options thì họ bấm chọn, vẫn gõ được câu trả lời khác.',
      input: { question: S('Câu hỏi, đủ ngữ cảnh để hiểu mà không cần đọc khung chat'), options: list('2–5 lựa chọn ngắn'), screen: S('Màn liên quan'), seconds },
      required: ['question'],
      run: ({ question, options, screen, seconds: sec }, { entry, load, agent, signal }) => {
        if (!String(question).trim()) throw new Error('Cần câu hỏi.');
        const m = hub.ask(entry.id, { kind: 'question', text: String(question).trim(), ...(options?.length ? { options: options.map(String).slice(0, 6) } : {}), ...(screen ? { screen } : {}), agent });
        return waitMessage(entry, load, m.id, ms(sec), signal);
      },
    },
    notify_user: {
      description: 'Báo cho người dùng trên app: việc đã xong, kết quả, hoặc đang kẹt ở đâu. Không cần họ trả lời.',
      input: { text: S('Nội dung ngắn gọn'), screen: S('Màn liên quan') }, required: ['text'],
      run: ({ text: t, screen }, { entry, agent }) => { hub.notify(entry.id, { text: String(t).trim(), ...(screen ? { screen } : {}), agent }); return 'Đã báo trên app.'; },
    },
  };
}

function taskContent(p, id) {
  const ctx = taskContext(p, id);
  const out = [text(taskToMarkdown(ctx, p.root, { mcp: true }))];
  // Lỗi khoanh trên ảnh QC: gửi ảnh đó trước. JPEG/WebP gửi nguyên file nếu không quá nặng.
  const q = ctx.qc;
  if (q?.crop) out.push(image(q.crop), image(q.annotated));
  else if (q?.file && !q.from && fs.statSync(q.file).size < 3 * 1024 * 1024 && QC_TYPES[path.extname(q.file).toLowerCase()]?.startsWith('image/')) {
    out.push({ type: 'image', data: fs.readFileSync(q.file).toString('base64'), mimeType: QC_TYPES[path.extname(q.file).toLowerCase()] });
  }
  const img = ctx.images?.annotated ?? ctx.images?.screenshot;
  if (ctx.images?.crop) out.push(image(ctx.images.crop));
  if (img) out.push(image(img));
  return out;
}

const PROMPTS = {
  setup: { description: 'Tích hợp Meatro Flow vào app đang mở', args: [{ name: 'app', description: 'android|ios|web, app id hoặc url' }], text: (a) => `Tích hợp Meatro Flow vào app trong thư mục hiện tại${a.app ? ` (${a.app})` : ''}. Gọi guide topic "setup" và làm theo.` },
  work: { description: 'Nhận việc từ app Meatro Flow', args: [], text: () => 'Nhận việc từ app Meatro Flow cho project trong thư mục hiện tại: gọi wait_for_user, làm việc được giao, báo lại, rồi chờ tiếp. Lặp tới khi tôi bảo dừng.' },
  fix: { description: 'Sửa một task (N-1) hoặc task tiếp theo', args: [{ name: 'task', description: 'N-1, bỏ trống = task tiếp theo' }], text: (a) => `Sửa ${a.task ? `task ${a.task}` : 'task tiếp theo'} của project trong thư mục hiện tại: đọc guide topic "tasks", gọi get_task rồi làm theo.` },
  capture: { description: 'Chụp lại các màn cần chụp', args: [{ name: 'screens', description: 'id các màn, bỏ trống = màn cần chụp lại' }], text: (a) => `Chụp lại ${a.screens ? `các màn ${a.screens}` : 'các màn cần chụp lại (mode stale)'} của project trong thư mục hiện tại bằng tool capture, rồi tóm tắt màn nào đổi, màn nào lỗi và vì sao.` },
  status: { description: 'Tình hình project', args: [], text: () => 'Gọi project_status cho project trong thư mục hiện tại và tóm tắt ngắn gọn việc cần làm.' },
};

/** Tool và câu lệnh mẫu, cho trang Hướng dẫn trong app. */
const describe = (toolList) => ({
  tools: toolList.map((t) => ({ name: t.name, description: t.description, params: Object.entries(t.inputSchema.properties).map(([name, p]) => ({ name, description: p.description ?? '', options: p.enum ?? p.items?.enum, required: t.inputSchema.required.includes(name) })) })),
  prompts: Object.entries(PROMPTS).map(([name, p]) => ({ name, description: p.description, params: p.args.map((a) => ({ name: a.name, description: a.description })) })),
});

const AGENTS = [[/claude-code|claude code/i, 'Claude Code'], [/codex/i, 'Codex'], [/cursor/i, 'Cursor'], [/gemini/i, 'Gemini CLI'], [/vscode|copilot/i, 'VS Code'], [/windsurf/i, 'Windsurf'], [/claude/i, 'Claude']];
/** Tên agent hiện trên app, suy từ User-Agent (mỗi request độc lập nên không giữ được clientInfo). */
export const agentName = (ua = '') => AGENTS.find(([re]) => re.test(ua))?.[1] ?? 'Agent';

export function createMcp(ctx) {
  const tools = createTools(ctx);
  const toolList = Object.entries(tools).map(([name, t]) => ({
    name, description: t.description, annotations: t.annotations,
    inputSchema: { type: 'object', properties: t.global ? t.input : { project, ...t.input }, required: [...(t.global ? [] : ['project']), ...(t.required ?? [])] },
  }));

  function createServer(agent, signal) {
    const server = new Server({ name: 'meatro-flow', version: VERSION }, { capabilities: { tools: {}, prompts: {} }, instructions: INSTRUCTIONS });
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: toolList }));
    server.setRequestHandler(CallToolRequestSchema, async (req) => {
      const args = req.params.arguments ?? {};
      try {
        const t = Object.hasOwn(tools, req.params.name) ? tools[req.params.name] : null;
        if (!t) throw new Error(`Không có tool ${req.params.name}.`);
        const missing = (t.required ?? []).filter((k) => args[k] === undefined || args[k] === null || args[k] === '');
        if (missing.length) throw new Error(`Thiếu tham số: ${missing.join(', ')}.`);
        let env = { agent, signal };
        if (!t.global) {
          const entry = resolveProject(args.project);
          ctx.hub.seen(entry.id, agent);
          env = { ...env, entry, load: () => loadProject(entry.root) };
        }
        const { project: _, ...rest } = args;
        const r = await t.run(rest, env);
        return { content: Array.isArray(r) ? r : [text(r)] };
      } catch (e) {
        return { content: [text(e.message)], isError: true };
      }
    });
    server.setRequestHandler(ListPromptsRequestSchema, () => ({
      prompts: Object.entries(PROMPTS).map(([name, p]) => ({ name, description: p.description, arguments: p.args.map((a) => ({ ...a, required: false })) })),
    }));
    server.setRequestHandler(GetPromptRequestSchema, (req) => {
      const p = Object.hasOwn(PROMPTS, req.params.name) ? PROMPTS[req.params.name] : null;
      if (!p) throw new Error(`Không có prompt ${req.params.name}.`);
      return { description: p.description, messages: [{ role: 'user', content: text(p.text(req.params.arguments ?? {})) }] };
    });
    return server;
  }

  /** Xử lý một request tới /mcp. */
  async function handle(req, res) {
    if (req.method !== 'POST') {
      // Không có phiên nên không có luồng server → client (GET) hay kết thúc phiên (DELETE).
      res.writeHead(405, { allow: 'POST', 'content-type': 'application/json' });
      return res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }));
    }
    const ctl = new AbortController();
    const server = createServer(agentName(req.headers['user-agent']), ctl.signal);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { ctl.abort(); transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  }
  handle.describe = () => describe(toolList);
  return handle;
}
