import React, { useEffect, useRef, useState } from 'react';
import { Cmd } from './Bits.jsx';
import { fmtTime } from './util.js';

export const activeJob = (graph) => graph.jobs?.find((j) => j.status === 'running') ?? null;
export const queuedJobs = (graph) => graph.jobs?.filter((j) => j.status === 'queued') ?? [];

/** Trạng thái chụp của một màn: 'now' đang chụp, 'pending' sắp chụp trong job đang chạy, 'queued' trong job chờ. */
export function captureState(graph, id) {
  const run = activeJob(graph);
  if (run?.progress?.current?.includes(id) && run.pending?.includes(id)) return 'now';
  if (run?.pending?.includes(id) || (run && !run.pending && run.screens?.includes(id))) return 'pending';
  if (queuedJobs(graph).some((j) => j.mode === 'all' || j.screens?.includes(id) || (j.mode === 'stale' && graph.screens.find((s) => s.id === id)?.stale))) return 'queued';
  return null;
}
export const CAPTURE_LABEL = { now: 'đang chụp…', pending: 'chờ chụp', queued: 'trong hàng đợi' };

const MODE = { screens: 'Màn đã chọn', stale: 'Màn cần chụp lại', all: 'Tất cả màn' };

export function useStartJob(mutate) {
  const [msg, setMsg] = useState(null);
  const start = async (body) => {
    try {
      const r = await mutate('/api/jobs', 'POST', body);
      setMsg(r.merged ? `Đã gộp vào ${r.job.id}${r.skipped?.length ? ` (${r.skipped.join(', ')} đang chờ chụp)` : ''}` : `Đã tạo ${r.job.id}`);
    } catch (e) {
      setMsg(e.message);
    }
    setTimeout(() => setMsg(null), 3000);
  };
  return [start, msg];
}

/** Nút "Chụp lại" trên thanh trên: màn cần chụp lại / tất cả, tuỳ chọn build trước. */
export function CaptureMenu({ graph, mutate }) {
  const [open, setOpen] = useState(false);
  const [build, setBuild] = useState(Boolean(graph.app.build));
  const [label, setLabel] = useState('');
  const [start, msg] = useStartJob(mutate);
  const ref = useRef(null);
  const stale = graph.screens.filter((s) => s.stale);
  const capturable = graph.screens.filter((s) => s.path);

  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);

  const go = (mode) => { start({ mode, build, label: label.trim() || undefined }); setOpen(false); };

  return (
    <div className="cap-menu" ref={ref}>
      <button className={`btn${stale.length ? ' primary' : ''}`} type="button" title={stale.length ? `${stale.length} màn cần chụp lại` : 'Chụp lại màn hình'} onClick={() => setOpen(!open)}>
        Chụp lại{stale.length ? ` (${stale.length})` : ''} ▾
      </button>
      {msg && <span className="cap-msg">{msg}</span>}
      {open && (
        <div className="menu">
          {!graph.jobsEnabled ? (
            <div className="menu-off">
              <p><b>Chụp từ viewer đang tắt.</b> Chụp sẽ điều khiển thiết bị và xóa dữ liệu app, nên cần bật khi chạy server:</p>
              <Cmd cmd="mflow serve --jobs" />
              <p className="muted small">Thêm <code>--watch</code> để tự chụp màn bị ảnh hưởng mỗi khi sửa code. Hoặc chạy trong terminal:</p>
              <Cmd cmd="mflow capture --stale" />
            </div>
          ) : (
            <>
              <button type="button" className="menu-item" disabled={!stale.length} onClick={() => go('stale')}>
                <b>Màn cần chụp lại ({stale.length})</b>
                <span className="muted small">{stale.length ? stale.slice(0, 4).map((s) => `${s.name}: ${s.stale[0]}`).join(' · ') + (stale.length > 4 ? ' …' : '') : 'Mọi màn đã có ảnh mới nhất.'}</span>
              </button>
              <button type="button" className="menu-item" onClick={() => go('all')}>
                <b>Chụp lại tất cả ({capturable.length} màn)</b>
                <span className="muted small">Bỏ qua kiểm tra, chụp lại toàn bộ. Màn dọc đường được chụp chung một flow.</span>
              </button>
              <div className="menu-opts">
                <input type="text" placeholder="Tên lượt (vd Build 1.4.2), không bắt buộc" value={label} onChange={(e) => setLabel(e.target.value)} />
                {graph.app.build
                  ? <label className="check"><input type="checkbox" checked={build} onChange={(e) => setBuild(e.target.checked)} /> Build & cài app trước <code>{graph.app.build}</code></label>
                  : <p className="muted small">Khai báo <code>app.build</code> (vd <code>./gradlew installDebug</code>) để job tự build trước khi chụp.</p>}
                {graph.watch && <p className="muted small">Đang bật tự chụp khi sửa code.</p>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Job đang chạy ở thanh bên trái. */
export function JobWidget({ graph, mutate, onOpen }) {
  const run = activeJob(graph);
  const queued = queuedJobs(graph);
  if (!run && !queued.length) return null;
  const p = run?.progress;
  const pct = p?.total ? Math.round(((p.done + p.failed) / p.total) * 100) : 0;
  const byId = Object.fromEntries(graph.screens.map((s) => [s.id, s.name]));
  return (
    <div className="job-widget" onClick={onOpen}>
      {run && <>
        <div className="job-top"><span className="spin" /> <b>{run.label || MODE[run.mode]}</b></div>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
        <div className="small">
          {p ? `${p.done + p.failed}/${p.total} màn${p.flows ? ` · ${p.flows} flow` : ''}${p.failed ? ` · ${p.failed} lỗi` : ''}` : 'Đang chuẩn bị…'}
        </div>
        {p?.current?.length > 0 && <div className="muted small ellipsis">{p.current.includes('build') ? 'Đang build app…' : `Đang chạy: ${p.current.map((x) => byId[x] ?? x).join(', ')}`}</div>}
        <button className="btn small" type="button" onClick={(e) => { e.stopPropagation(); mutate(`/api/jobs/${run.id}`, 'DELETE'); }}>Hủy</button>
      </>}
      {queued.length > 0 && <div className="muted small">{queued.length} job đang chờ: {queued.map((j) => j.mode === 'screens' ? j.screens.join(', ') : MODE[j.mode]).join(' · ')}</div>}
    </div>
  );
}

/** Thẻ job (trang Lượt chạy): tiến độ + log Maestro. */
export function JobCard({ job: j, graph, mutate }) {
  const p = j.progress;
  const byId = Object.fromEntries(graph.screens.map((s) => [s.id, s.name]));
  const pct = p?.total ? Math.round(((p.done + p.failed) / p.total) * 100) : 0;
  const logRef = useRef(null);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [j.log.length]);
  return (
    <div className={`job-card j-${j.status}`}>
      <div className="job-top">
        {j.status === 'running' && <span className="spin" />}
        <b>{j.id} · {j.label || MODE[j.mode]}</b>
        <span className="muted small">{j.status === 'queued' ? 'đang chờ' : j.status === 'running' ? `bắt đầu ${fmtTime(j.startedAt)}` : j.status}</span>
        {j.source === 'watch' && <span className="chip r-changed">tự chụp khi sửa code</span>}
        {j.build && <span className="chip r-same">build trước</span>}
        <span className="spacer" />
        {(j.status === 'running' || j.status === 'queued') && <button className="btn small danger" type="button" onClick={() => mutate(`/api/jobs/${j.id}`, 'DELETE')}>Hủy</button>}
      </div>
      {j.screens && <div className="muted small">Màn: {j.screens.map((x) => byId[x] ?? x).join(', ')}</div>}
      {p && <>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
        <div className="small">{p.done + p.failed}/{p.total} màn · {p.flows} flow{p.failed ? ` · ${p.failed} lỗi` : ''}{p.current?.length ? ` · đang chạy: ${p.current.map((x) => (x === 'build' ? 'build app' : byId[x] ?? x)).join(', ')}` : ''}</div>
      </>}
      {j.log.length > 0 && <pre className="job-log" ref={logRef}>{j.log.join('\n')}</pre>}
    </div>
  );
}
