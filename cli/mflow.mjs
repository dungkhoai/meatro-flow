#!/usr/bin/env node
// mflow: bản đồ màn hình + đường đi Maestro + ghi chú theo màn hình.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { IS_PLUGIN, SDK_DIR, SKILL_DIR, TEMPLATES_DIR } from './lib/kit.mjs';
import { NOTE_STATUSES, findProjectRoot, requireProject, setNoteStatus, addNote } from './lib/project.mjs';
import { addProject, configDir, listProjects, removeProject } from './lib/registry.mjs';
import { buildFlow, findPath, pathToText, planFlows } from './lib/path.mjs';
import { validate } from './lib/validate.mjs';
import { capture, detectDevices, openScreen } from './lib/maestro.mjs';
import { listMocks, mockHost, startMockServer } from './lib/mock.mjs';
import { describeScreen, projectStatus, screenToText, splitScreens, statusToText } from './lib/screens.mjs';
import { buildGraph, changedScreens, staleScreens } from './lib/graph.mjs';
import { serve } from './lib/serve.mjs';
import { diffVersions, listRuns, readRun, readShots } from './lib/versions.mjs';
import { nextTask, resolveTask, taskContext, taskToMarkdown } from './lib/task.mjs';


const HELP = `mflow: bản đồ màn hình cho app Android, iOS và web, dùng Maestro

Cách dùng: mflow <lệnh> [tham số] [--dir <thư mục app>]

  init --platform android|ios --app-id <id> [--name <tên>] [--no-skill]
  init --platform web --url <http://localhost:5173> [--name <tên>]
                               Tạo .mflow/ và cài Claude Code skill vào .claude/skills/
  validate [<màn...>] [--code] Kiểm tra bản đồ màn hình; --code đối chiếu id trong source code.
                               Có <màn>: mọi lỗi + cảnh báo của riêng các màn đó (gọn cho app lớn)
  status                       Tóm tắt: lượt chụp gần nhất (lỗi), task chờ QC/đang mở, màn cần chụp lại, lỗi bản đồ
  show <màn>                   Một màn: file khai báo, đường đi, vào từ đâu, nút, trạng thái, ảnh, task
  split [--by-group]           Tách khối screens: trong screens.yaml thành .mflow/screens/<id>.yaml
  path <màn>  [--yaml]         In đường đi tới màn hình (dạng chữ hoặc flow Maestro)
  open <màn>  [--device <id>]  Chạy app tới màn hình đó rồi dừng để thao tác tay
              [--record <bộ>]  (có app.mock) ghi API thật đi qua vào .mflow/mocks/<bộ>/
  mock                         Các bộ mock API, API trong mỗi bộ và subflow dùng nó
  mock serve [--port N]        Chạy server mock để thử tay (app gọi <địa chỉ>/_mflow/<bộ>/...)
  mock record <bộ> [--target <API thật>]   Server ghi: app gọi qua nó, response lưu vào bộ
  capture <màn...> | --stale | --changed [--base <ref>] | --all   [--label "<tên lượt>"] [--build]
                               Chạy tới từng màn, chụp ảnh, so với phiên bản trước. Mỗi lần là một lượt (run).
                               --stale: chỉ màn cần chụp lại (sửa code sau lần chụp, chưa có ảnh, lượt trước lỗi,
                               dev báo đã sửa). --all: chụp lại tất cả. --build: chạy app.build trước.
                               Màn dọc đường được chụp chung một flow; cả lượt chỉ gọi Maestro một lần mỗi máy.
                               [--device <id>] [--devices auto|id1,id2] chia flow cho nhiều máy chạy song song
                               [--workers N] app web: N trình duyệt headless song song (mặc định 4)
                               [--verbose] in cả log Maestro/build (mặc định chỉ in kết quả từng màn và dòng lỗi)
                               [--dry-run] chỉ in màn nào sẽ chụp, gộp thành flow nào (không chạy Maestro)
  runs [<R-id>]                Danh sách lượt chạy, hoặc chi tiết một lượt (màn nào đổi/lỗi)
  versions <màn>               Các phiên bản ảnh của màn (v1, v2, ...) và lượt chạy tạo ra
  diff <màn> [<vA>] [<vB>]     So 2 phiên bản (mặc định: bản trước với bản hiện tại),
                               xuất ảnh diff tô đỏ vùng khác
  note <màn> "<nội dung>" [--element <id nút>] [--region x,y,w,h] [--type bug|design|copy|question] [--author <tên>]
                               --region: vùng khoanh trên ảnh, tỉ lệ 0..1 (vd 0.1,0.6,0.8,0.1)
  notes [--screen <màn>] [--status <trạng thái>]
  note-status <N-id> <${NOTE_STATUSES.join('|')}>

  Dành cho agent (thêm --json để nhận JSON):
  task <N-id>                  Ngữ cảnh đầy đủ: nội dung, file:dòng trong code, đường đi,
                               ảnh có khung vùng lỗi + ảnh cắt đúng vùng cần sửa
  next [--screen <màn>] [--type <loại>]
                               Task tiếp theo cần làm (đang làm trước, rồi mở; cũ trước)
  resolve <N-id> "<đã sửa gì>" Ghi cách sửa, chuyển task sang review để người báo kiểm tra

  graph [--out <file>]         Xuất JSON đầy đủ (màn, chuyển màn, ảnh, ghi chú, cảnh báo)
  serve [--port 4600] [--host 127.0.0.1] [--jobs] [--watch] [--devices auto|id,...] [--workers N]
                               Mở web viewer cho mọi project trên máy (trang / để chọn project).
                               Chạy trong thư mục app thì app đó được thêm vào danh sách và mở sẵn.
                               --jobs: cho phép bấm "Chụp lại" trên viewer (hàng đợi job; các project chụp lần lượt);
                               --watch: tự chụp màn bị ảnh hưởng mỗi khi sửa code (build trước nếu có app.build)
  projects [add <thư mục> | remove <id|thư mục>]
                               Danh sách project mà viewer cho chọn (lưu ở ~/.config/meatro-flow/projects.json)
`;

// Dòng log Maestro/build vẫn in khi không có --verbose.
const NOISY_KEEP = /fail|error|exception|✗|not found|timed? ?out/i;

async function main(argv) {
  const { values: o, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      platform: { type: 'string' },
      'app-id': { type: 'string' },
      url: { type: 'string' },
      name: { type: 'string' },
      'no-skill': { type: 'boolean' },
      code: { type: 'boolean' },
      yaml: { type: 'boolean' },
      device: { type: 'string' },
      all: { type: 'boolean' },
      changed: { type: 'boolean' },
      base: { type: 'string' },
      element: { type: 'string' },
      region: { type: 'string' },
      type: { type: 'string' },
      author: { type: 'string' },
      screen: { type: 'string' },
      status: { type: 'string' },
      out: { type: 'string' },
      port: { type: 'string' },
      label: { type: 'string' },
      stale: { type: 'boolean' },
      build: { type: 'boolean' },
      devices: { type: 'string' },
      workers: { type: 'string' },
      jobs: { type: 'boolean' },
      watch: { type: 'boolean' },
      host: { type: 'string' },
      json: { type: 'boolean' },
      verbose: { type: 'boolean', short: 'v' },
      'dry-run': { type: 'boolean' },
      'by-group': { type: 'boolean' },
      record: { type: 'string' },
      target: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [cmd, ...args] = positionals;
  if (!cmd || o.help) return console.log(HELP);
  const project = () => requireProject(o.dir);
  const need = (v, msg) => { if (!v) throw new Error(msg); return v; };
  const out = (data, text) => console.log(o.json ? JSON.stringify(data, null, 2) : text());

  switch (cmd) {
    case 'init': return init(o);

    case 'validate': {
      const p = project();
      let issues = validate(p, { code: o.code });
      let hidden = 0;
      if (args.length) {
        // Chỉ kiểm màn vừa sửa: vẫn báo mọi LỖI (xóa/đổi tên màn làm hỏng màn khác), cảnh báo chỉ của các màn này
        // (gồm trạng thái của chúng), để app lớn không in lại hàng trăm cảnh báo cũ mỗi lần.
        for (const a of args) if (!p.screens[a]) throw new Error(`Không có màn "${a}".`);
        const base = (id) => p.screens[id]?.parent ?? id;
        const want = new Set(args.map(base));
        const keep = issues.filter((i) => i.level === 'error' || (i.screen && want.has(base(i.screen))));
        hidden = issues.length - keep.length;
        issues = keep;
      }
      if (o.json) console.log(JSON.stringify({ ok: !issues.some((i) => i.level === 'error'), issues, hiddenWarnings: hidden }, null, 2));
      else {
        printIssues(issues);
        if (hidden) console.log(`(${hidden} cảnh báo của màn khác không in; chạy mflow validate không tham số để xem hết)`);
      }
      if (issues.some((i) => i.level === 'error')) process.exitCode = 1;
      return;
    }

    case 'path': {
      const p = project();
      const id = need(args[0], 'Cần tên màn hình: mflow path <màn>');
      const found = findPath(p, id);
      if (!found) throw new Error(`Màn "${id}" không có đường vào.`);
      if (o.yaml) return console.log(buildFlow(p, found));
      return out({ screen: id, text: pathToText(p, found), start: found.start, hops: found.hops.map((h) => ({ from: h.from, action: h.action.id, label: h.action.label, to: h.to })) }, () => pathToText(p, found));
    }

    case 'open': return openScreen(project(), need(args[0], 'Cần tên màn hình: mflow open <màn>'), { device: o.device, record: o.record, target: o.target });

    case 'mock': return mockCmd(project(), args, o);

    case 'status': {
      const st = projectStatus(project());
      return out(st, () => statusToText(st));
    }

    case 'show': {
      const d = describeScreen(project(), need(args[0], 'Cần tên màn hình: mflow show <màn>'));
      return out(d, () => screenToText(d));
    }

    case 'split': {
      const p = project();
      const files = splitScreens(p, { byGroup: o['by-group'] });
      if (!files.length) return console.log('screens.yaml không còn khối screens:, không có gì để tách.');
      console.log(`✓ Tách ${files.length} màn ra ${path.relative(p.root, p.screensDir)}/ (screens.yaml giữ app và subflows).`);
      return;
    }

    case 'capture': {
      const p = project();
      let ids = args;
      if (o.all) ids = Object.keys(p.screens);
      if (o.stale) {
        const st = staleScreens(p);
        ids = [...new Set([...ids, ...Object.keys(st)])];
        if (!ids.length) return console.log('Không có màn nào cần chụp lại.');
        for (const [id, why] of Object.entries(st)) console.log(`• ${id}: ${why.join('; ')}`);
      }
      if (o.changed) {
        ids = [...new Set([...ids, ...changedScreens(p, o.base)])];
        if (!ids.length) return console.log('Không có màn hình nào bị ảnh hưởng bởi thay đổi hiện tại.');
        console.log(`Màn bị ảnh hưởng: ${ids.join(', ')}`);
      }
      need(ids.length, 'Cần tên màn hình, --stale, --changed hoặc --all.');
      if (o['dry-run']) {
        // Chỉ xem kế hoạch: màn nào, gộp thành flow nào. Không chạy Maestro, không cần thiết bị.
        const { flows, skipped } = planFlows(p, ids);
        if (o.json) return console.log(JSON.stringify({ flows: flows.map((f) => ({ target: f.target, screens: f.screens })), skipped }, null, 2));
        console.log(`${[...new Set(ids)].length} màn → ${flows.length} flow:`);
        for (const f of flows) console.log(`  ${f.screens.join(', ')}`);
        for (const s of skipped) console.log(`✗ ${s.screen}: ${s.error}`);
        return;
      }
      const print = o.json ? (l) => console.error(l) : (l) => console.log(l);
      const trigger = `capture ${o.all ? '--all' : o.stale ? '--stale' : o.changed ? `--changed${o.base ? ` --base ${o.base}` : ''}` : ids.join(' ')}`;
      const devices = o.devices === 'auto' ? detectDevices(p.app.platform) : o.devices ? o.devices.split(',') : o.device ? [o.device] : null;
      if (o.devices === 'auto') print(`Thiết bị: ${devices.length ? devices.join(', ') : 'không thấy, dùng máy mặc định'}`);
      const ctl = new AbortController();
      process.once('SIGINT', () => { print('\nĐang hủy…'); ctl.abort(); });
      const run = await capture(p, ids, {
        label: o.label, trigger, build: o.build, devices: devices?.length ? devices : null, workers: o.workers ? Number(o.workers) : undefined,
        // Mặc định chỉ in kết quả từng màn; log Maestro/build chỉ in dòng báo lỗi (--verbose để xem hết).
        // Log đầy đủ của màn lỗi vẫn nằm trong .mflow/runs/<lượt>/.
        signal: ctl.signal, onLog: (line, lane, src) => {
          if ((src === 'maestro' || src === 'shell') && !o.verbose && !NOISY_KEEP.test(line)) return;
          print(lane && (devices?.length > 1 || p.app.platform === 'web' || lane === 'build') ? `[${lane}] ${line}` : line);
        },
      });
      const failed = run.results.filter((r) => r.status === 'failed');
      if (failed.length) process.exitCode = 1;
      const { pending, current, ...clean } = run;
      if (o.json) return console.log(JSON.stringify({ ok: !failed.length, ...clean }, null, 2));
      const c = run.counts;
      console.log(`\nLượt ${run.id}: ${c.total - c.failed}/${c.total} màn chụp được (${run.plan.flows} flow) · ${c.changed} đổi · ${c.new} mới · ${c.same} giữ nguyên${c.failed ? ` · ${c.failed} lỗi (${failed.map((r) => r.screen).join(', ')})` : ''}.`);
      const flaky = run.results.filter((r) => r.retried && r.status !== 'failed').map((r) => r.screen);
      if (flaky.length) console.log(`↻ Chập chờn (lần đầu lỗi, chạy lại thì qua): ${flaky.join(', ')}. Xem API của các màn này hoặc tăng timeout.`);
      console.log(`Xem: mflow runs ${run.id}`);
      return;
    }

    case 'runs': {
      const p = project();
      if (args[0]) {
        const r = readRun(p, args[0]);
        return out(r, () => [
          `${r.id}${r.label ? ` · ${r.label}` : ''} · ${new Date(r.startedAt).toLocaleString('vi-VN')}${r.git ? ` · ${r.git.branch}@${r.git.commit}${r.git.dirty ? '*' : ''}` : ''}${r.device ? ` · ${r.device}` : ''}`,
          `  ${r.trigger ?? ''}`,
          ...r.results.map((x) => {
            const head = { new: '+ mới   ', changed: '~ đổi   ', same: '= giữ   ', failed: '✗ lỗi   ' }[x.status] + x.screen;
            if (x.status === 'failed') return `${head}: ${x.error}${x.failure?.step ? `\n           step: ${x.failure.step}` : ''}`;
            if (x.status === 'changed') return `${head}: v${x.from} → v${x.v} (${((x.diff?.ratio ?? 0) * 100).toFixed(2)}% pixel khác)  mflow diff ${x.screen} v${x.from} v${x.v}`;
            return `${head}: v${x.v}`;
          }),
        ].join('\n'));
      }
      const list = listRuns(p, 30);
      return out(list.map(({ results, ...r }) => r), () => (list.length ? list.map((r) => {
        const c = r.counts ?? {};
        return `${r.id}  ${new Date(r.startedAt).toLocaleString('vi-VN')}  ${c.total} màn · ${c.changed} đổi · ${c.new} mới · ${c.failed} lỗi${r.git ? `  ${r.git.branch}@${r.git.commit}` : ''}${r.label ? `  “${r.label}”` : ''}`;
      }).join('\n') : 'Chưa có lượt chạy nào. Chạy: mflow capture --all'));
    }

    case 'versions': {
      const p = project();
      const id = need(args[0], 'Cần tên màn hình: mflow versions <màn>');
      const e = readShots(p)[id];
      if (!e) return out([], () => `Màn "${id}" chưa có ảnh. Chạy: mflow capture ${id}`);
      return out(e.versions, () => e.versions.map((x) =>
        `v${x.v}${x.v === e.v ? ' (hiện tại)' : ''}  ${new Date(x.capturedAt).toLocaleString('vi-VN')}  ${x.run ?? '-'}${x.commit ? `  @${x.commit}` : ''}${x.diff ? `  ${(x.diff.ratio * 100).toFixed(2)}% khác bản trước` : ''}\n     ${path.join('.mflow/shots', x.file)}`).join('\n'));
    }

    case 'diff': {
      const p = project();
      const d = diffVersions(p, need(args[0], 'Cần tên màn hình: mflow diff <màn> [vA] [vB]'), args[1], args[2]);
      const rel = (f) => path.relative(process.cwd(), f);
      return out({ ...d, from: { ...d.from, path: rel(path.join(p.shotsDir, d.from.file)) }, to: { ...d.to, path: rel(path.join(p.shotsDir, d.to.file)) }, image: rel(d.image) }, () => [
        `${d.screen}: v${d.from.v} → v${d.to.v} · ${(d.ratio * 100).toFixed(2)}% pixel khác${d.sizeChanged ? ' · kích thước ảnh khác nhau' : ''}`,
        d.box ? `Vùng khác: x=${d.box.x}, y=${d.box.y}, w=${d.box.w}, h=${d.box.h} (tỉ lệ 0..1)` : 'Không có vùng khác.',
        `Ảnh diff (đỏ = khác): ${rel(d.image)}`,
        `Trước: ${rel(path.join(p.shotsDir, d.from.file))}`,
        `Sau:   ${rel(path.join(p.shotsDir, d.to.file))}`,
      ].join('\n'));
    }

    case 'note': {
      const n = addNote(project(), {
        screen: need(args[0], 'Cần tên màn hình: mflow note <màn> "<nội dung>"'),
        text: need(args.slice(1).join(' '), 'Cần nội dung ghi chú.'),
        element: o.element, type: o.type, author: o.author, region: o.region,
      });
      return out(n, () => `Đã tạo ${n.id} cho màn ${n.screen}.`);
    }

    case 'notes': {
      const p = project();
      const list = p.notes.filter((n) => (!o.screen || n.screen === o.screen) && (!o.status || n.status === o.status));
      if (o.json) return console.log(JSON.stringify(list, null, 2));
      if (!list.length) return console.log('Không có ghi chú nào.');
      for (const n of list) {
        const found = p.screens[n.screen] && findPath(p, n.screen);
        console.log(`${n.id} [${n.status}] ${n.type} · ${n.screen}${n.element ? ` › ${n.element}` : ''} · ${n.author}`);
        console.log(`   ${n.text}`);
        if (found) console.log(`   Cách tới: ${pathToText(p, found)}  (mflow open ${n.screen})`);
      }
      return;
    }

    case 'note-status': {
      const n = setNoteStatus(project(), need(args[0], 'Cần id ghi chú.'), need(args[1], 'Cần trạng thái.'));
      return out(n, () => `${n.id} → ${n.status}`);
    }

    case 'task': {
      const p = project();
      const ctx = taskContext(p, need(args[0], 'Cần id task: mflow task N-1'));
      return out(ctx, () => taskToMarkdown(ctx, p.root));
    }

    case 'next': {
      const p = project();
      const n = nextTask(p, { screen: o.screen, type: o.type });
      if (!n) return out(null, () => 'Không còn task nào đang mở.');
      const ctx = taskContext(p, n.id);
      return out(ctx, () => taskToMarkdown(ctx, p.root));
    }

    case 'resolve': {
      const n = resolveTask(project(), need(args[0], 'Cần id task.'), args.slice(1).join(' '), o.author);
      return out(n, () => `${n.id} → review. Người báo sẽ kiểm tra lại trên viewer.`);
    }

    case 'graph': {
      const json = JSON.stringify(buildGraph(project()), null, 2);
      if (o.out) fs.writeFileSync(o.out, json + '\n');
      else console.log(json);
      return;
    }

    case 'projects': {
      const [sub, dir] = args;
      if (sub === 'add') {
        const p = addProject(dir ?? o.dir ?? '.');
        return out(p, () => `✓ ${p.name} (${p.id}) · ${p.root}`);
      }
      if (sub === 'remove' || sub === 'rm') {
        const p = removeProject(need(dir, 'Cần id hoặc thư mục: mflow projects remove <id>'));
        return out(p, () => `✓ Đã bỏ ${p.name} khỏi danh sách (dữ liệu .mflow/ vẫn giữ nguyên).`);
      }
      if (sub) throw new Error(`Không rõ: mflow projects ${sub}. Dùng add hoặc remove.`);
      const list = listProjects();
      return out(list, () => list.length
        ? list.map((p) => `${p.missing ? '✗' : '•'} ${p.id.padEnd(20)} ${p.name}  ${p.root}${p.missing ? '  (không còn .mflow/)' : ''}`).join('\n') + `\n\n${configDir()}/projects.json`
        : 'Chưa có project. Chạy "mflow projects add <thư mục app>" hoặc "mflow init".');
    }

    case 'serve': {
      // Ngoài thư mục app vẫn mở được: chỉ có trang chọn project.
      const root = findProjectRoot(o.dir ?? process.cwd());
      if (!root && o.dir) throw new Error(`Không thấy .mflow/screens.yaml trong ${o.dir}.`);
      return serve(root, {
        port: Number(o.port ?? 4600), host: o.host ?? '127.0.0.1', jobs: o.jobs || o.watch, watch: o.watch,
        devices: o.devices === 'auto' ? 'auto' : o.devices ? o.devices.split(',') : o.device ? [o.device] : null,
        workers: o.workers ? Number(o.workers) : null,
      });
    }

    default:
      throw new Error(`Lệnh không hợp lệ: ${cmd}\n\n${HELP}`);
  }
}

function printIssues(issues) {
  if (!issues.length) return console.log('✓ Không có lỗi.');
  for (const i of issues) console.log(`${i.level === 'error' ? '✗ lỗi ' : '! cảnh báo'} ${i.screen ? `[${i.screen}] ` : ''}${i.message}${i.file && !i.file.endsWith('screens.yaml') ? `  (${i.file})` : ''}`);
  const e = issues.filter((i) => i.level === 'error').length;
  console.log(`\n${e} lỗi, ${issues.length - e} cảnh báo.`);
}

function init(o) {
  const root = path.resolve(o.dir ?? process.cwd());
  const mflowDir = path.join(root, '.mflow');
  const platform = o.platform ?? 'android';
  if (!['android', 'ios', 'web'].includes(platform)) throw new Error('--platform phải là android, ios hoặc web.');
  const web = platform === 'web';
  if (web && !o.url) throw new Error('App web cần --url (trang mở đầu tiên, vd http://localhost:5173).');
  const appId = o['app-id'] ?? 'com.example.app';
  // Web: flow Maestro dùng `url:` thay cho `appId:`.
  const fill = (s) => (web
    ? s.replace(/^( *)id: __APP_ID__.*$/m, `$1url: ${o.url}   # trang mở đầu tiên (dev server hoặc staging)\n$1# screenSize: 1280x800   # cỡ trình duyệt khi chụp (mặc định 1024x768)`)
      .replace(/^appId: __APP_ID__$/m, `url: ${o.url}`)
    : s)
    .replaceAll('__APP_ID__', appId).replaceAll('__PLATFORM__', platform).replaceAll('__APP_NAME__', o.name ?? path.basename(root));

  const tpl = TEMPLATES_DIR;
  const files = [
    ['screens.yaml', 'screens.yaml'],
    ['screens/home.yaml', 'screens/home.yaml'],
    ['notes.yaml', 'notes.yaml'],
    ['subflows/login.yaml', 'subflows/login.yaml'],
    ['gitignore', '.gitignore'],
  ];
  for (const [src, dst] of files) {
    const target = path.join(mflowDir, dst);
    if (fs.existsSync(target)) { console.log(`- giữ nguyên ${path.relative(root, target)}`); continue; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, fill(fs.readFileSync(path.join(tpl, src), 'utf8')));
    console.log(`+ ${path.relative(root, target)}`);
  }

  if (IS_PLUGIN) {
    console.log('- skill meatro-flow đã có qua plugin Claude Code, không chép vào .claude/skills/');
  } else if (!o['no-skill']) {
    const dst = path.join(root, '.claude', 'skills', 'meatro-flow');
    fs.cpSync(SKILL_DIR, dst, { recursive: true });
    console.log(`+ ${path.relative(root, dst)}/ (Claude Code skill)`);
  }
  try { addProject(root); } catch { /* không ghi được cấu hình thì thôi */ }
  console.log(`\nTiếp theo:
  1. Thêm SDK: ${{
    android: `copy ${path.join(SDK_DIR, 'android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt')} vào app`,
    ios: `thêm Swift package ${path.join(SDK_DIR, 'ios')}`,
    web: `copy ${path.join(SDK_DIR, 'web/meatroflow.js')} (và meatroflow.d.ts nếu dùng TypeScript) vào src/`,
  }[platform]}.
  2. Gắn mflowScreen("home") vào màn gốc, khai báo mỗi màn một file .mflow/screens/<id>.yaml.
  3. mflow validate --code, rồi mflow capture home.`);
}

async function mockCmd(p, args, o) {
  const [sub = 'list', set] = args;
  if (sub === 'list') {
    const sets = listMocks(p);
    if (o.json) return console.log(JSON.stringify({ config: p.app.mock, sets }, null, 2));
    if (!p.app.mock) console.log('! Chưa bật app.mock trong screens.yaml: lúc chụp app vẫn gọi API thật.');
    if (!sets.length) return console.log('Chưa có bộ mock nào. Tạo .mflow/mocks/base/*.json (xem mflow help) hoặc mflow mock record base.');
    for (const s of sets) {
      const tag = s.set === p.app.mock?.base ? ' (bộ nền, luôn dùng)' : s.usedBy.length ? ` (subflow ${s.usedBy.join(', ')})` : ' (chưa subflow nào dùng)';
      console.log(`${s.set}${tag}`);
      for (const r of s.routes) console.log(`  ${r.method.padEnd(6)} ${r.path}${r.query ? `?${new URLSearchParams(r.query)}` : ''} → ${r.status}   ${r.file}`);
    }
    return;
  }
  if (sub !== 'serve' && sub !== 'record') throw new Error('Dùng: mflow mock [list] | mock serve | mock record <bộ>');
  const m = p.app.mock ?? { port: 4010, base: 'base', arg: 'api' };
  if (sub === 'record' && !set) throw new Error('Cần tên bộ: mflow mock record <bộ>');
  const target = o.target ?? m.target;
  if (sub === 'record' && !target) throw new Error('Cần địa chỉ API thật: app.mock.target trong screens.yaml hoặc --target <url>.');
  const server = await startMockServer(p, { port: o.port ? Number(o.port) : m.port, target, passthrough: m.passthrough, log: (l) => console.log(l) });
  const devs = o.device ? [o.device] : p.app.platform === 'android' ? detectDevices('android') : [];
  const { host, cleanup } = mockHost(p, server.port, devs.length ? devs : [null]);
  const key = sub === 'record' ? `rec~${set}` : m.base;
  console.log(sub === 'record'
    ? `● Ghi vào .mflow/mocks/${set}/ — chuyển tiếp tới ${target}`
    : `Server mock đang chạy (bộ đọc lại mỗi request, sửa file là có tác dụng ngay).`);
  console.log(`  Cho app dùng địa chỉ API: ${server.url(host, key)}`);
  console.log(`  (launch argument "${m.arg}"${p.app.platform === 'web' ? `, hoặc mở ${p.app.url ?? 'trang'}?mflow=1&${m.arg}=${encodeURIComponent(server.url(host, key))}` : ''})`);
  if (sub === 'serve') console.log(`  Gộp bộ: ${server.url(host, m.base)}+<bộ khác>`);
  console.log('Ctrl+C để dừng.');
  await new Promise((resolve) => process.once('SIGINT', resolve));
  await server.close();
  cleanup();
  if (sub === 'record') console.log(`\nĐã ghi ${server.recorded.length} API vào .mflow/mocks/${set}/.`);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
