// Dùng chung cho trang EVD: tải file lên, gom nhóm, trạng thái của một ảnh.
import { useEffect, useRef, useState } from 'react';
import { fmtTime } from './util.js';

export const ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.mp4,.m4v,.mov,.webm';
export const imageUrl = (e) => `qc/files/${encodeURIComponent(e.file)}`;
export const fmtSec = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Gửi một file lên server, có tiến độ (video có thể nặng hàng trăm MB). */
export function upload(file, params, onProgress) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ''));
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `api/qc?${q}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onerror = () => reject(new Error('Mất kết nối khi tải lên.'));
    x.onload = () => {
      let data = {};
      try { data = JSON.parse(x.responseText); } catch { /* server trả về không phải JSON */ }
      if (x.status < 300) resolve(data); else reject(new Error(data.error ?? `Lỗi ${x.status}`));
    };
    x.send(file);
  });
}

/** Bắt file kéo thả vào cửa sổ và ảnh dán bằng Ctrl+V. Trả về true khi đang kéo file ở trên cửa sổ. */
export function useDropFiles(onFiles) {
  const [over, setOver] = useState(false);
  const cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    let depth = 0;
    const has = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e) => { if (has(e)) { e.preventDefault(); depth++; setOver(true); } };
    const move = (e) => { if (has(e)) e.preventDefault(); };
    const leave = (e) => { if (has(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const drop = (e) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); const f = [...e.dataTransfer.files]; if (f.length) cb.current(f); };
    const paste = (e) => {
      const f = [...(e.clipboardData?.files ?? [])];
      if (!f.length) return;
      e.preventDefault();
      cb.current(f.map((x) => (x.name === 'image.png' ? new File([x], `anh-dan-${new Date().toTimeString().slice(0, 8).replaceAll(':', '')}.png`, { type: x.type }) : x)));
    };
    const on = [['dragenter', enter], ['dragover', move], ['dragleave', leave], ['drop', drop], ['paste', paste]];
    for (const [n, f] of on) window.addEventListener(n, f);
    return () => { for (const [n, f] of on) window.removeEventListener(n, f); };
  }, []);
  return over;
}

/** Tình trạng của ảnh theo các task khoanh trên nó. */
const STATE = { open: 'Còn lỗi', review: 'Chờ kiểm tra', done: 'Đã xong', none: 'Chưa có lỗi' };
export function stateOf(notes) {
  if (!notes.length) return 'none';
  if (notes.some((n) => n.status === 'open' || n.status === 'in_progress')) return 'open';
  return notes.some((n) => n.status === 'review') ? 'review' : 'done';
}

export const GROUPS = { version: 'Bản build', screen: 'Màn hình', state: 'Tình trạng', day: 'Ngày thêm', author: 'Người thêm' };

/** Gom ảnh theo cách đang chọn. Nhóm có ảnh mới nhất lên đầu; ảnh trong nhóm theo thứ tự thêm. */
export function groupImages(images, notesOf, by, byId) {
  const m = new Map();
  for (const e of images) {
    const key = by === 'version' ? e.version ?? '' : by === 'screen' ? e.screen ?? '' : by === 'state' ? stateOf(notesOf[e.id] ?? []) : by === 'author' ? e.author ?? '' : new Date(e.added).toLocaleDateString('vi-VN');
    if (!m.has(key)) m.set(key, []);
    m.get(key).push(e);
  }
  const label = (k) => (by === 'version' ? k || 'Chưa ghi bản build' : by === 'screen' ? (k ? byId[k]?.name ?? k : 'Chưa gắn màn') : by === 'state' ? STATE[k] : k || 'Không rõ');
  const list = [...m].map(([key, items]) => ({ key, label: label(key), items, last: items.reduce((t, e) => (e.added > t ? e.added : t), '') }));
  const order = Object.keys(STATE);
  return list.sort((a, b) => (by === 'state' ? order.indexOf(a.key) - order.indexOf(b.key) : b.last.localeCompare(a.last)));
}
export const lastAdded = (g) => fmtTime(g.last);
