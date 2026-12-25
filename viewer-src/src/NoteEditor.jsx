import React, { useEffect, useRef, useState } from 'react';
import Select from './Select.jsx';
import { STATUS, TYPES, store } from './util.js';

/**
 * Form nhập/sửa task. Dùng trong popover cạnh vùng khoanh trên ảnh, hoặc nằm ngay trong thẻ task.
 * draft = { mode: 'new' | 'edit', noteId?, region?, text, type, element, status }
 * Ctrl/Cmd + Enter = lưu, Esc = hủy.
 */
export default function NoteEditor({ draft, screen, onChange, onSave, onCancel, onDelete, compact = false }) {
  const [author, setAuthor] = useState(store.get('mflow.author') ?? '');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const textRef = useRef(null);

  useEffect(() => { textRef.current?.focus(); }, [draft.noteId, draft.mode]);
  useEffect(() => { setErr(null); }, [screen.id]);

  const save = async () => {
    if (!draft.text.trim()) { setErr('Nhập nội dung cần sửa.'); textRef.current?.focus(); return; }
    setBusy(true);
    setErr(null);
    try {
      if (author.trim()) store.set('mflow.author', author.trim());
      await onSave({ ...draft, author: author.trim() || undefined });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  };

  const set = (k) => (e) => onChange({ ...draft, [k]: e.target.value });

  return (
    <div className={`editor${compact ? ' compact' : ''}`} onKeyDown={onKeyDown} onPointerDown={(e) => e.stopPropagation()}>
      <div className="editor-head">
        <b>{draft.mode === 'new' ? 'Task mới' : `Sửa ${draft.noteId}`}</b>
        {draft.region && <span className="muted">{draft.mode === 'edit' ? 'Kéo trên ảnh để vẽ lại vùng' : 'Kéo lại trên ảnh để đổi vùng'}</span>}
      </div>
      <textarea ref={textRef} value={draft.text} onChange={set('text')} placeholder="Cần sửa gì ở đây?" rows={3} />
      <div className="row">
        <select value={draft.type} onChange={set('type')} aria-label="Loại">
          {Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Select value={draft.element ?? ''} label="Phần tử" placeholder="Tìm nút" onChange={(element) => onChange({ ...draft, element })}
          options={[{ value: '', label: 'Không gắn nút' }, ...screen.actions.map((a) => ({ value: a.id, label: `${a.label} (${a.id})` }))]} />
      </div>
      <div className="row">
        {draft.mode === 'edit' ? (
          <select value={draft.status} onChange={set('status')} aria-label="Trạng thái">
            {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ) : (
          <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Tên bạn" aria-label="Tên bạn" />
        )}
      </div>
      {err && <div className="error-text">{err}</div>}
      <div className="editor-actions">
        {draft.mode === 'edit' && onDelete && (
          <button className="btn small danger" type="button" disabled={busy}
            onClick={() => { if (confirm(`Xóa ${draft.noteId}? Không hoàn tác được.`)) onDelete(draft.noteId); }}>
            Xóa
          </button>
        )}
        {(draft.mode === 'edit' || !compact) && draft.region && (
          <button className="btn small" type="button" onClick={() => onChange({ ...draft, region: null })}>Bỏ vùng</button>
        )}
        <span className="spacer" />
        <button className="btn small" type="button" onClick={onCancel}>Hủy</button>
        <button className="btn small primary" type="button" disabled={busy} onClick={save}>{draft.mode === 'new' ? 'Thêm task' : 'Lưu'}</button>
      </div>
      <div className="editor-hint muted">Ctrl+Enter để lưu · Esc để hủy</div>
    </div>
  );
}
