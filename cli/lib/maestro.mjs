// Chạy Maestro: mở app tới một màn hình (open) hoặc chụp lại nhiều màn trong một lượt (capture).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { buildFlow, findPath, pathToText, planFlows, requiresOnPath, sessionKey, shellSubflows } from './path.mjs';
import { saveNotes, writeSnapshots } from './project.mjs';
import { diffVersions, migrateVersionNames, readFailure, readShots, recordShot, runArtifactsDir, saveRun, startRun } from './versions.mjs';

const NO_MAESTRO = 'Không tìm thấy lệnh "maestro". Cài theo https://maestro.dev rồi thử lại.';

function writeFlow(project, id, suffix, content) {
  const dir = path.join(project.generatedDir, 'paths');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.${suffix}.yaml`);
  fs.writeFileSync(file, content);
  return file;
}

export function openScreen(project, id, opts = {}) {
  const p = findPath(project, id);
  if (!p) throw new Error(`Màn "${id}" không có đường vào. Thêm action trỏ tới nó hoặc deepLink trong screens.yaml.`);
  console.log(`→ ${pathToText(project, p)}`);
  for (const name of shellSubflows(project, [p])) {
    const cmd = project.subflows[name].shell;
    console.log(`→ ${name}: ${cmd}`);
    const r = spawnSync(cmd, { cwd: project.root, shell: true, stdio: 'inherit', env: { ...process.env, MFLOW_DEVICES: opts.device ?? '' } });
    if (r.status !== 0) throw new Error(`subflows.${name} lỗi: ${cmd}`);
  }
  const file = writeFlow(project, id, 'open', buildFlow(project, p));
  const args = [...(opts.device ? ['--device', opts.device] : []), 'test', file];
  const res = spawnSync('maestro', args, { stdio: 'inherit' });
  if (res.error?.code === 'ENOENT') throw new Error(NO_MAESTRO);
  if (res.status !== 0) throw new Error(`Không tới được màn "${id}". Xem log Maestro ở trên: step lỗi là chuyển màn bị hỏng.`);
  console.log(`✓ App đang ở màn ${id}.`);
}

/** Thiết bị đang kết nối: Android qua adb, iOS simulator đang bật. */
export function detectDevices(platform) {
  try {
    if (platform === 'ios') {
      const data = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], { encoding: 'utf8' }));
      return Object.values(data.devices).flat().map((d) => d.udid);
    }
    return execFileSync('adb', ['devices'], { encoding: 'utf8' }).split('\n').slice(1)
      .map((l) => l.trim().split(/\s+/)).filter((x) => x[1] === 'device').map((x) => x[0]);
  } catch {
    return [];
  }
}

/**
 * Chạy một nhóm flow trong MỘT lần gọi Maestro (khởi động Maestro + driver chỉ một lần).
 * Trả về Promise<boolean> (true nếu mọi flow qua). `signal` để hủy.
 */
function maestroRunner(files, { device, headless, outputDir, onLog, signal }) {
  return new Promise((resolve, reject) => {
    const args = [...(device ? ['--device', device] : []), 'test', ...(headless ? ['--headless'] : []), '--test-output-dir', outputDir, ...files];
    const child = spawn('maestro', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const onAbort = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', onAbort, { once: true });
    let buf = '';
    const feed = (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) onLog?.(l);
    };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => reject(e.code === 'ENOENT' ? new Error(NO_MAESTRO) : e));
    child.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (buf.trim()) onLog?.(buf);
      resolve(code === 0);
    });
  });
}

/** Chia flow cho các làn chạy (thiết bị/worker): flow lâu nhất trước, vào làn đang rảnh nhất. */
function assignLanes(flows, laneCount) {
  const lanes = Array.from({ length: laneCount }, () => ({ flows: [], cost: 0 }));
  for (const f of [...flows].sort((a, b) => b.cost - a.cost)) {
    const lane = lanes.reduce((m, l) => (l.cost < m.cost ? l : m));
    lane.flows.push(f);
    lane.cost += f.cost;
  }
  return lanes.filter((l) => l.flows.length);
}

/**
 * Thứ tự flow trên một làn: các flow cùng khóa phiên (chỉ cần subflow keep như login) đứng liền nhau,
 * flow sau trong nhóm mở lại app không clearState và bỏ qua login. Trả về số flow dùng lại phiên.
 */
export function orderForSessions(project, laneFlows) {
  const key = new Map(laneFlows.map((f) => [f, sessionKey(project, f.path)]));
  const groups = new Map();
  for (const f of laneFlows) {
    const k = key.get(f) ?? `\0${groups.size}`; // flow không có khóa: nhóm riêng
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  laneFlows.splice(0, laneFlows.length, ...[...groups.values()].flat());
  let prev = null, reused = 0;
  for (const f of laneFlows) {
    const k = key.get(f);
    f.continueSession = k !== null && k === prev;
    if (f.continueSession) reused++;
    prev = k;
  }
  return reused;
}

function runShell(cmd, cwd, onLog, signal, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    const onAbort = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', onAbort, { once: true });
    const feed = (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onLog?.(l));
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => { onLog?.(e.message); resolve(false); });
    child.on('close', (code) => { signal?.removeEventListener('abort', onAbort); resolve(code === 0); });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Chụp lại các màn trong một lượt chạy.
 *
 * Nhanh nhất có thể trên một máy:
 *  - gộp màn dọc đường vào một flow (planFlows): 1 lần mở app chụp được nhiều màn;
 *  - mọi flow của một làn chạy trong một lần gọi Maestro;
 *  - ảnh được ghi ngay khi chụp xong (không chờ cả lượt), báo tiến độ qua onProgress.
 * Nhiều thiết bị (opts.devices) hoặc web (opts.workers, headless): các làn chạy song song.
 *
 * opts: { label, trigger, devices: [id], workers, build, runner, onLog(line, lane), onProgress(run), signal }
 * Trả về run (xem versions.mjs).
 */
export async function capture(project, ids, opts = {}) {
  const run = startRun(project, { trigger: opts.trigger, label: opts.label, device: opts.devices?.join(',') ?? null });
  const shots = readShots(project);
  fs.mkdirSync(project.shotsDir, { recursive: true });
  if (migrateVersionNames(project, shots)) writeSnapshots(project, shots); // tên file cũ vNNN-<hash>.png
  const log = opts.onLog ?? (() => {});
  const progress = () => opts.onProgress?.(run);
  let notesTouched = false;
  const { flows, skipped } = planFlows(project, ids);
  run.plan = { screens: [...new Set(ids)].length, flows: flows.length };
  run.pending = flows.flatMap((f) => f.screens);
  for (const s of skipped) run.results.push({ screen: s.screen, status: 'failed', error: s.error, ms: 0 });

  // Ước lượng thời gian mỗi flow: theo lần chạy trước của màn đích, hoặc theo số bước.
  for (const f of flows) f.cost = (shots[f.target] && opts.lastMs?.[f.target]) || 4000 + 2500 * (f.path.hops.length + f.screens.length);

  const web = project.app.platform === 'web';
  const laneDevices = opts.devices?.length ? opts.devices : [null];
  const laneCount = web ? Math.max(1, Math.min(opts.workers ?? 4, flows.length)) : laneDevices.length;
  const lanes = assignLanes(flows, laneCount);
  log(`Lượt ${run.id}: ${run.plan.screens} màn → ${flows.length} flow, ${lanes.length} làn chạy${run.git ? ` · ${run.git.branch}@${run.git.commit}${run.git.dirty ? '*' : ''}` : ''}`);
  progress();

  const finish = () => {
    run.pending = [];
    run.current = [];
    run.finishedAt = new Date().toISOString();
    try { fs.rmdirSync(path.dirname(runArtifactsDir(project, run, '_'))); } catch { /* còn output của màn lỗi */ }
    saveRun(project, run);
    if (notesTouched) saveNotes(project, project.notes);
    progress();
    return run;
  };

  if (opts.build && project.app.build && flows.length) {
    log(`Build & cài app: ${project.app.build}`);
    run.current = ['build'];
    progress();
    const ok = await runShell(project.app.build, project.root, (l) => log(l, 'build'), opts.signal);
    if (!ok) {
      for (const f of flows) for (const s of f.screens) run.results.push({ screen: s, status: 'failed', error: opts.signal?.aborted ? 'Đã hủy.' : `Build lỗi: ${project.app.build}`, ms: 0 });
      return finish();
    }
  }

  // Subflow shell (seed backend...): mỗi lệnh chạy một lần cho cả lượt, trước khi mở app.
  for (const name of shellSubflows(project, flows.map((f) => f.path))) {
    const cmd = project.subflows[name].shell;
    log(`Seed ${name}: ${cmd}`);
    run.current = [name];
    progress();
    const ok = await runShell(cmd, project.root, (l) => log(l, name), opts.signal, { MFLOW_DEVICES: laneDevices.filter(Boolean).join(','), MFLOW_RUN: run.id });
    if (ok) continue;
    const error = opts.signal?.aborted ? 'Đã hủy.' : `subflows.${name} lỗi: ${cmd}`;
    for (const f of flows.filter((x) => requiresOnPath(project, x.path).includes(name))) {
      for (const s of f.screens) run.results.push({ screen: s, status: 'failed', error, ms: 0, flow: f.target });
      run.pending = run.pending.filter((x) => !f.screens.includes(x));
      for (const l of lanes) l.flows = l.flows.filter((x) => x !== f);
    }
    if (opts.signal?.aborted) return finish();
  }
  run.current = [];

  const reused = lanes.reduce((t, l) => t + orderForSessions(project, l.flows), 0);
  run.plan.reusedSessions = reused;
  if (reused) {
    const keeps = [...new Set(flows.filter((f) => f.continueSession).flatMap((f) => requiresOnPath(project, f.path)).filter((r) => project.subflows[r]?.keep))];
    log(`Giữ phiên: ${reused} flow mở lại app không xóa dữ liệu, bỏ qua ${keeps.join(', ')}`);
  }

  const t0 = Date.now();
  const record = (screen, file, flow) => {
    const at = new Date().toISOString();
    const rec = recordShot(project, shots, screen, file, { run: run.id, commit: run.git?.commit ?? null, at });
    writeSnapshots(project, shots);
    if (rec.status === 'changed') {
      // Task đang mở của màn này chuyển sang "chờ kiểm tra" vì đã có ảnh mới.
      for (const n of project.notes) {
        if (n.screen === screen && (n.status === 'open' || n.status === 'in_progress')) {
          const rd = n.region ? diffVersions(project, screen, `v${rec.from}`, `v${rec.v}`, { image: false, regions: [n.region] }).regions?.[0] ?? null : null;
          n.status = 'review';
          n.updated = at.slice(0, 19) + 'Z';
          n.review = { run: run.id, from: rec.from, to: rec.v, ...(rd !== null ? { regionChanged: rd > 0.002 } : {}) };
          notesTouched = true;
        }
      }
    }
    const pct = rec.diff ? ` (${(rec.diff.ratio * 100).toFixed(2)}% pixel khác)` : '';
    log({ new: `✓ ${screen}: ảnh đầu tiên (v1)`, changed: `✓ ${screen}: v${rec.from} → v${rec.v}${pct}`, same: `✓ ${screen}: không đổi (v${rec.v})` }[rec.status]);
    run.results.push({ screen, status: rec.status, v: rec.v, from: rec.from, diff: rec.diff, ms: Date.now() - t0, flow: flow.target, ...(flow.retrying ? { retried: true } : {}) });
    run.pending = run.pending.filter((x) => x !== screen);
    progress();
  };

  await Promise.all(lanes.map(async (lane, k) => {
    if (!lane.flows.length) return;
    const device = web ? null : laneDevices[k];
    const tag = device ?? (web ? `web-${k + 1}` : 'máy');
    const out = path.join(path.dirname(runArtifactsDir(project, run, '_')), `lane-${k + 1}`);
    fs.mkdirSync(out, { recursive: true });
    const tmpOf = (f, s) => path.join(project.shotsDir, `.tmp-${run.id}-${f.target}-${s}`);
    // Mỗi làn một thư mục, file đánh số để Maestro chạy đúng thứ tự (cần cho giữ phiên).
    const flowDir = path.join(project.generatedDir, 'paths', `lane-${k + 1}`);
    fs.rmSync(flowDir, { recursive: true, force: true });
    fs.mkdirSync(flowDir, { recursive: true });
    const files = lane.flows.map((f, i) => {
      for (const s of f.screens) for (const x of [tmpOf(f, s), `${tmpOf(f, s)}.png`]) fs.rmSync(x, { force: true });
      const shotsAt = Object.fromEntries(f.screens.map((s) => [s, tmpOf(f, s)]));
      const file = path.join(flowDir, `${String(i + 1).padStart(2, '0')}-${f.target}.yaml`);
      fs.writeFileSync(file, buildFlow(project, f.path, { shots: shotsAt, name: `mflow-${f.target}`, continueSession: f.continueSession }));
      return file;
    });
    const done = new Set();
    // Ảnh nào chụp xong thì ghi luôn (chờ file đứng yên ~0.3s để chắc Maestro đã ghi xong).
    const sweep = (final = false) => {
      for (const f of lane.flows) for (const s of f.screens) {
        const key = `${f.target}/${s}`;
        if (done.has(key)) continue;
        const file = [`${tmpOf(f, s)}.png`, tmpOf(f, s)].find((x) => fs.existsSync(x));
        if (!file) continue;
        const st = fs.statSync(file);
        if (!final && (st.size === 0 || Date.now() - st.mtimeMs < 300)) continue;
        try { record(s, file, f); done.add(key); } catch (e) { if (final) { log(`✗ ${s}: ${e.message}`); done.add(key); } }
      }
    };
    // Flow đang chạy của làn: theo log Maestro (tên flow mflow-<màn>) hoặc flow đầu tiên còn màn chưa chụp.
    let active = null;
    const pendingOf = (f) => f.screens.filter((x) => !done.has(`${f.target}/${x}`));
    const updateCurrent = () => {
      if (!active || !pendingOf(active).length) active = lane.flows.find((f) => pendingOf(f).length) ?? null;
      lane.current = active ? pendingOf(active) : [];
      run.current = lanes.flatMap((l) => l.current ?? []);
    };
    const laneLog = (l) => {
      const hit = lane.flows.find((f) => l.includes(`mflow-${f.target}`) && pendingOf(f).length);
      if (hit && hit !== active) { active = hit; updateCurrent(); progress(); }
      log(l, lanes.length > 1 ? tag : undefined);
    };
    updateCurrent();
    const timer = setInterval(() => { sweep(false); updateCurrent(); }, 400);
    const runner = opts.runner ?? maestroRunner;
    const attempt = async (runFiles, runFlows, outputDir) => {
      try {
        return await runner(runFiles, { device, headless: web, outputDir, onLog: laneLog, signal: opts.signal }, { flows: runFlows, shotsAt: (f, s) => tmpOf(f, s) });
      } catch (e) {
        log(`✗ ${tag}: ${e.message}`);
        return false;
      } finally {
        await sleep(opts.runner ? 0 : 300);
        sweep(true);
      }
    };
    let ok = await attempt(files, lane.flows, out);
    // API chậm/chập chờn: chạy lại flow lỗi (mở app sạch), chỉ chụp các màn chưa có ảnh.
    let failOut = out;
    for (let i = 1; i <= (project.app.retries ?? 0) && !ok && !opts.signal?.aborted; i++) {
      const again = lane.flows.filter((f) => pendingOf(f).length);
      if (!again.length) break;
      log(`↻ Chạy lại ${again.length} flow lỗi (lần ${i}): ${again.map((f) => f.target).join(', ')}`, lanes.length > 1 ? tag : undefined);
      const retryFiles = again.map((f, j) => {
        const missing = pendingOf(f);
        for (const s of missing) for (const x of [tmpOf(f, s), `${tmpOf(f, s)}.png`]) fs.rmSync(x, { force: true });
        f.retrying = true;
        const file = path.join(flowDir, `retry${i}-${String(j + 1).padStart(2, '0')}-${f.target}.yaml`);
        fs.writeFileSync(file, buildFlow(project, f.path, { shots: Object.fromEntries(missing.map((s) => [s, tmpOf(f, s)])), name: `mflow-${f.target}` }));
        return file;
      });
      failOut = `${out}-retry${i}`;
      fs.mkdirSync(failOut, { recursive: true });
      ok = await attempt(retryFiles, again.map((f) => ({ ...f, screens: pendingOf(f) })), failOut);
    }
    clearInterval(timer);
    // Màn không có ảnh = flow dừng trước khi tới đó.
    for (const f of lane.flows) {
      const missing = f.screens.filter((s) => !done.has(`${f.target}/${s}`));
      if (!missing.length) continue;
      const failure = opts.signal?.aborted ? null : readFailure(project, f.retrying ? failOut : out, f.path, { match: f.target });
      const st = failure?.stuckAt;
      const where = !st ? ''
        : st.kind === 'tap' ? ` Kẹt khi bấm ${st.action} trên màn ${st.from}.`
        : st.kind === 'state' ? ` Tới màn ${st.from} rồi nhưng không vào được trạng thái "${st.action}" (một bước trong steps lỗi).`
        : st.kind === 'ready' ? ` Màn ${st.to} mở rồi nhưng dữ liệu chưa tải xong (không thấy ${st.ready}).`
        : ` Không thấy màn ${st.to}${st.action ? ` sau khi bấm ${st.action}` : ''}.`;
      for (const s of missing) {
        const error = opts.signal?.aborted ? 'Đã hủy.' : `Maestro dừng giữa đường.${where}`;
        log(`✗ ${s}: ${error}`);
        run.results.push({ screen: s, status: 'failed', error, failure, path: pathToText(project, findPath(project, s)), ms: Date.now() - t0, flow: f.target, ...(f.retrying ? { retried: true } : {}) });
      }
      run.pending = run.pending.filter((x) => !missing.includes(x));
    }
    lane.current = [];
    run.current = lanes.flatMap((l) => l.current ?? []);
    if (ok || !lane.flows.some((f) => f.screens.some((s) => !done.has(`${f.target}/${s}`)))) {
      for (const d of fs.readdirSync(path.dirname(out)).filter((x) => x === path.basename(out) || x.startsWith(`${path.basename(out)}-retry`))) {
        fs.rmSync(path.join(path.dirname(out), d), { recursive: true, force: true });
      }
    } else if (failOut !== out) fs.rmSync(out, { recursive: true, force: true }); // lỗi cuối nằm ở lần chạy lại
    progress();
  }));

  if (opts.signal?.aborted) run.cancelled = true;
  return finish();
}
