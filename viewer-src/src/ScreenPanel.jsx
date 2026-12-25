import React, { useState } from 'react';
import Thumb from './Thumb.jsx';
import ShotEditor from './ShotEditor.jsx';
import NoteEditor from './NoteEditor.jsx';
import { AssignButton } from './Agent.jsx';
import { CopyIcon, Cmd, RunChip } from './Bits.jsx';
import { CAPTURE_LABEL, captureState } from './JobsUI.jsx';
import { ACTIVE, NO_CAPTURE, OPEN, STATUS, TYPES, agentPrompt, fmtPct, fmtTime, isStale, noteNum, reportedVersion, store } from './util.js';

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
              {m.shot ? <Thumb src={m.shot.url} alt={m.stateName ?? m.name} /> : <span className="vph muted">Chưa có ảnh</span>}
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

export function NoteCard({ note: n, screen: s, graph, editing, onEdit, onHover, children, mutate, onCompareNote, onReview, onImage }) {
  const before = reportedVersion(n, s);
  const canCompare = onCompareNote && before && s.shot && before.v !== s.shot.v;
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
      {onImage && n.image && <div><button type="button" className="link small" onClick={() => onImage(n.image)}>Khoanh trên ảnh EVD {n.image}{n.build ? ` · bản ${n.build}` : ''}</button></div>}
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
          {n.status === 'review' && <button className="btn small primary" type="button" onClick={() => onReview(n.id)}>Kiểm tra</button>}
          {ACTIVE.has(n.status) && <AssignButton n={n} graph={graph} mutate={mutate} />}
          {n.status !== 'review' && canCompare && <button className="btn small" type="button" onClick={() => onCompareNote(n)}>Trước / sau</button>}
          <button className="btn small" type="button" onClick={onEdit}>Sửa</button>
          {ACTIVE.has(n.status) && <CopyIcon text={agentPrompt(n, s)} label="Copy lời nhắn để dán vào agent" />}
        </div>
      )}
    </div>
  );
}

const PANEL_TABS = { task: 'Ảnh và task', path: 'Đường đi', dev: 'Kỹ thuật' };

export default function ScreenPanel({ graph, screen: s, byId, onSelect, mutate, onCompare, onCompareNote, onReview, onCapture, onRun, onImage }) {
  const [tab, setTabState] = useState(() => (PANEL_TABS[store.get('mflow.ptab')] ? store.get('mflow.ptab') : 'task'));
  const setTab = (t) => { setTabState(t); store.set('mflow.ptab', t); };
  const [draft, setDraft] = useState(null);
  const [hoverId, setHoverId] = useState(null);

  const notes = graph.notes.filter((n) => n.screen === s.id).sort((a, b) => OPEN.has(b.status) - OPEN.has(a.status));
  const incoming = graph.screens.flatMap((o) => o.actions.filter((a) => a.to === s.id).map((a) => ({ from: o, a })));
  if (s.parent) {
    const from = byId[s.from ? `${s.parent}@${s.from}` : s.parent];
    if (from) incoming.unshift({ from, a: { label: s.steps?.length ? `${s.steps.length} bước thao tác` : `dữ liệu: ${s.requires.join(', ') || 'như màn cha'}` } });
  }
  const issues = graph.issues.filter((i) => i.screen === s.id);
  const openNotes = notes.filter((n) => OPEN.has(n.status)).length;

  const startEdit = (n) => {
    if (n.image) { onImage(n.image); return; } // vùng nằm trên ảnh EVD, sửa ở đó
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
  const cap = captureState(graph, s.id);
  const client = Boolean(graph.client);
  const editorProps = { draft, screen: s, onChange: setDraft, onSave: save, onCancel: () => setDraft(null), onDelete: remove };

  return (
    <>
      <div className="panel-head">
        <div><h2>{s.name}</h2>{s.description && <p className="muted small">{s.description}</p>}</div>
        <button className="close" type="button" aria-label="Đóng" onClick={() => onSelect(null)}>×</button>
      </div>
      <div className="ptabs" role="tablist">
        {Object.entries(PANEL_TABS).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}
            {k === 'task' && openNotes > 0 && <span className="count">{openNotes}</span>}
            {k === 'dev' && issues.length > 0 && <span className="count" title="Cảnh báo">{issues.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'task' && <>
        {s.lastResult?.status === 'failed' && (
          <div className="last-run r-failed">
            <div><RunChip status="failed" /> Lượt chụp gần nhất không tới được màn này. <button type="button" className="link" onClick={() => onRun(s.lastResult.run)}>Xem lượt chụp</button></div>
            <div className="error-text">{s.lastResult.error}{s.lastResult.failure?.step ? ` (${s.lastResult.failure.step})` : ''}</div>
          </div>
        )}
        <StateStrip graph={graph} screen={s} byId={byId} onSelect={onSelect} />
        <ShotEditor screen={s} notes={notes.filter((n) => !n.image)} draft={draft} setDraft={setDraft} onSave={save} onDelete={remove} hoverId={hoverId} />
        <div className="cap-row">
          {s.shot && <span className="muted small" title={s.shot.checkedAt && s.shot.checkedAt !== s.shot.capturedAt ? `Kiểm tra lại ${fmtTime(s.shot.checkedAt)}, không đổi` : undefined}>Bản {s.shot.v} · chụp {fmtTime(s.shot.capturedAt)}</span>}
          {s.stale && !cap && <span className="stale-chip" title={s.stale.join('\n')}>Cần chụp lại</span>}
          {cap && <span className={`stale-chip cap-${cap}`}>{cap === 'now' && <span className="spin" />} {CAPTURE_LABEL[cap]}</span>}
          <span className="spacer" />
          {s.path && <button className="btn small" type="button" disabled={client} title={client ? NO_CAPTURE : 'Chạy app tới màn này với dữ liệu mẫu, không chụp ảnh'} onClick={() => onCapture({ screens: [s.id], open: true })}>{graph.app.platform === 'web' ? 'Mở trên trình duyệt…' : 'Mở trên máy…'}</button>}
          {s.path && <button className={`btn small${s.stale || !s.shot ? ' primary' : ''}`} type="button" disabled={client || Boolean(cap)} title={client ? NO_CAPTURE : undefined} onClick={() => onCapture({ screens: [s.id] })}>Chụp lại…</button>}
        </div>

        <h3>Task ({notes.length})</h3>
        {notes.map((n) => (
          <NoteCard key={n.id} note={n} screen={s} graph={graph} mutate={mutate} onHover={setHoverId} onCompareNote={onCompareNote} onReview={onReview} onImage={onImage}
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

        {s.shot?.versions.length > 1 && (
          <>
            <h3>Các bản ảnh ({s.shot.versions.length})</h3>
            <div className="vstrip">
              {s.shot.versions.map((x, i) => {
                const prev = s.shot.versions[i + 1];
                return (
                  <button key={x.v} type="button" className={`vthumb${i === 0 ? ' cur' : ''}`}
                    title={prev ? `So bản ${prev.v} với bản ${x.v}` : `So bản ${x.v} với bản hiện tại`}
                    onClick={() => (prev ? onCompare(s.id, prev.v, x.v) : onCompare(s.id, x.v, s.shot.v))}>
                    <Thumb src={x.url} alt={`v${x.v}`} />
                    <b>Bản {x.v}{i === 0 ? ' · mới nhất' : ''}</b>
                    <span className="muted">{fmtTime(x.capturedAt)}</span>
                    <span className="muted">{x.diff ? `khác ${fmtPct(x.diff.ratio)}` : 'bản đầu'}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </>}

      {tab === 'path' && <>
        <h3>Cách tới màn này</h3>
        <Crumbs path={s.path} onSelect={onSelect} />
        <h3>Nút trên màn này ({s.actions.length})</h3>
        {s.actions.length ? (
          <ul className="rows">
            {s.actions.map((a, i) => (
              <li key={`${a.id}-${i}`}>
                <span>{a.label}</span>
                {a.to ? <button type="button" className="link" onClick={() => onSelect(a.to, { center: true })}>→ {byId[a.to]?.name ?? a.to}</button> : <span className="muted">không chuyển màn</span>}
              </li>
            ))}
          </ul>
        ) : <p className="muted">Chưa khai báo nút nào.</p>}
        <h3>Đi vào từ ({incoming.length})</h3>
        {incoming.length ? (
          <ul className="rows">
            {incoming.map(({ from, a }, i) => (
              <li key={i}><button type="button" className="link" onClick={() => onSelect(from.id, { center: true })}>{from.name}</button><span className="muted">bấm “{a.label}”</span></li>
            ))}
          </ul>
        ) : <p className="muted">Không có.</p>}
      </>}

      {tab === 'dev' && <>
        {issues.length > 0 && <><h3>Cảnh báo</h3>{issues.map((i, k) => <div key={k} className={`issue ${i.level}`}>{i.message}</div>)}</>}
        <h3>Định danh</h3>
        <ul className="rows facts">
          <li><span className="muted">id</span><code>{s.id}</code></li>
          <li><span className="muted">tag trong code</span><code>{s.tag ?? `screen_${s.id}`}</code></li>
          {s.deepLink && <li><span className="muted">deep link</span><code>{s.deepLink}</code></li>}
          {s.ready && <li><span className="muted">chờ hiện trước khi chụp</span><code>{s.ready}</code></li>}
          {s.requires?.length > 0 && <li><span className="muted">chạy trước</span><code>{s.requires.join(', ')}</code></li>}
          {s.source && <li><span className="muted">khai báo</span><code>{s.source}</code></li>}
        </ul>
        <h3>File code</h3>
        {s.files.length ? <ul className="rows">{s.files.map((f) => <li key={f}><code>{f}</code></li>)}</ul> : <p className="muted">Chưa khai báo.</p>}
        {s.actions.length > 0 && <><h3>Id của nút</h3><ul className="rows facts">{s.actions.map((a, i) => <li key={i}><span>{a.label}</span><code>{a.id}</code></li>)}</ul></>}
        <h3>Dòng lệnh{client && ' (chạy ở máy host)'}</h3>
        <Cmd cmd={`mflow show ${s.id}`} />
        <Cmd cmd={`mflow open ${s.id}`} />
        <Cmd cmd={`mflow capture ${s.id}`} />
      </>}
    </>
  );
}
