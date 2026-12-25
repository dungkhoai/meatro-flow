// Khung bên phải của trang Task: chi tiết một task, và form thêm task.
import React, { useEffect, useState } from 'react';
import NoteEditor from './NoteEditor.jsx';
import Select from './Select.jsx';
import ShotEditor from './ShotEditor.jsx';
import { Icon } from './Bits.jsx';
import { NoteCard } from './ScreenPanel.jsx';
import { imageUrl } from './qcUtil.js';
import { fmtTime, isStale, reportedVersion } from './util.js';

const NONE = { id: null, name: '', actions: [], shot: null };
const editOf = (n, region = n.region) => ({ mode: 'edit', noteId: n.id, region: region ?? null, text: n.text, type: n.type, element: n.element ?? '', status: n.status });

export default function TaskPanel({ note: n, graph, byId, rows, mutate, onOpen, onScreen, onImage, onCompareNote, onReview }) {
  const [draft, setDraft] = useState(null);
  const at = rows.findIndex((x) => x.id === n.id);
  const s = byId[n.screen], image = graph.qc.find((e) => e.id === n.image);

  useEffect(() => {
    const on = (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input, textarea, select, video, [role="separator"]') || document.querySelector('.modal-back, .palette-back, .editor')) return;
      if (rows[at + d]) { e.preventDefault(); onOpen(rows[at + d].id); }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [rows, at, onOpen]);

  // Ảnh lúc báo lỗi. Màn đã chụp lại sau đó thì chỉ xem, vì vùng khoanh thuộc về ảnh cũ.
  const shot = image ? (image.type === 'video' ? null : { url: imageUrl(image), versions: [] }) : reportedVersion(n, s) ?? s?.shot ?? null;
  const lock = !image && Boolean(shot) && Boolean(s) && isStale(n, s);
  const target = { ...(s ?? NONE), shot, name: s?.name ?? n.id };

  const save = async (d) => {
    const same = JSON.stringify(n.region ?? null) === JSON.stringify(d.region ?? null);
    await mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { text: d.text, type: d.type, status: d.status, element: d.element || null, ...(same ? {} : { region: d.region ?? null }) });
    setDraft(null);
  };
  const remove = async () => { await mutate(`api/notes/${encodeURIComponent(n.id)}`, 'DELETE'); onOpen(null); };
  // Kéo trên ảnh khi chưa bấm Sửa: vẽ lại vùng của chính task này.
  const place = (d) => setDraft(d?.mode === 'new' ? editOf(n, d.region) : d);
  const popover = draft?.region && shot && !lock;
  const facts = [['Màn hình', s?.name ?? n.screen], ['Bản build', n.build], ['Người báo', n.author], ['Tạo lúc', fmtTime(n.created)], ['Cập nhật', n.updated && fmtTime(n.updated)]].filter(([, v]) => v);

  return (
    <>
      <div className="panel-head">
        <div className="qc-nav">
          <button type="button" className="icon-btn" title="Task trước (←)" aria-label="Task trước" disabled={at <= 0} onClick={() => onOpen(rows[at - 1].id)}><span className="flip">{Icon.chevron()}</span></button>
          {at >= 0 && <span className="muted small">{at + 1}/{rows.length}</span>}
          <button type="button" className="icon-btn" title="Task sau (→)" aria-label="Task sau" disabled={at < 0 || at >= rows.length - 1} onClick={() => onOpen(rows[at + 1].id)}>{Icon.chevron()}</button>
          <b>{n.id}</b><span className="muted ellipsis">{n.text.split('\n')[0]}</span>
        </div>
        <button className="close" type="button" aria-label="Đóng" title="Đóng (Esc)" onClick={() => onOpen(null)}>×</button>
      </div>
      {(s || image) && (
        <div className="task-go">
          {image && <button type="button" className="btn small" onClick={() => onImage(image.id)}>Mở ảnh EVD</button>}
          {s && <button type="button" className="btn small" onClick={() => onScreen(s.id)}>Mở màn trên sơ đồ</button>}
        </div>
      )}
      {shot && <ShotEditor screen={target} notes={[n]} draft={draft} setDraft={place} onSave={save} onDelete={remove} hoverId={null} lock={lock} bare={lock} />}
      {lock && <p className="muted small task-old">Ảnh lúc báo lỗi. Màn đã được chụp lại sau đó, bấm Trước / sau để so.</p>}
      <div className="task-note">
        <NoteCard note={n} screen={s ?? NONE} graph={graph} mutate={mutate} onHover={() => {}} onCompareNote={onCompareNote} onReview={onReview} editing={Boolean(draft)} onEdit={() => setDraft(editOf(n))}>
          {draft && !popover && <NoteEditor draft={draft} screen={s ?? NONE} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} onDelete={remove} />}
        </NoteCard>
      </div>
      <h3>Thông tin</h3>
      <dl className="task-facts">{facts.map(([k, v]) => <React.Fragment key={k}><dt className="muted">{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
    </>
  );
}

/** Form thêm task. Đang lọc theo màn, bản build thì điền sẵn. */
export function NewTask({ graph, byId, filter, mutate, onDone, onClose }) {
  const [screen, setScreen] = useState(byId[filter.screen] ? filter.screen : '');
  const [build, setBuild] = useState(filter.build ?? '');
  const [draft, setDraft] = useState({ mode: 'new', region: null, text: '', type: 'bug', element: '', status: 'open' });
  const s = byId[screen];
  const pick = (id) => { setScreen(id); setDraft((d) => ({ ...d, region: null, element: '' })); };
  const save = async (d) => {
    if (!s) throw new Error('Chọn màn hình cho task này.');
    onDone(await mutate('api/notes', 'POST', { screen, build: build.trim() || undefined, text: d.text, type: d.type, element: d.element || undefined, region: d.region ?? undefined, author: d.author }));
  };
  return (
    <>
      <div className="panel-head"><h2>Thêm task</h2><button className="close" type="button" aria-label="Đóng" title="Đóng (Esc)" onClick={onClose}>×</button></div>
      <div className="qc-fields task-new">
        <label className="qc-field"><span className="muted">Màn hình</span>
          <Select value={screen} label="Màn hình" placeholder="Tìm màn theo tên, nhóm hoặc id" onChange={pick}
            options={[...(screen ? [] : [{ value: '', label: 'Chọn màn hình' }]), ...graph.screens.map((x) => ({ value: x.id, label: x.name, detail: x.group, find: x.id, img: x.shot?.url ?? null }))]} />
        </label>
        <label className="qc-field"><span className="muted">Bản build</span><input type="text" value={build} placeholder="Ví dụ 1.4.2 (không bắt buộc)" onChange={(e) => setBuild(e.target.value)} /></label>
      </div>
      <div className="note editing"><NoteEditor draft={draft} screen={s ?? NONE} onChange={setDraft} onSave={save} onCancel={onClose} /></div>
      {s && (s.shot ? <ShotEditor screen={s} notes={[]} draft={draft} setDraft={setDraft} onSave={save} hoverId={null} bare /> : <p className="muted small">Màn này chưa có ảnh nên chưa khoanh vùng được.</p>)}
    </>
  );
}
