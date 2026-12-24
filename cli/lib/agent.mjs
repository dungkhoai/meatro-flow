// Trao đổi giữa agent (qua MCP) và người dùng (trên app/viewer), mỗi project một luồng tin.
//
//   message   người dùng nhắn agent, hoặc agent báo cho người dùng
//   task      người dùng giao một task (N-1) cho agent
//   question  agent hỏi, người dùng trả lời trên app
//   approval  agent xin chụp trên thiết bị (xóa dữ liệu app), người dùng chọn máy hoặc từ chối
//
// Tin của người dùng: new → delivered (agent đã nhận). Câu hỏi/xin phép: pending → answered | declined.
// Lưu ở <configDir>/agent/<project>.json để tắt app mở lại không mất việc đã giao.
import fs from 'node:fs';
import path from 'node:path';
import { configDir } from './registry.mjs';

const KEEP = 200;
const CLIENT_TTL = 10 * 60_000; // agent im lặng quá 10 phút thì coi như đã ngắt

export function createHub({ dir = path.join(configDir(), 'agent'), onEvent = () => {} } = {}) {
  const threads = new Map();
  const waiters = new Set();
  const clients = new Map(); // "<project>|<tên>" → { project, name, lastSeen, waiting }
  const allowed = new Map(); // project → máy được chụp không cần hỏi lại (chỉ trong phiên app này)

  const fileOf = (project) => path.join(dir, `${project}.json`);

  function thread(project) {
    let t = threads.get(project);
    if (!t) {
      try {
        const d = JSON.parse(fs.readFileSync(fileOf(project), 'utf8'));
        // Số job chỉ có nghĩa trong một phiên app.
        t = { seq: d.seq ?? 0, messages: (d.messages ?? []).map(({ job, ...m }) => m) };
      } catch {
        t = { seq: 0, messages: [] };
      }
      threads.set(project, t);
    }
    return t;
  }

  function save(project) {
    const t = thread(project);
    if (t.messages.length > KEEP) t.messages.splice(0, t.messages.length - KEEP);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${fileOf(project)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(t, null, 2) + '\n');
    fs.renameSync(tmp, fileOf(project));
    for (const w of [...waiters]) if (w.project === project) w.check();
  }

  const get = (project, id) => thread(project).messages.find((m) => m.id === id) ?? null;
  const need = (project, id) => {
    const m = get(project, id);
    if (!m) throw new Error(`Không có tin ${id}.`);
    return m;
  };

  function add(project, msg) {
    const t = thread(project);
    const m = { id: `M-${++t.seq}`, at: new Date().toISOString(), ...msg };
    t.messages.push(m);
    save(project);
    if (m.from === 'agent') onEvent({ type: 'agent-message', project, message: m });
    return m;
  }

  function update(project, id, patch) {
    const m = need(project, id);
    Object.assign(m, patch);
    save(project);
    return m;
  }

  /** Chờ tới khi check() trả về giá trị khác null, hết giờ (null), hoặc client ngắt kết nối (null). */
  function waitUntil(project, check, ms, signal) {
    const now = check();
    if (now || ms <= 0 || signal?.aborted) return Promise.resolve(now);
    return new Promise((resolve) => {
      const done = (v) => {
        clearTimeout(timer);
        waiters.delete(w);
        signal?.removeEventListener('abort', onAbort);
        resolve(v);
      };
      const onAbort = () => done(null);
      const w = { project, check: () => { const v = check(); if (v) done(v); } };
      const timer = setTimeout(() => done(null), ms);
      waiters.add(w);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  return {
    get,
    update,
    list: (project, limit = 100) => thread(project).messages.slice(-limit),

    /** Người dùng nhắn hoặc giao task cho agent. */
    send(project, { text = '', task = null, screen = null }) {
      const body = String(text ?? '').trim();
      if (!body && !task) throw new Error('Cần nội dung.');
      const dup = task && thread(project).messages.find((m) => m.kind === 'task' && m.task === task && m.status === 'new');
      if (dup) return dup;
      return add(project, { from: 'user', kind: task ? 'task' : 'message', text: body, ...(task ? { task } : {}), ...(screen ? { screen } : {}), status: 'new' });
    },

    /** Agent hỏi / xin phép / báo tin. */
    ask: (project, m) => add(project, { from: 'agent', status: 'pending', ...m }),
    notify: (project, m) => add(project, { from: 'agent', kind: 'message', ...m }),

    answer(project, id, { answer = null, decline = false }) {
      const m = need(project, id);
      if (m.status !== 'pending') throw new Error(`${id} đã được trả lời.`);
      const text = String(answer ?? '').trim();
      if (!decline && !text) throw new Error('Cần câu trả lời.');
      return update(project, id, { status: decline ? 'declined' : 'answered', answer: text || null, answeredAt: new Date().toISOString() });
    },

    /** Thu hồi tin chưa được agent nhận. */
    withdraw(project, id) {
      const m = need(project, id);
      if (m.from !== 'user' || m.status !== 'new') throw new Error('Agent đã nhận tin này, không thu hồi được.');
      return update(project, id, { status: 'withdrawn' });
    },

    waitAnswer: (project, id, ms, signal) => waitUntil(project, () => { const m = need(project, id); return m.status === 'pending' ? null : m; }, ms, signal),

    /** Lấy mọi tin mới của người dùng (đánh dấu đã nhận). Chưa có thì chờ. */
    async takeNew(project, ms, signal) {
      const fresh = () => { const l = thread(project).messages.filter((m) => m.from === 'user' && m.status === 'new'); return l.length ? l : null; };
      const list = await waitUntil(project, fresh, ms, signal);
      if (!list || signal?.aborted) return [];
      const taken = list.filter((m) => m.status === 'new'); // agent khác có thể vừa nhận trước
      for (const m of taken) Object.assign(m, { status: 'delivered', deliveredAt: new Date().toISOString() });
      if (taken.length) save(project);
      return taken;
    },

    pending: (project) => thread(project).messages.filter((m) => m.status === 'pending'),

    allow: { get: (p) => allowed.get(p) ?? null, set: (p, device) => allowed.set(p, device), clear: (p) => allowed.delete(p) },

    seen(project, name, waiting = false) {
      clients.set(`${project}|${name}`, { project, name, lastSeen: new Date().toISOString(), waiting });
    },
    clients(project = null) {
      const min = Date.now() - CLIENT_TTL;
      for (const [k, c] of clients) if (new Date(c.lastSeen).getTime() < min) clients.delete(k);
      return [...clients.values()].filter((c) => !project || c.project === project).map(({ project: p, ...c }) => (project ? c : { project: p, ...c }));
    },
  };
}
