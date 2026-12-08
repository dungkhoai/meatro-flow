import React, { useState } from 'react';
import ShotEditor from './ShotEditor.jsx';
import NoteEditor from './NoteEditor.jsx';
import { CopyButton, Cmd, RunChip } from './Bits.jsx';
import { CAPTURE_LABEL, captureState, useStartJob } from './JobsUI.jsx';
import { ACTIVE, OPEN, STATUS, TYPES, agentPrompt, fmtPct, fmtTime, isStale, noteNum, reportedVersion } from './util.js';

function Crumbs({ path, onSelect }) {
  if (!path) return <p className="error-text">Không có đường vào màn này. Thêm action trỏ tới nó hoặc khai báo deepLink.</p>;
  return (
    <>
      {path.requires.length > 0 && <p className="muted">Chạy trước: {path.requires.map((r, i) => <span key={r}>{i > 0 && ', '}<code>{r}</code></span>)}</p>}
      <div className="crumbs">
        {path.parts.map((x, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="arrow">→</span>}
            {x.type === 'launch' && <span className="crumb">Mở app</span>}
            {x.type === 'deeplink' && <span className="crumb mono">{x.url}</span>}
            {x.type === 'screen' && <span className="crumb screen" onClick={() => onSelect(x.id, { center: true })}>{x.name}</span>}
            {x.type === 'tap' && <span className="crumb tap" title={x.id}>bấm “{x.label}”</span>}
            {x.type === 'state' && <span className="crumb state" title={x.steps ? `${x.steps} bước thao tác` : 'khác dữ liệu (requires)'}>{x.steps ? 'thao tác' : 'dữ liệu'} → “{x.label}”</span>}
          </React.Fragment>
        ))}
      </div>
    </>
  );
}

/** Mọi trạng thái của màn (ảnh mặc định + từng trạng thái), xếp hàng ngang; bấm để chuyển. */
function StateStrip({ graph, screen: s, byId, onSelect }) {
  const base = byId[s.parent ?? s.id];
  if (!base?.states?.length) return null;
  const members = [base, ...base.states.map((id) => byId[id]).filter(Boolean)];
  const open = (id) => graph.notes.filter((n) => n.screen === id && OPEN.has(n.status)).length;
  return (
    <div className="state-row">
      <div className="state-row-head"><b>Trạng thái</b> <span className="muted small">{members.length} ảnh · bấm để xem và ghi task theo từng trạng thái</span></div>
      <div className="vstrip">
        {members.map((m) => {
          const k = open(m.id);
          const failed = m.lastResult?.status === 'failed';
          return (
            <button key={m.id} type="button" className={`vthumb sthumb-state${m.id === s.id ? ' cur' : ''}`} onClick={() => onSelect(m.id, { center: true })}
              title={m.parent ? `${m.stateName}${m.description ? ` · ${m.description}` : ''}` : (base.defaultState ?? 'Mặc định')}>
              {m.shot ? <img src={m.shot.url} alt={m.stateName ?? m.name} loading="lazy" draggable="false" /> : <span className="vph muted">Chưa có ảnh</span>}
              {k > 0 && <span className="badge-notes">{k}</span>}
              <b className="ellipsis">{m.parent ? m.stateName : (base.defaultState ?? 'Mặc định')}</b>
              <span className={`small ${failed ? 'error-text' : 'muted'} ellipsis`}>{failed ? 'lỗi đường đi' : m.parent ? `@${m.state}` : 'mặc định'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NoteCard({ note: n, screen: s, editing, onEdit, onHover, children, mutate, onCompareNote }) {
  const before = reportedVersion(n, s);
  const canCompare = before && s.shot && before.v !== s.shot.v;
  const setStatus = (status) => mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status });
  const el = n.element ? (s.actions.find((a) => a.id === n.element)?.label ?? n.element) : null;
  return (
    <div className={`note s-${n.status}${editing ? ' editing' : ''}`} onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)}>
      <div className="note-head">
        <span>
          {n.region && <span className={`num-inline s-${n.status}`}>{noteNum(n)}</span>}
          <b>{n.id}</b> · {TYPES[n.type] ?? n.type} · {n.author}
        </span>
        <select value={n.status} aria-label={`Trạng thái ${n.id}`}
          onChange={(e) => mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status: e.target.value })}>
          {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="note-text">{n.text}</div>
      {n.resolution && <div className="note-res">Đã sửa: {n.resolution}{n.resolvedBy ? ` · ${n.resolvedBy}` : ''}</div>}
      {el && <div className="muted">Tại: {el} <code>{n.element}</code></div>}
      {isStale(n, s) && <div className="muted">Vùng này khoanh trên ảnh v{before?.v ?? 'cũ'}, màn hình đã được chụp lại sau đó.</div>}
      {n.status === 'review' && n.review && (
        <div className={`review-hint${n.review.regionChanged === false ? ' warn' : ''}`}>
          Ảnh mới v{n.review.from}→v{n.review.to}
          {n.review.regionChanged === true && ' · vùng task có thay đổi'}
          {n.review.regionChanged === false && ' · vùng task KHÔNG đổi, kiểm tra kỹ'}
        </div>
      )}
      {children}
      {!editing && (
        <div className="note-actions">
          <button className="btn small" type="button" onClick={onEdit}>Sửa</button>
          {canCompare && <button className="btn small" type="button" onClick={() => onCompareNote(n)}>Trước / sau</button>}
          {n.status === 'review' && <>
            <button className="btn small ok" type="button" onClick={() => setStatus('done')}>Đạt</button>
            <button className="btn small danger" type="button" onClick={() => setStatus('open')}>Chưa đạt</button>
          </>}
          {ACTIVE.has(n.status) && <CopyButton text={agentPrompt(n, s)} label="Copy cho agent" />}
        </div>
      )}
    </div>
  );
}

export default function ScreenPanel({ graph, screen: s, byId, onSelect, mutate, onCompare, onCompareNote, onRun }) {
  const [draft, setDraft] = useState(null);
  const [hoverId, setHoverId] = useState(null);

  const notes = graph.notes.filter((n) => n.screen === s.id).sort((a, b) => OPEN.has(b.status) - OPEN.has(a.status));
  const incoming = graph.screens.flatMap((o) => o.actions.filter((a) => a.to === s.id).map((a) => ({ from: o, a })));
  if (s.parent) {
    const from = byId[s.from ? `${s.parent}@${s.from}` : s.parent];
    if (from) incoming.unshift({ from, a: { label: s.steps?.length ? `${s.steps.length} bước thao tác` : `dữ liệu: ${s.requires.join(', ') || 'như màn cha'}` } });
  }
  const issues = graph.issues.filter((i) => i.screen === s.id);

  const startEdit = (n) => {
    setDraft({ mode: 'edit', noteId: n.id, region: n.region ?? null, text: n.text, type: n.type, element: n.element ?? '', status: n.status });
    if (n.region) document.querySelector('.panel')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = async (d) => {
    if (d.mode === 'new') {
      await mutate('api/notes', 'POST', { screen: s.id, text: d.text, type: d.type, element: d.element || undefined, region: d.region ?? undefined, author: d.author });
    } else {
      const orig = graph.notes.find((n) => n.id === d.noteId);
      const sameRegion = JSON.stringify(orig?.region ?? null) === JSON.stringify(d.region ?? null);
      await mutate(`api/notes/${encodeURIComponent(d.noteId)}`, 'PATCH', {
        text: d.text, type: d.type, status: d.status, element: d.element || null,
        ...(sameRegion ? {} : { region: d.region ?? null }),
      });
    }
    setDraft(null);
  };
  const remove = async (id) => { await mutate(`api/notes/${encodeURIComponent(id)}`, 'DELETE'); setDraft(null); };

  // Popover nằm trên ảnh khi task có vùng; không có vùng thì form nằm trong thẻ task / cuối danh sách.
  const inlineEdit = draft && !draft.region;
  const [startJob, jobMsg] = useStartJob(mutate);
  const cap = captureState(graph, s.id);
  const editorProps = { draft, screen: s, onChange: setDraft, onSave: save, onCancel: () => setDraft(null), onDelete: remove };

  return (
    <>
      <div className="panel-head">
        <div><h2>{s.name}</h2><div className="mono muted">{s.tag ?? `screen_${s.id}`}{s.parent && <span className="state-tag"> · trạng thái @{s.state}</span>}</div></div>
        <button className="close" type="button" aria-label="Đóng" onClick={() => onSelect(null)}>×</button>
      </div>
      <div className="tags">
        {s.group && <span className="tag">{s.group}</span>}
        {s.deepLink && <span className="tag mono">{s.deepLink}</span>}
        {!s.path && <span className="tag" style={{ color: 'var(--warn)' }}>không có đường vào</span>}
        {s.parent && s.requires.map((r) => <span key={r} className="tag mono" title="Dữ liệu riêng của trạng thái">{r}</span>)}
        {s.ready && <span className="tag mono" title="Phần tử chờ hiện trước khi chụp">ready: {s.ready}</span>}
      </div>
      {s.description && <p className="muted small">{s.description}</p>}
      <StateStrip graph={graph} screen={s} byId={byId} onSelect={onSelect} />

      <ShotEditor screen={s} notes={notes} draft={draft} setDraft={setDraft} onSave={save} onDelete={remove} hoverId={hoverId} />
      {s.shot && (
        <div className="shot-meta">
          <b>v{s.shot.v}</b> · chụp {fmtTime(s.shot.capturedAt)}{s.shot.checkedAt && s.shot.checkedAt !== s.shot.capturedAt ? ` · kiểm tra lại ${fmtTime(s.shot.checkedAt)}, không đổi` : ''}
        </div>
      )}
      <div className="cap-row">
        {s.stale && !cap && <span className="stale-chip" title={s.stale.join('\n')}>Cần chụp lại: {s.stale.join(' · ')}</span>}
        {cap && <span className={`stale-chip cap-${cap}`}>{cap === 'now' && <span className="spin" />} {CAPTURE_LABEL[cap]}</span>}
        <span className="spacer" />
        {s.path && (graph.jobsEnabled
          ? <button className="btn small primary" type="button" disabled={Boolean(cap)} onClick={() => startJob({ mode: 'screens', screens: [s.id], build: false })}>Chụp lại màn này</button>
          : <span className="muted small" title="Chạy mflow serve --jobs để chụp từ viewer">Chụp: <code>mflow capture {s.id}</code></span>)}
      </div>
      {jobMsg && <div className="muted small">{jobMsg}</div>}
      {s.lastResult && (
        <div className={`last-run r-${s.lastResult.status}`}>
          <div>
            <RunChip status={s.lastResult.status} />{' '}
            Lượt gần nhất: <span className="go" onClick={() => onRun(s.lastResult.run)}>{graph.runs.find((r) => r.id === s.lastResult.run)?.label || s.lastResult.run}</span>
            <span className="muted"> · {fmtTime(s.lastResult.at)}</span>
          </div>
          {s.lastResult.status === 'failed' && <div className="error-text">{s.lastResult.error}{s.lastResult.failure?.step ? ` (${s.lastResult.failure.step})` : ''}</div>}
        </div>
      )}

      <h3>Ghi chú & task ({notes.length})</h3>
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} screen={s} mutate={mutate} onHover={setHoverId} onCompareNote={onCompareNote}
          editing={draft?.mode === 'edit' && draft.noteId === n.id} onEdit={() => startEdit(n)}>
          {inlineEdit && draft.mode === 'edit' && draft.noteId === n.id && <NoteEditor {...editorProps} />}
        </NoteCard>
      ))}
      {inlineEdit && draft.mode === 'new' ? (
        <div className="note editing"><NoteEditor {...editorProps} /></div>
      ) : (
        <button className="btn add-note" type="button"
          onClick={() => setDraft({ mode: 'new', region: null, text: '', type: 'bug', element: '', status: 'open' })}>
          + Task cho cả màn hình
        </button>
      )}
      {s.shot && <p className="muted small">Muốn ghi đúng vị trí: kéo hoặc bấm lên ảnh ở trên.</p>}

      {s.shot && (
        <>
          <h3>Phiên bản ảnh ({s.shot.versions.length})</h3>
          <div className="vstrip">
            {s.shot.versions.map((x, i) => {
              const prev = s.shot.versions[i + 1];
              return (
                <button key={x.v} type="button" className={`vthumb${i === 0 ? ' cur' : ''}`} disabled={!prev && i === 0}
                  title={prev ? `So v${prev.v} với v${x.v}` : i ? `So v${x.v} với bản hiện tại` : 'Bản đầu tiên'}
                  onClick={() => (prev ? onCompare(s.id, prev.v, x.v) : onCompare(s.id, x.v, s.shot.v))}>
                  <img src={x.url} alt={`v${x.v}`} loading="lazy" draggable="false" />
                  <b>v{x.v}{i === 0 ? ' · hiện tại' : ''}</b>
                  <span className="muted">{fmtTime(x.capturedAt)}</span>
                  <span className="muted">{x.diff ? `khác ${fmtPct(x.diff.ratio)}` : 'bản đầu'}</span>
                </button>
              );
            })}
          </div>
          {s.shot.versions.length > 1 && <Cmd cmd={`mflow diff ${s.id} v${s.shot.versions[1].v} v${s.shot.v}`} />}
        </>
      )}

      <h3>Cách tới màn này</h3>
      <Crumbs path={s.path} onSelect={onSelect} />
      <Cmd cmd={`mflow open ${s.id}`} />
      <Cmd cmd={`mflow capture ${s.id}`} />

      <h3>Nút trên màn này ({s.actions.length})</h3>
      {s.actions.length ? (
        <ul className="rows">
          {s.actions.map((a, i) => (
            <li key={`${a.id}-${i}`}>
              <span>{a.label} <code className="muted">{a.id}</code></span>
              {a.to ? <span className="go" onClick={() => onSelect(a.to, { center: true })}>→ {byId[a.to]?.name ?? a.to}</span> : <span className="muted">không chuyển màn</span>}
            </li>
          ))}
        </ul>
      ) : <p className="muted">Chưa khai báo nút nào.</p>}

      <h3>Đi vào từ ({incoming.length})</h3>
      {incoming.length ? (
        <ul className="rows">
          {incoming.map(({ from, a }, i) => (
            <li key={i}><span className="go" onClick={() => onSelect(from.id, { center: true })}>{from.name}</span><span className="muted">bấm “{a.label}”</span></li>
          ))}
        </ul>
      ) : <p className="muted">Không có.</p>}

      {issues.length > 0 && <><h3>Cảnh báo</h3>{issues.map((i, k) => <div key={k} className={`issue ${i.level}`}>{i.message}</div>)}</>}

      <h3>File code</h3>
      {s.files.length ? <ul className="rows">{s.files.map((f) => <li key={f}><code>{f}</code></li>)}</ul> : <p className="muted">Chưa khai báo.</p>}
      {s.source && <><h3>Khai báo màn</h3><ul className="rows"><li><code>{s.source}</code></li></ul></>}
    </>
  );
}
