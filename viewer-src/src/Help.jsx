// Trang Hướng dẫn: lệnh mflow, câu lệnh và tool cho agent, phím tắt, việc làm trong app.
// Lệnh và tool lấy từ server (api/help) nên luôn khớp bản đang chạy.
import React, { useEffect, useRef, useState } from 'react';
import { ConnectAgent } from './Agent.jsx';
import { Cmd } from './Bits.jsx';
import { KEYS } from './Shell.jsx';
import { api, plain } from './util.js';

export const HELP_TABS = { cli: 'Lệnh mflow', agent: 'Agent (MCP)', keys: 'Phím tắt', app: 'Trong app' };

const mod = KEYS.palette.replace(/P$/, '');
const SHORTCUTS = [
  ['Mọi nơi', [[KEYS.palette, 'Tìm màn, task, ảnh EVD, project'], [`${KEYS.commands} hoặc F1`, 'Chạy lệnh của app'], [KEYS.side, 'Ẩn/hiện thanh bên'], [KEYS.panel, 'Ẩn/hiện panel dưới (Vấn đề, Log chụp)'], ['Esc', 'Đóng hộp thoại, dropdown hoặc bỏ chọn màn']]],
  ['Sơ đồ', [['← →', 'Lùi/tiến theo chuỗi màn. Có nhiều hướng thì chọn thẻ rồi Enter'], ['Bấm trong chuỗi màn', 'Xem chi tiết và đưa sơ đồ tới màn đó, luồng giữ nguyên'], ['Bấm đúp trong chuỗi màn', 'Chuyển sang theo luồng của màn đó'], ['F', 'Thu sơ đồ vừa khung'], ['Enter ở ô lọc', 'Tới màn khớp đầu tiên']]],
  ['EVD', [[`${mod}V`, 'Dán ảnh vừa chụp'], ['← →', 'Ảnh trước/sau']]],
  ['Task', [['N', 'Thêm task (ở trang Task)'], [`${mod}Enter`, 'Lưu task đang viết'], ['Esc', 'Hủy'], ['← →', 'Task trước/sau, cả ở khung chi tiết và khi kiểm tra lần lượt']]],
  ['Nhắn agent', [['Enter', 'Gửi'], ['Shift+Enter', 'Xuống dòng']]],
];
const TODO = [
  ['Project', [['Tạo project', 'Trang Project, bấm Chọn thư mục source code. Dữ liệu nằm ngoài source.'], ['Nhiều worktree của một repo', 'Dùng chung một bộ dữ liệu, không cần thêm từng cái. Agent làm ở worktree nào thì build từ worktree đó.'], ['Chuyển project cũ ra ngoài source', 'Trang Project, bấm Chuyển ra ngoài source. Bản cũ giữ nguyên tới khi bạn bấm Xóa bản cũ trong source.']]],
  ['Màn hình', [['Tìm đường tới một màn', 'Bấm màn trên Sơ đồ. Dải bên dưới hiện chuỗi màn dẫn tới nó và các màn đi tiếp.'], ['Ghi lỗi lên màn', 'Chọn màn, kéo trên ảnh ở khung bên phải để khoanh vùng rồi viết nội dung.'], ['So ảnh cũ và mới', 'Chọn màn, bấm một phiên bản ảnh cũ ở khung bên phải.'], ['Chụp lại', 'Nút Chụp lại ở góc phải. Android/iOS: dữ liệu app trên máy được chọn sẽ bị xóa.'], ['Mở màn trên máy', 'Chọn màn, bấm Mở trên máy: app chạy tới đúng màn đó với dữ liệu mẫu, không chụp ảnh.']]],
  ['EVD', [['Thêm ảnh, video', 'Kéo thả, dán hoặc bấm Thêm ảnh/video. Điền Thêm vào bản để ảnh gom theo bản build.'], ['Ghi lỗi', 'Bấm ảnh, kéo trên ảnh để khoanh. Video thì dừng đúng lúc lỗi rồi lấy khung hình đó.'], ['Xem lỗi đã ghi', 'Lỗi trên ảnh EVD nằm chung ở trang Task, lọc được theo bản build.']]],
  ['Task', [['Kiểm tra task đã sửa', 'Trang Task, bấm Kiểm tra lần lượt: xem ảnh trước và sau, chọn Đạt hoặc Chưa đạt.'], ['Đổi trạng thái', 'Dạng Bảng: kéo thẻ sang cột khác. Dạng Danh sách: chọn ở cột Trạng thái.'], ['Giao cho agent', 'Nối agent một lần (tab Agent), nhắn agent "Nhận việc từ app Meatro Flow", rồi giao việc ở trang Agent.']]],
  ['Hai máy: host và client', [['Cho máy khác làm việc cùng', 'Trang Project, bấm Cho máy khác kết nối: chọn đường kết nối, bật host, chọn project, rồi Tạo link cho từng người.'], ['Nối tới máy host', 'Trang Project, bấm Nối tới máy host rồi dán link. Nối được nhiều máy; project của mỗi máy hiện thành một mục riêng.'], ['Chế độ client làm được gì', 'Mọi việc trên project được chia sẻ, trừ chụp lại và mở màn trên thiết bị: các nút đó bị tắt. Dữ liệu vẫn nằm ở máy host.'], ['Ngắt một người', 'Trong hộp thoại Cho máy khác kết nối, bấm Thu hồi: ngắt ngay và link cũ hết dùng được.']]],
  ['Lượt chụp', [['Vì sao màn lỗi', 'Mở lượt chụp, màn lỗi nằm trên cùng kèm bước lỗi. Bấm ảnh để xem lớn.'], ['Giảm dung lượng', 'Bấm Dọn dung lượng…, xem trước rồi mới xóa.']]],
];
// Câu nhắn thường dùng; agent tự gọi đúng tool.
const SAY = [
  ['Nhận việc từ app Meatro Flow', 'agent chờ và làm việc bạn giao trong app'],
  ['Sửa task N-1', 'agent đọc task, sửa code, báo lại để bạn kiểm tra'],
  ['Tích hợp Meatro Flow vào app này', 'cho app chưa có .mflow/'],
  ['Chụp lại các màn cần chụp', 'agent xin phép trên app trước khi chạm vào máy'],
];

/** Tách câu tìm thành từ, không dấu; mục khớp khi có đủ mọi từ. */
const matcher = (q) => { const w = plain(q).split(/\s+/).filter(Boolean); return (...parts) => { const t = plain(parts.flat(9).filter(Boolean).join(' ')); return w.every((x) => t.includes(x)); }; };
/** Lọc các nhóm [tên, mục[]]: tên nhóm khớp thì giữ cả nhóm. */
const pick = (groups, hit) => groups.map(([t, items]) => [t, hit(t) ? items : items.filter((x) => hit(t, x))]).filter(([, l]) => l.length);

function Command({ c, fill }) {
  return (
    <article className="help-cmd">
      <h4>mflow {c.usage}</h4>
      <p>{c.about}</p>
      {c.warn && <p className="warn-text">{c.warn}</p>}
      {c.opts && <dl>{c.opts.map(([k, v]) => <React.Fragment key={k}><dt><code>{k}</code></dt><dd>{v}</dd></React.Fragment>)}</dl>}
      {c.ex.map(([cmd, note]) => <div key={cmd} className="help-ex"><Cmd cmd={fill(cmd)} />{note && <span className="muted small">{note}</span>}</div>)}
    </article>
  );
}

const Rows = ({ groups, keys }) => groups.map(([t, list]) => (
  <section key={t}><h3>{t}</h3><dl className={keys ? 'keys' : ''}>{list.map(([k, v]) => <React.Fragment key={k}><dt>{keys ? <kbd>{k}</kbd> : k}</dt><dd>{v}</dd></React.Fragment>)}</dl></section>
));

/** screen: id một màn có thật để điền vào ví dụ. root: thư mục project đang mở. */
export default function HelpPage({ tab, onTab, screen = null, root = null }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const box = useRef(null);
  useEffect(() => { api('/api/help').then(setData, (e) => setError(e.message)); }, []);
  const cur = HELP_TABS[tab] ? tab : 'cli';
  useEffect(() => { if (box.current) box.current.scrollTop = 0; }, [cur, q]);

  const find = q.trim();
  const hit = matcher(find);
  const fill = (s) => s.replaceAll('{screen}', screen ?? '<màn>');
  const show = (k) => (find ? true : cur === k); // đang tìm thì tìm ở mọi tab
  const cmds = data ? pick(data.commands.map((g) => [g.title, g.items]), (t, c) => hit(t, c && ['mflow', c.usage, c.about, c.warn, c.opts, c.ex])) : [];
  const say = SAY.filter((x) => hit(x));
  const prompts = data?.prompts.filter((p) => hit(p.name, p.description)) ?? [];
  const tools = data?.tools.filter((t) => hit(t.name, t.description)) ?? [];
  const keys = pick(SHORTCUTS, hit);
  const todo = pick(TODO, hit);
  const count = { cli: cmds.length, agent: say.length + prompts.length + tools.length, keys: keys.length, app: todo.length };
  const win = /^[A-Za-z]:\\/.test(data?.cli?.file ?? '');
  const alias = data?.cli && (win ? `function mflow { & "${data.cli.file}" @args }` : `alias mflow='${data.cli.file.includes(' ') ? `"${data.cli.file}"` : data.cli.file}'`);

  return (
    <div className="help">
      <div className="help-bar">
        <input autoFocus type="search" value={q} placeholder="Tìm lệnh, phím tắt, việc cần làm" aria-label="Tìm trong hướng dẫn" autoComplete="off" spellCheck="false" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }} />
        <div className="ptabs" role="tablist">{Object.entries(HELP_TABS).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={!find && cur === k} onClick={() => { setQ(''); onTab(k); }}>{l}</button>)}</div>
      </div>
      <div className="help-body" ref={box}>
        {error && <p className="error-text">Không lấy được danh sách lệnh: {error}</p>}
        {!data && !error && <p className="muted">Đang tải…</p>}
        {data && show('cli') && count.cli > 0 && <>
          {find ? <h2>{HELP_TABS.cli}</h2> : (
            <div className="help-intro">
              <p>Chạy trong {win ? 'PowerShell' : 'terminal'}, ở thư mục app{root && <> (<code>{root}</code>)</>}. Nếu máy báo không có lệnh <code>mflow</code>, chạy dòng này trước:</p>
              {alias && <Cmd cmd={alias} />}
              {data.cli?.temporary && <p className="muted small">Dòng này dùng được tới khi bạn tắt app. Mở lại app thì vào đây copy lại.</p>}
              <dl>{data.common.map(([k, v]) => <React.Fragment key={k}><dt><code>{k}</code></dt><dd>{v}</dd></React.Fragment>)}</dl>
            </div>
          )}
          {cmds.map(([t, list]) => <section key={t}><h3>{t}</h3>{list.map((c) => <Command key={c.cmd} c={c} fill={fill} />)}</section>)}
        </>}
        {data && show('agent') && count.agent > 0 && <>
          {find ? <h2>{HELP_TABS.agent}</h2> : <section><h3>Nối agent vào app</h3><ConnectAgent root={root} /></section>}
          {say.length > 0 && <section><h3>Câu nhắn cho agent</h3>{say.map(([s, v]) => <div key={s} className="help-ex"><Cmd cmd={s} /><span className="muted small">{v}</span></div>)}</section>}
          {prompts.length > 0 && <section><h3>Lệnh gõ tắt trong Claude Code</h3>{prompts.map((p) => <div key={p.name} className="help-ex"><Cmd cmd={`/mcp__meatro-flow__${p.name}`} /><span className="muted small">{p.description}{p.params.map((a) => ` · thêm sau lệnh: ${a.description}`)}</span></div>)}</section>}
          {tools.length > 0 && (
            <section><h3>Tool agent dùng ({tools.length})</h3>
              <p className="muted small">Agent tự gọi, bạn không phải gõ.</p>
              {tools.map((t) => (
                <details key={t.name} className="help-tool"><summary><code>{t.name}</code><span>{t.description}</span></summary>
                  {t.params.length ? <dl>{t.params.map((p) => <React.Fragment key={p.name}><dt><code>{p.name}</code></dt><dd>{p.required && <b>bắt buộc. </b>}{p.description}{p.options && ` (${p.options.join(', ')})`}</dd></React.Fragment>)}</dl> : <p className="muted small">Không có tham số.</p>}
                </details>
              ))}
            </section>
          )}
        </>}
        {show('keys') && count.keys > 0 && <>{find && <h2>{HELP_TABS.keys}</h2>}<Rows groups={keys} keys /></>}
        {show('app') && count.app > 0 && <>{find && <h2>{HELP_TABS.app}</h2>}<Rows groups={todo} /></>}
        {find && data && !Object.values(count).some(Boolean) && <p className="muted">Không có mục nào khớp “{find}”.</p>}
      </div>
    </div>
  );
}
