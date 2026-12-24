// Hàng đợi job chụp ảnh cho `mflow serve --jobs`: viewer bấm "Chụp lại", hoặc tự chụp khi sửa code (--watch).
//
// - Mỗi lúc chỉ chạy một job (app native chạy trên một máy; nhiều máy/web thì job tự chia làn song song).
// - Gộp yêu cầu: màn đã có trong job đang chờ thì không thêm job mới; màn đang được chụp ở job đang chạy
//   thì bỏ qua. Job nhỏ (người bấm chụp vài màn) được chạy trước job lớn.
// - Danh sách màn của job "stale"/"all" được tính lúc job bắt đầu, để luôn chụp theo code mới nhất.
import fs from 'node:fs';
import path from 'node:path';
import { loadProject } from './project.mjs';
import { capture, detectDevices } from './maestro.mjs';
import { staleScreens } from './graph.mjs';
import { findPath } from './path.mjs';

const MODE_LABEL = { screens: 'Chụp lại màn đã chọn', stale: 'Chụp màn cần chụp lại', all: 'Chụp lại tất cả' };

/**
 * Khóa dùng chung giữa các hàng đợi (nhiều project trên một server cùng điều khiển một thiết bị):
 * mỗi lúc chỉ một job chạy, job khác chờ theo thứ tự.
 */
export function createLock() {
  let holder = null;
  const waiters = [];
  return {
    get holder() { return holder; },
    acquire(who) {
      if (!holder) { holder = who; return Promise.resolve(); }
      return new Promise((resolve) => waiters.push({ who, resolve }));
    },
    release() {
      const n = waiters.shift();
      holder = n?.who ?? null;
      n?.resolve();
    },
  };
}

export function createJobQueue(root, { devices = null, workers = null, watch = false, log = console.log, runner = undefined, lock = null, name = null } = {}) {
  const jobs = [];
  let seq = 0;
  let running = null;

  const pub = (j) => ({
    id: j.id, mode: j.mode, label: j.label, source: j.source, build: j.build, status: j.status, screens: j.screens,
    createdAt: j.createdAt, startedAt: j.startedAt, finishedAt: j.finishedAt, error: j.error, runId: j.runId,
    devices: j.devices ?? null, progress: j.progress, pending: j.pending ?? null, waitingFor: j.waitingFor ?? null, log: j.log.slice(-60),
  });

  const resolveScreens = (project, j) => {
    if (j.mode === 'all') return Object.keys(project.screens).filter((id) => findPath(project, id));
    if (j.mode === 'stale') return [...new Set([...Object.keys(staleScreens(project)), ...(j.extra ?? []).filter((id) => project.screens[id])])];
    return j.screens.filter((id) => project.screens[id]);
  };

  async function runNext() {
    if (running) return;
    const next = jobs.filter((j) => j.status === 'queued').sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt))[0];
    if (!next) return;
    running = next;
    const j = next;
    if (lock) {
      // Project khác đang chụp: chờ tới lượt (job vẫn ở trạng thái chờ, hủy được).
      if (lock.holder) j.waitingFor = lock.holder;
      await lock.acquire(name ?? root);
      delete j.waitingFor;
      if (j.status !== 'queued') { lock.release(); running = null; setImmediate(runNext); return; }
    }
    j.status = 'running';
    j.startedAt = new Date().toISOString();
    j.controller = new AbortController();
    try {
      const project = loadProject(root);
      const ids = resolveScreens(project, j);
      j.screens = ids;
      if (!ids.length) {
        j.status = 'done';
        j.log.push('Không có màn nào cần chụp.');
        return;
      }
      const devs = j.devices ?? (devices === 'auto' ? detectDevices(project.app.platform) : devices);
      j.progress = { total: ids.length, done: 0, failed: 0, current: [], flows: 0 };
      const names = ids.slice(0, 3).map((id) => project.screens[id].name).join(', ') + (ids.length > 3 ? ` +${ids.length - 3}` : '');
      const run = await capture(project, ids, {
        label: j.label ?? (j.mode === 'screens' ? `Chụp lại: ${names}` : `${MODE_LABEL[j.mode]} (${ids.length} màn)`), trigger: `job ${j.id} · ${MODE_LABEL[j.mode]}`, devices: devs?.length ? devs : null, workers, build: j.build,
        signal: j.controller.signal, runner,
        onLog: (line, lane) => { j.log.push(lane ? `[${lane}] ${line}` : line); if (j.log.length > 400) j.log.splice(0, j.log.length - 400); },
        onProgress: (r) => {
          j.runId = r.id;
          j.pending = r.pending ?? [];
          j.progress = {
            total: r.plan?.screens ?? ids.length, flows: r.plan?.flows ?? 0,
            done: r.results.filter((x) => x.status !== 'failed').length,
            failed: r.results.filter((x) => x.status === 'failed').length,
            current: (r.current ?? []).filter((x) => r.pending?.includes(x) || x === 'build'),
          };
        },
      });
      j.runId = run.id;
      j.status = run.cancelled ? 'cancelled' : 'done';
    } catch (e) {
      j.status = 'failed';
      j.error = e.message;
      j.log.push(`✗ ${e.message}`);
    } finally {
      j.finishedAt = new Date().toISOString();
      delete j.controller;
      running = null;
      lock?.release();
      // Giữ 20 job gần nhất.
      const old = jobs.filter((x) => ['done', 'failed', 'cancelled'].includes(x.status));
      for (const x of old.slice(0, Math.max(0, old.length - 20))) jobs.splice(jobs.indexOf(x), 1);
      setImmediate(runNext);
    }
  }

  /**
   * req: { mode: 'screens'|'stale'|'all', screens?: [id], label?, build?, source?, devices?: [id máy] }
   * Trả về { job, merged: bool, skipped: [id] }.
   */
  function enqueue(req) {
    const mode = ['screens', 'stale', 'all'].includes(req.mode) ? req.mode : 'screens';
    const project = loadProject(root);
    let screens = mode === 'screens' ? [...new Set(req.screens ?? [])] : null;
    if (mode === 'screens') {
      const bad = screens.filter((id) => !project.screens[id]);
      if (bad.length) throw new Error(`Không có màn: ${bad.join(', ')}`);
      if (!screens.length) throw new Error('Cần ít nhất một màn.');
    }
    const build = Boolean(req.build && project.app.build);
    const devs = Array.isArray(req.devices) && req.devices.length ? req.devices.map(String) : null;
    const sameDevs = (j) => (j.devices ?? []).join() === (devs ?? []).join();
    // Màn còn chờ chụp trong job đang chạy (cùng bản build) thì không cần thêm lần nữa.
    let skipped = [];
    if (mode === 'screens' && running && !build && !running.build && sameDevs(running)) {
      const pending = new Set(running.pending ?? []);
      skipped = screens.filter((id) => pending.has(id));
      screens = screens.filter((id) => !pending.has(id));
      if (!screens.length) return { job: pub(running), merged: true, skipped };
    }
    const queued = jobs.find((j) => j.status === 'queued' && j.build === build && sameDevs(j));
    if (queued) {
      if (queued.mode === 'all' || mode === 'all') { queued.mode = 'all'; queued.screens = null; }
      else if (queued.mode === 'stale' || mode === 'stale') {
        queued.mode = 'stale';
        queued.extra = [...new Set([...(queued.extra ?? []), ...(queued.screens ?? []), ...(screens ?? [])])];
        queued.screens = null;
      } else queued.screens = [...new Set([...queued.screens, ...screens])];
      queued.priority = Math.min(queued.priority, priorityOf(mode, screens));
      queued.label = queued.label ?? req.label ?? null;
      return { job: pub(queued), merged: true, skipped };
    }
    const job = {
      id: `J-${++seq}`, mode, screens, label: req.label || null, build, devices: devs, source: req.source ?? 'viewer',
      status: 'queued', priority: priorityOf(mode, screens), createdAt: new Date().toISOString(), log: [], progress: null,
    };
    jobs.push(job);
    setImmediate(runNext);
    return { job: pub(job), merged: false, skipped };
  }

  const priorityOf = (mode, screens) => (mode === 'screens' && screens.length <= 3 ? 0 : mode === 'all' ? 2 : 1);

  function cancel(id) {
    const j = jobs.find((x) => x.id === id);
    if (!j) throw new Error(`Không có job ${id}.`);
    if (j.status === 'queued') { j.status = 'cancelled'; j.finishedAt = new Date().toISOString(); }
    else if (j.status === 'running') j.controller?.abort();
    return pub(j);
  }

  // Tự chụp khi sửa code: theo dõi thư mục chứa file của các màn, gom thay đổi trong 4 giây.
  const watchers = [];
  if (watch) {
    const project = loadProject(root);
    const files = new Set(Object.values(project.screens).flatMap((s) => s.files.map((f) => path.resolve(root, f))));
    const dirs = new Set([...files].map((f) => path.dirname(f)).filter((d) => fs.existsSync(d)));
    let timer = null;
    for (const d of dirs) {
      try {
        watchers.push(fs.watch(d, (ev, name) => {
          if (!name || !files.has(path.join(d, String(name)))) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            const { job, merged } = enqueue({ mode: 'stale', build: true, source: 'watch', label: 'Tự chụp sau khi sửa code' });
            log(`[watch]${name ? ` ${name}:` : ''} code đổi → ${merged ? 'gộp vào' : 'tạo'} ${job.id}`);
          }, 4000);
        }));
      } catch { /* thư mục không theo dõi được */ }
    }
    log(`[watch]${name ? ` ${name}:` : ''} theo dõi ${files.size} file trong ${dirs.size} thư mục`);
  }

  return {
    enqueue,
    cancel,
    list: () => jobs.slice().reverse().map(pub),
    get: (id) => { const j = jobs.find((x) => x.id === id); return j ? pub(j) : null; },
    close: () => watchers.forEach((w) => w.close()),
  };
}
