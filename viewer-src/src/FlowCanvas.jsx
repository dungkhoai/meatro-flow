import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap, Handle, Position, BaseEdge, EdgeLabelRenderer, MarkerType, useReactFlow,
  getBezierPath, getSmoothStepPath,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { captureState } from './JobsUI.jsx';
import { OPEN } from './util.js';

const NODE_W = 180, NODE_H = 368; // khớp với .card trong style.css
const elk = new ELK();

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
async function layout(graph) {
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
      const e = { id: `${s.id}:${a.id}:${i}`, from: s.id, to: a.to, action: a, back };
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
      'elk.separateConnectedComponents': 'false',
    },
    children: ordered.map((s) => ({
      id: s.id,
      width: NODE_W,
      height: NODE_H,
      layoutOptions: {
        'elk.portConstraints': 'FIXED_POS',
        ...(s.id === graph.app.root ? { 'elk.layered.layering.layerConstraint': 'FIRST' } : {}),
      },
      ports: [
        { id: `${s.id}__in`, x: -1, y: NODE_H * IN_Y, width: 1, height: 1, layoutOptions: { 'elk.port.side': 'WEST' } },
        ...Array.from({ length: slotsOf[s.id] }, (_, k) => ({
          id: `${s.id}__out-${k}`, x: NODE_W, y: NODE_H * slotY(k, slotsOf[s.id]), width: 1, height: 1, layoutOptions: { 'elk.port.side': 'EAST' },
        })),
      ],
    })),
    edges: forward.map((e) => ({ id: e.id, sources: [`${e.from}__out-${e.slot}`], targets: [`${e.to}__in`] })),
  });

  const pos = Object.fromEntries(res.children.map((c) => [c.id, { x: c.x, y: c.y }]));
  const routes = Object.fromEntries((res.edges ?? []).map((e) => [e.id, e.sections?.[0] ?? null]));
  for (const e of forward) e.route = routes[e.id];
  return { pos, edges, slotsOf };
}

// ---------- node màn hình ----------
const pct = (v) => `${v * 100}%`;

const ScreenNode = memo(({ data }) => {
  const { screen: s, openNotes, dim, selected, orphan, slots } = data;
  return (
    <div className={['card', orphan && 'orphan', selected && 'selected', dim && 'dim'].filter(Boolean).join(' ')}>
      <Handle id="in" type="target" position={Position.Left} className="handle" style={{ top: pct(IN_Y) }} isConnectable={false} />
      <Handle id="in-bottom" type="target" position={Position.Bottom} className="handle" style={{ left: '68%' }} isConnectable={false} />
      {Array.from({ length: slots }, (_, k) => (
        <Handle key={k} id={`out-${k}`} type="source" position={Position.Right} className="handle" style={{ top: pct(slotY(k, slots)) }} isConnectable={false} />
      ))}
      <Handle id="out-bottom" type="source" position={Position.Bottom} className="handle" style={{ left: '32%' }} isConnectable={false} />
      <div className="thumb">
        {s.shot ? <img src={s.shot.url} alt={`Ảnh màn ${s.name}`} loading="lazy" draggable="false" />
          : <div className="ph"><b>{s.name}</b>Chưa có ảnh</div>}
      </div>
      {data.cap ? <span className="badge-changed capturing">{data.cap === 'now' ? 'đang chụp…' : 'chờ chụp'}</span>
        : s.lastResult?.status === 'failed' ? <span className="badge-changed failed" title={s.lastResult.error}>lỗi đường đi</span>
        : s.shot?.changed && <span className="badge-changed">ảnh mới v{s.shot.v}</span>}
      {openNotes > 0 && <span className="badge-notes" title={`${openNotes} task mở`}>{openNotes}</span>}
      <div className="card-name" title={s.name}>{s.name}</div>
      <div className="card-id mono">{s.id}{s.shot && s.shot.v > 1 && <span className="vtag-sm"> · v{s.shot.v}</span>}{orphan && <span className="orphan-tag"> · không có đường vào</span>}</div>
    </div>
  );
});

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
function FlowEdge({ id, data, markerEnd, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }) {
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
}

const nodeTypes = { screen: ScreenNode };
const edgeTypes = { flow: FlowEdge };

function matcher(search, onlyNotes, openCount) {
  const q = search.trim().toLowerCase();
  return (s) => {
    if (onlyNotes && !openCount[s.id]) return false;
    if (!q) return true;
    return [s.id, s.name, s.group, ...s.actions.flatMap((a) => [a.id, a.label])].join(' ').toLowerCase().includes(q);
  };
}

export default function FlowCanvas({ graph, selected, search, onlyNotes, onSelect, apiRef }) {
  const rf = useReactFlow();
  const [lay, setLay] = useState(null);
  const [showBack, setShowBack] = useState(false);
  const colors = useMemo(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    return {
      danger: cssColor('--danger', '#d14343'), warn: cssColor('--warn', '#b7791f'), node: cssColor('--edge-back', '#c2c8d2'),
      surface: cssColor('--surface', '#fff'), mask: dark ? 'rgba(0,0,0,0.45)' : 'rgba(240,242,245,0.7)',
      accent: cssColor('--accent', '#2f6fed'), edge: cssColor('--edge', '#98a2b3'), edgeBack: cssColor('--edge-back', '#c2c8d2'),
    };
  }, []);

  // Chỉ tính lại bố cục khi cấu trúc màn/chuyển màn đổi, không phải mỗi lần ghi chú đổi.
  const structureKey = useMemo(
    () => JSON.stringify([graph.app.root, graph.screens.map((s) => [s.id, s.actions.map((a) => [a.id, a.label, a.to])])]),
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

  // Khi chọn một màn: giữ rõ đường đi từ màn gốc tới nó + các màn nối trực tiếp, làm mờ phần còn lại.
  const focus = useMemo(() => {
    const sel = selected && byId[selected];
    if (!sel) return null;
    const screens = new Set([sel.id]);
    const pathEdges = new Set();
    const parts = sel.path?.parts ?? [];
    let prev = null;
    for (let i = 0; i < parts.length; i++) {
      const x = parts[i];
      if (x.type !== 'screen') continue;
      screens.add(x.id);
      const tap = parts[i - 1];
      if (prev && tap?.type === 'tap') pathEdges.add(`${prev}>${tap.id}>${x.id}`);
      prev = x.id;
    }
    const near = new Set();
    for (const s of graph.screens) for (const a of s.actions) {
      if (s.id === sel.id && a.to) near.add(a.to);
      if (a.to === sel.id) near.add(s.id);
    }
    return { screens, near, pathEdges };
  }, [selected, byId, graph]);

  const nodes = useMemo(() => {
    if (!lay) return [];
    return graph.screens.filter((s) => lay.pos[s.id]).map((s) => ({
      id: s.id,
      type: 'screen',
      position: lay.pos[s.id],
      width: NODE_W,
      height: NODE_H,
      draggable: false,
      selectable: false,
      data: { screen: s, openNotes: openCount[s.id] ?? 0, dim: !matches(s) || Boolean(focus && !focus.screens.has(s.id) && !focus.near.has(s.id)), selected: selected === s.id, orphan: !reachable.has(s.id), slots: lay.slotsOf[s.id] ?? 0, cap: captureState(graph, s.id) },
    }));
  }, [lay, graph, openCount, matches, selected, reachable, focus]);

  const edges = useMemo(() => {
    if (!lay) return [];
    const onPath = (e) => Boolean(focus?.pathEdges.has(`${e.from}>${e.action.id}>${e.to}`));
    return lay.edges.filter((e) => byId[e.from] && byId[e.to]).filter((e) => !e.back || showBack || onPath(e) || (selected && (e.from === selected || e.to === selected))).map((e) => {
      const touches = Boolean(selected) && (e.from === selected || e.to === selected || onPath(e));
      return {
        id: e.id,
        source: e.from,
        target: e.to,
        sourceHandle: e.back ? 'out-bottom' : `out-${e.slot}`,
        targetHandle: e.back ? 'in-bottom' : 'in',
        type: 'flow',
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: touches ? colors.accent : e.back ? colors.edgeBack : colors.edge },
        data: { action: e.action, back: e.back, backSlot: e.backSlot ?? 0, route: e.route, hl: touches, dim: Boolean(selected) && !touches, fromName: byId[e.from].name, toName: byId[e.to].name },
      };
    });
  }, [lay, selected, byId, colors, showBack, focus]);

  // API cho App: căn giữa một màn, vừa khung, nhảy tới kết quả tìm kiếm đầu tiên.
  useEffect(() => {
    apiRef.current = {
      focus(id) {
        const p = lay?.pos[id];
        if (p) rf.setCenter(p.x + NODE_W / 2, p.y + NODE_H / 2, { zoom: Math.max(rf.getZoom(), 0.8), duration: 400 });
      },
      fit() { rf.fitView({ padding: 0.08, duration: 300 }); },
      focusFirstMatch() {
        const hit = graph.screens.find(matches);
        if (hit) onSelect(hit.id, { center: true });
      },
    };
  }, [lay, rf, graph, matches, onSelect, apiRef]);

  // Lần đầu có bố cục: vừa khung, hoặc căn vào màn đang chọn từ URL.
  const [fitted, setFitted] = useState(false);
  useEffect(() => {
    if (!lay || fitted) return;
    setFitted(true);
    requestAnimationFrame(() => {
      if (selected && lay.pos[selected]) apiRef.current.focus(selected);
      else rf.fitView({ padding: 0.08 });
    });
  }, [lay, fitted, selected, rf, apiRef]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodeClick={(_, n) => onSelect(n.id)}
      onPaneClick={() => onSelect(null)}
      nodesConnectable={false}
      elementsSelectable={false}
      minZoom={0.1}
      maxZoom={2.5}
      colorMode="system"
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} size={1} />
      <Controls showInteractive={false} position="bottom-right" />
      <MiniMap
        pannable zoomable position="top-right"
        nodeColor={(n) => (n.data.openNotes ? colors.danger : n.data.orphan ? colors.warn : colors.node)}
        nodeStrokeWidth={0}
        bgColor={colors.surface}
        maskColor={colors.mask}
      />
      <div className="legend">
        <span><i className="sw sw-fwd" /> chuyển màn</span>
        <label className="check"><input type="checkbox" checked={showBack} onChange={(e) => setShowBack(e.target.checked)} /> <i className="sw sw-back" /> hiện đường quay về ({lay?.edges.filter((e) => e.back).length ?? 0})</label>
        <span><i className="dot dot-note" /> task mở</span>
        <span className="muted">Kéo để di chuyển · cuộn để zoom · bấm màn hình để xem chi tiết · F vừa khung</span>
      </div>
    </ReactFlow>
  );
}
