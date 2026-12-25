import React, { useEffect, useRef, useState } from 'react';

// Gấp đôi cỡ hiện trên thẻ (điện thoại 160px, web 280px) để vẫn nét khi phóng to hoặc trên màn hình mật độ cao.
const WIDTH = { web: 560, phone: 320 };
const WORKERS = 2;
const done = new Map(); // khóa → object URL, hoặc URL gốc nếu không thu nhỏ được
const waiting = new Map(); // khóa → các hàm báo khi xong
const queue = [];
let idle = null;

function start() {
  idle = [];
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
  for (let i = 0; i < WORKERS; i++) idle.push(new Worker(new URL('./thumbWorker.js', import.meta.url), { type: 'module' }));
  for (const w of [...idle]) {
    w.onmessage = ({ data }) => { finish(data.id, data.blob ? URL.createObjectURL(data.blob) : null); idle.push(w); pump(); };
    w.onerror = () => { if (w.job) finish(w.job, null); w.terminate(); w.dead = true; pump(); };
  }
}
function finish(key, url) {
  if (!waiting.has(key)) return;
  const { src, subs } = waiting.get(key);
  waiting.delete(key);
  done.set(key, url ?? src);
  for (const f of subs) f(done.get(key));
}
const inView = (el) => { const r = el?.getBoundingClientRect(); return Boolean(r) && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight; };
/** Ảnh đang nằm trong tầm nhìn làm trước. */
function take() {
  const k = queue.findIndex((key) => inView(waiting.get(key)?.el.current));
  return queue.splice(Math.max(0, k), 1)[0];
}
function pump() {
  while (queue.length && idle.length) {
    const key = take(), job = waiting.get(key);
    if (!job) continue;
    if (!job.subs.size) { waiting.delete(key); continue; } // thẻ đã đóng trước khi tới lượt
    const w = idle.pop();
    w.job = key;
    w.postMessage({ id: key, url: new URL(job.src, document.baseURI).href, width: job.width });
  }
}
function request(key, src, width, el, cb) {
  if (!idle) start();
  if (!waiting.has(key)) { waiting.set(key, { src, width, el, subs: new Set() }); queue.push(key); }
  waiting.get(key).subs.add(cb);
  pump();
  return () => waiting.get(key)?.subs.delete(cb);
}

/** Ảnh thu nhỏ của một ảnh chụp. full: dùng ảnh gốc (đang phóng to), ảnh nhỏ vẫn hiện cho tới khi ảnh gốc tải xong. */
export default function Thumb({ src, alt = '', full = false }) {
  const width = document.body.dataset.platform === 'web' ? WIDTH.web : WIDTH.phone;
  const key = `${width}|${src}`;
  const [, redraw] = useState(0);
  const wait = useRef(null);
  const small = done.get(key);
  useEffect(() => (done.has(key) ? undefined : request(key, src, width, wait, () => redraw((n) => n + 1))), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const url = full && small ? src : small;
  return url ? <img src={url} alt={alt} loading={full ? 'lazy' : undefined} decoding="async" draggable="false" /> : <span ref={wait} className="thumb-wait" role="img" aria-label={alt} />;
}
