// Dropdown có ô tìm. Danh sách ngắn thì dùng luôn <select> của trình duyệt.
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Bits.jsx';
import { plain } from './util.js';

const SHORT = 6; // tới chừng này lựa chọn thì nhìn một lượt là thấy, không cần tìm

/**
 * options: [{ value, label, detail?, img?, find? }]. `find` là chữ tìm thêm (id…), không hiện ra.
 * onChange nhận thẳng value. Tìm không cần gõ dấu.
 */
export default function Select({ value, options, onChange, label, className = '', placeholder = 'Gõ để tìm' }) {
  const [open, setOpen] = useState(false);
  const btn = useRef(null);
  if (options.length <= SHORT) {
    return (
      <select className={className} value={value} aria-label={label} onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value).value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  const cur = options.find((o) => o.value === value);
  const close = (focus) => { setOpen(false); if (focus) btn.current?.focus(); };
  return (
    <>
      <button ref={btn} type="button" className={`sel ${className}`} aria-label={label ? `${label}: ${cur?.label ?? ''}` : undefined} aria-haspopup="listbox" aria-expanded={open} title={cur?.label}
        onClick={() => setOpen(!open)} onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setOpen(true); } }}>
        <span>{cur?.label ?? value}</span>{Icon.chevron({ open: true })}
      </button>
      {open && createPortal(<List anchor={btn} value={value} options={options} label={label} placeholder={placeholder} onClose={close} onPick={(v) => { close(true); if (v !== value) onChange(v); }} />, document.body)}
    </>
  );
}

function List({ anchor, value, options, label, placeholder, onClose, onPick }) {
  const id = useId();
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const listRef = useRef(null);
  const input = useRef(null);
  const index = useMemo(() => options.map((o) => ({ o, label: plain(o.label), all: plain(`${o.label} ${o.detail ?? ''} ${o.find ?? ''}`) })), [options]);
  const words = plain(q).split(/\s+/).filter(Boolean);
  const list = index.filter((x) => words.every((w) => x.all.includes(w)))
    .sort((a, b) => (words.length ? Number(!a.label.startsWith(words[0])) - Number(!b.label.startsWith(words[0])) : 0)).map((x) => x.o);
  const at = Math.min(cur, Math.max(0, list.length - 1));

  // Mở xuống dưới; dưới chật hơn trên thì mở lên. Theo nút khi trang cuộn.
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(Math.max(r.width, options.some((o) => o.img) ? 400 : 280), window.innerWidth - 16);
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < 260 && above > below;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      setPos({ width, left, maxHeight: Math.min(380, up ? above : below), ...(up ? { bottom: window.innerHeight - r.top + 3 } : { top: r.bottom + 3 }) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor, options]);

  useEffect(() => {
    const out = (e) => { if (!box.current?.contains(e.target) && !anchor.current?.contains(e.target)) onClose(false); };
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('focusin', out);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('focusin', out); };
  });
  // Khung còn ẩn thì không focus được, nên chờ có vị trí.
  useEffect(() => { if (pos) input.current?.focus({ preventScroll: true }); }, [Boolean(pos)]);
  useEffect(() => { listRef.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at, q, Boolean(pos)]);

  // Bắt ở window để Esc chỉ đóng dropdown, không đóng luôn hộp thoại hay form chứa nó.
  useEffect(() => {
    const on = (e) => {
      if (e.isComposing) return;
      const n = list.length;
      const act = {
        Escape: () => onClose(true),
        Tab: () => onClose(true),
        Enter: () => { if (list[at]) onPick(list[at].value); },
        ArrowDown: () => n && setCur((at + 1) % n),
        ArrowUp: () => n && setCur((at - 1 + n) % n),
        PageDown: () => n && setCur(Math.min(n - 1, at + 8)),
        PageUp: () => n && setCur(Math.max(0, at - 8)),
      }[e.key];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  });

  return (
    <div ref={box} className="sel-pop" style={pos ?? { visibility: 'hidden' }} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <div className="sel-find">{Icon.search()}
        <input ref={input} type="text" value={q} spellCheck="false" autoComplete="off" placeholder={placeholder} role="combobox" aria-label={label ? `Tìm: ${label}` : 'Tìm'}
          aria-expanded="true" aria-controls={id} aria-activedescendant={list[at] ? `${id}-${at}` : undefined} onChange={(e) => { setQ(e.target.value); setCur(0); }} />
        {q && <span className="muted small">{list.length}</span>}
      </div>
      <div className="sel-list" id={id} role="listbox" aria-label={label} ref={listRef}>
        {list.map((o, k) => (
          <div key={o.value} id={`${id}-${k}`} role="option" aria-selected={o.value === value} className={`pal-item sel-item${k === at ? ' on' : ''}${o.img === undefined ? '' : ' has-img'}`} title={o.label}
            onPointerMove={() => k !== at && setCur(k)} onClick={() => onPick(o.value)}>
            {o.img !== undefined && <span className="sel-img">{o.img && <img src={o.img} alt="" loading="lazy" draggable="false" />}</span>}
            <span className="pal-label">{o.label}</span><span className="spacer" />{o.detail && <span className="pal-detail">{o.detail}</span>}
            {o.value === value && <span className="sel-tick" aria-hidden="true">✓</span>}
          </div>
        ))}
        {!list.length && <div className="pal-empty">Không có kết quả cho “{q}”.</div>}
      </div>
    </div>
  );
}
