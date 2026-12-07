// Chạy Maestro: mở app tới một màn hình (open) hoặc tới đó rồi chụp ảnh (capture).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { buildFlow, findPath, pathToText } from './path.mjs';
import { readSnapshots, saveNotes, writeSnapshots } from './project.mjs';

function runMaestro(flowFile, { device, stdoutToStderr } = {}) {
  const args = [...(device ? ['--device', device] : []), 'test', flowFile];
  const res = spawnSync('maestro', args, { stdio: stdoutToStderr ? ['inherit', 2, 2] : 'inherit' });
  if (res.error?.code === 'ENOENT') {
    throw new Error('Không tìm thấy lệnh "maestro". Cài theo https://maestro.dev rồi thử lại.');
  }
  return res.status === 0;
}

function writeFlow(project, id, suffix, content) {
  const dir = path.join(project.generatedDir, 'paths');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.${suffix}.yaml`);
  fs.writeFileSync(file, content);
  return file;
}

function resolvePath(project, id) {
  const p = findPath(project, id);
  if (!p) throw new Error(`Màn "${id}" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong screens.yaml.`);
  return p;
}

export function openScreen(project, id, opts = {}) {
  const p = resolvePath(project, id);
  console.log(`→ ${pathToText(project, p)}`);
  const file = writeFlow(project, id, 'open', buildFlow(project, p));
  if (!runMaestro(file, opts)) throw new Error(`Không tới được màn "${id}". Xem log Maestro ở trên: step lỗi là chuyển màn bị hỏng.`);
  console.log(`✓ App đang ở màn ${id}.`);
}

const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);

/** Chụp lại các màn hình. Trả về [{id, ok, changed, error}]. */
export function capture(project, ids, opts = {}) {
  const results = [];
  const snapshots = readSnapshots(project);
  const historyDir = path.join(project.shotsDir, 'history');
  fs.mkdirSync(historyDir, { recursive: true });
  let notesTouched = false;

  for (const id of ids) {
    try {
      const p = resolvePath(project, id);
      console.log(`\n=== ${id}: ${pathToText(project, p)}`);
      const tmp = path.join(project.shotsDir, `.tmp-${id}`);
      for (const f of [tmp, `${tmp}.png`]) fs.rmSync(f, { force: true });
      const file = writeFlow(project, id, 'capture', buildFlow(project, p, { screenshot: tmp }));
      if (!runMaestro(file, opts)) throw new Error('Maestro dừng giữa đường. Step lỗi là chuyển màn bị hỏng.');

      const shot = [`${tmp}.png`, tmp].find((f) => fs.existsSync(f));
      if (!shot) throw new Error('Maestro chạy xong nhưng không thấy file ảnh.');

      const finalFile = path.join(project.shotsDir, `${id}.png`);
      const hash = sha1(shot);
      const prev = snapshots[id];
      const changed = !prev || prev.hash !== hash || !fs.existsSync(finalFile);
      const capturedAt = new Date().toISOString();

      if (!changed) {
        fs.rmSync(shot);
        snapshots[id] = { ...prev, checkedAt: capturedAt, changed: false };
      } else {
        const history = prev?.history ?? [];
        if (prev && fs.existsSync(finalFile)) {
          const old = `history/${id}-${stamp()}.png`;
          fs.renameSync(finalFile, path.join(project.shotsDir, old));
          history.unshift({ file: old, hash: prev.hash, capturedAt: prev.capturedAt });
        }
        fs.renameSync(shot, finalFile);
        snapshots[id] = { file: `${id}.png`, hash, capturedAt, changed: Boolean(prev), history: history.slice(0, 20) };

        // Task đang mở của màn này chuyển sang "chờ kiểm tra" vì đã có ảnh mới.
        for (const n of project.notes) {
          if (n.screen === id && (n.status === 'open' || n.status === 'in_progress')) {
            n.status = 'review';
            n.updated = capturedAt.slice(0, 19) + 'Z';
            notesTouched = true;
          }
        }
      }
      writeSnapshots(project, snapshots);
      console.log(changed ? (prev ? '✓ Ảnh đã thay đổi so với lần trước.' : '✓ Ảnh đầu tiên của màn này.') : '✓ Ảnh không đổi.');
      results.push({ id, ok: true, changed });
    } catch (e) {
      console.error(`✗ ${id}: ${e.message}`);
      results.push({ id, ok: false, error: e.message });
    }
  }
  if (notesTouched) saveNotes(project, project.notes);
  return results;
}
