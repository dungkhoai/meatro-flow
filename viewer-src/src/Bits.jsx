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

export const Cmd = ({ cmd }) => <div className="cmd"><code>{cmd}</code><CopyButton text={cmd} /></div>;

export const RunChip = ({ status, children }) => <span className={`chip r-${status}`}>{children ?? RUN_STATUS[status] ?? status}</span>;

/** Cắt đúng vùng task từ ảnh màn hình (để xem nhanh trên bảng task). */
export function RegionCrop({ src, region, height = 64 }) {
  const [size, setSize] = useState(null);
  const pad = 0.15;
  const r = region;
  const x = Math.max(0, r.x - r.w * pad), y = Math.max(0, r.y - r.h * pad * 3);
  const w = Math.min(1 - x, r.w * (1 + 2 * pad)), h = Math.min(1 - y, r.h * (1 + 6 * pad));
  let style = { visibility: 'hidden' };
  if (size) {
    // Ảnh được phóng sao cho vùng cao đúng `height` px.
    const scale = height / (h * size.h);
    const imgW = size.w * scale;
    style = { width: imgW, height: size.h * scale, transform: `translate(${-x * imgW}px, ${-y * size.h * scale}px)` };
    return (
      <div className="crop" style={{ height, width: w * imgW }}>
        <img src={src} alt="" style={style} draggable="false" />
      </div>
    );
  }
  return <div className="crop" style={{ height }}><img src={src} alt="" style={style} onLoad={(e) => setSize({ w: e.target.naturalWidth, h: e.target.naturalHeight })} /></div>;
}

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
export const Icon = {
  flow: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2" y="3" width="5" height="6" rx="1.2" {...P} /><rect x="13" y="3" width="5" height="6" rx="1.2" {...P} /><rect x="13" y="12" width="5" height="6" rx="1.2" {...P} /><path d="M7 6h6M10 6v9h3" {...P} /></svg>,
  screens: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2.5" y="2.5" width="6" height="6" rx="1.2" {...P} /><rect x="11.5" y="2.5" width="6" height="6" rx="1.2" {...P} /><rect x="2.5" y="11.5" width="6" height="6" rx="1.2" {...P} /><rect x="11.5" y="11.5" width="6" height="6" rx="1.2" {...P} /></svg>,
  tasks: () => <svg viewBox="0 0 20 20" width="18" height="18"><rect x="2.5" y="3" width="4.5" height="14" rx="1.2" {...P} /><rect x="8.5" y="3" width="4.5" height="9" rx="1.2" {...P} /><rect x="14.5" y="3" width="3" height="11" rx="1.2" {...P} /></svg>,
  runs: () => <svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="7" {...P} /><path d="M10 6v4l3 2" {...P} /></svg>,
  issues: () => <svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 3 2.5 16.5h15L10 3z" {...P} /><path d="M10 8.5v3.5M10 14.3v.2" {...P} /></svg>,
};
