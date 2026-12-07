import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import FlowCanvas from './FlowCanvas.jsx';
import ScreenPanel from './ScreenPanel.jsx';
import { api, OPEN } from './util.js';

const hashId = () => decodeURIComponent(location.hash.slice(1));

export default function App() {
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(hashId() || null);
  const [panel, setPanel] = useState(hashId() ? 'screen' : null);
  const [search, setSearch] = useState('');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const raw = useRef('');
  const flowApi = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/graph', { cache: 'no-store' });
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

  useEffect(() => {
    load();
    // Tự cập nhật khi screens.yaml, notes.yaml hoặc ảnh thay đổi.
    const t = setInterval(() => { if (!document.hidden) load(); }, 4000);
    return () => clearInterval(t);
  }, [load]);

  const select = useCallback((id, { center = false } = {}) => {
    setSelected(id);
    setPanel(id ? 'screen' : null);
    history.replaceState(null, '', id ? `#${encodeURIComponent(id)}` : location.pathname);
    if (center && id) flowApi.current?.focus(id);
  }, []);

  useEffect(() => {
    const onHash = () => { const id = hashId(); if (id) select(id, { center: true }); };
    const onKey = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (e.key === 'Escape') select(null);
      if (e.key === 'f' || e.key === 'F') flowApi.current?.fit();
    };
    window.addEventListener('hashchange', onHash);
    document.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('hashchange', onHash); document.removeEventListener('keydown', onKey); };
  }, [select]);

  // Mọi thay đổi ghi chú: gọi API rồi tải lại ngay.
  const mutate = useCallback(async (url, method, body) => {
    const data = await api(url, method, body);
    await load();
    return data;
  }, [load]);

  const byId = useMemo(() => Object.fromEntries((graph?.screens ?? []).map((s) => [s.id, s])), [graph]);

  if (error && !graph) return <p className="error-text" style={{ padding: 16 }}>{error}</p>;
  if (!graph) return <p className="muted" style={{ padding: 16 }}>Đang tải…</p>;

  const edgeCount = graph.screens.reduce((t, s) => t + s.actions.filter((a) => a.to).length, 0);
  const noteCount = graph.notes.filter((n) => OPEN.has(n.status)).length;
  const screen = byId[selected];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <strong>{graph.app.name} · {graph.app.platform === 'ios' ? 'iOS' : 'Android'}</strong>
          <span className="muted">{graph.screens.length} màn hình · {edgeCount} chuyển màn · {noteCount} task mở</span>
        </div>
        <div className="tools">
          <input
            type="search" placeholder="Tìm màn hình, id, nút…" value={search} autoComplete="off"
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') flowApi.current?.focusFirstMatch(); }}
          />
          <label className="check"><input type="checkbox" checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)} /> Chỉ màn có task mở</label>
          <button className={`btn${graph.issues.length ? ' warn' : ''}`} type="button" onClick={() => setPanel(panel === 'issues' ? (selected ? 'screen' : null) : 'issues')}>
            Cảnh báo ({graph.issues.length})
          </button>
          <button className="btn" type="button" title="Vừa khung (F)" onClick={() => flowApi.current?.fit()}>Vừa khung</button>
        </div>
      </header>

      <main className="layout">
        <section className="viewport">
          <ReactFlowProvider>
            <FlowCanvas graph={graph} selected={selected} search={search} onlyNotes={onlyNotes} onSelect={select} apiRef={flowApi} />
          </ReactFlowProvider>
        </section>

        {panel === 'issues' && (
          <aside className="panel">
            <div className="panel-head"><h2>Cảnh báo ({graph.issues.length})</h2><button className="close" type="button" aria-label="Đóng" onClick={() => setPanel(selected ? 'screen' : null)}>×</button></div>
            <p className="muted">Kết quả của <code>mflow validate --code</code>.</p>
            {graph.issues.length ? graph.issues.map((i, k) => (
              <div key={k} className={`issue ${i.level}`} onClick={() => i.screen && select(i.screen, { center: true })}>
                {i.screen && <><b>{i.screen}</b> · </>}{i.message}
              </div>
            )) : <p>Không có cảnh báo.</p>}
          </aside>
        )}

        {panel === 'screen' && screen && (
          <aside className="panel">
            <ScreenPanel key={screen.id} graph={graph} screen={screen} byId={byId} onSelect={select} mutate={mutate} />
          </aside>
        )}
      </main>
    </div>
  );
}
