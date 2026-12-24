// Trang đầu của app: mọi project trên máy và việc đang chờ người dùng ở từng project.
import React, { useCallback, useEffect, useState } from 'react';
import { ConnectAgent } from './Agent.jsx';
import { Icon } from './Bits.jsx';
import HelpPage from './Help.jsx';
import StorageDialog from './Storage.jsx';
import { Palette, StatusBar, TbButton, ThemeButton, TitleBar, themeCommands, useShortcuts } from './Shell.jsx';
import { api, fmtTime, parseRoute, routeHash, runName } from './util.js';

/** id project từ đường dẫn /p/<id>/ (null = trang chọn project). */
export const currentProjectId = () => /^\/p\/([^/]+)\//.exec(location.pathname)?.[1] ?? null;
export const projectUrl = (id) => `/p/${encodeURIComponent(id)}/`;
const PLATFORM = { android: 'Android', ios: 'iOS', web: 'Web' };

/** Việc đang chờ người dùng ở mọi project: câu hỏi của agent, xin chụp, task chờ kiểm tra, lượt chụp lỗi. */
const inboxOf = (projects) => projects.flatMap((p) => [
  ...(p.pending ?? []).map((m) => ({ key: `${p.id}-${m.id}`, p, page: 'agent', tag: m.kind === 'approval' ? 'Xin chụp' : 'Agent hỏi', cls: 'r-warn', text: m.kind === 'approval' ? `${m.agent} xin chụp ${m.count} màn${m.text ? `: ${m.text}` : ''}` : m.text })),
  ...(p.review ? [{ key: `${p.id}-review`, p, page: 'tasks', tag: 'Chờ kiểm tra', cls: 'r-changed', text: `${p.review} task dev báo đã sửa` }] : []),
  ...(p.lastRun?.counts?.failed ? [{ key: `${p.id}-run`, p, page: 'runs', tag: 'Chụp lỗi', cls: 'r-failed', text: `${p.lastRun.counts.failed} màn lỗi ở lượt ${runName(p.lastRun)}` }] : []),
]);

function ProjectRow({ p, canEdit, onRemove, onStorage }) {
  const bad = p.missing || p.error;
  const job = p.job;
  const body = <>
    <span className="proj-name"><b>{p.name}</b><span className="muted small">{PLATFORM[p.platform] ?? p.platform}</span></span>
    <span className="proj-root" title={p.root}>{p.root}</span>
    {bad
      ? <span className="error-text">{p.missing ? 'Không còn thấy .mflow/screens.yaml ở đường dẫn này.' : p.error}</span>
      : (
        <span className="proj-stats">
          <span>{p.screens} màn</span>
          <span>{p.open} task mở</span>
          {job && <span className="go"><span className="spin" /> {job.status === 'queued' ? 'chờ tới lượt chụp' : `đang chụp${job.progress ? ` ${job.progress.done + job.progress.failed}/${job.progress.total} màn` : ''}`}</span>}
          {p.agents?.map((a) => <span key={a.name} className="ok-text">{a.name} {a.waiting ? 'đang chờ việc' : 'đang làm'}</span>)}
          <span className="muted">{p.lastRun ? `chụp ${fmtTime(p.lastRun.startedAt)}` : 'chưa chụp lần nào'}</span>
        </span>
      )}
  </>;
  return (
    <div className="proj">
      {bad ? <div className="proj-body">{body}</div> : <a className="proj-body" href={projectUrl(p.id)}>{body}</a>}
      {canEdit && !bad && <button type="button" className="btn small" aria-label={`Dọn dung lượng ${p.name}`} onClick={() => onStorage(p)}>Dọn dung lượng…</button>}
      {canEdit && <button type="button" className="icon-btn" title="Bỏ khỏi danh sách" aria-label={`Bỏ ${p.name} khỏi danh sách`} onClick={() => onRemove(p)}>{Icon.close()}</button>}
    </div>
  );
}

export function ProjectsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [dir, setDir] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [palette, setPalette] = useState(null);
  const [storage, setStorage] = useState(null);
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => { const on = () => setRoute(parseRoute()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const help = route.page === 'help';
  const openHelp = (sub = null) => { location.hash = routeHash({ page: 'help', sub }); };
  const load = useCallback(() => api('/api/projects').then((d) => { setData(d); setError(null); }, (e) => setError(e.message)), []);
  useEffect(() => {
    document.title = 'Meatro Flow';
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 4000);
    return () => clearInterval(t);
  }, [load]);
  useShortcuts({ palette: setPalette });

  const add = async (e, root = dir.trim()) => {
    e?.preventDefault();
    if (!root) return;
    setBusy(true);
    try {
      const p = await api('/api/projects', 'POST', { root });
      setDir('');
      setMsg({ ok: true, text: `Đã thêm ${p.name}.` });
      load();
    } catch (err) { setMsg({ ok: false, text: err.message }); } finally { setBusy(false); }
  };
  // Trong app desktop: chọn thư mục bằng hộp thoại của hệ điều hành.
  const pick = async () => { const d = await window.meatro.pickFolder(); if (d) add(null, d); };
  const remove = async (p) => {
    if (!confirm(`Bỏ "${p.name}" khỏi danh sách? Dữ liệu trong ${p.root}/.mflow vẫn giữ nguyên.`)) return;
    try { await api(`/api/projects/${encodeURIComponent(p.id)}`, 'DELETE'); load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };

  const projects = [...(data?.projects ?? [])].sort((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''));
  const inbox = inboxOf(projects);
  const items = palette === null ? [] : [
    ...projects.filter((p) => !p.missing && !p.error).map((p) => ({ id: p.id, kind: 'Project', icon: Icon.folder, label: p.name, detail: p.root, run: () => { location.href = projectUrl(p.id); } })),
    ...(window.meatro?.pickFolder ? [{ id: 'add', kind: 'Lệnh', command: true, label: 'Thêm project từ thư mục…', run: pick }] : []),
    { id: 'help', kind: 'Lệnh', command: true, label: 'Mở: Hướng dẫn', run: () => openHelp() },
    ...themeCommands(),
  ];

  return (
    <div className="shell">
      <TitleBar title="Meatro Flow" onPalette={setPalette}>
        <TbButton icon={Icon.help} label="Hướng dẫn" on={help} onClick={() => (help ? (location.hash = '') : openHelp())} />
      </TitleBar>
      {help ? (
        <main className="welcome help-home">
          <button type="button" className="link help-back" onClick={() => { location.hash = ''; }}>← Tất cả project</button>
          <HelpPage tab={route.sub} onTab={openHelp} />
        </main>
      ) : <main className="welcome">
        <div className="welcome-in">
          <h1>Meatro Flow</h1>
          <p className="welcome-sub">Mọi app trên máy này, ở một nơi</p>
          {error && <p className="error-text">{error}</p>}
          {!data && !error && <p className="muted">Đang tải…</p>}
          {data && (
            <div className="welcome-cols">
              <div>
                <section>
                  <h2>Project</h2>
                  {projects.map((p) => <ProjectRow key={p.id} p={p} canEdit={data.canEdit} onRemove={remove} onStorage={setStorage} />)}
                  {!projects.length && <p className="muted">Chưa có project nào. Thêm thư mục app đã có <code>.mflow/</code> ở dưới. App chưa có thì nối agent rồi nhờ "tích hợp Meatro Flow vào app này".</p>}
                </section>
                {data.canEdit && (
                  <section>
                    <h2>Thêm project</h2>
                    <form className="start-add" onSubmit={add}>
                      <input type="text" placeholder="/home/ban/code/my-app" aria-label="Đường dẫn thư mục app" value={dir} onChange={(e) => setDir(e.target.value)} autoComplete="off" spellCheck="false" />
                      {window.meatro?.pickFolder && !dir.trim()
                        ? <button className="btn primary" type="button" disabled={busy} onClick={pick}>Chọn thư mục…</button>
                        : <button className="btn primary" type="submit" disabled={busy || !dir.trim()}>Thêm</button>}
                    </form>
                    {msg && <p className={msg.ok ? 'ok-text small' : 'error-text'}>{msg.text}</p>}
                  </section>
                )}
              </div>
              <div>
                <section>
                  <h2>Đang chờ bạn</h2>
                  {inbox.map((i) => (
                    <a key={i.key} className="inbox-row" href={`${projectUrl(i.p.id)}#/${i.page}`}>
                      <span className={`chip ${i.cls}`}>{i.tag}</span><span>{i.p.name}</span><span className="inbox-text">{i.text}</span>
                    </a>
                  ))}
                  {!inbox.length && <p className="muted">Không có việc nào đang chờ.</p>}
                </section>
                {data.canEdit && <section><h2>Kết nối agent</h2><p className="muted">Qua MCP, app phải đang mở.</p><ConnectAgent /></section>}
              </div>
            </div>
          )}
        </div>
      </main>}
      <StatusBar left={<span className="sb-item">{Icon.folder()} {projects.length} project</span>}><ThemeButton /></StatusBar>
      {storage && <StorageDialog base={projectUrl(storage.id)} name={storage.name} onClose={() => setStorage(null)} onDone={(text) => setMsg({ ok: true, text })} />}
      {palette !== null && <Palette key={palette} items={items} initial={palette} onClose={() => setPalette(null)} />}
    </div>
  );
}
