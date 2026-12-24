// QC: lưới ảnh QC thêm vào, gom theo bản build (hoặc cách QC chọn). Bấm ảnh để mở chi tiết và khoanh lỗi;
// lỗi khoanh ra là task trên bảng Task chung.
import React, { useEffect, useRef, useState } from 'react';
import Select from '../Select.jsx';
import NoteEditor from '../NoteEditor.jsx';
import ShotEditor from '../ShotEditor.jsx';
import { Icon } from '../Bits.jsx';
import { NoteCard } from '../ScreenPanel.jsx';
import { ACCEPT, fmtSec, imageUrl, lastAdded, stateOf, upload } from '../qcUtil.js';
import { OPEN, fmtTime, noteNum, regionStyle } from '../util.js';

export function PickFiles({ onFiles, label, className = 'btn small', disabled }) {
  const ref = useRef(null);
  return <>
    <button type="button" className={className} disabled={disabled} onClick={() => ref.current.click()}>{label}</button>
    <input ref={ref} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); }} />
  </>;
}

/** Đổi tên bản build cho cả nhóm. */
function GroupTitle({ g, by, onRename }) {
  const [edit, setEdit] = useState(null);
  if (edit !== null) {
    return (
      <form className="qc-group" onSubmit={(e) => { e.preventDefault(); onRename(g, edit); setEdit(null); }}>
        <input autoFocus type="text" value={edit} aria-label="Bản build của nhóm" placeholder="Ví dụ 1.4.2, sửa đăng nhập" onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)} />
        <button type="submit" className="btn small primary">Lưu</button>
      </form>
    );
  }
  return (
    <div className="qc-group">
      <h3>{g.label}</h3><span className="muted small">{g.items.length} ảnh · {lastAdded(g)}</span>
      {by === 'version' && <button type="button" className="link small" onClick={() => setEdit(g.key)}>{g.key ? 'Đổi tên' : 'Ghi bản build'}</button>}
    </div>
  );
}

function Card({ e, notes, byId, by, selected, onOpen }) {
  const open = notes.filter((n) => OPEN.has(n.status)).length;
  const state = stateOf(notes);
  const main = e.note || (by !== 'screen' && byId[e.screen]?.name) || (e.from ? `Khung hình ${fmtSec(e.from.t)}` : e.name.replace(/\.\w+$/, ''));
  return (
    <button type="button" className={`qcard${selected ? ' selected' : ''}`} aria-current={selected} title={`${e.id} · ${e.name}\nThêm ${fmtTime(e.added)}`} onClick={() => onOpen(e.id)}>
      <span className="qcard-shot">
        {e.type === 'video'
          ? <><video src={`${imageUrl(e)}#t=0.5`} preload="metadata" muted tabIndex={-1} /><i className="qcard-play" aria-label="Video">▶</i></>
          : <img src={imageUrl(e)} alt="" loading="lazy" draggable="false" />}
        {notes.filter((n) => n.region && n.status !== 'done').map((n) => <span key={n.id} className={`region s-${n.status}`} style={regionStyle(n.region)}><span className="num">{noteNum(n)}</span></span>)}
      </span>
      <span className="qcard-name ellipsis">{main}</span>
      <span className={`qcard-sub small s-${state}`}>{open ? `${open} lỗi${state === 'review' ? ' chờ kiểm tra' : ''}` : state === 'done' ? 'Đã xong' : e.type === 'video' ? 'Video' : 'Chưa có lỗi'}</span>
    </button>
  );
}

export function QcPage({ groups, by, notesOf, byId, selected, onOpen, onFiles, onRename, over, version, filtered }) {
  const ref = useRef(null);
  const at = useRef(0);
  const show = () => ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  useEffect(() => { at.current = Date.now(); show(); }, [selected]);
  // Ảnh tải xong mới biết bề ngang nên hàng có thể xuống dòng: giữ ảnh đang chọn trong tầm nhìn lúc vừa mở.
  const settle = () => { if (Date.now() - at.current < 1500) show(); };
  if (!groups.length && !filtered) {
    return (
      <div className={`empty qc-drop${over ? ' over' : ''}`}>
        <h2>Thêm ảnh từ bản build đang test</h2>
        <p>Kéo thả nhiều ảnh hoặc video vào đây, hay dán bằng Ctrl+V. Sau đó bấm từng ảnh để khoanh lỗi. Lỗi vào thẳng bảng Task.</p>
        <PickFiles onFiles={onFiles} label="Chọn ảnh/video" className="btn primary" />
      </div>
    );
  }
  return (
    <div className="page qc-page" ref={ref} onLoadCapture={settle} onWheel={() => { at.current = 0; }}>
      {!groups.length && <p className="muted">Không có ảnh nào khớp.</p>}
      {groups.map((g) => (
        <section key={g.key}>
          <GroupTitle g={g} by={by} onRename={onRename} />
          <div className="qgrid">
            {g.items.map((e) => <Card key={e.id} e={e} notes={notesOf[e.id] ?? []} byId={byId} by={by} selected={selected === e.id} onOpen={onOpen} />)}
          </div>
        </section>
      ))}
      {over && <div className="qc-dropping">Thả để thêm vào {version ? `bản build ${version}` : 'danh sách (chưa ghi bản build)'}</div>}
    </div>
  );
}

const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không tạo được ảnh.'))), 'image/png'));

function Video({ e, onFrame }) {
  const ref = useRef(null);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const grab = async () => {
    const v = ref.current;
    v.pause();
    setBusy(true);
    setError(null);
    try {
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      const t = v.currentTime;
      await onFrame(await upload(await toBlob(c), { name: `khung-hinh-${t.toFixed(1)}s.png`, from: e.id, t }));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="qc-video">
      <video ref={ref} src={imageUrl(e)} controls preload="metadata" playsInline onError={() => setBad(true)} onLoadedMetadata={(x) => { if (!x.target.videoWidth) setBad(true); }} />
      {bad
        ? <p className="error-text">Không phát được hình của video này (thường gặp với video HEVC từ iPhone). <a href={imageUrl(e)} download={e.name}>Tải file gốc</a>, hoặc thêm bản MP4 (H.264).</p>
        : <><button type="button" className="btn primary" disabled={busy} onClick={grab}>Khoanh lỗi ở khung hình này</button><p className="muted small">Dừng đúng lúc lỗi rồi bấm.</p></>}
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

/** Ô chữ lưu khi rời ô hoặc Enter. */
function Field({ label, value, placeholder, list, onSave }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v.trim() !== value) onSave(v.trim()); };
  return <label className="qc-field"><span className="muted">{label}</span><input type="text" value={v} placeholder={placeholder} list={list} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>;
}

export function QcPanel({ image: e, graph, byId, order, mutate, onOpen, onReview, onScreen, onAdded }) {
  const [draft, setDraft] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [error, setError] = useState(null);
  const notes = graph.notes.filter((n) => n.image === e.id).sort((a, b) => OPEN.has(b.status) - OPEN.has(a.status));
  const linked = byId[e.screen];
  // Cùng hình dạng với một màn để dùng lại khung khoanh vùng và form task.
  const shot = { id: e.screen ?? null, name: linked?.name ?? e.id, actions: linked?.actions ?? [], shot: { url: imageUrl(e), versions: [] } };
  const at = order.indexOf(e.id);

  useEffect(() => {
    const on = (x) => {
      if (x.target.matches?.('input, textarea, select, video, [role="separator"]') || document.querySelector('.modal-back, .palette-back')) return;
      const d = { ArrowLeft: -1, ArrowRight: 1 }[x.key];
      if (d && order[at + d] && !draft) { x.preventDefault(); onOpen(order[at + d]); }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [order, at, draft, onOpen]);

  const patch = async (body) => {
    setError(null);
    try {
      await mutate('api/qc', 'PATCH', { ids: [e.id], ...body });
      // Task đã ghi trên ảnh đi theo màn mới gắn, để agent tìm đúng file code.
      if ('screen' in body) for (const n of notes) if ((n.screen ?? null) !== (body.screen ?? null)) await mutate(`api/notes/${n.id}`, 'PATCH', { screen: body.screen });
    } catch (err) { setError(err.message); }
  };
  const save = async (d) => {
    if (d.mode === 'new') await mutate('api/notes', 'POST', { image: e.id, screen: e.screen, build: e.version, text: d.text, type: d.type, element: d.element || undefined, region: d.region ?? undefined, author: d.author });
    else await mutate(`api/notes/${encodeURIComponent(d.noteId)}`, 'PATCH', { text: d.text, type: d.type, status: d.status, element: d.element || null, region: d.region ?? null });
    setDraft(null);
  };
  const remove = async (id) => { await mutate(`api/notes/${encodeURIComponent(id)}`, 'DELETE'); setDraft(null); };
  const removeImage = async () => {
    if (!confirm(`Xóa ${e.type === 'video' ? 'video' : 'ảnh'} ${e.id}? Không hoàn tác được.`)) return;
    try { await mutate('api/qc', 'DELETE', { ids: [e.id] }); onOpen(null); } catch (err) { setError(err.message); }
  };
  const inline = draft && !draft.region;
  const form = { draft, screen: shot, onChange: setDraft, onSave: save, onCancel: () => setDraft(null), onDelete: remove };
  const source = e.from && graph.qc.find((x) => x.id === e.from.image);

  return (
    <>
      <div className="panel-head">
        <div className="qc-nav">
          <button type="button" className="icon-btn" title="Ảnh trước (←)" aria-label="Ảnh trước" disabled={at <= 0} onClick={() => onOpen(order[at - 1])}><span className="flip">{Icon.chevron()}</span></button>
          <span className="muted small">{at + 1}/{order.length}</span>
          <button type="button" className="icon-btn" title="Ảnh sau (→)" aria-label="Ảnh sau" disabled={at < 0 || at >= order.length - 1} onClick={() => onOpen(order[at + 1])}>{Icon.chevron()}</button>
          <b className="ellipsis" title={e.name}>{e.name}</b>
        </div>
        <button className="close" type="button" aria-label="Đóng" onClick={() => onOpen(null)}>×</button>
      </div>
      {e.type === 'video' ? <Video e={e} onFrame={onAdded} /> : <ShotEditor screen={shot} notes={notes} draft={draft} setDraft={setDraft} onSave={save} onDelete={remove} hoverId={hoverId} />}
      {source && <p className="muted small">Lấy từ giây {e.from.t} của <button type="button" className="link" onClick={() => onOpen(source.id)}>video {source.name}</button></p>}

      {e.type !== 'video' && <>
        <h3>Lỗi trên ảnh ({notes.length})</h3>
        {notes.map((n) => (
          <NoteCard key={n.id} note={n} screen={shot} graph={graph} mutate={mutate} onHover={setHoverId} onReview={onReview}
            editing={draft?.mode === 'edit' && draft.noteId === n.id}
            onEdit={() => setDraft({ mode: 'edit', noteId: n.id, region: n.region ?? null, text: n.text, type: n.type, element: n.element ?? '', status: n.status })}>
            {inline && draft.mode === 'edit' && draft.noteId === n.id && <NoteEditor {...form} />}
          </NoteCard>
        ))}
        {!notes.length && !draft && <p className="muted small">Chưa khoanh lỗi nào.</p>}
      </>}

      <h3>Thông tin</h3>
      <div className="qc-fields">
        <Field label="Bản build" value={e.version ?? ''} placeholder="Ví dụ 1.4.2" list="qc-versions" onSave={(version) => patch({ version })} />
        <label className="qc-field"><span className="muted">Màn hình</span>
          <Select value={e.screen ?? ''} label="Màn hình" placeholder="Tìm màn theo tên, nhóm hoặc id" onChange={(v) => patch({ screen: v || null })}
            options={[{ value: '', label: 'Chưa gắn (agent tự tìm theo ảnh)' }, ...graph.screens.map((s) => ({ value: s.id, label: s.name, detail: s.group, find: s.id, img: s.shot?.url ?? null }))]} />
        </label>
        <Field label="Ghi chú" value={e.note ?? ''} placeholder="Máy, tài khoản, bước tái hiện…" onSave={(note) => patch({ note })} />
      </div>
      {linked && <p><button type="button" className="link" onClick={() => onScreen(linked.id)}>Xem màn {linked.name} trên sơ đồ</button></p>}
      {error && <p className="error-text">{error}</p>}
      <div className="qc-foot muted small">{e.author} thêm {fmtTime(e.added)}<span className="spacer" /><button type="button" className="btn small danger" onClick={removeImage}>Xóa {e.type === 'video' ? 'video' : 'ảnh'}</button></div>
    </>
  );
}
