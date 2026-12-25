// Dọn dung lượng của một project: xem trước từng mục, chọn rồi mới xóa.
import React, { useEffect, useRef, useState } from 'react';
import { api } from './util.js';

export const fmtBytes = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB` : `${Math.ceil(n / 1024)} KB`);

const ITEMS = {
  twins: ['Ảnh bị lưu trùng', 'Bản mới nhất đang được lưu hai lần. Dọn không mất gì.'],
  webp: ['Ảnh PNG đổi sang WebP', 'Giữ nguyên từng điểm ảnh, nhẹ hơn khoảng một nửa. App Electron 0.5 không so được ảnh WebP.'],
  pack: ['Log lỗi chưa nén', 'Nén lại, vẫn đọc được.'],
  versions: ['Ảnh cũ', 'Giữ lại ảnh mà task chưa xong còn cần để so trước/sau.'],
  logs: ['Log của màn chụp lỗi', 'Log và ảnh lúc lỗi. Kết quả của từng lượt chụp vẫn còn.'],
  temp: ['Tệp tạm', 'Tự tạo lại khi cần.'],
  qc: ['EVD đã xong', 'Mọi lỗi trên ảnh đã đóng. Task vẫn còn nhưng không còn ảnh.'],
  unused: ['Ảnh không còn dùng', 'Của màn đã xóa khỏi bản đồ, hoặc tệp không có trong danh sách.'],
};

export default function StorageDialog({ base = '', name, onClose, onDone }) {
  const [opts, setOpts] = useState({ keep: 3, runs: 3 });
  const [on, setOn] = useState({ twins: true, pack: true, versions: true, logs: true, temp: true });
  const [remember, setRemember] = useState(false);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    let alive = true;
    api(`${base}api/storage?keep=${opts.keep}&runs=${opts.runs}`).then((p) => { if (alive) setPlan(p); }, (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [base, opts]);

  const items = plan ? Object.keys(ITEMS).filter((k) => on[k] && plan.items[k]?.count > 0) : [];
  const bytes = items.reduce((t, k) => t + plan.items[k].bytes, 0);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api(`${base}api/storage`, 'POST', { ...opts, items, remember });
      onDone(`Đã giảm ${fmtBytes(r.freed)}, còn ${fmtBytes(r.total)}`);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const num = (key, values, unit) => (
    <select value={opts[key]} aria-label={`Giữ bao nhiêu ${unit}`} onChange={(e) => setOpts({ ...opts, [key]: Number(e.target.value) })}>
      {values.map((v) => <option key={v} value={v}>giữ {v} {unit}</option>)}
    </select>
  );

  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal dialog" role="dialog" aria-label="Dọn dung lượng" tabIndex={-1} ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="cmp-head"><h2>Dọn dung lượng</h2><button className="close" type="button" aria-label="Đóng" onClick={onClose}>×</button></div>
        {!plan && !error && <p className="muted">Đang tính…</p>}
        {plan && <>
          <p>{name} đang chiếm <b>{fmtBytes(plan.total)}</b> <span className="muted small">ảnh app chụp {fmtBytes(plan.parts.shots)}, log lượt chụp {fmtBytes(plan.parts.runs)}{plan.parts.qc ? `, EVD ${fmtBytes(plan.parts.qc)}` : ''}</span></p>
          <div className="picks">
            {Object.entries(ITEMS).map(([k, [title, detail]]) => {
              const x = plan.items[k];
              const choice = k === 'versions' ? num('keep', [1, 2, 3, 5, 10], 'bản mỗi màn') : k === 'logs' ? num('runs', [0, 1, 3, 5, 10], 'lượt') : null;
              if (!x || (!x.count && !choice)) return null;
              return (
                <div key={k} className={`pick${x.count ? '' : ' off'}`}>
                  <input id={`st-${k}`} type="checkbox" checked={Boolean(on[k]) && x.count > 0} disabled={!x.count} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} />
                  <span><label htmlFor={`st-${k}`}><b>{title}</b></label><span className="muted small">{detail}</span>{choice}</span>
                  <span className="pick-size">{x.count ? fmtBytes(x.bytes) : 'không có gì'}</span>
                </div>
              );
            })}
          </div>
          <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Tự giữ mức này sau mỗi lần chụp</label>
        </>}
        {error && <p className="error-text">{error}</p>}
        <div className="dialog-foot">
          <span className="muted small">Xóa rồi không lấy lại được.</span><span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="button" className="btn primary" disabled={busy || !items.length} onClick={run}>{items.length ? `Dọn ${fmtBytes(bytes)}` : 'Dọn'}</button>
        </div>
      </div>
    </div>
  );
}
