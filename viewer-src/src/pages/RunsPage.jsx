import React, { useEffect, useState } from 'react';
import { RunChip } from '../Bits.jsx';
import ImageView from '../ImageView.jsx';
import { JobCard } from '../JobsUI.jsx';
import { RUN_STATUS, api, fmtPct, fmtTime, runName } from '../util.js';

const dur = (r) => (r.finishedAt ? `${Math.max(1, Math.round((new Date(r.finishedAt) - new Date(r.startedAt)) / 1000))} giây` : 'đang chạy');

function ResultRow({ x, run, byId, onSelect, onCompare, onImage, mutate }) {
  const s = byId[x.screen];
  const ver = (v) => s?.shot?.versions.find((y) => y.v === v);
  const [made, setMade] = useState(null);
  const [gone, setGone] = useState(false);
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
          <button type="button" className="link" title={x.screen} onClick={() => onSelect(x.screen)}>{s?.name ?? x.screen}</button>
          {x.retried && (x.status === 'failed'
            ? <span className="flaky" title="Đã chạy lại mà vẫn lỗi">lỗi cả lần chạy lại</span>
            : <span className="flaky" title="Lần đầu lỗi, chạy lại thì qua: thường do API chậm hoặc chập chờn">chập chờn</span>)}
          <span className="spacer" />
          {x.status === 'changed' && <span className="muted small">khác {fmtPct(x.diff?.ratio ?? 0)}</span>}
          {(x.status === 'same' || x.status === 'new') && <span className="muted small">v{x.v}</span>}
        </div>
        {x.status === 'failed' && (
          <div className="fail">
            <div>{x.error}</div>
            {f?.step && <div className="muted small">Step lỗi: <code>{f.step}</code></div>}
            {x.path && <div className="muted small">Đường đi: {x.path}</div>}
            <div className="row-actions">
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
        {x.status === 'new' && ver(x.v) && <button type="button" className="shot-btn" title="Xem ảnh lớn" onClick={() => onImage(x.screen)}><img src={ver(x.v).url} alt={`v${x.v}`} loading="lazy" /></button>}
        {x.status === 'failed' && f?.shot && (
          gone ? <span className="muted small">Ảnh lúc lỗi đã được dọn (chỉ giữ 10 lượt gần nhất).</span>
            : <button type="button" className="shot-btn" title="Màn hình lúc Maestro dừng. Bấm để xem ảnh lớn" onClick={() => onImage(x.screen)}><img src={`runs/${f.shot}`} alt="Lúc lỗi" loading="lazy" onError={() => setGone(true)} /></button>
        )}
      </div>
    </div>
  );
}

export default function RunsPage({ graph, byId, sub, onSelect, onCompare, onLog, mutate }) {
  const runs = graph.runs;
  const id = sub ?? runs[0]?.id;
  const [run, setRun] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('all');
  const [image, setImage] = useState(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api(`api/runs/${encodeURIComponent(id)}`).then((r) => { if (alive) { setRun(r); setErr(null); } }, (e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [id, graph.runs]);

  if (!runs.length) {
    return (
      <div className="page">
        {(graph.jobs ?? []).map((j) => <JobCard key={j.id} job={j} graph={graph} mutate={mutate} onLog={onLog} />)}
        <p>Chưa có lượt chụp nào.</p>
        <p className="muted">Bấm Chụp lại ở trên để chụp. Mỗi lượt so ảnh mới với bản trước, cho biết màn nào đổi và màn nào không vào được.</p>
      </div>
    );
  }
  const ORDER = { failed: 0, changed: 1, new: 2, same: 3 }; // lỗi và đổi lên đầu
  const results = (run?.results.filter((x) => filter === 'all' || x.status === filter) ?? []).sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  // Ảnh xem lớn được trong lượt này: ảnh lúc lỗi và ảnh của màn mới (màn đổi thì mở So sánh).
  const images = results.flatMap((x) => {
    const s = byId[x.screen], name = s?.name ?? x.screen;
    if (x.status === 'failed' && x.failure?.shot) return [{ key: x.screen, url: `runs/${x.failure.shot}`, title: `${name} · lúc lỗi`, note: <><div>{x.error}</div>{x.failure.step && <div className="muted">Step lỗi: <code>{x.failure.step}</code></div>}</> }];
    const v = x.status === 'new' && s?.shot?.versions.find((y) => y.v === x.v);
    return v ? [{ key: x.screen, url: v.url, title: `${name} · v${x.v}` }] : [];
  });

  return (
    <div className="runs">
      <div className="run-detail">
        {(graph.jobs ?? []).filter((j) => j.status === 'running' || j.status === 'queued').map((j) => <JobCard key={j.id} job={j} graph={graph} mutate={mutate} onLog={onLog} />)}
        {err && <p className="error-text">{err}</p>}
        {run && (
          <>
            <h2>{runName(run)}</h2>
            <div className="run-meta">
              <span title={run.id}>{fmtTime(run.startedAt)} · {dur(run)}</span>
              {run.git && <span>{run.git.branch}@<span className="mono">{run.git.commit}</span>{run.git.dirty ? ' · có sửa chưa commit' : ''}</span>}
              {run.device && <span>Thiết bị {run.device}</span>}
            </div>
            {run.trigger && <details className="run-cmd muted small"><summary>Lệnh đã chạy</summary><code>{/^job /.test(run.trigger) ? run.trigger : `mflow ${run.trigger}`}</code></details>}
            <div className="chips">
              {['all', 'changed', 'failed', 'new', 'same'].map((k) => {
                const n = k === 'all' ? run.results.length : run.results.filter((x) => x.status === k).length;
                if (!n && k !== filter) return null;
                return <button key={k} type="button" className={`fchip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? 'Tất cả' : RUN_STATUS[k]} <b>{n}</b></button>;
              })}
            </div>
            <div className="rgrid">{results.map((x) => <ResultRow key={x.screen} x={x} run={run} byId={byId} onSelect={onSelect} onCompare={onCompare} onImage={setImage} mutate={mutate} />)}</div>
          </>
        )}
      </div>
      {image && <ImageView items={images} start={image} onClose={() => setImage(null)} />}
    </div>
  );
}
