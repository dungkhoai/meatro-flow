// Chế độ host (cho máy khác kết nối vào máy này) và client (nối tới máy host).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cmd } from './Bits.jsx';
import { api, copyText, fmtTime } from './util.js';

export function Dialog({ title, className = '', onClose, children }) {
  const box = useRef(null);
  useEffect(() => { if (!box.current?.contains(document.activeElement)) box.current?.focus(); }, []);
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal dialog ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="cmp-head"><h2>{title}</h2><button className="close" type="button" aria-label="Đóng" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

const WAYS = {
  lan: ['Mạng nội bộ', 'Hai máy cùng Wi-Fi hoặc VPN. Nhanh nhất. Dữ liệu đi trong mạng không mã hóa, nên chỉ dùng ở mạng tin được.'],
  cloudflare: ['Cloudflare', 'Máy ở đâu cũng nối được, không cần tài khoản. Địa chỉ đổi mỗi lần bật nên phải gửi lại link. File tối đa 100 MB.'],
  ngrok: ['ngrok', 'Máy ở đâu cũng nối được, địa chỉ giữ nguyên. Cần tài khoản ngrok; bản miễn phí giới hạn 1 GB mỗi tháng.'],
};

/** project: đang mở project nào thì chọn sẵn để chia sẻ, khi chưa chia sẻ gì. */
export default function ShareDialog({ project = null, onClose }) {
  const [s, setS] = useState(null);
  const [mine, setMine] = useState([]);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (url, method, body) => {
    setBusy(true);
    setMsg(null);
    try { const v = await api(url, method, body); setS(v); return v; } catch (e) { setMsg({ bad: true, text: e.message }); return null; } finally { setBusy(false); }
  }, []);
  useEffect(() => {
    api('/api/projects').then((d) => setMine(d.projects.filter((p) => !p.missing)), () => {});
    api('/api/share').then((v) => { setS(v); if (v.available && project && !v.projects.length) run('/api/share', 'PATCH', { project, shared: true }); }, (e) => setMsg({ bad: true, text: e.message }));
    const t = setInterval(() => { if (!document.hidden) api('/api/share').then(setS, () => {}); }, 2000);
    return () => clearInterval(t);
  }, [project, run]);

  const copy = async (link, who) => setMsg((await copyText(link)) ? { text: `Đã copy link cho ${who}. Gửi link này cho họ.` } : { bad: true, text: 'Không copy được.' });
  const invite = async (e) => {
    e.preventDefault();
    const who = name.trim();
    const v = await run('/api/share/guests', 'POST', { name: who });
    if (!v) return;
    setName('');
    if (v.link) copy(v.link, who); else setMsg({ text: `Đã thêm ${who}. Bật host rồi bấm Copy link.` });
  };
  const on = s?.status === 'on' || s?.status === 'starting';
  const way = s?.ways?.find((w) => w.via === s.via);
  return (
    <Dialog title="Cho máy khác kết nối" className="share" onClose={onClose}>
      {!s && !msg && <p className="muted">Đang tải…</p>}
      {s && !s.available && <p>Chế độ host chỉ bật được khi app Meatro Flow đang mở. Trang này đang chạy bằng lệnh <code>mflow serve</code>.</p>}
      {s?.available && <>
        <p className="muted small">Người có link mở được các project bạn chọn và làm mọi việc trên đó: sửa và xóa task, EVD, dọn dung lượng, nhắn agent (agent sửa code trên máy này). Chỉ không chụp lại được. Chỉ gửi link cho người bạn tin.</p>
        <fieldset className="picks"><legend>Đường kết nối</legend>
          <div className="share-ways">
            <div className="seg" role="group" aria-label="Đường kết nối">{Object.entries(WAYS).map(([k, [l]]) => <button key={k} type="button" className={s.via === k ? 'on' : ''} aria-pressed={s.via === k} disabled={busy} onClick={() => run('/api/share', 'PATCH', { via: k })}>{l}</button>)}</div>
            <span className="spacer" />
            {on ? <button type="button" className="btn danger" disabled={busy} onClick={() => run('/api/share', 'PATCH', { on: false })}>Tắt host</button>
              : <button type="button" className="btn primary" disabled={busy || !way?.installed} onClick={() => run('/api/share', 'PATCH', { on: true })}>Bật host</button>}
          </div>
          <p className="muted small">{WAYS[s.via][1]}</p>
          {!on && way && !way.installed && <div className="small warn-text">Máy này chưa cài {s.via === 'ngrok' ? 'ngrok' : 'cloudflared'}. Cài xong thì mở lại app. <a href={way.page} target="_blank" rel="noreferrer">Mở trang tải</a>{way.install && <Cmd cmd={way.install} />}</div>}
          {s.status === 'starting' && <p className="go"><span className="spin" /> Đang mở đường kết nối…</p>}
          {s.status === 'on' && <p><span className="dot s-done" /> Đang mở tại <code>{s.url}</code></p>}
          {s.error && <p className="error-text">{s.error}</p>}
        </fieldset>
        <fieldset className="picks"><legend>Project chia sẻ</legend>
          {mine.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={s.projects.includes(p.id)} disabled={busy} onChange={(e) => run('/api/share', 'PATCH', { project: p.id, shared: e.target.checked })} /> {p.name}</label>)}
          {!mine.some((p) => s.projects.includes(p.id)) && <p className="small warn-text">Chưa chọn project nào, máy khác nối vào sẽ không thấy gì.</p>}
        </fieldset>
        <fieldset className="picks"><legend>Ai được kết nối</legend>
          {s.guests.map((g) => (
            <div key={g.id} className="share-guest"><span className={`dot${g.online ? ' s-done' : ''}`} /><b className="ellipsis">{g.name}</b><span className="muted small">{g.online ? 'đang nối' : `tạo ${fmtTime(g.created)}`}</span><span className="spacer" />
              <button type="button" className="btn small" disabled={!g.link} title={g.link ? undefined : 'Bật host trước'} onClick={() => copy(g.link, g.name)}>Copy link</button>
              <button type="button" className="btn small" disabled={busy} title="Ngắt ngay và link cũ không dùng được nữa" onClick={() => run(`/api/share/guests/${g.id}`, 'DELETE')}>Thu hồi</button></div>
          ))}
          <form className="start-add" onSubmit={invite}><input type="text" value={name} placeholder="Tên người hoặc máy, ví dụ Lan" aria-label="Tên người hoặc máy" onChange={(e) => setName(e.target.value)} /><button type="submit" className="btn" disabled={busy || !name.trim()}>Tạo link</button></form>
          <p className="muted small">Mỗi người một link, để thu hồi riêng được.</p>
        </fieldset>
        {s.log.length > 0 && <fieldset className="picks"><legend>Gần đây</legend>{s.log.map((x, i) => <div key={i} className="small ellipsis"><span className="muted">{fmtTime(x.at)}</span> {x.name} {x.what} · {x.project}</div>)}</fieldset>}
      </>}
      {msg && <p role="status" className={msg.bad ? 'error-text' : 'ok-text small'}>{msg.text}</p>}
    </Dialog>
  );
}

export function ConnectDialog({ onDone, onClose }) {
  const [link, setLink] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const go = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { onDone(await api('/api/hosts', 'POST', { link, token })); } catch (x) { setError(x.message); setBusy(false); }
  };
  return (
    <Dialog title="Nối tới máy host" onClose={onClose}>
      <p className="muted small">Dán link mà người ở máy host gửi. Bạn xem và sửa được các project họ chia sẻ; dữ liệu vẫn nằm ở máy đó. Ở chế độ client không chụp lại được.</p>
      <form className="qc-fields" onSubmit={go}>
        <label className="qc-field"><span className="muted">Link</span><input autoFocus type="text" value={link} placeholder="https://…/#token" autoComplete="off" spellCheck="false" onChange={(e) => setLink(e.target.value)} /></label>
        <label className="qc-field"><span className="muted">Token</span><input type="text" value={token} placeholder="Chỉ điền khi token được gửi riêng" autoComplete="off" spellCheck="false" onChange={(e) => setToken(e.target.value)} /></label>
        {error && <p className="error-text">{error}</p>}
        <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Hủy</button><button type="submit" className="btn primary" disabled={busy || !link.trim()}>{busy ? 'Đang nối…' : 'Kết nối'}</button></div>
      </form>
    </Dialog>
  );
}
