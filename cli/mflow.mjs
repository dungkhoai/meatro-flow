#!/usr/bin/env node
// mflow: bản đồ màn hình + đường đi Maestro + ghi chú theo màn hình.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { NOTE_STATUSES, requireProject, setNoteStatus, addNote } from './lib/project.mjs';
import { buildFlow, findPath, pathToText } from './lib/path.mjs';
import { validate } from './lib/validate.mjs';
import { capture, openScreen } from './lib/maestro.mjs';
import { buildGraph, changedScreens } from './lib/graph.mjs';
import { serve } from './lib/serve.mjs';
import { nextTask, resolveTask, taskContext, taskToMarkdown } from './lib/task.mjs';

const KIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `mflow: bản đồ màn hình cho app native (Android/iOS) dùng Maestro

Cách dùng: mflow <lệnh> [tham số] [--dir <thư mục app>]

  init --platform android|ios --app-id <id> [--name <tên>] [--no-skill]
                               Tạo .mflow/ và cài Claude Code skill vào .claude/skills/
  validate [--code]            Kiểm tra screens.yaml; --code đối chiếu id trong source code
  path <màn>  [--yaml]         In đường đi tới màn hình (dạng chữ hoặc flow Maestro)
  open <màn>  [--device <id>]  Chạy app tới màn hình đó rồi dừng để thao tác tay
  capture <màn...> | --all | --changed [--base <git ref>] [--device <id>]
                               Chạy tới từng màn, chụp ảnh, so với ảnh cũ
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
  serve [--port 4600] [--host 127.0.0.1]
                               Mở web viewer xem sơ đồ các màn hình
`;

function main(argv) {
  const { values: o, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      platform: { type: 'string' },
      'app-id': { type: 'string' },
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
      host: { type: 'string' },
      json: { type: 'boolean' },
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
      const issues = validate(project(), { code: o.code });
      if (o.json) console.log(JSON.stringify({ ok: !issues.some((i) => i.level === 'error'), issues }, null, 2));
      else printIssues(issues);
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

    case 'open': return openScreen(project(), need(args[0], 'Cần tên màn hình: mflow open <màn>'), { device: o.device });

    case 'capture': {
      const p = project();
      let ids = args;
      if (o.all) ids = Object.keys(p.screens);
      if (o.changed) {
        ids = changedScreens(p, o.base);
        if (!ids.length) return console.log('Không có màn hình nào bị ảnh hưởng bởi thay đổi hiện tại.');
        console.log(`Màn bị ảnh hưởng: ${ids.join(', ')}`);
      }
      need(ids.length, 'Cần tên màn hình, --all hoặc --changed.');
      const log = console.log;
      if (o.json) console.log = console.error; // log tiến trình sang stderr, stdout chỉ còn JSON
      const results = capture(p, ids, { device: o.device, stdoutToStderr: o.json });
      console.log = log;
      if (o.json) {
        console.log(JSON.stringify({ ok: results.every((r) => r.ok), results }, null, 2));
        if (!results.every((r) => r.ok)) process.exitCode = 1;
        return;
      }
      const failed = results.filter((r) => !r.ok);
      const changed = results.filter((r) => r.changed);
      console.log(`\nXong: ${results.length - failed.length}/${results.length} màn, ${changed.length} màn có ảnh mới.`);
      if (failed.length) {
        console.log(`Lỗi: ${failed.map((r) => r.id).join(', ')}`);
        process.exitCode = 1;
      }
      return;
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

    case 'serve': {
      const p = project();
      return serve(p.root, { port: Number(o.port ?? 4600), host: o.host ?? '127.0.0.1' });
    }

    default:
      throw new Error(`Lệnh không hợp lệ: ${cmd}\n\n${HELP}`);
  }
}

function printIssues(issues) {
  if (!issues.length) return console.log('✓ Không có lỗi.');
  for (const i of issues) console.log(`${i.level === 'error' ? '✗ lỗi ' : '! cảnh báo'} ${i.screen ? `[${i.screen}] ` : ''}${i.message}`);
  const e = issues.filter((i) => i.level === 'error').length;
  console.log(`\n${e} lỗi, ${issues.length - e} cảnh báo.`);
}

function init(o) {
  const root = path.resolve(o.dir ?? process.cwd());
  const mflowDir = path.join(root, '.mflow');
  const platform = o.platform ?? 'android';
  if (!['android', 'ios'].includes(platform)) throw new Error('--platform phải là android hoặc ios.');
  const appId = o['app-id'] ?? 'com.example.app';
  const fill = (s) => s.replaceAll('__APP_ID__', appId).replaceAll('__PLATFORM__', platform).replaceAll('__APP_NAME__', o.name ?? path.basename(root));

  const tpl = path.join(KIT_DIR, 'templates');
  const files = [
    ['screens.yaml', 'screens.yaml'],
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

  if (!o['no-skill']) {
    const dst = path.join(root, '.claude', 'skills', 'meatro-flow');
    fs.cpSync(path.join(KIT_DIR, 'skill', 'meatro-flow'), dst, { recursive: true });
    console.log(`+ ${path.relative(root, dst)}/ (Claude Code skill)`);
  }
  console.log(`\nTiếp theo:
  1. Thêm SDK: ${platform === 'android' ? 'copy sdk/android/.../MeatroFlow.kt vào app' : 'thêm Swift package sdk/ios'} (xem README).
  2. Gắn mflowScreen("home") vào màn gốc, khai báo màn hình trong .mflow/screens.yaml.
  3. mflow validate --code, rồi mflow capture home.`);
}

try {
  main(process.argv.slice(2));
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
}
