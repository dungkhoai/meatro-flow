// Tạo project từ thư mục source code. Trình duyệt không cho biết đường dẫn thật nên duyệt thư mục qua server.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Bits.jsx';
import { Dialog } from './Share.jsx';
import { api, plain } from './util.js';

const PLATFORM = { android: 'Android', ios: 'iOS', web: 'Web' };

/** Chưa đọc được đủ thông tin từ source: hỏi loại app và id. */
function Ask({ ask, busy, error, onCreate, onBack }) {
  const [v, setV] = useState({ platform: ask.platform ?? 'android', app: ask.app ?? '', name: ask.name ?? '' });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return (
    <form className="qc-fields" onSubmit={(e) => { e.preventDefault(); onCreate({ root: ask.root, ...v }); }}>
      <p><b>{ask.root}</b></p>
      <p className="muted small">App chưa đọc được đủ thông tin từ source code, bạn điền giúp phần dưới.</p>
      <label className="qc-field"><span className="muted">Loại app</span><select value={v.platform} onChange={set('platform')}>{Object.entries(PLATFORM).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="qc-field"><span className="muted">{{ ios: 'Bundle id', web: 'Địa chỉ' }[v.platform] ?? 'applicationId'}</span><input autoFocus type="text" value={v.app} placeholder={v.platform === 'web' ? 'http://localhost:5173' : 'com.congty.app'} onChange={set('app')} /></label>
      <label className="qc-field"><span className="muted">Tên app</span><input type="text" value={v.name} onChange={set('name')} /></label>
      {error && <p className="error-text">{error}</p>}
      <div className="dialog-foot"><button type="button" className="btn" onClick={onBack}>Chọn lại</button><button type="submit" className="btn primary" disabled={busy || !v.app.trim()}>Tạo project</button></div>
    </form>
  );
}

export default function AddProject({ onDone, onClose }) {
  const [at, setAt] = useState(null);
  const [typed, setTyped] = useState('');
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const turn = useRef(0);
  const list = useRef(null);
  const open = async (dir) => {
    const n = ++turn.current;
    setError(null);
    try {
      const d = await api(`/api/folders?dir=${encodeURIComponent(dir)}`);
      if (n !== turn.current) return;
      setAt(d);
      setTyped(d.dir);
      setQ('');
      list.current?.scrollTo({ top: 0 });
    } catch (e) { if (n === turn.current) setError(e.message); }
  };
  useEffect(() => { open(''); }, []);
  const create = async (body) => {
    setBusy(true);
    setError(null);
    try { onDone(await api('/api/projects', 'POST', body)); } catch (e) { setBusy(false); if (e.data?.ask) setAsk(e.data.ask); else setError(e.message); }
  };
  if (ask) return <Dialog title="Tạo project" onClose={onClose}><Ask ask={ask} busy={busy} error={error} onCreate={create} onBack={() => { setAsk(null); setError(null); }} /></Dialog>;
  const sep = at?.dir.includes('\\') ? '\\' : '/';
  const shown = at?.folders.filter((f) => plain(f).includes(plain(q.trim()))) ?? [];
  const moved = at && typed.trim() !== at.dir;
  return (
    <Dialog title="Chọn thư mục source code" className="folders" onClose={onClose}>
      <form className="start-add" onSubmit={(e) => { e.preventDefault(); open(typed); }}>
        <button type="button" className="btn" disabled={!at?.parent} title="Thư mục cha" aria-label="Thư mục cha" onClick={() => open(at.parent)}>↑</button>
        <input autoFocus type="text" value={typed} aria-label="Đường dẫn" placeholder="/home/ban/code/my-app" autoComplete="off" spellCheck="false" onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" className="btn" disabled={!moved}>Tới</button>
      </form>
      {at?.folders.length > 12 && <input type="search" className="dialog-label" value={q} placeholder="Tìm thư mục" aria-label="Tìm thư mục" onChange={(e) => setQ(e.target.value)} />}
      <div className="folder-list" ref={list}>
        {!at && !error && <p className="muted">Đang tải…</p>}
        {shown.map((f) => <button key={f} type="button" className="row-btn" onClick={() => open(`${at.dir.endsWith(sep) ? at.dir : at.dir + sep}${f}`)}>{Icon.folder()}<span className="ellipsis">{f}</span></button>)}
        {at && !shown.length && <p className="side-empty">Không có thư mục con nào{q ? ' khớp' : ''}.</p>}
      </div>
      {error && <p className="error-text">{error}</p>}
      <p className="small">{at?.project ? <span className="ok-text">Đã là project {at.project}.</span> : at?.platform ? <span className="ok-text">App {PLATFORM[at.platform]}.</span> : <span className="muted">Mở thư mục gốc của app rồi bấm Chọn. Dữ liệu nằm ngoài source code.</span>}</p>
      <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Hủy</button><button type="button" className="btn primary" disabled={busy || !at || moved} onClick={() => create({ root: at.dir })}>{at?.project ? 'Mở project này' : 'Chọn thư mục này'}</button></div>
    </Dialog>
  );
}
