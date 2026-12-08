// Chọn project: trang / (danh sách mọi app trên máy) và nút đổi project ở thanh bên.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CopyButton } from './Bits.jsx';
import { api, fmtTime, runName } from './util.js';

/** id project từ đường dẫn /p/<id>/ (null = trang chọn project). */
export const currentProjectId = () => /^\/p\/([^/]+)\//.exec(location.pathname)?.[1] ?? null;
export const projectUrl = (id) => `/p/${encodeURIComponent(id)}/`;
const PLATFORM = { android: 'Android', ios: 'iOS', web: 'Web' };
const hostOf = (url) => { try { return new URL(url).host; } catch { return url ?? ''; } };

function useProjects() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => api('/api/projects').then((d) => { setData(d); setError(null); }, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
}

export function ProjectsPage() {
  const { data, error, load } = useProjects();
  const [dir, setDir] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Chọn project · Meatro Flow'; }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!dir.trim()) return;
    setBusy(true);
    try {
      const p = await api('/api/projects', 'POST', { root: dir.trim() });
      setDir('');
      setMsg({ ok: true, text: `Đã thêm ${p.name}.` });
      load();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (p) => {
    if (!confirm(`Bỏ "${p.name}" khỏi danh sách? Dữ liệu trong ${p.root}/.mflow vẫn giữ nguyên.`)) return;
    try { await api(`/api/projects/${encodeURIComponent(p.id)}`, 'DELETE'); load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };

  const projects = [...(data?.projects ?? [])].sort((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''));
  return (
    <div className="picker">
      <header className="picker-head">
        <div>
          <h1>Meatro Flow</h1>
          <p className="muted">Chọn app để xem sơ đồ màn hình, task và lượt chụp.</p>
        </div>
      </header>

      {error && <p className="error-text">{error}</p>}
      {!data && !error && <p className="muted">Đang tải…</p>}
      {data && !projects.length && (
        <div className="picker-empty">
          <p>Chưa có project nào trong danh sách.</p>
          <p className="muted small">Chạy <code>mflow init</code> trong thư mục app, hoặc thêm đường dẫn tới app đã có <code>.mflow/</code> ở dưới.</p>
        </div>
      )}

      <div className="picker-grid">
        {projects.map((p) => {
          const bad = p.missing || p.error;
          const failed = p.lastRun?.counts?.failed;
          const body = (
            <>
              <div className="pc-top">
                <strong>{p.name}</strong>
                {p.platform && <span className="pc-tag">{PLATFORM[p.platform] ?? p.platform}</span>}
              </div>
              {p.appId && <div className="muted small mono pc-ellipsis">{p.appId}</div>}
              <div className="muted small mono pc-root" title={p.root}>{p.root}</div>
              {p.missing && <div className="error-text small">Không còn thấy .mflow/screens.yaml ở đường dẫn này.</div>}
              {p.error && <div className="error-text small">{p.error}</div>}
              {!bad && (
                <div className="pc-stats">
                  <span><b>{p.screens}</b> màn</span>
                  <span><b>{p.open}</b> task mở</span>
                  {p.review > 0 && <span className="pc-review"><b>{p.review}</b> chờ QC</span>}
                </div>
              )}
              {!bad && (
                <div className="small pc-run">
                  {p.lastRun
                    ? <>Chụp gần nhất: {runName(p.lastRun)} · <span className="muted">{fmtTime(p.lastRun.startedAt)}</span>{failed ? <span className="error-text"> · {failed} lỗi</span> : null}</>
                    : <span className="muted">Chưa chụp lần nào</span>}
                </div>
              )}
            </>
          );
          return (
            <div key={p.id} className={`pc${bad ? ' bad' : ''}`}>
              {bad ? <div className="pc-body">{body}</div> : <a className="pc-body" href={projectUrl(p.id)}>{body}</a>}
              {data.canEdit && <button type="button" className="pc-remove" title="Bỏ khỏi danh sách" onClick={() => remove(p)}>×</button>}
            </div>
          );
        })}
      </div>

      {data?.canEdit && (
        <form className="picker-add" onSubmit={add}>
          <label htmlFor="add-dir"><strong>Thêm project</strong> <span className="muted small">đường dẫn tới thư mục app (có .mflow/)</span></label>
          <div className="picker-add-row">
            <input id="add-dir" type="text" placeholder="/home/ban/code/my-app" value={dir} onChange={(e) => setDir(e.target.value)} autoComplete="off" spellCheck="false" />
            <button className="btn primary" type="submit" disabled={busy || !dir.trim()}>Thêm</button>
          </div>
          {msg && <p className={msg.ok ? 'ok-text small' : 'error-text small'}>{msg.text}</p>}
          <p className="muted small">Hoặc trong terminal: <code>mflow projects add &lt;thư mục&gt;</code> <CopyButton text="mflow projects add ." label="Chép" /></p>
        </form>
      )}
    </div>
  );
}

/** Tên app ở thanh bên, bấm để đổi sang project khác. */
export function ProjectSwitcher({ app }) {
  const [open, setOpen] = useState(false);
  const { data, load } = useProjects();
  const ref = useRef(null);
  const cur = currentProjectId();
  useEffect(() => {
    if (!open) return;
    load();
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open, load]);

  const others = (data?.projects ?? []).filter((p) => p.id !== cur);
  return (
    <div className="side-brand switcher" ref={ref}>
      <button type="button" className="switch-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Đổi project">
        <span className="switch-name">
          <strong>{app.name}</strong>
          <span className="muted small">{PLATFORM[app.platform] ?? app.platform} · {app.id ?? hostOf(app.url)}</span>
        </span>
        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M6 8l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="switch-pop">
          {!data && <div className="muted small switch-item">Đang tải…</div>}
          {data && !others.length && <div className="muted small switch-item">Chưa có project khác.</div>}
          {others.map((p) => (
            <a key={p.id} className={`switch-item${p.missing || p.error ? ' bad' : ''}`} href={p.missing || p.error ? undefined : projectUrl(p.id)}>
              <strong>{p.name}</strong>
              <span className="muted small">{p.missing ? 'Không còn thư mục' : `${PLATFORM[p.platform] ?? p.platform ?? ''} · ${p.screens ?? 0} màn${p.open ? ` · ${p.open} task mở` : ''}`}</span>
            </a>
          ))}
          <a className="switch-all" href="/">Tất cả project…</a>
        </div>
      )}
    </div>
  );
}
