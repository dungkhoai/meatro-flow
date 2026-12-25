import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Select from './Select.jsx';
import { ReactFlowProvider } from '@xyflow/react';
import FlowCanvas from './FlowCanvas.jsx';
import FlowStrip, { useTrail } from './FlowStrip.jsx';
import ScreenPanel from './ScreenPanel.jsx';
import Compare from './Compare.jsx';
import Review from './Review.jsx';
import ScreensPage from './pages/ScreensPage.jsx';
import TasksPage from './pages/TasksPage.jsx';
import { PickFiles, QcPage, QcPanel } from './pages/QcPage.jsx';
import StorageDialog from './Storage.jsx';
import { GROUPS, groupImages, upload, useDropFiles } from './qcUtil.js';
import RunsPage from './pages/RunsPage.jsx';
import AgentPage, { agentPending } from './Agent.jsx';
import { Icon } from './Bits.jsx';
import HelpPage from './Help.jsx';
import { CaptureButton, CaptureDialog, activeJob, queuedJobs } from './JobsUI.jsx';
import { currentProjectId, projectUrl } from './Projects.jsx';
import { ActivityBar, KEYS, Palette, Resizer, StatusBar, TbButton, ThemeButton, TitleBar, themeCommands, usePane, useShortcuts } from './Shell.jsx';
import { BottomPanel, SideBar, problemsOf } from './Side.jsx';
import { OPEN, STATUS, api, fmtTime, parseRoute, plain, reportedVersion, routeHash, store } from './util.js';

const TITLES = { flow: 'Sơ đồ', screens: 'Lưới', tasks: 'Task', runs: 'Lượt chụp', agent: 'Agent', qc: 'Ảnh QC', help: 'Hướng dẫn' };
const isMap = (page) => page === 'flow' || page === 'screens'; // hai cách xem của cùng trang Màn hình
const narrow = () => matchMedia('(max-width: 760px)').matches;

/** Màn không đổi thì giữ object cũ, để sơ đồ chỉ vẽ lại thẻ đổi khi dữ liệu tải lại vài giây một lần. */
function keepScreens(old, next) {
  if (!old) return next;
  const had = new Map(old.screens.map((s) => [s.id, s]));
  return { ...next, screens: next.screens.map((s) => (had.has(s.id) && JSON.stringify(had.get(s.id)) === JSON.stringify(s) ? had.get(s.id) : s)) };
}

export default function App() {
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState(null);
  const [route, setRoute] = useState(parseRoute);
  const [search, setSearch] = useState('');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [showBack, setShowBack] = useState(false);
  const [group, setGroup] = useState(null); // chỉ xem một nhóm màn
  const [taskFilter, setTaskFilter] = useState({});
  const [compare, setCompare] = useState(null);
  const [review, setReview] = useState(null); // { ids, at }: kiểm tra lần lượt
  const [capture, setCapture] = useState(null); // yêu cầu chụp đang mở hộp thoại
  const [notice, setNotice] = useState(null);
  const [storage, setStorage] = useState(false);
  const [qcBy, setQcByState] = useState(() => (GROUPS[store.get('mflow.qc.by')] ? store.get('mflow.qc.by') : 'version'));
  const [qcPick, setQcPick] = useState(null); // chỉ xem một nhóm
  const [qcVersion, setQcVersionState] = useState(() => store.get(`mflow.qc.version.${currentProjectId()}`) ?? '');
  const [adding, setAdding] = useState(null);
  const setQcBy = (v) => { setQcByState(v); setQcPick(null); store.set('mflow.qc.by', v); };
  const setQcVersion = (v) => { setQcVersionState(v); store.set(`mflow.qc.version.${currentProjectId()}`, v); };
  const raw = useRef('');
  const flowApi = useRef(null);
  const searchRef = useRef(null);
  const side = usePane('side', 260, !narrow());
  const detail = usePane('detail', 420);
  const bottom = usePane('bottom', 220, false);
  const strip = usePane('strip', 226);
  const [tab, setTab] = useState('problems');
  const [palette, setPalette] = useState(null); // chuỗi gõ sẵn, null = đóng
  const [projects, setProjects] = useState([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('api/graph', { cache: 'no-store' });
      const text = await res.text();
      if (!res.ok) throw new Error(text);
      setError(null);
      if (text === raw.current) return;
      raw.current = text;
      setGraph((old) => keepScreens(old, JSON.parse(text)));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  // Tự cập nhật khi screens.yaml, notes.yaml, ảnh hoặc lượt chạy thay đổi; có job đang chạy thì nhanh hơn.
  const busy = Boolean(graph?.jobs?.some((j) => j.status === 'running' || j.status === 'queued') || graph?.agent?.clients.length);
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
    // Chờ khung chi tiết mở xong mới căn, nếu không màn sẽ lệch hoặc bị che.
    if (id) setTimeout(() => (center ? flowApi.current?.focus(id) : flowApi.current?.reveal(id)), 90);
  }, [go]);

  useEffect(() => {
    const onHash = () => {
      const r = parseRoute();
      setRoute(r);
      if (r.page === 'flow' && r.screen) flowApi.current?.focus(r.screen);
    };
    const onKey = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (e.key === 'Escape') { if (route.page === 'qc') go({ sub: null }); else select(null); }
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

  // Link cũ tới trang Cảnh báo: nội dung đó giờ nằm ở panel dưới.
  const showPanel = useCallback((t) => { setTab(t); bottom.setOpen(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (route.page === 'issues') { showPanel('problems'); go({ page: 'flow' }); } }, [route.page, go, showPanel]);

  const openPalette = useCallback((q) => {
    setPalette(q);
    api('/api/projects').then((d) => setProjects(d.projects), () => {});
  }, []);
  useShortcuts({ palette: openPalette, side: () => side.setOpen((v) => !v), panel: () => bottom.setOpen((v) => !v) });

  const byId = useMemo(() => Object.fromEntries((graph?.screens ?? []).map((s) => [s.id, s])), [graph]);

  useEffect(() => { if (!notice) return undefined; const t = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(t); }, [notice]);

  const trail = useTrail(route.page === 'flow' ? route.screen : null, byId); // chuỗi màn đang đi trên sơ đồ

  // Màn được chọn nằm ngoài nhóm đang xem thì chuyển sang nhóm của nó.
  const selGroup = byId[route.screen] && (byId[route.screen].group ?? 'Khác');
  useEffect(() => { if (selGroup) setGroup((g) => (g && g !== selGroup ? selGroup : g)); }, [route.screen, selGroup]);
  const groups = useMemo(() => [...new Set((graph?.screens ?? []).map((s) => s.group ?? 'Khác'))], [graph]);
  const view = useMemo(() => (group && graph ? { ...graph, partial: true, screens: graph.screens.filter((s) => (s.group ?? 'Khác') === group) } : graph), [graph, group]);

  const startReview = useCallback((id, list) => {
    const ids = list ?? graph.notes.filter((n) => n.status === 'review' && (byId[n.screen] || graph.qc.some((e) => e.id === n.image))).map((n) => n.id);
    setReview({ ids, at: Math.max(0, ids.indexOf(id)) });
  }, [graph, byId]);
  const stepReview = useCallback((d) => setReview((r) => (r && r.ids[r.at + d] ? { ...r, at: r.at + d } : r)), []);
  const decide = async (n, ok, reason) => {
    // Lý do ghi thẳng vào nội dung task để dev và agent đọc được khi nhận lại.
    const text = !ok && reason ? { text: `${n.text}\n\nChưa đạt (${fmtTime(new Date().toISOString())}): ${reason}` } : {};
    await mutate(`api/notes/${encodeURIComponent(n.id)}`, 'PATCH', { status: ok ? 'done' : 'open', ...text });
    setNotice(ok ? `${n.id} đạt` : `Đã trả lại ${n.id}`);
    setReview((r) => {
      const ids = r.ids.filter((x) => x !== n.id);
      return ids.length ? { ids, at: Math.min(r.at, ids.length - 1) } : null;
    });
  };

  // ---- ảnh QC ----
  const openImage = useCallback((id) => go({ page: 'qc', sub: id, screen: null }), [go]);
  const addFiles = async (files) => {
    if (adding) return;
    const ok = [], bad = [];
    for (const [i, f] of files.entries()) {
      const at = (p) => setAdding(`Đang thêm ${i + 1}/${files.length}${p < 1 ? ` · ${Math.round(p * 100)}%` : ''}`);
      at(0);
      try { ok.push(await upload(f, { name: f.name, version: qcVersion.trim(), author: store.get('mflow.author') }, at)); } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    }
    setAdding(null);
    await load();
    setQcPick(null);
    go({ page: 'qc', screen: null, ...(ok.length === 1 ? { sub: ok[0].id } : {}) });
    setNotice(bad.length ? `Không thêm được ${bad.join(' · ')}` : `Đã thêm ${ok.length} ảnh/video`);
  };
  const dropping = useDropFiles((files) => { if (graph && route.page === 'qc') addFiles(files); });
  const notesOf = useMemo(() => { const m = {}; for (const n of graph?.notes ?? []) if (n.image) (m[n.image] ??= []).push(n); return m; }, [graph]);
  const qcGroups = useMemo(() => {
    const q = plain(search.trim());
    const list = (graph?.qc ?? []).filter((e) => !q || [e.id, e.name, e.note, e.version, byId[e.screen]?.name, ...(notesOf[e.id] ?? []).map((n) => n.text)].some((v) => plain(v).includes(q)));
    return groupImages(list, notesOf, qcBy, byId);
  }, [graph, notesOf, qcBy, byId, search]);

  const openCompare = useCallback((screenId, a, b, extra = {}) => setCompare({ screen: screenId, a, b, ...extra }), []);
  const compareNote = useCallback((n) => {
    const s = byId[n.screen];
    const before = reportedVersion(n, s);
    if (s?.shot && before) setCompare({ screen: s.id, a: before.v, b: s.shot.v, region: n.image ? null : n.region ?? null, title: `${n.id} · trước / sau · ${s.name}` });
  }, [byId]);

  if (error && !graph) return <p className="error-text" style={{ padding: 16 }}>{error} · <a href="/">Chọn project khác</a></p>;
  if (!graph) return <p className="muted" style={{ padding: 16 }}>Đang tải…</p>;

  const page = TITLES[route.page] ? route.page : 'flow';
  const screen = page === 'qc' ? null : byId[route.screen];
  const imageOf = (n) => graph.qc.find((e) => e.id === n?.image);
  const reviewing = review && graph.notes.find((n) => n.id === review.ids[review.at] && (byId[n.screen] || imageOf(n)));
  const qcShown = qcPick === null ? qcGroups : qcGroups.filter((g) => g.key === qcPick);
  const image = page === 'qc' && graph.qc.find((e) => e.id === route.sub);
  const qcOpen = graph.notes.filter((n) => n.image && OPEN.has(n.status)).length;
  const openNote = (n) => (n.image ? openImage(n.image) : select(n.screen));
  const openTasks = graph.notes.filter((n) => OPEN.has(n.status)).length;
  const toReview = graph.notes.filter((n) => n.status === 'review').length;
  const asking = agentPending(graph);
  const lastFailed = graph.runs[0]?.counts?.failed ?? 0;
  const problems = problemsOf(graph);
  const errors = problems.filter((x) => x.level === 'error').length;
  const stale = graph.screens.filter((s) => s.stale).length;
  const job = activeJob(graph);
  const queued = queuedJobs(graph).length;
  const p = job?.progress;
  const agent = graph.agent.clients[0];

  // Bấm lại mục đang mở thì ẩn/hiện thanh bên.
  const pickPage = (key) => {
    if (key === page || (key === 'flow' && page === 'screens')) side.setOpen((v) => !v);
    else { go({ page: key === 'flow' ? (store.get('mflow.view') === 'screens' ? 'screens' : 'flow') : key, sub: null }); if (!narrow()) side.setOpen(true); }
  };
  const selectFromSide = (id, o) => { select(id, { center: page === 'flow' && o?.center }); if (narrow()) side.setOpen(false); };

  const nav = [
    { key: 'flow', label: 'Màn hình', icon: Icon.flow },
    { key: 'qc', label: 'Ảnh QC', hint: qcOpen ? `Ảnh QC: ${qcOpen} lỗi chưa đóng` : 'Ảnh QC', icon: Icon.qc },
    { key: 'tasks', label: 'Task', hint: toReview ? `Task: ${toReview} chờ bạn kiểm tra` : 'Task', icon: Icon.tasks, badge: openTasks },
    { key: 'runs', label: 'Lượt chụp', hint: lastFailed ? `Lượt chụp gần nhất lỗi ${lastFailed} màn` : 'Lượt chụp', icon: Icon.runs, badge: lastFailed, bad: true },
    { key: 'agent', label: 'Agent', hint: asking ? `Agent: ${asking} việc chờ bạn trả lời` : 'Agent', icon: Icon.agent, badge: asking },
  ];
  const setView = (v) => { store.set('mflow.view', v); go({ page: v, sub: null }); };
  const cmd = (id, label, run, keys) => ({ id, kind: 'Lệnh', command: true, label, run, keys });
  const items = palette === null ? [] : [
    ...graph.screens.map((s) => ({ id: `s-${s.id}`, kind: 'Màn', icon: s.parent ? Icon.state : Icon.screen, label: s.name, detail: s.id, run: () => (isMap(page) ? select(s.id, { center: true }) : go({ page: 'flow', sub: null, screen: s.id })) })),
    ...graph.notes.map((n) => ({ id: `n-${n.id}`, kind: STATUS[n.status], icon: Icon.tasks, label: `${n.id} ${n.text}`, detail: byId[n.screen]?.name ?? n.screen ?? 'Ảnh QC', run: () => (n.image ? openImage(n.image) : go({ page: 'tasks', sub: null, screen: n.screen })) })),
    ...projects.filter((x) => x.id !== currentProjectId() && !x.missing && !x.error).map((x) => ({ id: `p-${x.id}`, kind: 'Project', icon: Icon.folder, label: x.name, detail: x.root, run: () => { location.href = projectUrl(x.id); } })),
    ...Object.entries(TITLES).map(([k, l]) => cmd(`go-${k}`, isMap(k) ? `Mở: Màn hình (${l})` : `Mở: ${l}`, () => (isMap(k) ? setView(k) : go({ page: k, sub: null })))),
    ...(toReview ? [cmd('review', `Kiểm tra lần lượt ${toReview} task đã sửa`, () => startReview())] : []),
    cmd('problems', 'Xem vấn đề của bản đồ màn hình', () => showPanel('problems')),
    cmd('output', 'Xem log chụp', () => showPanel('output')),
    cmd('side', 'Ẩn/hiện thanh bên', () => side.setOpen((v) => !v), KEYS.side),
    cmd('panel', 'Ẩn/hiện panel dưới', () => bottom.setOpen((v) => !v), KEYS.panel),
    cmd('storage', 'Dọn dung lượng ảnh và log', () => setStorage(true)),
    cmd('home', 'Tất cả project', () => { location.href = '/'; }),
    ...themeCommands(),
  ];

  return (
    <div className="shell">
      <TitleBar title={graph.app.name} onPalette={openPalette}>
        <TbButton icon={Icon.layoutSide} label={`Thanh bên (${KEYS.side})`} on={side.open} onClick={() => side.setOpen(!side.open)} />
        <TbButton icon={Icon.layoutPanel} label={`Panel dưới (${KEYS.panel})`} on={bottom.open} onClick={() => bottom.setOpen(!bottom.open)} />
      </TitleBar>

      <div className="workbench">
        <ActivityBar items={nav} active={isMap(page) ? 'flow' : page} onPick={pickPage} bottom={[{ key: 'help', label: 'Hướng dẫn', hint: 'Hướng dẫn: mọi lệnh, phím tắt', icon: Icon.help, run: () => go({ page: 'help', sub: null }) }, { key: 'home', label: 'Project', hint: 'Tất cả project', icon: Icon.folder, run: () => { location.href = '/'; } }]} />
        {side.open && page !== 'help' && <>
          <div className="side-wrap" style={{ width: side.size }}>
            <SideBar page={page} graph={graph} byId={byId} sub={route.sub} search={search} setSearch={setSearch} selected={route.screen} searchRef={searchRef}
              taskFilter={taskFilter} setTaskFilter={setTaskFilter} qc={{ groups: qcGroups, notesOf, pick: qcPick, setPick: setQcPick }} onSelect={selectFromSide} onRun={(id) => { go({ sub: id }); if (narrow()) side.setOpen(false); }} onEnter={() => page === 'flow' && flowApi.current?.focusFirstMatch()} />
          </div>
          <Resizer pane={side} edge="left" min={180} max={520} label="Độ rộng thanh bên" />
        </>}

        <div className="center">
          <div className="editor-row">
            <main className="editor-area">
              <div className="editor-top">
                {isMap(page) ? (
                  <div className="tools">
                    <div className="seg" role="group" aria-label="Cách xem">
                      {['flow', 'screens'].map((v) => <button key={v} type="button" className={page === v ? 'on' : ''} aria-pressed={page === v} onClick={() => setView(v)}>{TITLES[v]}</button>)}
                    </div>
                    {groups.length > 1 && (
                      <Select className="group-pick" value={group ?? ''} label="Nhóm màn" placeholder="Tìm nhóm" onChange={(v) => { setGroup(v || null); if (v && selGroup !== v) go({ screen: null }); }}
                        options={[{ value: '', label: `Mọi nhóm (${graph.screens.length} màn)` }, ...groups.map((g) => ({ value: g, label: `${g} (${graph.screens.filter((s) => (s.group ?? 'Khác') === g).length})` }))]} />
                    )}
                    {page === 'flow' && <>
                      {openTasks > 0 && <label className="check"><input type="checkbox" checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)} /> Có task</label>}
                      <label className="check" title="Hiện cả các đường quay lại màn trước"><input type="checkbox" checked={showBack} onChange={(e) => setShowBack(e.target.checked)} /> Đường quay về</label>
                    </>}
                  </div>
                ) : <b className="page-title">{TITLES[page]}</b>}
                {page === 'qc' && (
                  <div className="tools">
                    <label className="check"><span className="tool-label">Gom theo</span> <select className="group-pick" value={qcBy} onChange={(e) => setQcBy(e.target.value)}>{Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <label className="check" title="Ảnh thêm từ giờ được ghi vào bản build này"><span className="tool-label">Thêm vào bản</span> <input type="text" aria-label="Bản build của ảnh thêm mới" className="group-pick qc-version" value={qcVersion} list="qc-versions" placeholder="Ví dụ 1.4.2" onChange={(e) => setQcVersion(e.target.value)} /></label>
                    <PickFiles onFiles={addFiles} label={adding ?? 'Thêm ảnh/video'} className="btn small primary" disabled={Boolean(adding)} />
                    <datalist id="qc-versions">{[...new Set(graph.qc.map((e) => e.version).filter(Boolean))].map((v) => <option key={v} value={v} />)}</datalist>
                  </div>
                )}
                {page === 'runs' && <><span className="spacer" /><button type="button" className="btn small" onClick={() => setStorage(true)}>Dọn dung lượng…</button></>}
                {(isMap(page) || page === 'runs') && <CaptureButton graph={graph} group={isMap(page) ? group : null} onCapture={setCapture} />}
              </div>
              <section className={`viewport${page === 'flow' || page === 'help' ? '' : ' scroll'}`}>
                {page === 'help' && <HelpPage tab={route.sub} onTab={(sub) => go({ sub })} screen={graph.screens.find((s) => s.path && !s.parent && s.actions.length)?.id ?? graph.screens[0]?.id} root={graph.project.root} />}
                {page === 'flow' && (
                  <ReactFlowProvider key={group ?? ''}>
                    <FlowCanvas graph={view} trail={trail} showBack={showBack} selected={route.screen} search={search} onlyNotes={onlyNotes} onSelect={select} apiRef={flowApi} />
                  </ReactFlowProvider>
                )}
                {page === 'screens' && <ScreensPage key={route.sub ?? 'all'} initial={route.sub} graph={view} search={search} selected={route.screen} onSelect={select} onCapture={setCapture} />}
                {page === 'tasks' && <TasksPage graph={graph} byId={byId} search={search} filter={taskFilter} onSelect={openNote} onCompare={compareNote} onReview={startReview} onMap={() => setView('screens')} onQc={() => openImage(null)} mutate={mutate} />}
                {page === 'runs' && <RunsPage graph={graph} byId={byId} sub={route.sub} onSelect={select} onCompare={openCompare} onLog={() => showPanel('output')} mutate={mutate} />}
                {page === 'qc' && <QcPage groups={qcShown} by={qcBy} notesOf={notesOf} byId={byId} selected={image?.id} onOpen={openImage} onFiles={addFiles} over={dropping} version={qcVersion.trim()} filtered={Boolean(graph.qc.length)}
                  onRename={(g, version) => mutate('api/qc', 'PATCH', { ids: g.items.map((e) => e.id), version }).catch((e) => setNotice(e.message))} />}
                {page === 'agent' && <AgentPage graph={graph} byId={byId} mutate={mutate} onSelect={select} />}
              </section>
              {page === 'flow' && trail && <>
                {strip.open && <Resizer pane={strip} edge="bottom" min={176} max={420} label="Độ cao chuỗi màn" />}
                <FlowStrip graph={graph} byId={byId} trail={trail} pane={strip} onPick={(id) => select(id, { center: true })} />
              </>}
            </main>
            {image && <>
              <Resizer pane={detail} edge="right" min={320} max={760} label="Độ rộng khung chi tiết" />
              <aside className="panel" style={{ width: detail.size }} aria-label={`Ảnh ${image.id}`}>
                <QcPanel key={image.id} image={image} graph={graph} byId={byId} order={qcShown.flatMap((g) => g.items.map((e) => e.id))} mutate={mutate} onOpen={openImage} onReview={startReview}
                  onScreen={(id) => go({ page: 'flow', sub: null, screen: id })} onAdded={async (e) => { await load(); openImage(e.id); }} />
              </aside>
            </>}
            {screen && <>
              <Resizer pane={detail} edge="right" min={320} max={760} label="Độ rộng khung chi tiết" />
              <aside className="panel" style={{ width: detail.size }} aria-label={`Màn ${screen.name}`}>
                <ScreenPanel key={screen.id} graph={graph} screen={screen} byId={byId} onSelect={(id, o) => select(id, { center: page === 'flow' && o?.center })}
                  mutate={mutate} onCompare={openCompare} onCompareNote={compareNote} onReview={startReview} onImage={openImage} onCapture={setCapture} onRun={(id) => go({ page: 'runs', sub: id })} />
              </aside>
            </>}
          </div>
          {bottom.open && <>
            <Resizer pane={bottom} edge="bottom" min={100} max={600} label="Độ cao panel" />
            <div style={{ height: bottom.size }} className="bottom-wrap">
              <BottomPanel tab={tab} setTab={setTab} onClose={() => bottom.setOpen(false)} graph={graph} byId={byId} problems={problems} mutate={mutate} onSelect={(id) => select(id, { center: page === 'flow' })} />
            </div>
          </>}
        </div>
      </div>

      <StatusBar busy={Boolean(job)} left={<>
        <button type="button" className="sb-item" title="Đổi project" onClick={() => openPalette('')}>{Icon.folder()} {graph.app.name}</button>
        <button type="button" className="sb-item" title="Xem vấn đề" onClick={() => (bottom.open && tab === 'problems' ? bottom.setOpen(false) : showPanel('problems'))}>{Icon.error()} {errors} {Icon.issues()} {problems.length - errors}</button>
        {(job || queued > 0) && (
          <button type="button" className="sb-item" title="Xem log" onClick={() => showPanel('output')}>
            <span className="spin" /> {job ? (p?.current?.includes('build') ? 'Đang build app' : `Đang chụp ${p ? `${p.done + p.failed}/${p.total} màn` : ''}`) : 'Chờ tới lượt chụp'}{p?.failed ? ` · ${p.failed} lỗi` : ''}{queued && job ? ` · ${queued} job chờ` : ''}
          </button>
        )}
        {notice && <span className="sb-item" role="status">{notice}</span>}
        {error && <span className="sb-item">Mất kết nối với app, đang thử lại</span>}
      </>}>
        {stale > 0 && <button type="button" className="sb-item" title="Xem các màn cần chụp lại" onClick={() => go({ page: 'screens', sub: 'stale' })}>{stale} màn cần chụp lại</button>}
        <button type="button" className="sb-item" title="Mở trang Agent" onClick={() => go({ page: 'agent', sub: null })}>{Icon.agent()} {agent ? `${agent.name}: ${agent.waiting ? 'đang chờ việc' : 'đang làm'}` : 'Chưa có agent'}</button>
        <ThemeButton />
      </StatusBar>

      {palette !== null && <Palette key={palette} items={items} initial={palette} onClose={() => setPalette(null)} />}
      {reviewing && <Review key={reviewing.id} note={reviewing} screen={byId[reviewing.screen]} image={imageOf(reviewing)} images={graph.qc} at={review.at} total={review.ids.length} onStep={stepReview} onDecide={decide}
        onCapture={() => { setReview(null); setCapture({ screens: [reviewing.screen] }); }} onClose={() => setReview(null)} />}
      {storage && <StorageDialog name={graph.app.name} onClose={() => setStorage(false)} onDone={(m) => { setNotice(m); load(); }} />}
      {capture && <CaptureDialog graph={graph} request={capture} mutate={mutate} onClose={() => setCapture(null)} onStarted={setNotice} />}
      {compare && byId[compare.screen] && (
        <Compare key={`${compare.screen}-${compare.a}-${compare.b}`} screen={byId[compare.screen]} a={compare.a} b={compare.b}
          region={compare.region} title={compare.title} onClose={() => setCompare(null)} />
      )}
    </div>
  );
}
