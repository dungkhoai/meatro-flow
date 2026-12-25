import { useState } from 'react';

export const STATUS = { open: 'Mở', in_progress: 'Đang làm', review: 'Chờ kiểm tra', done: 'Xong' };
export const TYPES = { bug: 'Lỗi', design: 'Thiết kế', copy: 'Nội dung chữ', question: 'Câu hỏi' };
export const OPEN = new Set(['open', 'in_progress', 'review']);
export const ACTIVE = new Set(['open', 'in_progress']);

export const noteNum = (n) => String(n.id).replace(/^N-/, '');
export const regionStyle = (r) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
export const isStale = (note, screen) => Boolean(note.region && note.shot && screen.shot && !screen.shot.url.includes(`v=${note.shot}`));

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } },
};

/** Câu dán vào agent: agent tự lấy ngữ cảnh và ảnh cắt qua MCP hoặc CLI. */
export const agentPrompt = (n, s) =>
  `Sửa task ${n.id} ${s?.id ? `trên màn "${s.name}" (${s.id})` : 'khoanh trên ảnh EVD (chưa gắn màn)'}: ${n.text}\n` +
  `Lấy vị trí trong code và ảnh vùng cần sửa bằng tool get_task của MCP meatro-flow (hoặc \`mflow task ${n.id}\`), sửa xong thì resolve_task (hoặc \`mflow resolve ${n.id} "<đã sửa gì>"\`).`;

/** Clipboard API chỉ có trên https/localhost; mở qua IP LAN thì dùng cách cũ. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* thử cách cũ */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Lỗi không rõ'), { data });
  return data;
}

export const RUN_STATUS = { new: 'Mới', changed: 'Đổi', same: 'Giữ nguyên', failed: 'Lỗi' };

/** Giờ + ngày; chỉ ghi năm khi khác năm nay. */
export const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};
export const fmtPct = (r) => `${(r * 100).toFixed(r > 0 && r < 0.001 ? 3 : r < 0.1 ? 2 : 1)}%`;
export const runName = (r) => r?.label || r?.id || '';

/** Phiên bản lúc task được khoanh (theo hash ảnh), hoặc bản trước khi chụp lại. */
export function reportedVersion(note, screen) {
  const vs = screen?.shot?.versions ?? [];
  return (note.shot && vs.find((x) => x.hash === note.shot)) || (note.review?.from && vs.find((x) => x.v === note.review.from)) || null;
}

// ---------- định tuyến bằng hash: #/trang/phụ?s=màn ----------
/** Lựa chọn nhớ giữa các lần mở. */
export function useStored(key, first) {
  const [v, set] = useState(() => store.get(key) ?? first);
  return [v, (x) => { set(x); store.set(key, x); }];
}
export const NO_CAPTURE = 'Chế độ client không chụp lại được';

export const PAGES = ['flow', 'screens', 'tasks', 'runs', 'agent', 'qc', 'help', 'issues'];
export function parseRoute(hash = location.hash) {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  if (!h) return { page: 'flow', sub: null, screen: null };
  if (!h.startsWith('/')) return { page: 'flow', sub: null, screen: h }; // link cũ: #cart
  const [p, q = ''] = h.slice(1).split('?');
  const [page, sub = null] = p.split('/');
  const screen = new URLSearchParams(q).get('s');
  return { page: PAGES.includes(page) ? page : 'flow', sub, screen };
}
export const routeHash = ({ page, sub, screen }) => `#/${page}${sub ? `/${encodeURIComponent(sub)}` : ''}${screen ? `?s=${encodeURIComponent(screen)}` : ''}`;

/** Bỏ dấu và chữ hoa để tìm kiếm: "Giỏ hàng" → "gio hang". */
export const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
