// Khung app theo bố cục quen thuộc của trình soạn code: thanh tiêu đề + ô lệnh, thanh hoạt động, thanh bên,
// panel dưới (vấn đề, output) và thanh trạng thái. Nội dung từng trang nằm ở pages/.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Bits.jsx';
import { THEMES, setTheme, useThemeChoice } from './theme.js';
import { plain, store } from './util.js';

const mod = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
export const KEYS = { palette: `${mod}P`, commands: `${mod}Shift+P`, side: `${mod}B`, panel: `${mod}J` };

/** Kích thước/ẩn hiện của một vùng, nhớ giữa các lần mở. */
export function usePane(name, size, open = true) {
  const [s, set] = useState(() => { try { return { size, open, ...JSON.parse(store.get(`mflow.pane.${name}`) ?? '{}') }; } catch { return { size, open }; } });
  useEffect(() => { store.set(`mflow.pane.${name}`, JSON.stringify(s)); }, [name, s]);
  return { ...s, setSize: (v) => set((x) => ({ ...x, size: v })), setOpen: (v) => set((x) => ({ ...x, open: typeof v === 'function' ? v(x.open) : v })) };
}

/** Mép kéo để đổi kích thước. edge: vùng nằm bên nào của mép ('left' | 'right' | 'bottom'). */
export function Resizer({ pane, edge, min, max, label }) {
  const drag = useRef(null);
  const vertical = edge === 'bottom';
  const dir = edge === 'left' ? 1 : -1;
  const clamp = (v) => Math.round(Math.min(max, Math.max(min, v)));
  const at = (e) => (vertical ? e.clientY : e.clientX);
  return (
    <div className={`resizer${vertical ? ' h' : ''}`} role="separator" aria-label={label} aria-orientation={vertical ? 'horizontal' : 'vertical'} aria-valuenow={pane.size} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
      onPointerDown={(e) => { drag.current = { at: at(e), size: pane.size }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (drag.current) pane.setSize(clamp(drag.current.size + dir * (at(e) - drag.current.at))); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onKeyDown={(e) => { const k = { ArrowLeft: -16, ArrowRight: 16, ArrowUp: -16, ArrowDown: 16 }[e.key]; if (k) { e.preventDefault(); pane.setSize(clamp(pane.size + dir * k)); } }} />
  );
}

export function TitleBar({ title, onPalette, children }) {
  return (
    <header className="titlebar">
      <span className="tb-side">{Icon.logo()}</span>
      <button type="button" className="tb-command" onClick={() => onPalette('')} title={`Tìm màn, task, lệnh (${KEYS.palette})`}>
        {Icon.search()}<span>{title}</span><kbd>{KEYS.palette}</kbd>
      </button>
      <span className="tb-side end">{children}</span>
    </header>
  );
}

export const TbButton = ({ icon, label, on, onClick }) => <button type="button" className={`icon-btn${on ? ' on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={onClick}>{icon()}</button>;

export function ActivityBar({ items, active, onPick, bottom }) {
  const item = (n) => (
    <button key={n.key} type="button" className={`act${active === n.key ? ' on' : ''}`} title={n.hint ?? n.label} aria-label={n.badge ? `${n.label}, ${n.badge}` : n.label} aria-current={active === n.key ? 'page' : undefined} onClick={() => (n.run ? n.run() : onPick(n.key))}>
      {n.icon()}<span className="act-label">{n.label}</span>
      {n.badge ? <span className={`act-badge${n.bad ? ' bad' : ''}`}>{n.badge > 99 ? '99+' : n.badge}</span> : null}
    </button>
  );
  return <nav className="activity" aria-label="Các trang">{items.map(item)}<span className="spacer" />{bottom.map(item)}</nav>;
}

/** Một mục đóng mở được trong thanh bên. */
export function Section({ title, count, children, id, actions }) {
  const [open, setOpen] = useState(() => store.get(`mflow.sec.${id}`) !== '0');
  const toggle = () => { store.set(`mflow.sec.${id}`, open ? '0' : '1'); setOpen(!open); };
  return (
    <section className="sec">
      <div className="sec-head">
        <button type="button" aria-expanded={open} onClick={toggle}>{Icon.chevron({ open })}<span>{title}</span>{count > 0 && <span className="count">{count}</span>}</button>
        {actions}
      </div>
      {open && <div className="sec-body">{children}</div>}
    </section>
  );
}

/** Mũi tên lên/xuống để đi qua các dòng trong danh sách/cây. */
export function rowKeys(e) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...e.currentTarget.querySelectorAll('.row-btn')];
  const i = rows.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
}

// ---------- ô lệnh ----------

/**
 * items: [{ id, kind, label, detail, icon, keys, command, run }]. Gõ ">" để chỉ hiện lệnh. Tìm không cần gõ dấu.
 */
export function Palette({ items, initial = '', onClose }) {
  const [q, setQ] = useState(initial);
  const [cur, setCur] = useState(0);
  const listRef = useRef(null);
  const back = useRef(document.activeElement);
  const commands = q.startsWith('>');
  const words = plain(commands ? q.slice(1) : q).split(/\s+/).filter(Boolean);
  const index = useMemo(() => items.map((i) => ({ i, label: plain(i.label), all: plain(`${i.label} ${i.detail ?? ''} ${i.kind}`) })), [items]);
  const list = index
    .filter((x) => (commands ? x.i.command : words.length || !x.i.command) && words.every((w) => x.all.includes(w)))
    .sort((a, b) => (words.length ? Number(!a.label.startsWith(words[0])) - Number(!b.label.startsWith(words[0])) : 0))
    .slice(0, 60).map((x) => x.i);
  const at = Math.min(cur, Math.max(0, list.length - 1));

  const close = () => { onClose(); back.current?.focus?.(); };
  const pick = (i) => { onClose(); i?.run(); };
  useEffect(() => { listRef.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur(list.length ? (at + 1) % list.length : 0); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCur(list.length ? (at - 1 + list.length) % list.length : 0); }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (list[at]) pick(list[at]); }
    if (e.key === 'Tab') e.preventDefault();
  };
  return (
    <div className="palette-back" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette" role="dialog" aria-label="Tìm nhanh" onKeyDown={onKeyDown}>
        <input autoFocus type="text" value={q} spellCheck="false" autoComplete="off" placeholder="Tìm màn, task, project. Gõ > để chạy lệnh" aria-label="Tìm nhanh"
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={list[at] ? `pal-${at}` : undefined}
          onChange={(e) => { setQ(e.target.value); setCur(0); }} />
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {list.map((i, k) => (
            <div key={i.id} id={`pal-${k}`} role="option" aria-selected={k === at} className={`pal-item${k === at ? ' on' : ''}`} onPointerMove={() => k !== at && setCur(k)} onClick={() => pick(i)}>
              {i.icon?.()}<span className="pal-label">{i.label}</span>{i.detail && <span className="pal-detail">{i.detail}</span>}
              <span className="spacer" />{i.keys ? <kbd>{i.keys}</kbd> : <span className="pal-kind">{i.kind}</span>}
            </div>
          ))}
          {!list.length && <div className="pal-empty">Không có kết quả.</div>}
        </div>
      </div>
    </div>
  );
}

/** Phím tắt chung. handlers: { palette(initial), side(), panel() } */
export function useShortcuts(handlers) {
  const h = useRef(handlers);
  h.current = handlers;
  useEffect(() => {
    const on = (e) => {
      if (e.key === 'F1') { e.preventDefault(); h.current.palette('>'); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const run = { p: () => h.current.palette(e.shiftKey ? '>' : ''), b: !e.shiftKey && h.current.side, j: !e.shiftKey && h.current.panel }[k];
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}

export const themeCommands = () => Object.entries(THEMES).map(([k, l]) => ({ id: `theme-${k}`, kind: 'Lệnh', command: true, label: `Theme: ${l}`, run: () => setTheme(k) }));

export function ThemeButton() {
  const choice = useThemeChoice();
  const order = Object.keys(THEMES);
  return <button type="button" className="sb-item" title="Đổi theme" onClick={() => setTheme(order[(order.indexOf(choice) + 1) % order.length])}>Theme: {THEMES[choice]}</button>;
}

export function StatusBar({ busy, left, children }) {
  return <footer className={`statusbar${busy ? ' busy' : ''}`}>{left}<span className="spacer" />{children}</footer>;
}
