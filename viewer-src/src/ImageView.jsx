// Xem ảnh lớn ngay trong app. items: [{ key, url, title, note? }], ←/→ để qua ảnh khác, Esc để đóng.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Bits.jsx';

export default function ImageView({ items, start, onClose }) {
  const [key, setKey] = useState(start);
  const [full, setFull] = useState(false); // cỡ thật, cuộn để xem
  const at = Math.max(0, items.findIndex((x) => x.key === key));
  const x = items[at];
  const step = (d) => { if (items[at + d]) { setKey(items[at + d].key); setFull(false); } };
  const ref = useRef(null);
  const back = useRef(document.activeElement);
  useEffect(() => { ref.current?.focus(); return () => back.current?.focus?.(); }, []);
  useEffect(() => {
    const on = (e) => {
      const act = { Escape: onClose, ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key];
      if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  });
  if (!x) return null;
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal imgv" role="dialog" aria-modal="true" aria-label={x.title} tabIndex={-1} ref={ref}>
        <div className="imgv-head">
          <b title={x.title}>{x.title}</b><span className="spacer" />
          {items.length > 1 && <>
            <button type="button" className="icon-btn flip" aria-label="Ảnh trước" title="Ảnh trước (←)" disabled={!at} onClick={() => step(-1)}>{Icon.chevron()}</button>
            <span className="muted small">{at + 1}/{items.length}</span>
            <button type="button" className="icon-btn" aria-label="Ảnh sau" title="Ảnh sau (→)" disabled={at === items.length - 1} onClick={() => step(1)}>{Icon.chevron()}</button>
          </>}
          <button type="button" className="icon-btn" aria-label="Đóng" title="Đóng (Esc)" onClick={onClose}>{Icon.close()}</button>
        </div>
        <div className={`imgv-body${full ? ' full' : ''}`}><img key={x.key} src={x.url} alt={x.title} draggable="false" title={full ? 'Bấm để thu vừa khung' : 'Bấm để xem cỡ thật'} onClick={() => setFull(!full)} /></div>
        {x.note && <div className="imgv-note small">{x.note}</div>}
      </div>
    </div>
  );
}
