// Nội dung thanh bên theo từng trang, và panel dưới (vấn đề, output).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Select from './Select.jsx';
import { Icon, RunChip } from './Bits.jsx';
import { activeJob, captureState } from './JobsUI.jsx';
import { Section, rowKeys } from './Shell.jsx';
import { currentProjectId } from './Projects.jsx';
import { OPEN, TYPES, fmtTime, runName, store, plain } from './util.js';

const openCounts = (graph) => {
  const c = {};
  for (const n of graph.notes) if (OPEN.has(n.status)) c[n.screen] = (c[n.screen] ?? 0) + 1;
  return c;
};

/** Cây màn hình: nhóm → màn → trạng thái. */
export function ScreenTree({ graph, search, selected, onSelect }) {
  const key = `mflow.tree.${currentProjectId()}`;
  const [closed, setClosed] = useState(() => { try { return new Set(JSON.parse(store.get(key) ?? '[]')); } catch { return new Set(); } });
  const toggle = (id) => setClosed((cur) => { const n = new Set(cur); if (!n.delete(id)) n.add(id); store.set(key, JSON.stringify([...n])); return n; });
  const open = useMemo(() => openCounts(graph), [graph]);
  const q = plain(search.trim());
  const hit = (s) => [s.id, s.name, s.group, s.stateName, ...s.actions.map((a) => a.label)].some((v) => plain(v).includes(q));
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); }, [selected]);

  const parents = graph.screens.filter((s) => !s.parent);
  const kids = (s) => graph.screens.filter((x) => x.parent === s.id);
  const shown = parents.filter((s) => !q || hit(s) || kids(s).some(hit));
  const groups = [...new Set(shown.map((s) => s.group ?? 'Khác'))];

  const row = (s, depth, children = []) => {
    const failed = s.lastResult?.status === 'failed';
    const cap = captureState(graph, s.id);
    const tip = [s.id, !s.path && 'Không có đường vào: chưa màn nào dẫn tới màn này', failed && `Lượt gần nhất lỗi: ${s.lastResult.error}`, s.stale && `Cần chụp lại: ${s.stale.join('; ')}`, open[s.id] && `${open[s.id]} task mở`].filter(Boolean).join('\n');
    const isOpen = q || !closed.has(s.id);
    return (
      <div key={s.id} className="tree-row">
        {children.length > 0
          ? <button type="button" className="twist" style={{ marginLeft: depth * 12 }} aria-expanded={Boolean(isOpen)} aria-label={`${isOpen ? 'Thu gọn' : 'Mở'} trạng thái của ${s.name}`} onClick={() => toggle(s.id)}>{Icon.chevron({ open: isOpen })}</button>
          : <span className="twist" style={{ marginLeft: depth * 12 }} />}
        <button type="button" className={`row-btn${failed ? ' bad' : !s.path ? ' orphan' : ''}`} aria-current={selected === s.id} title={tip} onClick={() => onSelect(s.id, { center: true })}>
          {s.parent ? Icon.state() : Icon.screen()}
          <span className="ellipsis">{s.parent ? s.stateName : s.name}</span>
          <span className="spacer" />
          {cap === 'now' ? <span className="spin" /> : null}
          {open[s.id] ? <span className="count">{open[s.id]}</span> : null}
          {failed ? <b className="deco" aria-label="lỗi">!</b> : s.stale ? <span className="deco stale" role="img" aria-label="cần chụp lại">{Icon.recapture()}</span> : null}
        </button>
      </div>
    );
  };

  if (!shown.length) return <p className="side-empty">Không có màn nào khớp.</p>;
  return (
    <div className="tree" ref={ref} onKeyDown={rowKeys}>
      {groups.map((g) => {
        const id = `g:${g}`;
        const isOpen = q || !closed.has(id);
        const list = shown.filter((s) => (s.group ?? 'Khác') === g);
        return (
          <div key={g}>
            <button type="button" className="row-btn tree-group" aria-expanded={Boolean(isOpen)} onClick={() => toggle(id)}>{Icon.chevron({ open: isOpen })}<span className="ellipsis">{g}</span><span className="spacer" /><span className="muted">{list.length}</span></button>
            {isOpen && list.map((s) => {
              const c = kids(s);
              return <React.Fragment key={s.id}>{row(s, 1, c)}{(q || !closed.has(s.id)) && c.filter((x) => !q || hit(s) || hit(x)).map((x) => row(x, 2))}</React.Fragment>;
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Bộ lọc của bảng task: bấm để chọn, bấm lại để bỏ. */
function TaskSide({ graph, byId, filter, setFilter }) {
  const facet = (key, title, of, name) => {
    const count = {};
    for (const n of graph.notes) { const v = of(n); if (v) count[v] = (count[v] ?? 0) + 1; }
    const values = Object.keys(count).sort((a, b) => count[b] - count[a]);
    if (!values.length) return null;
    return (
      <Section key={key} id={`tf-${key}`} title={title}>
        <div onKeyDown={rowKeys}>
          {values.map((v) => (
            <button key={v} type="button" className="row-btn" aria-pressed={filter[key] === v} onClick={() => setFilter({ ...filter, [key]: filter[key] === v ? null : v })}>
              <span className="ellipsis">{name(v)}</span><span className="spacer" /><span className="count">{count[v]}</span>
            </button>
          ))}
        </div>
      </Section>
    );
  };
  if (!graph.notes.length) return <p className="side-empty">Chưa có task để lọc.</p>;
  const on = Object.values(filter).some(Boolean);
  return <>
    {on && <p className="side-empty"><button type="button" className="link" onClick={() => setFilter({})}>Bỏ mọi bộ lọc</button></p>}
    {facet('type', 'Loại', (n) => n.type, (v) => TYPES[v] ?? v)}
    {facet('author', 'Người báo', (n) => n.author, (v) => v)}
    {facet('build', 'Bản build', (n) => n.build, (v) => v)}
    {facet('screen', 'Màn hình', (n) => n.screen, (v) => byId[v]?.name ?? v)}
  </>;
}

/** Các nhóm ảnh QC: bấm để chỉ xem một nhóm. */
function QcSide({ groups, notesOf, pick, setPick }) {
  if (!groups.length) return <p className="side-empty">Chưa có ảnh nào.</p>;
  const total = groups.reduce((t, g) => t + g.items.length, 0);
  const row = (key, label, count, open) => (
    <button key={key ?? '*'} type="button" className="row-btn qc-row" aria-pressed={pick === key} onClick={() => setPick(pick === key ? null : key)}>
      <span className="ellipsis">{label}</span><span className="spacer" />{open > 0 && <span className="error-text">{open} lỗi</span>}<span className="count">{count}</span>
    </button>
  );
  return <div onKeyDown={rowKeys}>
    {row(null, 'Tất cả', total, 0)}
    {groups.map((g) => row(g.key, g.label, g.items.length, g.items.reduce((t, e) => t + (notesOf[e.id] ?? []).filter((n) => OPEN.has(n.status)).length, 0)))}
  </div>;
}

function RunSide({ graph, sub, onRun }) {
  const cur = sub ?? graph.runs[0]?.id;
  if (!graph.runs.length) return <p className="side-empty">Chưa có lượt chụp nào.</p>;
  return (
    <div onKeyDown={rowKeys}>
      {graph.runs.map((r) => {
        const c = r.counts;
        return (
          <button key={r.id} type="button" className="row-btn run-row" aria-current={r.id === cur} onClick={() => onRun(r.id)}>
            <span className="ellipsis">{runName(r)}</span>
            <span className="run-sub"><span className="muted ellipsis">{fmtTime(r.startedAt)}{r.git ? ` · ${r.git.branch}` : ''}</span></span>
            {c && <span className="run-sub">{c.failed > 0 && <RunChip status="failed">{c.failed} lỗi</RunChip>}{c.changed > 0 && <RunChip status="changed">{c.changed} đổi</RunChip>}{c.new > 0 && <RunChip status="new">{c.new} mới</RunChip>}{c.same > 0 && <span className="muted">{c.same} giữ nguyên</span>}</span>}
          </button>
        );
      })}
    </div>
  );
}

function AgentSide({ graph }) {
  const { clients, messages } = graph.agent;
  const pending = messages.filter((m) => m.status === 'pending');
  const queued = messages.filter((m) => m.from === 'user' && m.status === 'new');
  const goTo = (id) => document.getElementById(`msg-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const item = (m) => <button key={m.id} type="button" className="row-btn" title={m.text} onClick={() => goTo(m.id)}><span className="muted">{m.id}</span><span className="ellipsis">{m.kind === 'approval' ? `Xin chụp ${m.count} màn` : m.kind === 'task' ? `Giao ${m.task}` : m.text}</span></button>;
  return <>
    <Section id="ag-clients" title="Agent" count={clients.length}>
      {clients.map((c) => <div key={c.name} className="side-line"><span className={`dot ${c.waiting ? 's-done' : ''}`} />{c.name}<span className="spacer" /><span className="muted">{c.waiting ? 'đang chờ việc' : 'đang làm'}</span></div>)}
      {!clients.length && <p className="side-empty">Chưa có agent nào hoạt động trong 10 phút qua.</p>}
    </Section>
    <Section id="ag-pending" title="Đang chờ bạn" count={pending.length}>{pending.map(item)}{!pending.length && <p className="side-empty">Không có.</p>}</Section>
    <Section id="ag-queued" title="Chờ agent nhận" count={queued.length}>{queued.map(item)}{!queued.length && <p className="side-empty">Không có.</p>}</Section>
  </>;
}

const TITLES = { flow: 'Màn hình', screens: 'Màn hình', tasks: 'Lọc task', runs: 'Lượt chụp', agent: 'Agent', qc: 'Ảnh QC' };

export function SideBar({ page, graph, byId, sub, search, setSearch, selected, onSelect, onRun, onEnter, searchRef, taskFilter, setTaskFilter, qc }) {
  const searchable = ['flow', 'screens', 'tasks', 'qc'].includes(page);
  return (
    <aside className="sidebar" aria-label={TITLES[page]}>
      <div className="side-title">{TITLES[page]}</div>
      {searchable && (
        <div className="side-search">
          <input ref={searchRef} type="search" value={search} autoComplete="off" placeholder={page === 'qc' ? 'Tìm ghi chú, màn, lỗi' : page === 'tasks' ? 'Tìm trong nội dung task' : 'Lọc màn, id, nút'} aria-label="Lọc"
            onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); if (e.key === 'Escape') setSearch(''); }} />
        </div>
      )}
      <div className="side-scroll">
        {(page === 'flow' || page === 'screens') && <ScreenTree graph={graph} search={search} selected={selected} onSelect={onSelect} />}
        {page === 'tasks' && <TaskSide graph={graph} byId={byId} filter={taskFilter} setFilter={setTaskFilter} />}
        {page === 'qc' && <QcSide {...qc} />}
        {page === 'runs' && <RunSide graph={graph} sub={sub} onRun={onRun} />}
        {page === 'agent' && <AgentSide graph={graph} />}
      </div>
    </aside>
  );
}

// ---------- panel dưới ----------
/** Lỗi/cảnh báo bản đồ + lỗi đường đi ở lượt gần nhất, lỗi lên trước. */
export function problemsOf(graph) {
  const failed = graph.screens.filter((s) => s.lastResult?.status === 'failed').map((s) => ({ level: 'error', screen: s.id, message: s.lastResult.error, from: 'lượt chụp gần nhất' }));
  const map = graph.issues.map((i) => ({ ...i, level: i.level === 'error' ? 'error' : 'warn', from: i.file ?? 'bản đồ màn hình' }));
  return [...failed, ...map].sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

function Problems({ list, byId, onSelect }) {
  if (!list.length) return <p className="side-empty">Không có vấn đề nào trong bản đồ màn hình.</p>;
  return (
    <div onKeyDown={rowKeys}>
      {list.map((i, k) => (
        <button key={k} type="button" className="row-btn problem" onClick={() => i.screen && onSelect(i.screen)}>
          <span className={i.level === 'error' ? 'error-text' : 'warn-text'}>{i.level === 'error' ? Icon.error() : Icon.issues()}</span>
          <span className="problem-text">{i.message}</span>
          <span className="muted">{i.screen ? `${byId[i.screen]?.name ?? i.screen} · ` : ''}{i.from}</span>
        </button>
      ))}
    </div>
  );
}

function Output({ graph, mutate }) {
  const jobs = graph.jobs ?? [];
  const [pick, setPick] = useState(null);
  const j = jobs.find((x) => x.id === pick) ?? activeJob(graph) ?? jobs[0];
  const ref = useRef(null);
  const len = j?.log.length;
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [len, j?.id]);
  if (!j) return <p className="side-empty">Chưa có lượt chụp nào từ khi mở app. Log build và chụp sẽ hiện ở đây.</p>;
  return (
    <div className="output">
      <div className="output-bar">
        <Select value={j.id} onChange={setPick} label="Lượt chụp" placeholder="Tìm lượt chụp"
          options={jobs.map((x) => ({ value: x.id, label: `${x.id} · ${x.label ?? x.mode} · ${{ queued: 'đang chờ', running: 'đang chạy', done: 'xong', failed: 'lỗi', cancelled: 'đã hủy' }[x.status]}` }))} />
        {(j.status === 'running' || j.status === 'queued') && <button type="button" className="btn small danger" onClick={() => mutate(`api/jobs/${j.id}`, 'DELETE')}>Hủy</button>}
      </div>
      <pre ref={ref}>{j.log.join('\n') || 'Chưa có log.'}</pre>
    </div>
  );
}

export function BottomPanel({ tab, setTab, onClose, graph, byId, problems, mutate, onSelect }) {
  const TABS = { problems: `Vấn đề`, output: 'Log chụp' };
  return (
    <section className="bottom-panel" aria-label="Panel">
      <div className="bottom-tabs" role="tablist">
        {Object.entries(TABS).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}{k === 'problems' && problems.length > 0 && <span className="count">{problems.length}</span>}</button>)}
        <span className="spacer" />
        <button type="button" className="icon-btn" aria-label="Đóng panel" title="Đóng panel" onClick={onClose}>{Icon.close()}</button>
      </div>
      <div className="bottom-body" role="tabpanel">
        {tab === 'problems' ? <Problems list={problems} byId={byId} onSelect={onSelect} /> : <Output graph={graph} mutate={mutate} />}
      </div>
    </section>
  );
}
