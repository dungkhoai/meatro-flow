import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import FlowCanvas from './FlowCanvas.jsx';
import ScreenPanel from './ScreenPanel.jsx';
import Compare from './Compare.jsx';
import ScreensPage from './pages/ScreensPage.jsx';
import TasksPage from './pages/TasksPage.jsx';
import RunsPage from './pages/RunsPage.jsx';
import IssuesPage from './pages/IssuesPage.jsx';
import { Icon } from './Bits.jsx';
import { CaptureMenu, JobWidget } from './JobsUI.jsx';
import { ProjectSwitcher } from './Projects.jsx';
import { OPEN, api, fmtTime, parseRoute, reportedVersion, routeHash, runName } from './util.js';

const TITLES = { flow: 'Sơ đồ màn hình', screens: 'Danh sách màn', tasks: 'Task', runs: 'Lượt chạy', issues: 'Cảnh báo' };

export default function App() {
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState(null);
  const [route, setRoute] = useState(parseRoute);
  const [search, setSearch] = useState('');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [compare, setCompare] = useState(null);
  const raw = useRef('');
  const flowApi = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('api/graph', { cache: 'no-store' });
      const text = await res.text();
      if (!res.ok) throw new Error(text);
      setError(null);
      if (text === raw.current) return;
      raw.current = text;
      setGraph(JSON.parse(text));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  // Tự cập nhật khi screens.yaml, notes.yaml, ảnh hoặc lượt chạy thay đổi; có job đang chạy thì nhanh hơn.
  const busy = Boolean(graph?.jobs?.some((j) => j.status === 'running' || j.status === 'queued'));
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, busy ? 1200 : 4000);
    return () => clearInterval(t);
  }, [load, busy]);

  const go = useCallback((next) => {
    setRoute((cur) => {
      const r = { ...cur, ...next };
      history.replaceState(null, '', routeHash(r));
      return r;
    });
  }, []);

  const select = useCallback((id, { center = false } = {}) => {
    go({ screen: id });
    if (center && id) flowApi.current?.focus(id);
  }, [go]);

  useEffect(() => {
    const onHash = () => {
      const r = parseRoute();
      setRoute(r);
      if (r.page === 'flow' && r.screen) flowApi.current?.focus(r.screen);
    };
    const onKey = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (e.key === 'Escape') select(null);
      if ((e.key === 'f' || e.key === 'F') && route.page === 'flow') flowApi.current?.fit();
    };
    window.addEventListener('hashchange', onHash);
    document.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('hashchange', onHash); document.removeEventListener('keydown', onKey); };
  }, [select, route.page]);

  // Mọi thay đổi ghi chú: gọi API rồi tải lại ngay.
  const mutate = useCallback(async (url, method, body) => {
    const data = await api(url, method, body);
    await load();
    return data;
  }, [load]);

  useEffect(() => { if (graph) document.title = `${graph.app.name} · Meatro Flow`; }, [graph?.app.name]);
  // Ảnh web nằm ngang: CSS đổi cỡ/cách cắt ảnh thu nhỏ theo nền tảng.
  useEffect(() => { document.body.dataset.platform = graph?.app.platform ?? ''; }, [graph?.app.platform]);

  const byId = useMemo(() => Object.fromEntries((graph?.screens ?? []).map((s) => [s.id, s])), [graph]);

  const openCompare = useCallback((screenId, a, b, extra = {}) => setCompare({ screen: screenId, a, b, ...extra }), []);
  const compareNote = useCallback((n) => {
    const s = byId[n.screen];
    const before = reportedVersion(n, s);
    if (s?.shot && before) setCompare({ screen: s.id, a: before.v, b: s.shot.v, region: n.region ?? null, title: `${n.id} · trước / sau · ${s.name}` });
  }, [byId]);

  if (error && !graph) return <p className="error-text" style={{ padding: 16 }}>{error} · <a href="/">Chọn project khác</a></p>;
  if (!graph) return <p className="muted" style={{ padding: 16 }}>Đang tải…</p>;

  const { page } = route;
  const screen = byId[route.screen];
  const openTasks = graph.notes.filter((n) => OPEN.has(n.status)).length;
  const review = graph.notes.filter((n) => n.status === 'review').length;
  const lastRun = graph.runs[0];
  const edgeCount = graph.screens.reduce((t, s) => t + s.actions.filter((a) => a.to).length, 0);

  const nav = [
    { key: 'flow', label: 'Sơ đồ', icon: Icon.flow },
    { key: 'screens', label: 'Màn hình', icon: Icon.screens, count: graph.screens.length },
    { key: 'tasks', label: 'Task', icon: Icon.tasks, count: openTasks, badge: review ? `${review} chờ QC` : null },
    { key: 'runs', label: 'Lượt chạy', icon: Icon.runs, count: graph.runs.length, alert: lastRun?.counts?.failed },
    { key: 'issues', label: 'Cảnh báo', icon: Icon.issues, count: graph.issues.length, warn: graph.issues.some((i) => i.level === 'error') },
  ];

  return (
    <div className="app">
      <aside className="side">
        <ProjectSwitcher app={graph.app} />
        <nav className="side-nav">
          {nav.map((n) => (
            <a key={n.key} href={routeHash({ page: n.key, screen: route.screen })} className={page === n.key ? 'on' : ''}
              onClick={(e) => { e.preventDefault(); go({ page: n.key, sub: null }); }}>
              <n.icon />
              <span className="side-label">{n.label}</span>
              {n.alert > 0 && <span className="side-alert" title="Lỗi ở lượt chạy gần nhất">{n.alert}</span>}
              {n.badge && <span className="side-badge">{n.badge}</span>}
              {n.count !== undefined && <span className={`side-count${n.warn ? ' warn' : ''}`}>{n.count}</span>}
            </a>
          ))}
        </nav>
        <JobWidget graph={graph} mutate={mutate} onOpen={() => go({ page: 'runs', sub: null })} />
        {lastRun && (
          <button type="button" className="side-run" onClick={() => go({ page: 'runs', sub: lastRun.id })}>
            <span className="muted small">Lượt gần nhất</span>
            <span>{runName(lastRun)}</span>
            <span className="muted small">{fmtTime(lastRun.startedAt)}</span>
            <span className="small">
              {lastRun.counts?.failed ? <span className="error-text">{lastRun.counts.failed} lỗi · </span> : null}
              {lastRun.counts?.changed ?? 0} đổi · {lastRun.counts?.new ?? 0} mới
            </span>
          </button>
        )}
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="brand">
            <strong>{TITLES[page]}</strong>
            {page === 'flow' && <span className="muted">{graph.screens.length} màn hình · {edgeCount} chuyển màn · {openTasks} task mở</span>}
          </div>
          <div className="tools">
            <CaptureMenu graph={graph} mutate={mutate} />
            {page !== 'runs' && page !== 'issues' && (
              <input
                type="search" placeholder={page === 'tasks' ? 'Tìm task, màn, nội dung…' : 'Tìm màn hình, id, nút…'} value={search} autoComplete="off"
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && page === 'flow') flowApi.current?.focusFirstMatch(); }}
              />
            )}
            {page === 'flow' && <>
              <label className="check"><input type="checkbox" checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)} /> Chỉ màn có task mở</label>
              <button className="btn" type="button" title="Vừa khung (F)" onClick={() => flowApi.current?.fit()}>Vừa khung</button>
            </>}
          </div>
        </header>

        <main className="layout">
          <section className={`viewport${page === 'flow' ? '' : ' scroll'}`}>
            {page === 'flow' && (
              <ReactFlowProvider>
                <FlowCanvas graph={graph} selected={route.screen} search={search} onlyNotes={onlyNotes} onSelect={select} apiRef={flowApi} />
              </ReactFlowProvider>
            )}
            {page === 'screens' && <ScreensPage graph={graph} search={search} selected={route.screen} onSelect={select} mutate={mutate} />}
            {page === 'tasks' && <TasksPage graph={graph} byId={byId} search={search} onSelect={select} onCompare={compareNote} mutate={mutate} />}
            {page === 'runs' && <RunsPage graph={graph} byId={byId} sub={route.sub} onRun={(id) => go({ sub: id })} onSelect={select} onCompare={openCompare} mutate={mutate} />}
            {page === 'issues' && <IssuesPage graph={graph} byId={byId} onSelect={select} />}
          </section>

          {screen && (
            <aside className="panel">
              <ScreenPanel key={screen.id} graph={graph} screen={screen} byId={byId} onSelect={(id, o) => select(id, { center: page === 'flow' && o?.center })}
                mutate={mutate} onCompare={openCompare} onCompareNote={compareNote} onRun={(id) => go({ page: 'runs', sub: id })} />
            </aside>
          )}
        </main>
      </div>

      {compare && byId[compare.screen] && (
        <Compare key={`${compare.screen}-${compare.a}-${compare.b}`} screen={byId[compare.screen]} a={compare.a} b={compare.b}
          region={compare.region} title={compare.title} onClose={() => setCompare(null)} />
      )}
    </div>
  );
}
