import React, { useState } from 'react';
import { RUN_STATUS, copyText } from './util.js';

export function CopyButton({ text, label = 'Copy', className = 'btn small' }) {
  const [state, setState] = useState(label);
  return (
    <button className={className} type="button" onClick={async (e) => {
      e.stopPropagation();
      setState((await copyText(text)) ? 'Đã copy' : 'Không copy được');
      setTimeout(() => setState(label), 1200);
    }}>{state}</button>
  );
}

/** Nút copy chỉ có biểu tượng (việc phụ, không giành chỗ với nút chính). */
export function CopyIcon({ text, label }) {
  const [state, setState] = useState(null);
  return (
    <button type="button" className={`icon-btn copy-icon${state ? ' done' : ''}`} title={state ?? label} aria-label={label} onClick={async (e) => {
      e.stopPropagation();
      setState((await copyText(text)) ? 'Đã copy' : 'Không copy được');
      setTimeout(() => setState(null), 1500);
    }}>{state ? <span className="small">{state}</span> : Icon.copy()}</button>
  );
}

export const Cmd = ({ cmd }) => <div className="cmd"><code>{cmd}</code><CopyButton text={cmd} /></div>;

export const RunChip = ({ status, children }) => <span className={`chip r-${status}`}>{children ?? RUN_STATUS[status] ?? status}</span>;

/** Cắt đúng vùng task từ ảnh màn hình (để xem nhanh trên bảng task). */
export function RegionCrop({ src, region, height: maxH = 64, width: maxW = Infinity }) {
  const [size, setSize] = useState(null);
  const pad = 0.15;
  const r = region;
  const x = Math.max(0, r.x - r.w * pad), y = Math.max(0, r.y - r.h * pad * 3);
  const w = Math.min(1 - x, r.w * (1 + 2 * pad)), h = Math.min(1 - y, r.h * (1 + 6 * pad));
  let style = { visibility: 'hidden' };
  if (size) {
    // Ảnh được phóng sao cho vùng vừa khung maxW × maxH.
    const scale = Math.min(maxH / (h * size.h), maxW / (w * size.w));
    const height = h * size.h * scale;
    const imgW = size.w * scale;
    style = { width: imgW, height: size.h * scale, transform: `translate(${-x * imgW}px, ${-y * size.h * scale}px)` };
    return (
      <div className="crop" style={{ height, width: w * imgW }}>
        <img src={src} alt="" style={style} draggable="false" />
      </div>
    );
  }
  return <div className="crop" style={{ height: maxH, width: Number.isFinite(maxW) ? maxW : undefined }}><img src={src} alt="" loading="lazy" style={style} onLoad={(e) => setSize({ w: e.target.naturalWidth, h: e.target.naturalHeight })} /></div>;
}

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
const S16 = { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true };
const Q = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round' };
export const Icon = {
  logo: () => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x=".5" y=".5" width="15" height="15" rx="3.2" fill="#2f6fed" /><g fill="none" stroke="#fff" strokeWidth="1.1" strokeLinejoin="round"><rect x="3" y="3.4" width="3.6" height="5.6" rx=".7" /><rect x="9.4" y="3.4" width="3.6" height="3.8" rx=".7" /><rect x="9.4" y="8.9" width="3.6" height="3.8" rx=".7" /><path d="M6.6 5.3h2.8M7.9 5.3v5.5h1.5" /></g></svg>,
  chevron: ({ open } = {}) => <svg {...S16} className={`chev${open ? ' open' : ''}`}><path d="M6 4l4 4-4 4" {...Q} /></svg>,
  screen: () => <svg {...S16}><rect x="4.5" y="1.8" width="7" height="12.4" rx="1.2" {...Q} /><path d="M7.2 12.2h1.6" {...Q} /></svg>,
  state: () => <svg {...S16}><rect x="3" y="4.6" width="6" height="9.4" rx="1" {...Q} /><path d="M6 2h5.6A1.4 1.4 0 0 1 13 3.4v7.4" {...Q} /></svg>,
  folder: () => <svg {...S16}><path d="M1.8 12.6V3.8a.8.8 0 0 1 .8-.8h3.6l1.5 1.7h5.7a.8.8 0 0 1 .8.8v7.1a.8.8 0 0 1-.8.8H2.6a.8.8 0 0 1-.8-.8z" {...Q} /></svg>,
  search: () => <svg {...S16}><circle cx="7" cy="7" r="4.2" {...Q} /><path d="M10.2 10.2L13.6 13.6" {...Q} /></svg>,
  qc: () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 5" /><rect x="13" y="7" width="5" height="4" strokeDasharray="1.6 1.8" /></svg>,
  recapture: () => <svg {...S16}><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.2v2.9h-2.9" {...Q} /></svg>,
  copy: () => <svg {...S16}><rect x="5.4" y="5.4" width="8" height="8.4" rx="1.2" {...Q} /><path d="M10.6 5.4V3.4a1.2 1.2 0 0 0-1.2-1.2H3.8a1.2 1.2 0 0 0-1.2 1.2v5.8a1.2 1.2 0 0 0 1.2 1.2h1.6" {...Q} /></svg>,
  help: () => <svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="7.2" {...P} /><path d="M10 9.2v4.4M10 6.5v.1" {...P} /></svg>,
  close: () => <svg {...S16}><path d="M4 4l8 8M12 4l-8 8" {...Q} /></svg>,
  error: () => <svg {...S16}><circle cx="8" cy="8" r="6" {...Q} /><path d="M6 6l4 4M10 6l-4 4" {...Q} /></svg>,
  monitor: () => <svg {...S16}><rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.2" {...Q} /><path d="M5.6 13.6h4.8M8 11v2.6" {...Q} /></svg>,
  radio: () => <svg {...S16}><circle cx="8" cy="8" r="1.4" {...Q} /><path d="M5.2 10.8a4 4 0 0 1 0-5.6M10.8 5.2a4 4 0 0 1 0 5.6M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" {...Q} /></svg>,
  layoutSide: () => <svg {...S16}><rect x="2" y="2.8" width="12" height="10.4" rx="1.2" {...Q} /><path d="M6.4 2.8v10.4" {...Q} /></svg>,
  layoutPanel: () => <svg {...S16}><rect x="2" y="2.8" width="12" height="10.4" rx="1.2" {...Q} /><path d="M2 9.4h12" {...Q} /></svg>,
  flow: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2" y="3" width="5" height="6" rx="1.2" {...P} /><rect x="13" y="3" width="5" height="6" rx="1.2" {...P} /><rect x="13" y="12" width="5" height="6" rx="1.2" {...P} /><path d="M7 6h6M10 6v9h3" {...P} /></svg>,
  screens: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2.5" y="2.5" width="6" height="6" rx="1.2" {...P} /><rect x="11.5" y="2.5" width="6" height="6" rx="1.2" {...P} /><rect x="2.5" y="11.5" width="6" height="6" rx="1.2" {...P} /><rect x="11.5" y="11.5" width="6" height="6" rx="1.2" {...P} /></svg>,
  tasks: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2.5" y="3" width="4.5" height="14" rx="1.2" {...P} /><rect x="8.5" y="3" width="4.5" height="9" rx="1.2" {...P} /><rect x="14.5" y="3" width="3" height="11" rx="1.2" {...P} /></svg>,
  runs: () => <svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="7" {...P} /><path d="M10 6v4l3 2" {...P} /></svg>,
  agent: () => <svg viewBox="0 0 20 20" width="18" height="18"><path d="M4 3.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H9.5L6 16.5v-3H4A1.5 1.5 0 0 1 2.5 12V5A1.5 1.5 0 0 1 4 3.5z" {...P} /><path d="M7 8.5h.1M10 8.5h.1M13 8.5h.1" {...P} /></svg>,
  issues: () => <svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 3 2.5 16.5h15L10 3z" {...P} /><path d="M10 8.5v3.5M10 14.3v.2" {...P} /></svg>,
};
