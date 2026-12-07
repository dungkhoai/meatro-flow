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

/** Câu dán vào Claude Code: agent tự chạy mflow task để lấy ngữ cảnh và ảnh cắt. */
export const agentPrompt = (n, s) =>
  `Sửa task ${n.id} trên màn "${s.name}" (${s.id}): ${n.text}\n` +
  `Chạy \`mflow task ${n.id}\` để lấy vị trí trong code và ảnh vùng cần sửa, sửa xong thì \`mflow resolve ${n.id} "<đã sửa gì>"\`.`;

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
  if (!res.ok) throw new Error(data.error ?? 'Lỗi không rõ');
  return data;
}
