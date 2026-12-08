import React from 'react';
import { Cmd } from '../Bits.jsx';

export default function IssuesPage({ graph, byId, onSelect }) {
  const errors = graph.issues.filter((i) => i.level === 'error');
  const warns = graph.issues.filter((i) => i.level !== 'error');
  const failed = graph.screens.filter((s) => s.lastResult?.status === 'failed');
  const List = ({ items }) => items.map((i, k) => (
    <div key={k} className={`issue ${i.level}`} onClick={() => i.screen && onSelect(i.screen)}>
      {i.screen && <><b>{byId[i.screen]?.name ?? i.screen}</b> <code className="muted">{i.screen}</code> · </>}{i.message}
    </div>
  ));
  return (
    <div className="page narrow">
      <p className="muted">Kiểm tra bản đồ màn hình (.mflow/screens/) với source code (giống <code>mflow validate --code</code>) và lỗi đường đi ở lượt chạy gần nhất.</p>
      <Cmd cmd="mflow validate --code" />
      <h3>Lỗi đường đi ở lượt gần nhất ({failed.length})</h3>
      {failed.length ? failed.map((s) => (
        <div key={s.id} className="issue error" onClick={() => onSelect(s.id)}>
          <b>{s.name}</b> <code className="muted">{s.id}</code> · {s.lastResult.error}
        </div>
      )) : <p className="muted">Không có.</p>}
      <h3>Lỗi ({errors.length})</h3>
      {errors.length ? <List items={errors} /> : <p className="muted">Không có.</p>}
      <h3>Cảnh báo ({warns.length})</h3>
      {warns.length ? <List items={warns} /> : <p className="muted">Không có.</p>}
    </div>
  );
}
