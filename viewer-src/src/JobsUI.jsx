import React, { useEffect, useRef, useState } from 'react';
import { Cmd, Icon } from './Bits.jsx';
import { NO_CAPTURE, api, fmtTime } from './util.js';

export const activeJob = (graph) => graph.jobs?.find((j) => j.status === 'running') ?? null;
export const queuedJobs = (graph) => graph.jobs?.filter((j) => j.status === 'queued') ?? [];

/** Trạng thái chụp của một màn: 'now' đang chụp, 'pending' sắp chụp trong job đang chạy, 'queued' trong job chờ. */
export function captureState(graph, id) {
  const run = activeJob(graph)?.mode === 'open' ? null : activeJob(graph);
  if (run?.progress?.current?.includes(id) && run.pending?.includes(id)) return 'now';
  if (run?.pending?.includes(id) || (run && !run.pending && run.screens?.includes(id))) return 'pending';
  if (queuedJobs(graph).some((j) => j.mode !== 'open' && (j.mode === 'all' || j.screens?.includes(id) || (j.mode === 'stale' && graph.screens.find((s) => s.id === id)?.stale)))) return 'queued';
  return null;
}
export const CAPTURE_LABEL = { now: 'đang chụp…', pending: 'chờ chụp', queued: 'trong hàng đợi' };

const MODE = { screens: 'Màn đã chọn', stale: 'Màn cần chụp lại', all: 'Tất cả màn', open: 'Mở màn trên máy' };

/** Nút mở hộp thoại chụp. Nổi bật khi có màn cần chụp lại. */
export function CaptureButton({ graph, onCapture, group = null }) {
  const stale = graph.screens.filter((s) => s.stale).length;
  return (
    <button className={`btn small${stale ? ' primary' : ''}`} type="button" disabled={Boolean(graph.client)} title={graph.client ? NO_CAPTURE : stale ? `${stale} màn cần chụp lại` : 'Chụp lại ảnh màn hình'} onClick={() => onCapture({ group })}>
      Chụp lại{stale ? ` (${stale})` : ''}…
    </button>
  );
}

const deviceKey = (graph) => `mflow.device.${graph.project.id}`;
const session = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* bỏ qua */ } } };

/**
 * Chọn chụp màn nào, trên máy nào. request: { screens?: [id], group?: tên nhóm đang lọc, open?: chỉ mở màn trên máy để xem }.
 * Chụp trên Android/iOS xóa dữ liệu app nên luôn ghi rõ máy; nhiều máy thì chỉ chọn sẵn máy đã chọn ở lần trước.
 */
export function CaptureDialog({ graph, request, mutate, onClose, onStarted }) {
  const { screens: picked = null, group = null, open = false } = request;
  const web = graph.app.platform === 'web';
  const can = graph.screens.filter((s) => s.path);
  const stale = graph.screens.filter((s) => s.stale);
  const inGroup = group ? can.filter((s) => (s.group ?? 'Khác') === group) : [];
  const [scope, setScope] = useState(picked ? 'picked' : stale.length ? 'stale' : group ? 'group' : 'all');
  const [build, setBuild] = useState(Boolean(graph.app.build) && !picked);
  const [label, setLabel] = useState('');
  const [list, setList] = useState(web ? [] : null);
  const [device, setDevice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const boxRef = useRef(null);

  const find = () => {
    setList(null);
    api('api/devices').then((d) => {
      setList(d.devices);
      const last = session.get(deviceKey(graph));
      setDevice(d.devices.length === 1 ? d.devices[0].id : d.devices.some((x) => x.id === last) ? last : null);
    }, (e) => { setList([]); setError(e.message); });
  };
  useEffect(() => { if (!web && graph.jobsEnabled) find(); boxRef.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = { picked: picked?.length, stale: stale.length, group: inGroup.length, all: can.length };
  const start = async () => {
    setBusy(true);
    setError(null);
    const what = open ? { mode: 'open', screens: picked } : scope === 'picked' ? { mode: 'screens', screens: picked } : scope === 'group' ? { mode: 'screens', screens: inGroup.map((s) => s.id) } : { mode: scope };
    try {
      const r = await mutate('api/jobs', 'POST', { ...what, build: build && !open, label: label.trim() || undefined, devices: device ? [device] : undefined });
      if (device) session.set(deviceKey(graph), device);
      onStarted(r.merged ? `Đã gộp vào lượt đang chờ (${r.job.id})` : open ? 'Đang mở màn trên máy…' : `Đã xếp lượt chụp ${r.job.id}`);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const option = (key, title, detail) => (
    <label className={`pick${counts[key] ? '' : ' off'}`}>
      <input type="radio" name="scope" checked={scope === key} disabled={!counts[key]} onChange={() => setScope(key)} />
      <span><b>{title}</b><span className="muted small">{detail}</span></span>
    </label>
  );
  const nameOf = (id) => graph.screens.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal dialog" role="dialog" aria-label={open ? 'Mở màn trên máy' : 'Chụp lại ảnh'} tabIndex={-1} ref={boxRef} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="cmp-head"><h2>{open ? 'Mở màn trên máy' : 'Chụp lại ảnh'}</h2><button className="close" type="button" aria-label="Đóng" onClick={onClose}>×</button></div>
        {!graph.jobsEnabled ? (
          <div className="menu-off">
            <p>Server này đang tắt chụp ảnh. Mở app Meatro Flow, hoặc chạy lại server với:</p>
            <Cmd cmd="mflow serve --jobs" />
          </div>
        ) : <>
          {picked
            ? <p className="dialog-what">{picked.length === 1 ? <>Màn <b>{nameOf(picked[0])}</b></> : <><b>{picked.length} màn</b> <span className="muted">{picked.slice(0, 3).map(nameOf).join(', ')}{picked.length > 3 ? '…' : ''}</span></>}</p>
            : <fieldset className="picks"><legend>Màn nào</legend>
              {option('stale', `Màn cần chụp lại (${stale.length})`, stale.length ? `${stale.slice(0, 3).map((s) => s.name).join(', ')}${stale.length > 3 ? '…' : ''}` : 'Mọi màn đã có ảnh mới nhất.')}
              {group && option('group', `Nhóm ${group} (${inGroup.length})`, 'Nhóm đang lọc trên sơ đồ.')}
              {option('all', `Tất cả (${can.length})`, 'Mọi màn có đường vào.')}
            </fieldset>}
          {!web && (
            <fieldset className="picks"><legend>Máy</legend>
              {!list && <p className="muted small">Đang tìm máy…</p>}
              {list?.map((d) => (
                <label key={d.id} className="pick"><input type="radio" name="device" checked={device === d.id} onChange={() => setDevice(d.id)} /><span><b>{d.name}</b><span className="muted small mono">{d.id}</span></span></label>
              ))}
              {list?.length === 0 && <p className="small">Không thấy máy {graph.app.platform === 'ios' ? 'iOS' : 'Android'} nào. Mở máy ảo hoặc cắm máy, rồi <button type="button" className="link" onClick={find}>tìm lại</button>.</p>}
            </fieldset>
          )}
          {open && <p className="muted small">App chạy tới đúng màn này với dữ liệu mẫu, không chụp ảnh.</p>}
          {graph.app.build && !open && <label className="check" title={graph.app.build}><input type="checkbox" checked={build} onChange={(e) => setBuild(e.target.checked)} /> Build và cài app mới trước khi chụp</label>}
          {!picked && <input type="text" className="dialog-label" placeholder="Tên lượt, ví dụ Build 1.4.2 (không bắt buộc)" aria-label="Tên lượt chụp" value={label} onChange={(e) => setLabel(e.target.value)} />}
          {!web && <p className="dialog-warn small">{Icon.issues()} <span>Dữ liệu của {graph.app.name} trên máy được chọn sẽ bị xóa, gồm cả đăng nhập.</span></p>}
          {error && <p className="error-text">{error}</p>}
          <div className="dialog-foot">
            <button type="button" className="btn" onClick={onClose}>Hủy</button>
            <button type="button" className="btn primary" disabled={busy || !counts[scope] || (!web && !device)} title={!web && !device ? 'Chọn máy trước' : undefined} onClick={start}>{open ? 'Mở màn' : `Chụp ${counts[scope]} màn`}</button>
          </div>
        </>}
      </div>
    </div>
  );
}

/** Thẻ job (trang Lượt chụp): tiến độ; log nằm ở panel dưới. */
export function JobCard({ job: j, graph, mutate, onLog }) {
  const p = j.progress;
  const byId = Object.fromEntries(graph.screens.map((s) => [s.id, s.name]));
  const pct = p?.total ? Math.round(((p.done + p.failed) / p.total) * 100) : 0;
  return (
    <div className={`job-card j-${j.status}`}>
      <div className="job-top">
        {j.status === 'running' && <span className="spin" />}
        <b>{j.id} · {j.label || MODE[j.mode]}</b>
        <span className="muted small">{j.status === 'queued' ? 'đang chờ' : j.status === 'running' ? `bắt đầu ${fmtTime(j.startedAt)}` : j.status}</span>
        {j.source === 'watch' && <span className="chip r-changed">tự chụp khi sửa code</span>}
        {j.build && <span className="chip r-same">build trước</span>}
        <span className="spacer" />
        <button className="btn small" type="button" onClick={onLog}>Xem log</button>
        {!graph.client && (j.status === 'running' || j.status === 'queued') && <button className="btn small danger" type="button" onClick={() => mutate(`api/jobs/${j.id}`, 'DELETE')}>Hủy</button>}
      </div>
      {j.screens && <div className="muted small">Màn: {j.screens.map((x) => byId[x] ?? x).join(', ')}</div>}
      {p && <>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
        <div className="small">{p.done + p.failed}/{p.total} màn · {p.flows} flow{p.failed ? ` · ${p.failed} lỗi` : ''}{p.current?.length ? ` · đang chạy: ${p.current.map((x) => (x === 'build' ? 'build app' : byId[x] ?? x)).join(', ')}` : ''}</div>
      </>}
    </div>
  );
}
