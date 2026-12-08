import React, { useEffect, useState } from 'react';
import { Cmd, RunChip } from '../Bits.jsx';
import { JobCard } from '../JobsUI.jsx';
import { RUN_STATUS, api, fmtPct, fmtTime, runName } from '../util.js';

const dur = (r) => (r.finishedAt ? `${Math.max(1, Math.round((new Date(r.finishedAt) - new Date(r.startedAt)) / 1000))} giây` : 'đang chạy');

function Counts({ c }) {
  if (!c) return null;
  return (
    <span className="counts">
      {c.changed > 0 && <RunChip status="changed">{c.changed} đổi</RunChip>}
      {c.new > 0 && <RunChip status="new">{c.new} mới</RunChip>}
      {c.failed > 0 && <RunChip status="failed">{c.failed} lỗi</RunChip>}
      {c.same > 0 && <span className="muted small">{c.same} giữ nguyên</span>}
    </span>
  );
}

function ResultRow({ x, run, byId, onSelect, onCompare, mutate }) {
  const s = byId[x.screen];
  const ver = (v) => s?.shot?.versions.find((y) => y.v === v);
  const [made, setMade] = useState(null);
  const f = x.failure;
  const makeTask = async () => {
    const ready = f?.stuckAt?.kind === 'ready';
    const where = (ready ? f.stuckAt.to : f?.stuckAt?.from) ?? x.screen;
    const n = await mutate('api/notes', 'POST', {
      screen: byId[where] ? where : x.screen,
      type: 'bug',
      element: (ready ? f.stuckAt.ready : f?.stuckAt?.action) ?? undefined,
      text: `Không chạy tới được màn ${s?.name ?? x.screen} (${x.screen}) ở lượt ${runName(run)}: ${x.error}${f?.step ? `\nStep lỗi: ${f.step}` : ''}`,
    });
    setMade(n.id);
  };
  return (
    <div className={`rrow r-${x.status}`}>
      <div className="rrow-main">
        <div className="rrow-title">
          <RunChip status={x.status} />
          <span className="go" onClick={() => onSelect(x.screen)}>{s?.name ?? x.screen}</span>
          <code className="muted">{x.screen}</code>
          {x.retried && (x.status === 'failed'
            ? <span className="flaky" title="Đã chạy lại mà vẫn lỗi">lỗi cả lần chạy lại</span>
            : <span className="flaky" title="Lần đầu lỗi, chạy lại thì qua: thường do API chậm hoặc chập chờn">chập chờn</span>)}
          <span className="spacer" />
          {x.status === 'changed' && <span className="muted small">v{x.from} → v{x.v} · khác {fmtPct(x.diff?.ratio ?? 0)}</span>}
          {(x.status === 'same' || x.status === 'new') && <span className="muted small">v{x.v}</span>}
        </div>
        {x.status === 'failed' && (
          <div className="fail">
            <div>{x.error}</div>
            {f?.step && <div className="muted small">Step lỗi: <code>{f.step}</code></div>}
            {x.path && <div className="muted small">Đường đi: {x.path}</div>}
            <div className="row-actions">
              <Cmd cmd={`mflow open ${x.screen}`} />
              {made ? <span className="muted small">Đã tạo {made}</span> : <button className="btn small" type="button" onClick={makeTask}>Tạo task</button>}
            </div>
          </div>
        )}
      </div>
      <div className="rrow-shots">
        {x.status === 'changed' && ver(x.from) && ver(x.v) && (
          <button type="button" className="pair" title="So sánh" onClick={() => onCompare(x.screen, x.from, x.v)}>
            <img src={ver(x.from).url} alt={`v${x.from}`} loading="lazy" /><span>→</span><img src={ver(x.v).url} alt={`v${x.v}`} loading="lazy" />
          </button>
        )}
        {x.status === 'new' && ver(x.v) && <img src={ver(x.v).url} alt={`v${x.v}`} loading="lazy" />}
        {x.status === 'failed' && f?.shot && (
          <a href={`runs/${f.shot}`} target="_blank" rel="noreferrer" title="Màn hình lúc Maestro dừng"><img src={`runs/${f.shot}`} alt="Lúc lỗi" loading="lazy" onError={(e) => { e.currentTarget.closest('a').replaceWith(Object.assign(document.createElement('span'), { className: 'muted small', textContent: 'Ảnh lúc lỗi đã được dọn (chỉ giữ 10 lượt gần nhất).' })); }} /></a>
        )}
      </div>
    </div>
  );
}

export default function RunsPage({ graph, byId, sub, onRun, onSelect, onCompare, mutate }) {
  const runs = graph.runs;
  const id = sub ?? runs[0]?.id;
  const [run, setRun] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api(`api/runs/${encodeURIComponent(id)}`).then((r) => { if (alive) { setRun(r); setErr(null); } }, (e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [id, graph.runs]);

  if (!runs.length) {
    return (
      <div className="page">
        {(graph.jobs ?? []).map((j) => <JobCard key={j.id} job={j} graph={graph} mutate={mutate} />)}
        <p>Chưa có lượt chạy nào.</p>
        <p className="muted">Mỗi lần chạy <code>mflow capture</code> là một lượt: chụp lại các màn, so với phiên bản trước và ghi lại màn nào đổi, màn nào lỗi đường đi.</p>
        <Cmd cmd='mflow capture --all --label "Build 1.0"' />
      </div>
    );
  }
  const ORDER = { failed: 0, changed: 1, new: 2, same: 3 }; // lỗi và đổi lên đầu
  const results = (run?.results.filter((x) => filter === 'all' || x.status === filter) ?? []).sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  return (
    <div className="runs">
      <nav className="run-list" aria-label="Các lượt chạy">
        {runs.map((r) => (
          <button key={r.id} type="button" className={`run-item${r.id === id ? ' on' : ''}`} onClick={() => onRun(r.id)}>
            <div className="run-name">{runName(r)}</div>
            <div className="muted small">{fmtTime(r.startedAt)}{r.git ? ` · ${r.git.branch}@${r.git.commit}` : ''}</div>
            <Counts c={r.counts} />
          </button>
        ))}
      </nav>
      <div className="run-detail">
        {(graph.jobs ?? []).filter((j) => j.status === 'running' || j.status === 'queued').map((j) => <JobCard key={j.id} job={j} graph={graph} mutate={mutate} />)}
        {err && <p className="error-text">{err}</p>}
        {run && (
          <>
            <h2>{runName(run)}</h2>
            <div className="run-meta">
              <span className="mono">{run.id}</span>
              <span>{fmtTime(run.startedAt)} · {dur(run)}</span>
              {run.git && <span>{run.git.branch}@<span className="mono">{run.git.commit}</span>{run.git.dirty ? ' · có sửa chưa commit' : ''}</span>}
              {run.device && <span>Thiết bị {run.device}</span>}
              {run.trigger && <code>mflow {run.trigger}</code>}
            </div>
            <div className="chips">
              {['all', 'changed', 'failed', 'new', 'same'].map((k) => {
                const n = k === 'all' ? run.results.length : run.results.filter((x) => x.status === k).length;
                return <button key={k} type="button" className={`fchip${filter === k ? ' on' : ''}`} disabled={!n} onClick={() => setFilter(k)}>{k === 'all' ? 'Tất cả' : RUN_STATUS[k]} <b>{n}</b></button>;
              })}
            </div>
            {results.map((x) => <ResultRow key={x.screen} x={x} run={run} byId={byId} onSelect={onSelect} onCompare={onCompare} mutate={mutate} />)}
          </>
        )}
      </div>
    </div>
  );
}
