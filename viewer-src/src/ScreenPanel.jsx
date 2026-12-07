import React, { useState } from 'react';
import ShotEditor from './ShotEditor.jsx';
import NoteEditor from './NoteEditor.jsx';
import { ACTIVE, OPEN, STATUS, TYPES, agentPrompt, copyText, isStale, noteNum } from './util.js';

function CopyButton({ text, label = 'Copy' }) {
  const [state, setState] = useState(label);
  return (
    <button className="btn small" type="button" onClick={async () => {
      setState((await copyText(text)) ? 'Đã copy' : 'Không copy được');
      setTimeout(() => setState(label), 1200);
    }}>{state}</button>
  );
}

const Cmd = ({ cmd }) => <div className="cmd"><code>{cmd}</code><CopyButton text={cmd} /></div>;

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
          </React.Fragment>
        ))}
      </div>
    </>
  );
}

function NoteCard({ note: n, screen: s, editing, onEdit, onHover, children, mutate }) {
  const el = n.element ? (s.actions.find((a) => a.id === n.element)?.label ?? n.element) : null;
  return (
    <div className={`note s-${n.status}${editing ? ' editing' : ''}`} onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)}>
      <div className="note-head">
        <span>
          {n.region && <span className={`num-inline s-${n.status}`}>{noteNum(n)}</span>}
          <b>{n.id}</b> · {TYPES[n.type] ?? n.type} · {n.author}
        </span>
        <select value={n.status} aria-label={`Trạng thái ${n.id}`}
          onChange={(e) => mutate(`/api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status: e.target.value })}>
          {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="note-text">{n.text}</div>
      {n.resolution && <div className="note-res">Đã sửa: {n.resolution}{n.resolvedBy ? ` · ${n.resolvedBy}` : ''}</div>}
      {el && <div className="muted">Tại: {el} <code>{n.element}</code></div>}
      {isStale(n, s) && <div className="muted">Vùng này khoanh trên ảnh cũ, màn hình đã được chụp lại sau đó.</div>}
      {children}
      {!editing && (
        <div className="note-actions">
          <button className="btn small" type="button" onClick={onEdit}>Sửa</button>
          {ACTIVE.has(n.status) && <CopyButton text={agentPrompt(n, s)} label="Copy cho agent" />}
        </div>
      )}
    </div>
  );
}

export default function ScreenPanel({ graph, screen: s, byId, onSelect, mutate }) {
  const [draft, setDraft] = useState(null);
  const [hoverId, setHoverId] = useState(null);

  const notes = graph.notes.filter((n) => n.screen === s.id).sort((a, b) => OPEN.has(b.status) - OPEN.has(a.status));
  const incoming = graph.screens.flatMap((o) => o.actions.filter((a) => a.to === s.id).map((a) => ({ from: o, a })));
  const issues = graph.issues.filter((i) => i.screen === s.id);

  const startEdit = (n) => {
    setDraft({ mode: 'edit', noteId: n.id, region: n.region ?? null, text: n.text, type: n.type, element: n.element ?? '', status: n.status });
    if (n.region) document.querySelector('.panel')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = async (d) => {
    if (d.mode === 'new') {
      await mutate('/api/notes', 'POST', { screen: s.id, text: d.text, type: d.type, element: d.element || undefined, region: d.region ?? undefined, author: d.author });
    } else {
      const orig = graph.notes.find((n) => n.id === d.noteId);
      const sameRegion = JSON.stringify(orig?.region ?? null) === JSON.stringify(d.region ?? null);
      await mutate(`/api/notes/${encodeURIComponent(d.noteId)}`, 'PATCH', {
        text: d.text, type: d.type, status: d.status, element: d.element || null,
        ...(sameRegion ? {} : { region: d.region ?? null }),
      });
    }
    setDraft(null);
  };
  const remove = async (id) => { await mutate(`/api/notes/${encodeURIComponent(id)}`, 'DELETE'); setDraft(null); };

  // Popover nằm trên ảnh khi task có vùng; không có vùng thì form nằm trong thẻ task / cuối danh sách.
  const inlineEdit = draft && !draft.region;
  const editorProps = { draft, screen: s, onChange: setDraft, onSave: save, onCancel: () => setDraft(null), onDelete: remove };

  return (
    <>
      <div className="panel-head">
        <div><h2>{s.name}</h2><div className="mono muted">screen_{s.id}</div></div>
        <button className="close" type="button" aria-label="Đóng" onClick={() => onSelect(null)}>×</button>
      </div>
      <div className="tags">
        {s.group && <span className="tag">{s.group}</span>}
        {s.deepLink && <span className="tag mono">{s.deepLink}</span>}
        {!s.path && <span className="tag" style={{ color: 'var(--warn)' }}>không có đường vào</span>}
      </div>

      <ShotEditor screen={s} notes={notes} draft={draft} setDraft={setDraft} onSave={save} onDelete={remove} hoverId={hoverId} />
      {s.shot && (
        <div className="shot-meta">
          Chụp lúc {new Date(s.shot.capturedAt).toLocaleString('vi-VN')}{s.shot.history.length ? ` · ${s.shot.history.length} bản cũ` : ''}
        </div>
      )}

      <h3>Ghi chú & task ({notes.length})</h3>
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} screen={s} mutate={mutate} onHover={setHoverId}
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
    </>
  );
}
