import React, { useEffect, useRef, useState } from 'react';
import Select from './Select.jsx';
import { fmtPct, fmtTime, regionStyle, store } from './util.js';

const MODES = { side: 'Song song', slide: 'Trượt', diff: 'Khác biệt' };

function VersionSelect({ versions, value, onChange, label }) {
  return (
    <label className="vsel">
      <span className="muted">{label}</span>
      <Select value={value} label={label} placeholder="Tìm phiên bản, ngày" onChange={onChange}
        options={versions.map((x, i) => ({ value: x.v, label: `v${x.v}${i === 0 ? ' (hiện tại)' : ''} · ${fmtTime(x.capturedAt)}` }))} />
    </label>
  );
}

function Marks({ box, region }) {
  return (
    <>
      {box && <div className="mark-box" style={regionStyle(box)} />}
      {region && <div className="mark-region" style={regionStyle(region)} />}
    </>
  );
}

/**
 * So 2 phiên bản ảnh của một màn. Khung cam = vùng khác nhau (tính trên server), khung đỏ nét đứt = vùng task.
 * Props: screen, a, b (số phiên bản), region (vùng task, tuỳ chọn), title.
 */
export default function Compare({ screen, a: a0, b: b0, region = null, title = null, intro = null, footer = null, onClose }) {
  const versions = screen.shot?.versions ?? [];
  const [a, setA] = useState(a0 ?? versions[1]?.v ?? versions[0]?.v);
  const [b, setB] = useState(b0 ?? versions[0]?.v);
  const [mode, setMode] = useState(() => (MODES[store.get('mflow.cmp')] ? store.get('mflow.cmp') : 'side'));
  const [pos, setPos] = useState(50);
  const [stats, setStats] = useState(null);
  const [err, setErr] = useState(null);
  const slideRef = useRef(null);
  const va = versions.find((x) => x.v === a), vb = versions.find((x) => x.v === b);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.target.matches?.('textarea')) { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    setStats(null); setErr(null);
    if (a === b) return undefined;
    fetch(`api/diff?screen=${encodeURIComponent(screen.id)}&a=${a}&b=${b}`).then(async (r) => {
      const d = await r.json();
      if (!alive) return;
      if (!r.ok) setErr(d.error); else setStats(d);
    });
    return () => { alive = false; };
  }, [screen.id, a, b]);

  const slideTo = (e) => {
    const r = slideRef.current.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
  };
  const box = stats?.box ?? null;
  const caption = (x) => x && <div className="cmp-cap"><b>v{x.v}</b> · {fmtTime(x.capturedAt)}{x.run ? <> · <span className="mono">{x.run}</span></> : null}{x.commit ? <> · @{x.commit}</> : null}</div>;

  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal cmp" role="dialog" aria-label={`So sánh phiên bản ${screen.name}`}>
        <div className="cmp-head">
          <div>
            <h2>{title ?? `So sánh phiên bản · ${screen.name}`}</h2>
            <div className="muted small">
              {a === b ? (footer ? 'Chưa có ảnh mới từ lúc báo. Nên chụp lại màn này trước khi kết luận.' : 'Chọn hai phiên bản khác nhau.') : err ? <span className="error-text">{err}</span>
                : stats ? <>Khác {fmtPct(stats.ratio)} số pixel{stats.sizeChanged ? ' · kích thước ảnh khác nhau' : ''}{box ? ' · khung cam là vùng thay đổi' : ' · không có thay đổi'}{region ? ' · khung đỏ là vùng task' : ''}</> : 'Đang so…'}
            </div>
          </div>
          <button className="close" type="button" aria-label="Đóng" onClick={onClose}>×</button>
        </div>
        {intro}
        <div className="cmp-tools">
          <VersionSelect versions={versions} value={a} onChange={setA} label="Trước" />
          <button className="btn small" type="button" title="Đổi chiều" onClick={() => { setA(b); setB(a); }}>⇄</button>
          <VersionSelect versions={versions} value={b} onChange={setB} label="Sau" />
          <div className="seg">
            {Object.entries(MODES).map(([k, l]) => <button key={k} type="button" className={mode === k ? 'on' : ''} onClick={() => { setMode(k); store.set('mflow.cmp', k); }}>{l}</button>)}
          </div>
        </div>

        <div className="cmp-body">
          {mode === 'side' && (
            <div className="cmp-side">
              {(a === b ? [vb] : [va, vb]).map((x, i) => x && (
                <figure key={i}>
                  <div className="cmp-img"><img src={x.url} alt={`v${x.v}`} draggable="false" /><Marks box={box} region={region} /></div>
                  {caption(x)}
                </figure>
              ))}
            </div>
          )}
          {mode === 'slide' && va && vb && (
            <figure>
              <div className="cmp-img slide" ref={slideRef}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); slideTo(e); }}
                onPointerMove={(e) => { if (e.buttons) slideTo(e); }}>
                <img src={vb.url} alt={`v${vb.v}`} draggable="false" />
                <img className="top" src={va.url} alt={`v${va.v}`} draggable="false" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
                <div className="slide-bar" style={{ left: `${pos}%` }}><span>⇆</span></div>
                <Marks box={box} region={region} />
              </div>
              <div className="cmp-cap"><b>v{va.v}</b> bên trái · <b>v{vb.v}</b> bên phải · kéo trên ảnh để trượt</div>
            </figure>
          )}
          {mode === 'diff' && a !== b && (
            <figure>
              <div className="cmp-img"><img src={`api/diff.png?screen=${encodeURIComponent(screen.id)}&a=${a}&b=${b}`} alt="Ảnh khác biệt" draggable="false" /><Marks box={null} region={region} /></div>
              <div className="cmp-cap">Màu đỏ: pixel khác giữa v{a} và v{b} (đã bỏ qua thanh trạng thái)</div>
            </figure>
          )}
        </div>
        {footer}
      </div>
    </div>
  );
}
