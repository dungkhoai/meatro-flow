import React, { useState } from 'react';
import { AssignButton } from '../Agent.jsx';
import { CopyButton, CopyIcon, RegionCrop } from '../Bits.jsx';
import { imageUrl } from '../qcUtil.js';
import { ACTIVE, STATUS, TYPES, agentPrompt, fmtTime, reportedVersion, plain } from '../util.js';

const COLS = ['open', 'in_progress', 'review', 'done'];

function toMarkdown(notes, byId) {
  return notes.map((n) => {
    const s = byId[n.screen];
    return `- [${STATUS[n.status]}] **${n.id}** · ${TYPES[n.type] ?? n.type} · ${n.screen ? `màn ${s?.name ?? n.screen} (\`${n.screen}\`)` : `ảnh QC ${n.image}`}${n.build ? ` · bản ${n.build}` : ''}${n.element ? ` › \`${n.element}\`` : ''}\n  ${n.text}${n.author ? ` — ${n.author}` : ''}\n  ${n.screen ? `Mở màn: \`mflow open ${n.screen}\` · ` : ''}Ngữ cảnh: \`mflow task ${n.id}\``;
  }).join('\n');
}

function TaskCard({ n, s, image, graph, mutate, onSelect, onCompare, onReview }) {
  const before = reportedVersion(n, s);
  const canCompare = !n.image && before && s?.shot && before.v !== s.shot.v;
  return (
    <div className={`tcard s-${n.status}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', n.id)}
      onClick={() => onSelect(n)}>
      <div className="tcard-head">
        <b>{n.id}</b><span className="muted">{TYPES[n.type] ?? n.type}</span>
        <span className="spacer" />
        <span className="muted small">{n.author}</span>
      </div>
      <div className="tcard-text">{n.text}</div>
      {image && n.region && <RegionCrop src={imageUrl(image)} region={n.region} height={54} />}
      {!n.image && n.region && s?.shot && <RegionCrop src={(before ?? s.shot).url} region={n.region} height={54} />}
      <div className="tcard-screen"><span className="go">{s?.name ?? n.screen ?? 'Chưa gắn màn'}</span>{n.image && <span className="muted"> · ảnh QC{n.build ? `, bản ${n.build}` : ''}</span>}{n.element && <code className="muted"> › {n.element}</code>}</div>
      {n.status === 'review' && n.review && (
        <div className={`review-hint${n.review.regionChanged === false ? ' warn' : ''}`}>
          Ảnh mới v{n.review.from}→v{n.review.to}
          {n.review.regionChanged === true && ' · vùng task có thay đổi'}
          {n.review.regionChanged === false && ' · vùng task KHÔNG đổi, kiểm tra kỹ'}
        </div>
      )}
      {n.resolution && <div className="note-res">Dev: {n.resolution}</div>}
      <div className="tcard-actions" onClick={(e) => e.stopPropagation()}>
        {n.status === 'review' && (s || image) && <button className="btn small primary" type="button" onClick={() => onReview(n.id)}>Kiểm tra</button>}
        {n.status !== 'review' && canCompare && <button className="btn small" type="button" onClick={() => onCompare(n)}>Trước / sau</button>}
        {ACTIVE.has(n.status) && (s || image) && <AssignButton n={n} graph={graph} mutate={mutate} />}
        {ACTIVE.has(n.status) && (s || image) && <CopyIcon text={agentPrompt(n, s)} label="Copy lời nhắn để dán vào agent" />}
      </div>
      <div className="muted small">{fmtTime(n.updated ?? n.created)}</div>
    </div>
  );
}

export default function TasksPage({ graph, byId, search, filter, onSelect, onCompare, onReview, onMap, onQc, mutate }) {
  const [over, setOver] = useState(null);
  const images = Object.fromEntries(graph.qc.map((e) => [e.id, e]));
  const q = plain(search.trim());
  const notes = graph.notes.filter((n) => ['type', 'author', 'build', 'screen'].every((k) => !filter[k] || n[k] === filter[k])
    && (!q || [n.id, n.text, n.screen, byId[n.screen]?.name, n.element].some((v) => plain(v).includes(q))));
  const setStatus = (n, status) => mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status });
  const review = notes.filter((n) => n.status === 'review' && (byId[n.screen] || images[n.image]));

  if (!graph.notes.length) {
    return (
      <div className="empty">
        <h2>Chưa có task nào</h2>
        <p>Mở một màn, kéo trên ảnh để khoanh chỗ sai rồi ghi cần sửa gì. Task sẽ hiện ở đây để giao cho agent và kiểm tra sau khi sửa.</p>
        <div className="empty-actions"><button type="button" className="btn primary" onClick={onMap}>Khoanh trên màn đã chụp</button><button type="button" className="btn" onClick={onQc}>Thêm ảnh QC</button></div>
      </div>
    );
  }
  return (
    <div className="page board-page">
      <div className="chips">
        {review.length > 0
          ? <button type="button" className="btn primary" onClick={() => onReview(review[0].id, review.map((n) => n.id))}>Kiểm tra lần lượt ({review.length})</button>
          : <span className="muted">{notes.length === graph.notes.length ? `${notes.length} task` : `${notes.length}/${graph.notes.length} task khớp bộ lọc`}</span>}
        <span className="spacer" />
        <CopyButton text={toMarkdown(notes.filter((n) => n.status !== 'done'), byId)} label="Copy danh sách (Markdown)" />
      </div>
      <div className="board">
        {COLS.map((c) => {
          const items = notes.filter((n) => n.status === c);
          return (
            <section key={c} className={`col${over === c ? ' over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(c); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const n = graph.notes.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (n && n.status !== c) setStatus(n, c); }}>
              <h3 className={`col-title s-${c}`}>{STATUS[c]} <span className="muted">{items.length}</span></h3>
              {items.map((n) => <TaskCard key={n.id} n={n} s={byId[n.screen]} image={images[n.image]} graph={graph} mutate={mutate} onSelect={onSelect} onCompare={onCompare} onReview={onReview} />)}
              {!items.length && <p className="muted small col-empty">Trống</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
