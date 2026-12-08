import React, { useMemo, useState } from 'react';
import { RunChip } from '../Bits.jsx';
import { CAPTURE_LABEL, captureState, useStartJob } from '../JobsUI.jsx';
import { OPEN, fmtTime } from '../util.js';

const FILTERS = {
  all: { label: 'Tất cả', test: () => true },
  stale: { label: 'Cần chụp lại', test: (s) => Boolean(s.stale) },
  changed: { label: 'Đổi ở lượt gần nhất', test: (s) => ['changed', 'new'].includes(s.lastResult?.status) },
  failed: { label: 'Lỗi đường đi', test: (s) => s.lastResult?.status === 'failed' },
  noshot: { label: 'Chưa có ảnh', test: (s) => !s.shot },
  tasks: { label: 'Có task mở', test: (s, open) => open[s.id] > 0 },
  orphan: { label: 'Không có đường vào', test: (s) => !s.path },
};

export default function ScreensPage({ graph, search, selected, onSelect, mutate }) {
  const [filter, setFilter] = useState('all');
  const [startJob, jobMsg] = useStartJob(mutate);
  const open = useMemo(() => {
    const c = {};
    for (const n of graph.notes) if (OPEN.has(n.status)) c[n.screen] = (c[n.screen] ?? 0) + 1;
    return c;
  }, [graph]);
  const q = search.trim().toLowerCase();
  const list = graph.screens.filter((s) => FILTERS[filter].test(s, open)
    && (!q || [s.id, s.name, s.group, s.stateName, ...s.actions.map((a) => a.label)].some((v) => String(v ?? '').toLowerCase().includes(q))));
  const groups = [...new Set(list.map((s) => s.group ?? 'Khác'))];

  return (
    <div className="page">
      <div className="chips">
        {Object.entries(FILTERS).map(([k, f]) => {
          const n = graph.screens.filter((s) => f.test(s, open)).length;
          return <button key={k} type="button" className={`fchip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)} disabled={!n && k !== 'all'}>{f.label} <b>{n}</b></button>;
        })}
      </div>
      {graph.jobsEnabled && list.some((s) => s.path) && (
        <div className="chips">
          <button className="btn" type="button" onClick={() => startJob({ mode: 'screens', screens: list.filter((s) => s.path).map((s) => s.id) })}>
            Chụp lại {list.filter((s) => s.path).length} màn đang hiện
          </button>
          {jobMsg && <span className="muted small">{jobMsg}</span>}
        </div>
      )}
      {!list.length && <p className="muted">Không có màn nào khớp.</p>}
      {groups.map((g) => (
        <section key={g}>
          <h3 className="group-title">{g}</h3>
          <div className="sgrid">
            {list.filter((s) => (s.group ?? 'Khác') === g).map((s) => {
              const r = s.lastResult;
              return (
                <button key={s.id} type="button" className={`scard${selected === s.id ? ' selected' : ''}`} onClick={() => onSelect(s.id)}>
                  <div className="sthumb">
                    {s.shot ? <img src={s.shot.url} alt="" loading="lazy" draggable="false" /> : <span className="muted small">Chưa có ảnh</span>}
                    {open[s.id] > 0 && <span className="badge-notes">{open[s.id]}</span>}
                  </div>
                  <div className="sbody">
                    <div className="sname">{s.name}</div>
                    <div className="mono muted small">{s.id}</div>
                    <div className="smeta">
                      {s.parent && <span className="chip state-chip">trạng thái</span>}
                      {s.states?.length > 0 && <span className="chip state-chip">{s.states.length + 1} trạng thái</span>}
                      {s.shot && <span className="vtag">v{s.shot.v}</span>}
                      {r && <RunChip status={r.status}>{r.status === 'changed' ? `v${r.from}→v${r.v}` : undefined}</RunChip>}
                      {!s.path && <span className="chip r-warn">không có đường vào</span>}
                      {captureState(graph, s.id) ? <span className="chip r-changed">{CAPTURE_LABEL[captureState(graph, s.id)]}</span>
                        : s.stale && <span className="chip r-warn" title={s.stale.join('\n')}>cần chụp lại</span>}
                    </div>
                    <div className="muted small">{s.shot ? `Chụp ${fmtTime(s.shot.capturedAt)}` : 'Chạy mflow capture ' + s.id}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
