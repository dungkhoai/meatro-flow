// Dải dưới sơ đồ: chuỗi màn dẫn tới màn đang chọn và các màn đi tiếp được từ đó.
// Bấm (hoặc ←/→) để đi dọc theo luồng, không phải kéo sơ đồ hay tìm trên cây.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Bits.jsx';
import { OPEN } from './util.js';

/** Nút của một màn; trạng thái không khai báo nút riêng thì dùng nút của màn cha. */
const actionsOf = (byId, s) => (s.actions.some((a) => a.to) || !s.parent ? s.actions : byId[s.parent]?.actions ?? []);
/** Nút đưa từ màn a sang màn b, nếu có. */
export const hopOf = (byId, a, b) => (byId[a] ? actionsOf(byId, byId[a]).find((x) => x.to === b) : undefined);
const baseOf = (s) => s?.parent ?? s?.id;

/** Chuỗi mới khi chuyển sang màn `id`: giữ chuỗi đang đi nếu nối được, không thì lấy đường ngắn nhất từ lúc mở app. */
export function stepTrail(t, id, byId) {
  if (t?.ids.includes(id)) return { ...t, at: id };
  if (t) {
    const k = t.ids.indexOf(t.at);
    if (hopOf(byId, t.at, id)) return { ids: [...t.ids.slice(0, k + 1), id], at: id };
    if (baseOf(byId[t.at]) === baseOf(byId[id])) return { ids: t.ids.map((x, i) => (i === k ? id : x)), at: id }; // đổi trạng thái của màn đang xem
  }
  const path = (byId[id].path?.parts ?? []).filter((x) => x.type === 'screen').map((x) => x.id);
  return { ids: path.length ? path : [id], at: id };
}

export function useTrail(selected, byId) {
  const [t, setT] = useState(null);
  const want = byId[selected] ? selected : null;
  const valid = t?.ids.every((id) => byId[id]);
  if (want ? t?.at !== want || !valid : t) {
    const next = want ? stepTrail(valid ? t : null, want, byId) : null;
    setT(next); // cập nhật ngay trong lúc vẽ để không nháy chuỗi cũ
    return next;
  }
  return t;
}

/** Màn đi tiếp được và màn khác dẫn vào, bỏ các màn đã có trong chuỗi. Nhiều nút tới cùng một màn thì gộp lại. */
function around(graph, byId, trail) {
  const seen = new Set(trail.ids);
  const add = (m, id, label) => { if (byId[id] && !seen.has(id)) m.set(id, [...(m.get(id) ?? []), label]); };
  const next = new Map(), from = new Map();
  for (const a of actionsOf(byId, byId[trail.at])) if (a.to) add(next, a.to, a.label);
  for (const s of graph.screens) for (const a of s.actions) if (a.to === trail.at) add(from, s.id, a.label);
  for (const id of next.keys()) from.delete(id);
  return { next: [...next], from: [...from] };
}

function Card({ s, sub, cur, onPick, open }) {
  return (
    <button type="button" className={`fcard${cur ? ' cur' : ''}`} aria-current={cur || undefined} title={sub ? `${s.name}\n${sub.startsWith('“') ? 'Bấm ' : ''}${sub}` : s.name} onClick={() => onPick(s.id)}>
      <span className="fcard-shot">
        {s.shot ? <img src={s.shot.url} alt="" loading="lazy" draggable="false" /> : <span className="muted small">Chưa có ảnh</span>}
        {open > 0 && <span className="badge-notes" title={`${open} task mở`}>{open}</span>}
      </span>
      <b className="ellipsis">{s.name}</b>
      <span className="muted ellipsis">{sub || '\u00a0'}</span>
    </button>
  );
}

/** Phím mũi tên khi đang đứng ở các thẻ "Đi tiếp": chuyển giữa các thẻ, Enter để vào. */
function cardKeys(e) {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!d) return;
  const cards = [...e.currentTarget.querySelectorAll('.fcard')];
  const to = cards[cards.indexOf(document.activeElement) + d];
  e.preventDefault();
  e.stopPropagation();
  if (to) to.focus(); else if (d < 0) document.activeElement.blur();
}

export default function FlowStrip({ graph, byId, trail, pane, onPick }) {
  const box = useRef(null);
  const chain = useRef(null);
  const { next, from } = useMemo(() => around(graph, byId, trail), [graph, byId, trail]);
  const openOf = useMemo(() => { const m = {}; for (const n of graph.notes) if (OPEN.has(n.status)) m[n.screen] = (m[n.screen] ?? 0) + 1; return m; }, [graph]);
  const k = trail.ids.indexOf(trail.at);
  const cur = byId[trail.at];
  const noPath = !cur.path && trail.ids.length === 1;

  const go = (d) => {
    if (trail.ids[k + d]) onPick(trail.ids[k + d]);
    else if (d > 0 && next.length === 1) onPick(next[0][0]);
    else if (d > 0) box.current?.querySelector('.fs-next .fcard')?.focus(); // nhiều hướng: để người dùng chọn
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const on = (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input, textarea, select, video, [role="separator"], [role="tab"]') || document.querySelector('.modal-back, .palette-back, .editor')) return;
      e.preventDefault();
      goRef.current(d);
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  // Giữ màn đang xem trong tầm nhìn, chừa chỗ thấy màn liền trước và liền sau.
  useEffect(() => {
    const el = chain.current, c = el?.querySelector('[aria-current]');
    if (c) el.scrollTo({ left: c.offsetLeft - (el.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
    box.current?.querySelector('.fs-next')?.scrollTo({ left: 0 });
  }, [trail, pane.open]);

  const via = (labels) => `“${labels.filter(Boolean).join('”, “')}”`;
  const chainSub = (id, i) => {
    if (i === 0) return noPath ? 'chưa có đường vào' : id === graph.app.root ? 'mở app' : byId[id].deepLink ? 'mở deep link' : '';
    const a = hopOf(byId, trail.ids[i - 1], id);
    return a ? via([a.label]) : baseOf(byId[id]) === baseOf(byId[trail.ids[i - 1]]) ? 'đổi trạng thái' : '';
  };

  return (
    <section className={`fstrip${pane.open ? '' : ' closed'}`} ref={box} aria-label="Chuỗi màn liên quan" style={pane.open ? { height: pane.size, '--th': `${pane.size - 108}px` } : undefined}>
      <div className="fs-bar">
        <button type="button" className="icon-btn" title="Màn trước trong chuỗi (←)" aria-label="Màn trước trong chuỗi" disabled={k <= 0} onClick={() => go(-1)}><span className="flip">{Icon.chevron()}</span></button>
        <button type="button" className="icon-btn" title="Màn tiếp theo (→)" aria-label="Màn tiếp theo" disabled={!trail.ids[k + 1] && !next.length} onClick={() => { if (!pane.open) pane.setOpen(true); go(1); }}>{Icon.chevron()}</button>
        <span className="ellipsis">{pane.open ? <>Bước {k + 1}/{trail.ids.length}</> : trail.ids.map((id, i) => <React.Fragment key={`${id}-${i}`}>{i > 0 && ' → '}{i === k ? <b>{byId[id].name}</b> : byId[id].name}</React.Fragment>)}</span>
        <span className="spacer" />
        <button type="button" className="icon-btn" title={pane.open ? 'Thu gọn chuỗi màn' : 'Mở chuỗi màn'} aria-label={pane.open ? 'Thu gọn chuỗi màn' : 'Mở chuỗi màn'} aria-expanded={pane.open} onClick={() => pane.setOpen((v) => !v)}><span className={pane.open ? 'down' : 'up'}>{Icon.chevron()}</span></button>
      </div>
      {pane.open && (
        <div className="fs-body">
          <div className={`fs-part fs-chain${trail.ids.length > 3 ? ' long' : ''}`}>
            <h4>Chuỗi màn</h4>
            <div className="fs-row" ref={chain}>
              {trail.ids.map((id, i) => (
                <React.Fragment key={`${id}-${i}`}>
                  {i > 0 && <span className="fs-arrow" aria-hidden="true">→</span>}
                  <Card s={byId[id]} sub={chainSub(id, i)} cur={i === k} open={openOf[id]} onPick={onPick} />
                </React.Fragment>
              ))}
            </div>
          </div>
          {(next.length > 0 || k === trail.ids.length - 1) && (
            <div className="fs-part fs-rest">
              <h4>{next.length ? `Đi tiếp từ ${cur.name} (${next.length})` : 'Đi tiếp'}</h4>
              {next.length
                ? <div className="fs-row fs-next" onKeyDown={cardKeys}>{next.map(([id, labels]) => <Card key={id} s={byId[id]} sub={via(labels)} open={openOf[id]} onPick={onPick} />)}</div>
                : <p className="muted small">Không có nút nào sang màn mới.</p>}
            </div>
          )}
          {from.length > 0 && (
            <div className="fs-part fs-rest">
              <h4>Cũng vào từ ({from.length})</h4>
              <div className="fs-row" onKeyDown={cardKeys}>{from.map(([id, labels]) => <Card key={id} s={byId[id]} sub={via(labels)} open={openOf[id]} onPick={onPick} />)}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
