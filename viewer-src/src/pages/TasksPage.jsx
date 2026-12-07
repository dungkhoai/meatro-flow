import React, { useMemo, useState } from 'react';
import { CopyButton, RegionCrop } from '../Bits.jsx';
import { ACTIVE, STATUS, TYPES, agentPrompt, fmtTime, reportedVersion } from '../util.js';

const COLS = ['open', 'in_progress', 'review', 'done'];

function toMarkdown(notes, byId) {
  return notes.map((n) => {
    const s = byId[n.screen];
    return `- [${STATUS[n.status]}] **${n.id}** · ${TYPES[n.type] ?? n.type} · màn ${s?.name ?? n.screen} (\`${n.screen}\`)${n.element ? ` › \`${n.element}\`` : ''}\n  ${n.text}${n.author ? ` — ${n.author}` : ''}\n  Mở màn: \`mflow open ${n.screen}\` · ngữ cảnh: \`mflow task ${n.id}\``;
  }).join('\n');
}

function TaskCard({ n, s, onSelect, onCompare, setStatus }) {
  const before = reportedVersion(n, s);
  const canCompare = before && s?.shot && before.v !== s.shot.v;
  return (
    <div className={`tcard s-${n.status}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', n.id)}
      onClick={() => onSelect(n.screen)}>
      <div className="tcard-head">
        <b>{n.id}</b><span className="muted">{TYPES[n.type] ?? n.type}</span>
        <span className="spacer" />
        <span className="muted small">{n.author}</span>
      </div>
      <div className="tcard-text">{n.text}</div>
      {n.region && s?.shot && <RegionCrop src={(before ?? s.shot).url} region={n.region} height={54} />}
      <div className="tcard-screen"><span className="go">{s?.name ?? n.screen}</span>{n.element && <code className="muted"> › {n.element}</code>}</div>
      {n.status === 'review' && n.review && (
        <div className={`review-hint${n.review.regionChanged === false ? ' warn' : ''}`}>
          Ảnh mới v{n.review.from}→v{n.review.to}
          {n.review.regionChanged === true && ' · vùng task có thay đổi'}
          {n.review.regionChanged === false && ' · vùng task KHÔNG đổi, kiểm tra kỹ'}
        </div>
      )}
      {n.resolution && <div className="note-res">Dev: {n.resolution}</div>}
      <div className="tcard-actions" onClick={(e) => e.stopPropagation()}>
        {canCompare && <button className="btn small" type="button" onClick={() => onCompare(n)}>Trước / sau</button>}
        {n.status === 'review' && <>
          <button className="btn small ok" type="button" onClick={() => setStatus(n, 'done')}>Đạt</button>
          <button className="btn small danger" type="button" onClick={() => setStatus(n, 'open')}>Chưa đạt</button>
        </>}
        {ACTIVE.has(n.status) && s && <CopyButton text={agentPrompt(n, s)} label="Copy cho agent" />}
      </div>
      <div className="muted small">{fmtTime(n.updated ?? n.created)}</div>
    </div>
  );
}

export default function TasksPage({ graph, byId, search, onSelect, onCompare, mutate }) {
  const [type, setType] = useState('');
  const [author, setAuthor] = useState('');
  const [over, setOver] = useState(null);
  const authors = useMemo(() => [...new Set(graph.notes.map((n) => n.author).filter(Boolean))].sort(), [graph]);
  const q = search.trim().toLowerCase();
  const notes = graph.notes.filter((n) => (!type || n.type === type) && (!author || n.author === author)
    && (!q || [n.id, n.text, n.screen, byId[n.screen]?.name, n.element].some((v) => String(v ?? '').toLowerCase().includes(q))));
  const setStatus = (n, status) => mutate(`/api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status });

  return (
    <div className="page board-page">
      <div className="chips">
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Loại">
          <option value="">Mọi loại</option>
          {Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Người báo">
          <option value="">Mọi người báo</option>
          {authors.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <span className="spacer" />
        <CopyButton text={toMarkdown(notes.filter((n) => n.status !== 'done'), byId)} label="Copy danh sách (Markdown)" className="btn" />
      </div>
      <div className="board">
        {COLS.map((c) => {
          const items = notes.filter((n) => n.status === c);
          return (
            <section key={c} className={`col${over === c ? ' over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(c); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const n = graph.notes.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (n && n.status !== c) setStatus(n, c); }}>
              <h3 className={`col-title s-${c}`}>{STATUS[c]} <span className="muted">{items.length}</span></h3>
              {c === 'review' && items.length > 0 && <p className="muted small col-hint">QC: xem trước/sau rồi bấm Đạt hoặc Chưa đạt.</p>}
              {items.map((n) => <TaskCard key={n.id} n={n} s={byId[n.screen]} onSelect={onSelect} onCompare={onCompare} setStatus={setStatus} />)}
              {!items.length && <p className="muted small col-empty">Kéo task vào đây</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
