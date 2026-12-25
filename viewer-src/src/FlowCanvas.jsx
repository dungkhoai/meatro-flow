import React, { createContext, memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap, Handle, Position, BaseEdge, EdgeLabelRenderer, MarkerType, useReactFlow, useStore,
  getBezierPath, getSmoothStepPath,
} from '@xyflow/react';
import { useTheme } from './theme.js';
import ELK from 'elkjs/lib/elk-api.js';
import elkWorker from 'elkjs/lib/elk-worker.min.js?url';
import Thumb from './Thumb.jsx';
import { hopOf } from './FlowStrip.jsx';
import { captureState } from './JobsUI.jsx';
import { OPEN, plain } from './util.js';

// Cỡ thẻ khớp với .card trong style.css: app điện thoại thẻ dọc, app web thẻ ngang (.flow-web).
const DIMS = { phone: [180, 368], web: [300, 240] };
let [NODE_W, NODE_H] = DIMS.phone;
const GAP = 12; // khoảng giữa các thẻ trạng thái trong một cụm (.cluster)
const elk = new ELK({ workerUrl: elkWorker }); // tính bố cục ở luồng riêng, không chặn giao diện

// Phóng quá cỡ ảnh thu nhỏ thì dùng ảnh gốc; thu quá nhỏ thì chữ không đọc được nên khỏi vẽ.
const SHARP_ZOOM = 1.8;
const FAR_ZOOM = 0.3;
const Sharp = createContext(false);

// ---------- cụm trạng thái ----------
// Màn có trạng thái (trống / có dữ liệu / đang lọc...) là MỘT node: thẻ mặc định + thẻ từng trạng thái xếp hàng ngang.
// Cạnh từ/tới trạng thái được gắn vào node của màn cha.
const nodeOf = (byId, id) => byId[id]?.parent ?? id;
const membersOf = (byId, s) => [s, ...(s.states ?? []).map((id) => byId[id]).filter(Boolean)];
const widthOf = (n) => NODE_W * n + GAP * (n - 1);

/** Node của sơ đồ: màn không phải trạng thái, gộp nút của các trạng thái (đích quy về node của màn cha). */
function clusterGraph(graph) {
  const byId = Object.fromEntries(graph.screens.map((s) => [s.id, s]));
  const screens = graph.screens.filter((s) => !s.parent).map((s) => {
    const members = membersOf(byId, s);
    const actions = members.flatMap((m) => m.actions.filter((a) => a.to && byId[a.to]).map((a) => ({ ...a, to: nodeOf(byId, a.to), fromState: m.parent ? m.id : null })));
    return { id: s.id, deepLink: s.deepLink, actions, width: widthOf(members.length) };
  });
  return { app: graph.app, screens };
}

// ---------- bố cục bằng ELK (layered, trái → phải) ----------
// Đo nhãn bằng font thật để ELK chừa đủ chỗ, nhãn không bị cắt.
let measureCtx = null;
function labelSize(text) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = '12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return { width: Math.ceil(measureCtx.measureText(String(text)).width) + 14, height: 20 };
}

/** Màu thật (không phải var()) cho minimap vì SVG attribute không đọc biến CSS. */
function cssColor(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

// Vị trí điểm ra/vào trên thẻ (tỉ lệ chiều cao). Dùng chung cho Handle của React Flow và port của ELK,
// nên đường ELK tính ra luôn bắt đầu/kết thúc đúng ở điểm của thẻ.
const IN_Y = 0.42;
const slotY = (k, n) => 0.18 + ((k + 0.5) * 0.62) / Math.max(1, n);

/** Độ sâu tính từ màn gốc (và màn có deep link). Cạnh về màn nông hơn hoặc ngang = "quay về". */
function depths(graph) {
  const byId = Object.fromEntries(graph.screens.map((s) => [s.id, s]));
  const depth = {};
  const queue = [];
  const run = () => {
    while (queue.length) {
      const cur = queue.shift();
      for (const a of byId[cur].actions) {
        if (a.to && byId[a.to] && depth[a.to] === undefined) { depth[a.to] = depth[cur] + 1; queue.push(a.to); }
      }
    }
  };
  if (byId[graph.app.root]) { depth[graph.app.root] = 0; queue.push(graph.app.root); run(); }
  for (const s of graph.screens) if (depth[s.id] === undefined && s.deepLink) { depth[s.id] = 1; queue.push(s.id); run(); }
  return depth;
}

/**
 * ELK xếp vị trí màn hình và tính đường cho các cạnh "đi tới" qua khe giữa các thẻ (không cắt qua thẻ).
 * Cạnh "quay về" không đưa vào ELK: vẽ riêng bên dưới thẻ, chỉ hiện khi cần.
 */
async function layout(full) {
  const graph = clusterGraph(full);
  const ids = new Set(graph.screens.map((s) => s.id));
  const depth = depths(graph);
  const edges = [];
  let maxLabel = 0;
  const slotsOf = {};
  for (const s of graph.screens) {
    let k = 0, b = 0;
    s.actions.forEach((a, i) => {
      if (!a.to || !ids.has(a.to) || a.to === s.id) return;
      const back = depth[s.id] !== undefined && depth[a.to] !== undefined && depth[a.to] <= depth[s.id];
      const e = { id: `${s.id}:${a.fromState ?? ''}:${a.id}:${i}`, from: s.id, to: a.to, action: a, back };
      if (back) e.backSlot = b++;
      else { e.slot = k++; maxLabel = Math.max(maxLabel, labelSize(a.label).width); }
      edges.push(e);
    });
    slotsOf[s.id] = k;
  }
  const forward = edges.filter((e) => !e.back);
  const ordered = [...graph.screens].sort((a, b) => (b.id === graph.app.root) - (a.id === graph.app.root));

  const res = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      // Khoảng giữa hai cột vừa đủ cho nhãn nút dài nhất.
      'elk.layered.spacing.nodeNodeBetweenLayers': String(Math.min(240, Math.max(120, maxLabel + 70))),
      'elk.spacing.nodeNode': '44',
      'elk.spacing.edgeNode': '20',
      'elk.spacing.edgeEdge': '12',
      'elk.layered.spacing.edgeNodeBetweenLayers': '20',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      // Xem một nhóm: nhiều màn rời nhau, xếp thành khối thay vì một cột dài.
      'elk.separateConnectedComponents': String(Boolean(full.partial)),
      'elk.aspectRatio': '1.6',
    },
    children: ordered.map((s) => ({
      id: s.id,
      width: s.width,
      height: NODE_H,
      layoutOptions: {
        'elk.portConstraints': 'FIXED_POS',
        ...(s.id === graph.app.root ? { 'elk.layered.layering.layerConstraint': 'FIRST' } : {}),
      },
      ports: [
        { id: `${s.id}__in`, x: -1, y: NODE_H * IN_Y, width: 1, height: 1, layoutOptions: { 'elk.port.side': 'WEST' } },
        ...Array.from({ length: slotsOf[s.id] }, (_, k) => ({
          id: `${s.id}__out-${k}`, x: s.width, y: NODE_H * slotY(k, slotsOf[s.id]), width: 1, height: 1, layoutOptions: { 'elk.port.side': 'EAST' },
        })),
      ],
    })),
    edges: forward.map((e) => ({ id: e.id, sources: [`${e.from}__out-${e.slot}`], targets: [`${e.to}__in`] })),
  });

  const pos = Object.fromEntries(res.children.map((c) => [c.id, { x: c.x, y: c.y }]));
  const routes = Object.fromEntries((res.edges ?? []).map((e) => [e.id, e.sections?.[0] ?? null]));
  for (const e of forward) e.route = routes[e.id];
  const widths = Object.fromEntries(graph.screens.map((s) => [s.id, s.width]));
  return { pos, edges, slotsOf, widths };
}

// ---------- node màn hình ----------
const pct = (v) => `${v * 100}%`;

function Handles({ slots }) {
  return (
    <>
      <Handle id="in" type="target" position={Position.Left} className="handle" style={{ top: pct(IN_Y) }} isConnectable={false} />
      <Handle id="in-bottom" type="target" position={Position.Bottom} className="handle" style={{ left: '68%' }} isConnectable={false} />
      {Array.from({ length: slots }, (_, k) => (
        <Handle key={k} id={`out-${k}`} type="source" position={Position.Right} className="handle" style={{ top: pct(slotY(k, slots)) }} isConnectable={false} />
      ))}
      <Handle id="out-bottom" type="source" position={Position.Bottom} className="handle" style={{ left: '32%' }} isConnectable={false} />
    </>
  );
}

const ScreenNode = memo(({ data }) => {
  if (data.members) {
    const [head, ...states] = data.members;
    return (
      <div className="cluster" style={{ width: data.width }}>
        <div className="cluster-label">{head.screen.name} · {data.members.length} trạng thái</div>
        <Handles slots={data.slots} />
        {data.members.map((m) => <ScreenCard key={m.screen.id} {...m} />)}
      </div>
    );
  }
  return <ScreenCard {...data} handles={<Handles slots={data.slots} />} />;
});

function ScreenCard({ screen: s, openNotes, dim, selected, picked, orphan, cap, handles = null }) {
  const sharp = useContext(Sharp);
  const isState = Boolean(s.parent);
  const title = isState ? s.stateName : s.name;
  return (
    <div data-sid={s.id} className={['card', isState && 'state', orphan && 'orphan', selected && 'selected', picked && 'picked', dim && 'dim'].filter(Boolean).join(' ')}>
      {handles}
      <div className="thumb">
        {s.shot ? <Thumb src={s.shot.url} alt={`Ảnh màn ${s.name}`} full={sharp} />
          : <div className="ph"><b>{title}</b>Chưa có ảnh</div>}
      </div>
      {cap ? <span className="badge-changed capturing">{cap === 'now' ? 'đang chụp…' : 'chờ chụp'}</span>
        : s.lastResult?.status === 'failed' ? <span className="badge-changed failed" title={s.lastResult.error}>lỗi đường đi</span>
        : s.shot?.changed && <span className="badge-changed">ảnh mới v{s.shot.v}</span>}
      {openNotes > 0 && <span className="badge-notes" title={`${openNotes} task mở`}>{openNotes}</span>}
      <div className="card-name" title={s.name}>{isState && <span className="state-dot" />}{title}</div>
      <div className="card-id mono">
        {isState ? `@${s.state}` : s.states?.length ? (s.defaultState ?? 'mặc định') : s.id}
        {s.shot && s.shot.v > 1 && <span className="vtag-sm"> · v{s.shot.v}</span>}{orphan && <span className="orphan-tag"> · không có đường vào</span>}
      </div>
    </div>
  );
}

// ---------- cạnh ----------
function roundedPath(points, r = 12) {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1], c = points[i], n = points[i + 1];
    const d1 = Math.hypot(c.x - p.x, c.y - p.y) || 1, d2 = Math.hypot(n.x - c.x, n.y - c.y) || 1;
    const k = Math.min(r, d1 / 2, d2 / 2);
    d += ` L${c.x - ((c.x - p.x) / d1) * k} ${c.y - ((c.y - p.y) / d1) * k}`;
    d += ` Q${c.x} ${c.y} ${c.x + ((n.x - c.x) / d2) * k} ${c.y + ((n.y - c.y) / d2) * k}`;
  }
  const last = points.at(-1);
  return `${d} L${last.x} ${last.y}`;
}

/**
 * Đi tới: theo đường ELK (qua khe giữa các thẻ), nhãn nút đặt ngay cạnh điểm ra của thẻ nguồn.
 * Quay về: vòng ngắn bên dưới hai thẻ, nhãn ở giữa.
 */
const FlowEdge = memo(({ id, data, markerEnd, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }) => {
  let path, label;
  if (data.back) {
    const [p, lx, ly] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14, offset: 22 + data.backSlot * 14 });
    path = p;
    label = { style: { transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` } };
  } else {
    const r = data.route;
    const points = r ? [r.startPoint, ...(r.bendPoints ?? []), r.endPoint] : [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }];
    path = roundedPath(points);
    label = { style: { transform: `translate(${points[0].x + 8}px, ${points[0].y - 19}px)` }, near: true };
  }
  const cls = ['flow-edge', data.back && 'back', data.hl && 'hl', data.dim && 'dim'].filter(Boolean).join(' ');
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} className={cls} />
      <EdgeLabelRenderer>
        <div
          className={['edge-label', label.near && 'near', data.hl && 'hl', data.dim && 'dim'].filter(Boolean).join(' ')}
          style={label.style}
          title={`${data.fromName} → ${data.toName}`}
        >
          {data.action.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

/** So hai giá trị thuần (node, cạnh của sơ đồ); `screen` và `route` chỉ so tham chiếu cho nhanh. */
function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => (k === 'screen' || k === 'route' || k === 'action' ? a[k] === b[k] : same(a[k], b[k])));
}
/** Giữ nguyên object của phần tử không đổi để React Flow chỉ vẽ lại phần tử đổi (chọn một màn, thêm một task...). */
function useStable(list) {
  const prev = useRef(new Map());
  return useMemo(() => {
    const next = new Map();
    const out = list.map((x) => { const old = prev.current.get(x.id); const keep = old && same(old, x) ? old : x; next.set(x.id, keep); return keep; });
    prev.current = next;
    return out;
  }, [list]);
}

const nodeTypes = { screen: ScreenNode };
const edgeTypes = { flow: FlowEdge };

function matcher(search, onlyNotes, openCount) {
  const q = plain(search.trim());
  return (s) => {
    if (onlyNotes && !openCount[s.id]) return false;
    if (!q) return true;
    return plain([s.id, s.name, s.group, s.stateName, ...s.actions.flatMap((a) => [a.id, a.label])].join(' ')).includes(q);
  };
}

/** selected: màn đang theo (giữ chuỗi màn). now: màn đang xem ở khung chi tiết. fade: làm mờ các màn không liên quan. */
export default function FlowCanvas({ graph, trail, selected, now, fade, search, onlyNotes, showBack, onSelect, apiRef }) {
  const rf = useReactFlow();
  const web = graph.app.platform === 'web';
  [NODE_W, NODE_H] = web ? DIMS.web : DIMS.phone;
  const [lay, setLay] = useState(null);
  const sharp = useStore((s) => s.transform[2] * window.devicePixelRatio > SHARP_ZOOM);
  const far = useStore((s) => s.transform[2] < FAR_ZOOM);
  const theme = useTheme();
  const colors = useMemo(() => {
    const dark = theme === 'dark';
    return {
      danger: cssColor('--danger', '#d14343'), warn: cssColor('--warn', '#b7791f'), node: cssColor('--edge-back', '#c2c8d2'),
      surface: cssColor('--surface', '#fff'), mask: dark ? 'rgba(0,0,0,0.45)' : 'rgba(240,240,240,0.7)',
      accent: cssColor('--accent', '#2f6fed'), pick: cssColor('--pick', '#c2187a'), edge: cssColor('--edge', '#98a2b3'), edgeBack: cssColor('--edge-back', '#c2c8d2'),
    };
  }, [theme]);

  // Chỉ tính lại bố cục khi cấu trúc màn/chuyển màn đổi, không phải mỗi lần ghi chú đổi.
  const structureKey = useMemo(
    () => JSON.stringify([graph.app.root, graph.app.platform, graph.screens.map((s) => [s.id, s.parent, s.actions.map((a) => [a.id, a.label, a.to])])]),
    [graph],
  );
  useEffect(() => {
    let alive = true;
    layout(graph).then((l) => { if (alive) setLay(l); });
    return () => { alive = false; };
  }, [structureKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCount = useMemo(() => {
    const c = {};
    for (const n of graph.notes) if (OPEN.has(n.status)) c[n.screen] = (c[n.screen] ?? 0) + 1;
    return c;
  }, [graph]);

  const reachable = useMemo(() => new Set(graph.screens.filter((s) => s.path).map((s) => s.id)), [graph]);
  const matches = useMemo(() => matcher(search, onlyNotes, openCount), [search, onlyNotes, openCount]);
  const byId = useMemo(() => Object.fromEntries(graph.screens.map((s) => [s.id, s])), [graph]);

  // Khi chọn một màn: giữ rõ chuỗi màn ở dải dưới + các màn nối trực tiếp, làm mờ phần còn lại.
  const focus = useMemo(() => {
    const sel = selected && byId[selected];
    if (!sel) return null;
    const screens = new Set([sel.id]);
    const pathEdges = new Set();
    const ids = trail?.ids ?? [];
    ids.forEach((id, k) => {
      if (!byId[id]) return; // màn ngoài nhóm đang xem
      screens.add(id);
      const a = k > 0 && hopOf(byId, ids[k - 1], id);
      if (a) pathEdges.add(`${nodeOf(byId, ids[k - 1])}>${a.id}>${nodeOf(byId, id)}`);
    });
    // Các trạng thái khác của cùng màn luôn rõ (cùng một cụm).
    const near = new Set(membersOf(byId, byId[nodeOf(byId, sel.id)] ?? sel).map((m) => m.id));
    for (const s of graph.screens) for (const a of s.actions) {
      if (s.id === sel.id && a.to) near.add(a.to);
      if (a.to === sel.id) near.add(s.id);
    }
    return { screens, near, pathEdges };
  }, [selected, byId, graph, trail]);

  const nodes = useStable(useMemo(() => {
    if (!lay) return [];
    const card = (s) => ({
      screen: s, openNotes: openCount[s.id] ?? 0, selected: selected === s.id, picked: now === s.id && now !== selected, orphan: !reachable.has(s.id), cap: captureState(graph, s.id),
      dim: !matches(s) || Boolean(fade && focus && !focus.screens.has(s.id) && !focus.near.has(s.id)),
    });
    return graph.screens.filter((s) => !s.parent && lay.pos[s.id]).map((s) => {
      const members = membersOf(byId, s);
      const width = lay.widths[s.id] ?? NODE_W;
      const slots = lay.slotsOf[s.id] ?? 0;
      return {
        id: s.id,
        type: 'screen',
        position: lay.pos[s.id],
        width,
        height: NODE_H,
        draggable: false,
        selectable: false,
        data: members.length > 1
          ? { members: members.map(card), width, slots, openNotes: members.reduce((t, m) => t + (openCount[m.id] ?? 0), 0), orphan: !reachable.has(s.id) }
          : { ...card(s), slots },
      };
    });
  }, [lay, graph, byId, openCount, matches, selected, now, fade, reachable, focus]));

  const edges = useStable(useMemo(() => {
    if (!lay) return [];
    const onPath = (e) => Boolean(focus?.pathEdges.has(`${e.from}>${e.action.id}>${e.to}`));
    const selNode = selected && nodeOf(byId, selected);
    return lay.edges.filter((e) => byId[e.from] && byId[e.to]).filter((e) => !e.back || showBack || onPath(e) || (selNode && (e.from === selNode || e.to === selNode))).map((e) => {
      const sel = selected && nodeOf(byId, selected);
      const touches = Boolean(sel) && (e.from === sel || e.to === sel || onPath(e));
      return {
        id: e.id,
        source: e.from,
        target: e.to,
        sourceHandle: e.back ? 'out-bottom' : `out-${e.slot}`,
        targetHandle: e.back ? 'in-bottom' : 'in',
        type: 'flow',
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: touches ? colors.accent : e.back ? colors.edgeBack : colors.edge },
        data: { action: e.action, back: e.back, backSlot: e.backSlot ?? 0, route: e.route, hl: touches, dim: Boolean(fade && selected) && !touches, fromName: byId[e.action.fromState ?? e.from].name, toName: byId[e.to].name },
      };
    });
  }, [lay, selected, fade, byId, colors, showBack, focus]));

  // API cho App: căn giữa một màn, vừa khung, nhảy tới kết quả tìm kiếm đầu tiên.
  useEffect(() => {
    apiRef.current = {
      focus(id) {
        const node = nodeOf(byId, id);
        const p = lay?.pos[node];
        const k = byId[node] ? Math.max(0, membersOf(byId, byId[node]).findIndex((m) => m.id === id)) : 0;
        if (p) rf.setCenter(p.x + k * (NODE_W + GAP) + NODE_W / 2, p.y + NODE_H / 2, { zoom: Math.max(rf.getZoom(), 0.8), duration: 400 });
      },
      /** Khung chi tiết vừa mở có thể che màn vừa bấm: chỉ dời khi màn không còn thấy trọn. */
      reveal(id) {
        const p = lay?.pos[nodeOf(byId, id)];
        const box = document.querySelector('.react-flow')?.getBoundingClientRect();
        if (!p || !box) return;
        const a = rf.flowToScreenPosition(p), b = rf.flowToScreenPosition({ x: p.x + NODE_W, y: p.y + NODE_H });
        if (a.x < box.left || b.x > box.right || a.y < box.top || b.y > box.bottom) this.focus(id);
      },
      fit() { rf.fitView({ padding: 0.08, duration: 300 }); },
      focusFirstMatch() {
        const hit = graph.screens.find(matches);
        if (hit) onSelect(hit.id, { center: true });
      },
    };
  }, [lay, rf, graph, byId, matches, onSelect, apiRef]);

  // Lần đầu có bố cục: vừa khung, hoặc căn vào màn đang chọn từ URL.
  const [fitted, setFitted] = useState(false);
  useEffect(() => {
    if (!lay || fitted) return;
    setFitted(true);
    requestAnimationFrame(async () => {
      if (selected && lay.pos[nodeOf(byId, selected)]) { apiRef.current.focus(selected); return; }
      await rf.fitView({ padding: 0.08 });
      // App lớn: vừa khung thì ảnh bé không đọc được, nên mở ở màn đầu tiên với cỡ xem được.
      const start = lay.pos[graph.app.root];
      const box = document.querySelector('.react-flow')?.getBoundingClientRect();
      if (rf.getZoom() < 0.3 && start && box) rf.setViewport({ x: 60 - start.x * 0.5, y: box.height / 2 - (start.y + NODE_H / 2) * 0.5, zoom: 0.5 });
    });
  }, [lay, fitted, selected, rf, apiRef, byId]);

  return (
    <Sharp.Provider value={sharp}>
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodeClick={(e, n) => onSelect(e.target.closest?.('[data-sid]')?.dataset.sid ?? n.id)}
      onPaneClick={() => onSelect(null)}
      className={[web && 'flow-web', far && 'far'].filter(Boolean).join(' ')}
      nodesConnectable={false}
      elementsSelectable={false}
      minZoom={0.04}
      maxZoom={2.5}
      colorMode={theme}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} size={1} />
      <Controls showInteractive={false} position="bottom-right" />
      <MiniMap
        pannable zoomable position="top-right"
        nodeColor={(n) => (selected && n.id === nodeOf(byId, selected) ? colors.accent : now && n.id === nodeOf(byId, now) ? colors.pick : n.data.openNotes ? colors.danger : n.data.orphan ? colors.warn : colors.node)}
        nodeStrokeWidth={0}
        bgColor={colors.surface}
        maskColor={colors.mask}
      />
      <div className="legend">
        <span><i className="sw sw-fwd" /> chuyển màn</span>
        {showBack && <span><i className="sw sw-back" /> quay về</span>}
        <span><i className="dot dot-note" /> task mở</span>
        {graph.screens.some((s) => s.parent) && <span><i className="state-dot" /> trạng thái của màn</span>}
      </div>
    </ReactFlow>
    </Sharp.Provider>
  );
}
