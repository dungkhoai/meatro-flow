// Kiểm tra lần lượt các task dev/agent báo đã sửa: xem trước/sau, chấm Đạt hoặc Chưa đạt, tự qua task kế.
import React, { useEffect, useRef, useState } from 'react';
import Select from './Select.jsx';
import Compare from './Compare.jsx';
import { imageUrl } from './qcUtil.js';
import { NO_CAPTURE, TYPES, fmtTime, regionStyle, reportedVersion } from './util.js';

/** Lỗi trên ảnh EVD: đặt cạnh ảnh thêm sau đó của cùng màn, hoặc ảnh app chụp. */
function QcCompare({ n, image, screen, images }) {
  const later = images.filter((e) => e.type === 'image' && e.id !== image.id && image.screen && e.screen === image.screen && e.added > (n.created ?? '')).reverse();
  const list = [
    ...later.map((e) => ({ key: e.id, label: `EVD ${e.id}${e.version ? ` · bản ${e.version}` : ''} · ${fmtTime(e.added)}`, url: imageUrl(e) })),
    ...(screen?.shot ? [{ key: 'app', label: `Ảnh app chụp · ${fmtTime(screen.shot.capturedAt)}`, url: screen.shot.url }] : []),
  ];
  const [key, setKey] = useState(list[0]?.key);
  const cur = list.find((x) => x.key === key) ?? list[0];
  return (
    <div className="cmp-body"><div className="cmp-side">
      <figure><div className="cmp-img"><img src={imageUrl(image)} alt="Lúc báo lỗi" draggable="false" />{n.region && <div className="mark-region" style={regionStyle(n.region)} />}</div><div className="cmp-cap">Lúc báo{image.version ? ` · bản ${image.version}` : ''}</div></figure>
      {cur ? <figure><div className="cmp-img"><img src={cur.url} alt="Sau khi sửa" draggable="false" /></div>
        <div className="cmp-cap">{list.length > 1 ? <Select value={cur.key} label="Ảnh để so" onChange={setKey} options={list.map((x) => ({ value: x.key, label: x.label }))} /> : cur.label}</div></figure>
        : <p className="muted cmp-none">{image.screen ? 'Màn này chưa có ảnh mới để so. Chụp lại hoặc thêm ảnh từ bản build mới.' : 'Ảnh chưa gắn màn nên không có ảnh mới để so. Xem trực tiếp trên bản build mới rồi chấm.'}</p>}
    </div></div>
  );
}

export default function Review({ note: n, screen, image, images, client, at, total, onStep, onDecide, onCapture, onClose }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const box = useRef(null);
  useEffect(() => { if (rejecting) box.current?.focus(); }, [rejecting]);
  // Compare tự nghe phím Esc; các trường hợp còn lại thì nghe ở đây.
  useEffect(() => {
    const on = (e) => { if (e.key === 'Escape' && !e.target.matches?.('textarea')) { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, [onClose]);
  useEffect(() => {
    const on = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') onStep(-1);
      if (e.key === 'ArrowRight') onStep(1);
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onStep]);

  const decide = async (ok) => {
    setBusy(true);
    setError(null);
    try { await onDecide(n, ok, reason.trim()); } catch (e) { setError(e.message); setBusy(false); }
  };
  const before = image ? null : reportedVersion(n, screen);
  const now = screen?.shot?.v;
  const intro = (
    <div className="review-intro">
      <p className="note-text">{n.text}</p>
      {n.resolution && <p className="note-res">Đã sửa: {n.resolution}{n.resolvedBy ? ` · ${n.resolvedBy}` : ''}</p>}
      {n.review?.regionChanged === false && <p className="review-hint warn">Vùng task không đổi so với lúc báo, kiểm tra kỹ.</p>}
    </div>
  );
  const footer = (
    <div className="review-foot">
      {rejecting && (
        <div className="review-reason">
          <textarea ref={box} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Còn sai gì? Dev và agent sẽ đọc phần này." aria-label="Lý do chưa đạt"
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRejecting(false); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) decide(false); }} />
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      <div className="review-bar">
        {total > 1 && <>
          <button type="button" className="btn small" disabled={at === 0} onClick={() => onStep(-1)}>← Trước</button>
          <span className="muted small">{at + 1}/{total}</span>
          <button type="button" className="btn small" disabled={at === total - 1} onClick={() => onStep(1)}>Sau →</button>
        </>}
        <span className="spacer" />
        {(!before || before.v === now) && screen?.path && <button type="button" className="btn" disabled={client} title={client ? NO_CAPTURE : undefined} onClick={onCapture}>Chụp lại màn này…</button>}
        {rejecting ? <>
          <button type="button" className="btn" onClick={() => setRejecting(false)}>Hủy</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => decide(false)}>{reason.trim() ? 'Trả lại task' : 'Trả lại, không ghi lý do'}</button>
        </> : <>
          <button type="button" className="btn danger" disabled={busy} onClick={() => setRejecting(true)}>Chưa đạt…</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => decide(true)}>Đạt</button>
        </>}
      </div>
    </div>
  );
  const title = `${n.id} · ${screen?.name ?? 'Ảnh EVD'}`;
  if (image || !screen.shot) {
    return (
      <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="modal cmp" role="dialog" aria-label={title}>
          <div className="cmp-head"><h2>{title}</h2><button className="close" type="button" aria-label="Đóng" onClick={onClose}>×</button></div>
          {intro}{image ? <QcCompare n={n} image={image} screen={screen} images={images} /> : <p className="muted">Màn này chưa có ảnh.</p>}{footer}
        </div>
      </div>
    );
  }
  return <Compare screen={screen} a={before?.v ?? now} b={now} region={n.region ?? null} title={<>{title} <span className="muted small">{TYPES[n.type] ?? n.type} · {n.author} · {fmtTime(n.created)}</span></>} intro={intro} footer={footer} onClose={onClose} />;
}
