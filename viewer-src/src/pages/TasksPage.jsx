import React, { useEffect, useRef, useState } from 'react';
import { AssignButton } from '../Agent.jsx';
import { CopyButton, CopyIcon, RegionCrop } from '../Bits.jsx';
import { imageUrl } from '../qcUtil.js';
import { ACTIVE, STATUS, TYPES, agentPrompt, fmtTime, reportedVersion, plain } from '../util.js';

const DONE_MAX = 60; // cột Xong chỉ dài thêm mãi

const COLS = ['open', 'in_progress', 'review', 'done'];

function toMarkdown(notes, byId) {
  return notes.map((n) => {
    const s = byId[n.screen];
    return `- [${STATUS[n.status]}] **${n.id}** · ${TYPES[n.type] ?? n.type} · ${n.screen ? `màn ${s?.name ?? n.screen} (\`${n.screen}\`)` : `ảnh EVD ${n.image}`}${n.build ? ` · bản ${n.build}` : ''}${n.element ? ` › \`${n.element}\`` : ''}\n  ${n.text}${n.author ? ` — ${n.author}` : ''}\n  ${n.screen ? `Mở màn: \`mflow open ${n.screen}\` · ` : ''}Ngữ cảnh: \`mflow task ${n.id}\``;
  }).join('\n');
}

function TaskCard({ n, s, image, graph, open, mutate, onOpen, onCompare, onReview }) {
  const before = reportedVersion(n, s);
  const canCompare = !n.image && before && s?.shot && before.v !== s.shot.v;
  return (
    <div className={`tcard s-${n.status}${open ? ' selected' : ''}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', n.id)}
      onClick={() => onOpen(n.id)}>
      <div className="tcard-head">
        <b>{n.id}</b><span className="muted">{TYPES[n.type] ?? n.type}</span>
        <span className="spacer" />
        <span className="muted small">{n.author}</span>
      </div>
      <div className="tcard-text">{n.text}</div>
      {image && n.region && <RegionCrop src={imageUrl(image)} region={n.region} height={54} />}
      {!n.image && n.region && s?.shot && <RegionCrop src={(before ?? s.shot).url} region={n.region} height={54} />}
      <div className="tcard-screen"><span className="go">{s?.name ?? n.screen ?? 'Chưa gắn màn'}</span>{n.image && <span className="muted"> · ảnh EVD{n.build ? `, bản ${n.build}` : ''}</span>}{n.element && <code className="muted"> › {n.element}</code>}</div>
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

/** Task khớp bộ lọc, đúng thứ tự đang hiện. sort: { key, down } hoặc null (việc chưa xong trước, mới sửa trước). */
export function orderTasks({ graph, byId, search, filter, list, sort }) {
  const q = plain(search.trim());
  const notes = graph.notes.filter((n) => ['type', 'author', 'build', 'screen'].every((k) => !filter[k] || n[k] === filter[k])
    && (!q || [n.id, n.text, n.screen, byId[n.screen]?.name, n.element].some((v) => plain(v).includes(q))));
  const state = (n) => COLS.indexOf(n.status), time = (n) => n.updated ?? n.created ?? '';
  if (!list) return COLS.flatMap((c) => { const l = notes.filter((n) => n.status === c).reverse(); return c === 'done' ? l.slice(0, DONE_MAX) : l; });
  notes.sort((a, b) => state(a) - state(b) || time(b).localeCompare(time(a)));
  if (!sort) return notes;
  const of = { id: (n) => Number(n.id.split('-').pop()) || 0, status: state, updated: time, type: (n) => plain(TYPES[n.type] ?? n.type), screen: (n) => plain(byId[n.screen]?.name ?? n.screen) }[sort.key] ?? ((n) => plain(n[sort.key]));
  notes.sort((a, b) => { const x = of(a), y = of(b); return (typeof x === 'number' ? x - y : x.localeCompare(y)) * (sort.down ? -1 : 1); });
  return notes;
}

const COLUMNS = [['shot', ''], ['id', 'Mã'], ['status', 'Trạng thái'], ['type', 'Loại'], ['text', 'Nội dung'], ['screen', 'Màn hình'], ['author', 'Người báo'], ['build', 'Bản build'], ['updated', 'Cập nhật'], ['act', '']];

function TaskTable({ rows, byId, images, graph, open, sort, setSort, onOpen, onReview, setStatus, mutate }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); }, [open]);
  // Bấm lần lượt: tăng dần, giảm dần, về mặc định.
  const next = (key) => setSort(sort?.key !== key ? { key, down: false } : sort.down ? null : { key, down: true });
  if (!rows.length) return <p className="muted">Không có task nào khớp.</p>;
  return (
    <div className="ttable-wrap" ref={ref}>
      <table className="ttable">
        <thead><tr>{COLUMNS.map(([k, l]) => (
          <th key={k} className={`c-${k}`} aria-sort={sort?.key === k ? (sort.down ? 'descending' : 'ascending') : undefined}>
            {l && <button type="button" className={sort?.key === k ? 'on' : ''} title={`Sắp theo ${l}`} onClick={() => next(k)}>{l}{sort?.key === k && <span aria-hidden="true">{sort.down ? ' ↓' : ' ↑'}</span>}</button>}
          </th>
        ))}</tr></thead>
        <tbody>{rows.map((n) => {
          const s = byId[n.screen], image = images[n.image];
          const src = image ? image.type !== 'video' && imageUrl(image) : (reportedVersion(n, s) ?? s?.shot)?.url;
          const stop = (e) => e.stopPropagation();
          return (
            <tr key={n.id} className={`s-${n.status}`} aria-current={open === n.id} onClick={() => onOpen(n.id)}>
              <td className="c-shot">{n.region && src && <RegionCrop src={src} region={n.region} height={34} width={56} />}</td>
              <td className="c-id"><button type="button" className="tid" aria-label={`Mở ${n.id}`}>{n.id}</button></td>
              <td className="c-status" onClick={stop}><span className={`dot s-${n.status}`} /><select value={n.status} aria-label={`Trạng thái ${n.id}`} onChange={(e) => setStatus(n, e.target.value)}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td className="c-type muted">{TYPES[n.type] ?? n.type}</td>
              <td className="c-text"><div><span className="ellipsis" title={n.text}>{n.text.split('\n').filter((l) => l.trim()).join(' · ')}</span>{n.status === 'review' && n.review?.regionChanged === false && <span className="chip r-warn">vùng không đổi</span>}</div></td>
              <td className={`c-screen ${s ? 'go' : 'muted'}`}>{s?.name ?? n.screen ?? (image ? 'EVD' : 'Chưa gắn màn')}</td>
              <td className="c-author muted">{n.author}</td>
              <td className="c-build muted">{n.build}</td>
              <td className="c-updated muted">{fmtTime(n.updated ?? n.created)}</td>
              <td className="c-act" onClick={stop}>{(s || image) && <div>
                {n.status === 'review' && <button className="btn small primary" type="button" onClick={() => onReview(n.id)}>Kiểm tra</button>}
                {ACTIVE.has(n.status) && <><AssignButton n={n} graph={graph} mutate={mutate} /><CopyIcon text={agentPrompt(n, s)} label="Copy lời nhắn để dán vào agent" /></>}
              </div>}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

export default function TasksPage({ graph, byId, rows, list, sort, setSort, open, onOpen, onNew, onCompare, onReview, onMap, onQc, mutate }) {
  const [over, setOver] = useState(null);
  const images = Object.fromEntries(graph.qc.map((e) => [e.id, e]));
  const setStatus = (n, status) => mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status });
  const review = rows.filter((n) => n.status === 'review' && (byId[n.screen] || images[n.image]));

  if (!graph.notes.length) {
    return (
      <div className="empty">
        <h2>Chưa có task nào</h2>
        <p>Mở một màn, kéo trên ảnh để khoanh chỗ sai rồi ghi cần sửa gì. Task sẽ hiện ở đây để giao cho agent và kiểm tra sau khi sửa.</p>
        <div className="empty-actions"><button type="button" className="btn primary" onClick={onNew}>Thêm task</button><button type="button" className="btn" onClick={onMap}>Khoanh trên màn đã chụp</button><button type="button" className="btn" onClick={onQc}>Thêm ảnh EVD</button></div>
      </div>
    );
  }
  const props = { byId, images, graph, open, mutate, onOpen, onReview };
  return (
    <div className="page board-page">
      <div className="chips">
        {review.length > 0
          ? <button type="button" className="btn primary" onClick={() => onReview(review[0].id, review.map((n) => n.id))}>Kiểm tra lần lượt ({review.length})</button>
          : <span className="muted">{rows.length} task</span>}
        <span className="spacer" />
        <CopyButton text={toMarkdown(rows.filter((n) => n.status !== 'done'), byId)} label="Copy danh sách (Markdown)" />
      </div>
      {list ? <TaskTable rows={rows} sort={sort} setSort={setSort} setStatus={setStatus} {...props} /> : (
        <div className="board">
          {COLS.map((c) => {
            const items = rows.filter((n) => n.status === c);
            const more = c === 'done' && items.length === DONE_MAX;
            return (
              <section key={c} className={`col${over === c ? ' over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setOver(c); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); const n = graph.notes.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (n && n.status !== c) setStatus(n, c); }}>
                <h3 className={`col-title s-${c}`}>{STATUS[c]} <span className="muted">{items.length}{more ? '+' : ''}</span></h3>
                {items.map((n) => <TaskCard key={n.id} n={n} s={byId[n.screen]} image={images[n.image]} graph={graph} open={open === n.id} mutate={mutate} onOpen={onOpen} onCompare={onCompare} onReview={onReview} />)}
                {!items.length && <p className="muted small col-empty">Trống</p>}
                {more && <p className="muted small col-empty">Chỉ hiện {DONE_MAX} task mới nhất. Xem đủ ở dạng Danh sách.</p>}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
