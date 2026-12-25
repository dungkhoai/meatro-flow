// Trao đổi với agent (Claude Code, Cursor…) nối vào app qua MCP: giao việc, trả lời câu hỏi, duyệt chụp.
import React, { useEffect, useRef, useState } from 'react';
import { Cmd, CopyButton } from './Bits.jsx';
import { NO_CAPTURE, api, fmtTime } from './util.js';

const mcpUrl = () => `http://127.0.0.1:${location.port || 80}/mcp`;

/** Cách nối từng loại agent vào app. */
export function ConnectAgent({ root }) {
  const [tab, setTab] = useState('claude');
  const url = mcpUrl();
  const json = JSON.stringify({ mcpServers: { 'meatro-flow': { url } } }, null, 2);
  const TABS = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', other: 'Khác' };
  return (
    <div className="connect">
      <div className="chips" role="tablist">
        {Object.entries(TABS).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn small${tab === k ? ' primary' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'claude' && <Cmd cmd={`claude mcp add --transport http --scope user meatro-flow ${url}`} />}
      {tab === 'codex' && <Cmd cmd={`codex mcp add meatro-flow --url ${url}`} />}
      {tab === 'cursor' && <>
        <p className="muted small">Thêm vào <code>~/.cursor/mcp.json</code>:</p>
        <div className="cmd"><pre>{json}</pre><CopyButton text={json} /></div>
      </>}
      {tab === 'other' && <>
        <p className="muted small">Agent hỗ trợ MCP qua HTTP: dùng địa chỉ này.</p>
        <Cmd cmd={url} />
        <p className="muted small">Agent chỉ chạy được MCP bằng lệnh (stdio):</p>
        <Cmd cmd={`npx -y mcp-remote ${url}`} />
      </>}
      <p className="muted small">Chạy một lần cho mọi project. Sau đó mở agent {root ? <>trong <code>{root}</code></> : 'trong thư mục app'} và nhắn:</p>
      <Cmd cmd="Nhận việc từ app Meatro Flow" />
    </div>
  );
}

function Approval({ m, onAnswer, busy, client }) {
  const [device, setDevice] = useState(m.devices.length === 1 ? m.devices[0] : null); // nhiều máy thì phải tự chọn, tránh xóa nhầm máy
  const [remember, setRemember] = useState(false);
  const [names, setNames] = useState({});
  useEffect(() => { if (!client) api('api/devices').then((d) => setNames(Object.fromEntries(d.devices.map((x) => [x.id, x.name]))), () => {}); }, []);
  const c = m.capture;
  return (
    <>
      <p><b>Xin chụp {m.count} màn</b>{c.build ? ', build và cài app trước' : ''}. Dữ liệu của app trên máy được chọn sẽ bị xóa.</p>
      {m.text && <p className="msg-text">{m.text}</p>}
      {c.screens && <p className="muted small">{c.screens.join(', ')}</p>}
      {!client && <><div className="msg-devices" role="radiogroup" aria-label="Chọn máy để chụp">
        {m.devices.length > 1 && <span className="muted small">Chọn máy:</span>}
        {m.devices.map((d) => (
          <label key={d} className="check"><input type="radio" name={`dev-${m.id}`} checked={device === d} onChange={() => setDevice(d)} /> {names[d] && names[d] !== d ? <>{names[d]} <code className="muted">{d}</code></> : <code>{d}</code>}</label>
        ))}
      </div>
      <label className="check small"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Không hỏi lại cho máy này tới khi tắt app</label></>}
      <div className="msg-actions">
        <button type="button" className="btn primary" disabled={busy || client || !device} title={client ? NO_CAPTURE : device ? undefined : 'Chọn máy trước'} onClick={() => onAnswer({ answer: device, remember })}>Cho phép chụp</button>
        <button type="button" className="btn" disabled={busy} onClick={() => onAnswer({ decline: true })}>Từ chối</button>
      </div>
    </>
  );
}

function Question({ m, onAnswer, busy }) {
  const [text, setText] = useState('');
  return (
    <>
      <p className="msg-text">{m.text}</p>
      {m.options && <div className="msg-actions">{m.options.map((o) => <button key={o} type="button" className="btn" disabled={busy} onClick={() => onAnswer({ answer: o })}>{o}</button>)}</div>}
      <form className="msg-reply" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAnswer({ answer: text }); }}>
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={m.options ? 'Hoặc trả lời khác…' : 'Trả lời…'} aria-label="Trả lời agent" />
        <button type="submit" className="btn primary" disabled={busy || !text.trim()}>Gửi</button>
        <button type="button" className="btn" disabled={busy} onClick={() => onAnswer({ decline: true })}>Bỏ qua</button>
      </form>
    </>
  );
}

const USER_STATUS = { new: 'Chờ agent nhận', delivered: 'Agent đã nhận', withdrawn: 'Đã thu hồi' };

function Message({ m, graph, byId, mutate, canWrite, onSelect }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (method, body) => {
    setBusy(true);
    setError(null);
    try { await mutate(`api/agent/messages/${m.id}`, method, body); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const mine = m.from === 'user';
  const waiting = m.status === 'pending' && canWrite;
  const note = m.task && graph.notes.find((n) => n.id === m.task);
  const screen = byId[m.screen ?? note?.screen];
  const job = m.job && graph.jobs?.find((j) => j.id === m.job);
  return (
    <article id={`msg-${m.id}`} className={`msg ${mine ? 'mine' : 'theirs'}${m.status === 'pending' ? ' pending' : ''}`}>
      <header className="muted small">
        <b>{mine ? 'Bạn' : m.agent ?? 'Agent'}</b> · {fmtTime(m.at)}
        {screen && <> · <button type="button" className="link" onClick={() => onSelect(screen.id)}>{screen.name}</button></>}
      </header>
      {waiting && m.kind === 'approval' && <Approval m={m} busy={busy} client={Boolean(graph.client)} onAnswer={(b) => run('POST', b)} />}
      {waiting && m.kind === 'question' && <Question m={m} busy={busy} onAnswer={(b) => run('POST', b)} />}
      {!waiting && <>
        {m.kind === 'approval' && <p>Xin chụp {m.count} màn{m.text ? `: ${m.text}` : ''}</p>}
        {m.kind === 'task' && <p><b>Giao {m.task}</b>{note ? `: ${note.text}` : ' (task đã xóa)'}</p>}
        {m.kind !== 'approval' && m.text && <p className="msg-text">{m.text}</p>}
        {m.status === 'pending' && <p className="muted small">Trả lời trên máy đang chạy app.</p>}
        {m.status === 'answered' && <p className="msg-answer">{m.kind === 'approval' ? <>Đã cho phép trên <code>{m.answer}</code>{m.job ? ` · ${m.job}${job ? `: ${{ queued: 'đang chờ', running: 'đang chụp', done: 'xong', failed: 'lỗi', cancelled: 'đã hủy' }[job.status]}` : ''}` : ''}</> : <>Bạn trả lời: {m.answer}</>}</p>}
        {m.status === 'declined' && <p className="msg-answer">{m.kind === 'approval' ? 'Bạn đã từ chối.' : 'Bạn đã bỏ qua.'}</p>}
      </>}
      {mine && <footer className="muted small">{USER_STATUS[m.status]}{m.status === 'new' && canWrite && <> · <button type="button" className="link" disabled={busy} onClick={() => run('DELETE')}>Thu hồi</button></>}</footer>}
      {error && <p className="error-text small">{error}</p>}
    </article>
  );
}

export const agentPending = (graph) => graph.agent?.messages.filter((m) => m.status === 'pending').length ?? 0;

/** Nút giao một task cho agent (trang Task và khung màn hình). */
export function AssignButton({ n, graph, mutate }) {
  const [error, setError] = useState(null);
  if (!graph.agent?.canWrite) return null;
  const sent = graph.agent.messages.some((m) => m.kind === 'task' && m.task === n.id && m.status === 'new');
  return (
    <button type="button" className="btn small" disabled={sent} title={error ?? 'Agent đang chờ việc sẽ nhận task này'}
      onClick={(e) => { e.stopPropagation(); mutate('api/agent/messages', 'POST', { task: n.id }).catch((err) => setError(err.message)); }}>
      {error ? 'Không giao được' : sent ? 'Đã giao, chờ nhận' : 'Giao cho agent'}
    </button>
  );
}

export default function AgentPage({ graph, byId, mutate, onSelect }) {
  const { messages, clients, allowed, canWrite } = graph.agent;
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [help, setHelp] = useState(false);
  const end = useRef(null);
  const last = messages.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try { await mutate('api/agent/messages', 'POST', { text }); setText(''); setError(null); } catch (err) { setError(err.message); }
  };
  const waiting = clients.some((c) => c.waiting);
  const unread = messages.some((m) => m.from === 'user' && m.status === 'new');
  // Agent của project này nối vào app ở máy host, không phải máy này.
  const client = Boolean(graph.client);
  const showHelp = !client && (help || (!clients.length && !messages.length));

  return (
    <div className="page agent-page">
      <div className="agent-bar">
        <span className="muted">{waiting ? `${clients.find((c) => c.waiting).name} đang chờ việc.` : clients.length ? 'Agent đang làm việc, tin nhắn được giữ tới khi agent nhận.' : 'Chưa có agent nào hoạt động trong 10 phút qua.'}</span>
        <span className="spacer" />
        {allowed && canWrite && !client && <span className="small">Được chụp trên <code>{allowed}</code> không cần hỏi <button type="button" className="btn small" onClick={() => mutate('api/agent/allow', 'DELETE')}>Thu hồi</button></span>}
        {!client && <button type="button" className="btn small" aria-expanded={showHelp} onClick={() => setHelp(!showHelp)}>Cách kết nối</button>}
      </div>
      {showHelp && <section className="agent-help"><ConnectAgent root={graph.project.root} /></section>}
      <div className="msgs">
        {!messages.length && <p className="muted">Nhắn việc ở ô dưới, hoặc bấm "Giao cho agent" ở một task. Câu hỏi và yêu cầu chụp của agent cũng hiện ở đây.</p>}
        {messages.map((m) => <Message key={m.id} m={m} graph={graph} byId={byId} mutate={mutate} canWrite={canWrite} onSelect={onSelect} />)}
        <div ref={end} />
      </div>
      {canWrite ? (
        <form className="composer" onSubmit={send}>
          {unread && !waiting && <p className="muted small">{client ? 'Agent ở máy host chưa chờ việc nên chưa nhận tin. Tin được giữ tới khi agent nhận.' : <>Agent chưa chờ việc nên chưa nhận tin. Mở agent trong thư mục app và nhắn: <b>Nhận việc từ app Meatro Flow</b>.</>}</p>}
          {error && <p className="error-text small">{error}</p>}
          <div className="msg-reply">
            <textarea rows="2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nhắn cho agent…" aria-label="Nhắn cho agent"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} />
            <button type="submit" className="btn primary" disabled={!text.trim()}>Gửi</button>
          </div>
        </form>
      ) : <p className="muted small">Chỉ nhắn được cho agent từ máy đang chạy app.</p>}
    </div>
  );
}
