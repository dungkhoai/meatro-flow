import React, { useRef, useState } from 'react';
import NoteEditor from './NoteEditor.jsx';
import { isStale, noteNum, regionStyle } from './util.js';

const clamp = (v) => Math.min(1, Math.max(0, v));
const box = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

/** Bấm (không kéo) vào chỗ trống: tạo sẵn một khung quanh điểm bấm. */
function boxAround(p) {
  const w = 0.4, h = 0.08;
  return { x: clamp(Math.min(p.x - w / 2, 1 - w)), y: clamp(Math.min(p.y - h / 2, 1 - h)), w, h };
}

/**
 * Ảnh màn hình + các vùng task.
 * - Kéo trên ảnh: khoanh vùng mới (hoặc vẽ lại vùng của task đang sửa). Bấm chỗ trống: khung mặc định.
 * - Bấm vào vùng đã có: mở popover sửa task đó.
 * - Popover nằm dưới vùng (hoặc trên, nếu vùng ở nửa dưới ảnh).
 * lock: chỉ xem. bare: form nằm chỗ khác, không hiện popover.
 */
export default function ShotEditor({ screen, notes, draft, setDraft, onSave, onDelete, hoverId, lock = false, bare = false }) {
  const overlayRef = useRef(null);
  const [live, setLive] = useState(null);
  const drag = useRef(null);

  const pointIn = (e) => {
    const r = overlayRef.current.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };

  const startEditing = (note) => setDraft({
    mode: 'edit', noteId: note.id, region: note.region, text: note.text, type: note.type,
    element: note.element ?? '', status: note.status,
  });

  const placeRegion = (region) => {
    if (draft?.mode === 'edit') setDraft({ ...draft, region });
    else setDraft({ mode: 'new', region, text: draft?.text ?? '', type: draft?.type ?? 'bug', element: draft?.element ?? '', status: 'open' });
  };

  const onPointerDown = (e) => {
    if (e.button !== 0 || lock) return;
    e.preventDefault();
    const hit = e.target.closest('[data-region]');
    drag.current = { start: pointIn(e), sx: e.clientX, sy: e.clientY, moved: false, hit: hit?.dataset.region ?? null };
    overlayRef.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
    d.moved = true;
    setLive(box(d.start, pointIn(e)));
  };
  const onPointerUp = (e) => {
    const d = drag.current;
    drag.current = null;
    setLive(null);
    if (!d) return;
    if (d.moved) {
      const r = box(d.start, pointIn(e));
      if (r.w > 0.02 && r.h > 0.01) placeRegion(r);
      return;
    }
    if (d.hit) {
      const note = notes.find((n) => n.id === d.hit);
      if (note) startEditing(note);
      return;
    }
    placeRegion(boxAround(d.start));
  };

  if (!screen.shot) {
    return (
      <div className="shot-big"><div className="ph"><b>{screen.name}</b>Chưa có ảnh. Chụp màn này rồi khoanh vùng được.</div></div>
    );
  }

  const editingId = draft?.mode === 'edit' ? draft.noteId : null;
  const popRegion = draft?.region ?? null;
  const below = popRegion ? popRegion.y + popRegion.h < 0.6 : true;
  const popStyle = popRegion
    ? (below ? { top: `calc(${(popRegion.y + popRegion.h) * 100}% + 10px)` } : { bottom: `calc(${(1 - popRegion.y) * 100}% + 10px)` })
    : null;

  return (
    <div className="shot-big">
      <div className="shot-wrap">
        <img src={screen.shot.url} alt={`Ảnh màn ${screen.name}`} draggable="false" />
        <div
          ref={overlayRef} className={`overlay${lock ? ' lock' : ''}`} title={lock ? undefined : 'Kéo hoặc bấm để khoanh vùng cần sửa'}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        >
          {notes.filter((n) => n.region && n.id !== editingId).map((n) => (
            <div key={n.id} data-region={n.id} title={`${n.id}: ${n.text}`} style={regionStyle(n.region)}
              className={['region', `s-${n.status}`, isStale(n, screen) && 'stale', hoverId === n.id && 'hl'].filter(Boolean).join(' ')}>
              <span className="num">{noteNum(n)}</span>
            </div>
          ))}
          {popRegion && !live && (
            <div className="region draft" style={regionStyle(popRegion)}><span className="num">{editingId ? noteNum({ id: editingId }) : '+'}</span></div>
          )}
          {live && <div className="region draft" style={regionStyle(live)}><span className="num">+</span></div>}
        </div>
        {popRegion && !live && !bare && (
          <div className={`popover ${below ? 'below' : 'above'}`} style={popStyle}>
            <NoteEditor draft={draft} screen={screen} onChange={setDraft} onSave={onSave} onCancel={() => setDraft(null)} onDelete={onDelete} compact />
          </div>
        )}
      </div>
      {!draft?.region && !lock && <p className="shot-tip muted small">Kéo trên ảnh để khoanh chỗ cần sửa</p>}
    </div>
  );
}
