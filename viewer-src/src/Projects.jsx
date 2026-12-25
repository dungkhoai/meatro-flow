// Trang đầu của app: mọi project trên máy và việc đang chờ người dùng ở từng project.
import React, { useCallback, useEffect, useState } from 'react';
import { ConnectAgent } from './Agent.jsx';
import { Icon } from './Bits.jsx';
import HelpPage from './Help.jsx';
import AddProject from './AddProject.jsx';
import ShareDialog, { ConnectDialog } from './Share.jsx';
import StorageDialog, { fmtBytes } from './Storage.jsx';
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

function ProjectRow({ p, canEdit, onRemove, onStorage, onMove, onDrop }) {
  const bad = p.missing ? `Không còn thấy dữ liệu ở ${p.place?.dir}.` : p.place?.gone ? 'Không còn thấy thư mục source này. Thêm lại từ chỗ mới là dùng tiếp dữ liệu cũ.' : p.error;
  const job = p.job;
  const body = <>
    <span className="proj-name"><b>{p.name}</b><span className="muted small">{PLATFORM[p.platform] ?? p.platform}</span></span>
    {p.place && <span className="proj-root" title={p.root}>{p.place.root}</span>}
    {bad
      ? <span className="error-text">{bad}</span>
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
      {canEdit && !bad && p.place?.inside && <button type="button" className="btn small" title="Dữ liệu đang nằm trong .mflow/ của source code" onClick={() => onMove(p)}>Chuyển ra ngoài source…</button>}
      {canEdit && p.place?.leftover && <button type="button" className="btn small" onClick={() => onDrop(p)}>Xóa bản cũ trong source…</button>}
      <span className="proj-acts">
        {canEdit && !bad && <button type="button" className="btn small" aria-label={`Dọn dung lượng ${p.name}`} onClick={() => onStorage(p)}>Dọn dung lượng…</button>}
        {canEdit && onRemove && <button type="button" className="icon-btn" title="Bỏ khỏi danh sách" aria-label={`Bỏ ${p.name} khỏi danh sách`} onClick={() => onRemove(p)}>{Icon.close()}</button>}
      </span>
    </div>
  );
}

/** Một máy host đã nối và các project nó chia sẻ. */
function HostSection({ h, onReload, onForget, onStorage }) {
  return (
    <section>
      <h2 className="host-title">{Icon.monitor()} {h.name} <span className={`chip ${h.error ? 'r-failed' : h.list ? 'r-new' : 'r-same'}`}>{h.error ? 'mất kết nối' : h.list ? 'đang nối' : 'đang gọi…'}</span><span className="spacer" />
        <button type="button" className="icon-btn" title="Gọi lại" aria-label={`Gọi lại ${h.name}`} onClick={() => onReload(h)}>{Icon.recapture()}</button>
        <button type="button" className="icon-btn" title="Bỏ máy host này" aria-label={`Bỏ máy host ${h.name}`} onClick={() => onForget(h)}>{Icon.close()}</button></h2>
      {h.error && <p className="error-text">{h.error}</p>}
      {h.list?.map((p) => <ProjectRow key={p.id} p={p} canEdit onStorage={onStorage} />)}
      {h.list && !h.list.length && !h.error && <p className="muted">Máy host chưa chọn project nào để chia sẻ.</p>}
    </section>
  );
}

export function ProjectsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [hosts, setHosts] = useState([]); // [{ id, name, list, error }]
  const [adding, setAdding] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [share, setShare] = useState(false);
  const [msg, setMsg] = useState(null);
  const [palette, setPalette] = useState(null);
  const [storage, setStorage] = useState(null);
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => { const on = () => setRoute(parseRoute()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const help = route.page === 'help';
  const openHelp = (sub = null) => { location.hash = routeHash({ page: 'help', sub }); };
  const load = useCallback(() => api('/api/projects').then((d) => { setData(d); setError(null); }, (e) => setError(e.message)), []);
  const ask = useCallback((h) => {
    const set = (v) => setHosts((l) => l.map((x) => (x.id === h.id ? { ...x, ...v } : x)));
    return api(`/api/hosts/${encodeURIComponent(h.id)}/projects`).then((d) => set({ list: d.projects, error: null }), (e) => set({ error: e.message })); // giữ danh sách cũ để còn thấy
  }, []);
  const loadHosts = useCallback(() => api('/api/hosts').then((d) => {
    setHosts((old) => d.hosts.map((h) => ({ ...old.find((x) => x.id === h.id), ...h })));
    d.hosts.forEach(ask);
  }, () => {}), [ask]);
  // Hỏi máy host thưa hơn: tunnel miễn phí tính theo số yêu cầu.
  useEffect(() => { loadHosts(); const t = setInterval(() => { if (!document.hidden) loadHosts(); }, 60000); return () => clearInterval(t); }, [loadHosts]);
  useEffect(() => {
    document.title = 'Meatro Flow';
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 4000);
    return () => clearInterval(t);
  }, [load]);
  useShortcuts({ palette: setPalette });

  const added = (p) => {
    if (p.created) { setAdding(false); setMsg({ ok: true, text: `Đã tạo ${p.name}. Nhờ agent "tích hợp Meatro Flow vào app này" để khai báo các màn.` }); load(); } else location.href = projectUrl(p.id);
  };
  /** Hỏi rồi gọi server; `done` trả câu báo kết quả. */
  const act = async (ask, url, method, done) => {
    if (!confirm(ask)) return;
    setMsg(null);
    try { const r = await api(url, method); setMsg({ ok: true, text: done(r) }); } catch (err) { setMsg({ ok: false, text: err.message }); }
    load();
  };
  const url = (p, sub = '') => `/api/projects/${encodeURIComponent(p.id)}${sub}`;
  const remove = (p) => act(`Bỏ "${p.name}" khỏi danh sách? Dữ liệu ở ${p.place.dir} vẫn giữ nguyên, thêm lại thư mục source là thấy.`, url(p), 'DELETE', () => `Đã bỏ ${p.name}.`);
  const move = (p) => act(`Chép dữ liệu của "${p.name}" ra ngoài source code? Các worktree và bản clone của repo này sẽ dùng chung bản đó. Bản trong source vẫn giữ nguyên để bạn kiểm tra, xóa sau.`, url(p, '/move'), 'POST', (r) => `Đã chuyển ${r.files} file (${fmtBytes(r.bytes)}).`);
  const drop = (p) => act(`Xóa ${p.place.root}/.mflow? App đang dùng bản ở ${p.place.dir}. Nếu thư mục này từng được commit thì git sẽ báo các file đã xóa, bạn commit phần đó.`, url(p, '/old'), 'DELETE', (r) => `Đã xóa bản cũ, giảm ${fmtBytes(r.freed)}.`);
  const forget = async (h) => { await act(`Bỏ máy host "${h.name}"? Dữ liệu ở máy đó giữ nguyên. Muốn nối lại thì cần link.`, `/api/hosts/${encodeURIComponent(h.id)}`, 'DELETE', () => `Đã bỏ ${h.name}.`); loadHosts(); };

  const projects = [...(data?.projects ?? [])].sort((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''));
  const inbox = inboxOf([...projects, ...hosts.flatMap((h) => (h.error ? [] : h.list ?? []))]);
  const items = palette === null ? [] : [
    ...projects.filter((p) => !p.missing && !p.error).map((p) => ({ id: p.id, kind: 'Project', icon: Icon.folder, label: p.name, detail: p.root, run: () => { location.href = projectUrl(p.id); } })),
    ...hosts.flatMap((h) => (h.list ?? []).map((p) => ({ id: p.id, kind: 'Project', icon: Icon.monitor, label: p.name, detail: h.name, run: () => { location.href = projectUrl(p.id); } }))),
    ...(data?.canEdit ? [['add', 'Tạo project từ thư mục source code…', setAdding], ['connect', 'Nối tới máy host…', setConnecting], ['share', 'Cho máy khác kết nối…', setShare]].map(([id, label, set]) => ({ id, kind: 'Lệnh', command: true, label, run: () => set(true) })) : []),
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
                  {projects.map((p) => <ProjectRow key={p.id} p={p} canEdit={data.canEdit} onRemove={remove} onStorage={setStorage} onMove={move} onDrop={drop} />)}
                  {!projects.length && <p className="muted">Chưa có project nào. Bấm nút bên dưới để chọn thư mục source code của app.</p>}
                  {data.canEdit && <p className="home-add"><button type="button" className="btn primary" onClick={() => setAdding(true)}>Chọn thư mục source code…</button></p>}
                  {msg && <p role="status" className={msg.ok ? 'ok-text small' : 'error-text'}>{msg.text}</p>}
                </section>
                {hosts.map((h) => <HostSection key={h.id} h={h} onReload={ask} onForget={forget} onStorage={setStorage} />)}
                {data.canEdit && (
                  <section>
                    <h2>Làm việc giữa hai máy</h2>
                    <p className="muted small">Nối tới máy đang mở host để làm việc trên project của máy đó, hoặc mở host để máy khác nối vào máy này.</p>
                    <div className="home-two"><button type="button" className="btn" onClick={() => setConnecting(true)}>Nối tới máy host…</button><button type="button" className="btn" onClick={() => setShare(true)}>Cho máy khác kết nối…</button></div>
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
      {adding && <AddProject onDone={added} onClose={() => setAdding(false)} />}
      {connecting && <ConnectDialog onDone={(h) => { setConnecting(false); setMsg({ ok: true, text: `Đã nối tới ${h.name}` }); loadHosts(); }} onClose={() => setConnecting(false)} />}
      {share && <ShareDialog onClose={() => setShare(false)} />}
      {palette !== null && <Palette key={palette} items={items} initial={palette} onClose={() => setPalette(null)} />}
    </div>
  );
}
