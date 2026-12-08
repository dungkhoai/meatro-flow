// Đọc và ghi dữ liệu trong thư mục .mflow của một app.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export const ID_RE = /^[a-z][a-z0-9_]*$/;
export const NOTE_STATUSES = ['open', 'in_progress', 'review', 'done'];
export const NOTE_TYPES = ['bug', 'design', 'copy', 'question'];
export const screenTag = (id) => `screen_${id}`;
/** Id của trạng thái trong màn: <màn>@<trạng thái>, vd cart@empty. */
export const STATE_SEP = '@';
export const stateId = (screen, state) => `${screen}${STATE_SEP}${state}`;

/** Đi ngược từ thư mục hiện tại lên tới thư mục chứa .mflow/screens.yaml. */
export function findProjectRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.mflow', 'screens.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function requireProject(dirOpt) {
  const root = findProjectRoot(dirOpt ?? process.cwd());
  if (!root) {
    throw new Error('Không tìm thấy .mflow/screens.yaml. Chạy "mflow init" trong thư mục gốc của app trước.');
  }
  return loadProject(root);
}

function readYaml(file) {
  if (!fs.existsSync(file)) return {};
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch (err) {
    throw new Error(`Lỗi cú pháp YAML trong ${file}: ${err.message}`);
  }
}

export function loadProject(root) {
  const mflowDir = path.join(root, '.mflow');
  const screensFile = path.join(mflowDir, 'screens.yaml');
  const notesFile = path.join(mflowDir, 'notes.yaml');
  const raw = readYaml(screensFile);
  const app = raw.app ?? {};

  const subflows = {};
  for (const [name, value] of Object.entries(raw.subflows ?? {})) {
    const def = typeof value === 'string' ? { file: value } : value ?? {};
    subflows[name] = {
      name, file: def.file ?? null, description: def.description ?? null,
      // keep: trạng thái còn sau khi mở lại app (đăng nhập) → mỗi máy chỉ chạy lần đầu của lượt.
      keep: def.keep === true,
      // seed: app tự nạp dữ liệu qua launch argument mflow_seed (SDK), không bấm UI. Chuỗi = tên seed khác tên subflow.
      seed: def.seed === true ? name : typeof def.seed === 'string' && def.seed ? def.seed : null,
      // shell: lệnh chạy một lần mỗi lượt chụp trên máy chạy mflow (seed backend qua API, ...).
      shell: typeof def.shell === 'string' && def.shell ? def.shell : null,
    };
  }

  const screens = {};
  const actionsOf = (list) => (Array.isArray(list) ? list : []).map((a) => ({
    id: a?.id,
    label: a?.label ?? a?.id,
    to: a?.to ?? null,
    steps: a?.steps ?? null,
  }));
  for (const [id, s] of Object.entries(raw.screens ?? {})) {
    const def = s ?? {};
    const stateDefs = def.states && typeof def.states === 'object' && !Array.isArray(def.states) ? def.states : {};
    screens[id] = {
      id,
      name: def.name ?? id,
      group: def.group ?? null,
      description: def.description ?? null,
      files: def.files ?? [],
      requires: def.requires ?? [],
      deepLink: def.deepLink ?? null,
      shotIgnore: def.shotIgnore ?? [],
      // Dữ liệu từ API: chờ phần tử này hiện (danh sách đã tải xong) rồi mới đi tiếp / chụp.
      ready: typeof def.ready === 'string' && def.ready ? def.ready : null,
      timeout: Number(def.timeout) > 0 ? Number(def.timeout) : null, // ms chờ màn (và ready) hiện ra
      actions: actionsOf(def.actions),
      tag: screenTag(id),
      defaultState: typeof def.defaultState === 'string' && def.defaultState ? def.defaultState : null, // tên trạng thái của ảnh chính
      // Trạng thái của màn (trống / có dữ liệu / đang lọc...): mỗi trạng thái là một "màn" riêng id <màn>@<tên>,
      // chụp ảnh, ghi task, so phiên bản như màn thường. Ảnh của chính màn là trạng thái mặc định.
      parent: null,
      state: null,
      states: Object.keys(stateDefs).map((k) => stateId(id, k)),
    };
    const parent = screens[id];
    for (const [k, v] of Object.entries(stateDefs)) {
      const st = v ?? {};
      screens[stateId(id, k)] = {
        id: stateId(id, k),
        name: `${parent.name} · ${st.name ?? k}`,
        stateName: st.name ?? k,
        group: parent.group,
        description: st.description ?? null,
        files: [...new Set([...parent.files, ...(st.files ?? [])])],
        // requires riêng của trạng thái (requires của màn cha đã nằm trên đường đi).
        requires: st.requires ?? [],
        deepLink: null,
        shotIgnore: [...parent.shotIgnore, ...(st.shotIgnore ?? [])],
        // ready KHÔNG kế thừa: trạng thái trống không có ô danh sách mà màn cha chờ.
        ready: typeof st.ready === 'string' && st.ready ? st.ready : null,
        timeout: Number(st.timeout) > 0 ? Number(st.timeout) : parent.timeout,
        actions: actionsOf(st.actions),
        tag: parent.tag, // cùng view gốc với màn cha
        parent: id,
        state: k,
        // Vào trạng thái: từ màn cha (hoặc từ trạng thái `from`), chạy `steps` (bấm tab, mở bộ lọc...).
        from: typeof st.from === 'string' && st.from ? st.from : null,
        steps: Array.isArray(st.steps) ? st.steps : [],
        states: [],
      };
    }
  }

  return {
    root,
    mflowDir,
    screensFile,
    notesFile,
    shotsDir: path.join(mflowDir, 'shots'),
    generatedDir: path.join(mflowDir, 'generated'),
    app: {
      id: app.id ?? null,
      name: app.name ?? app.id ?? path.basename(root),
      platform: app.platform ?? 'android',
      root: app.root ?? null,
      clearState: app.clearState ?? true,
      shotIgnore: app.shotIgnore ?? null,
      shotThreshold: app.shotThreshold ?? null,
      keepVersions: app.keepVersions ?? null,
      build: app.build ?? null,
      url: app.url ?? null,
      timeout: Number(app.timeout) > 0 ? Number(app.timeout) : null, // ms chờ mỗi màn, mặc định của Maestro nếu bỏ trống
      retries: Number.isInteger(app.retries) && app.retries >= 0 ? app.retries : 1, // chạy lại flow lỗi (API chập chờn)
      launchArgs: app.launchArgs && typeof app.launchArgs === 'object' ? app.launchArgs : null, // truyền vào mọi launchApp
    },
    subflows,
    screens,
    notes: readYaml(notesFile).notes ?? [],
  };
}

export function saveNotes(project, notes) {
  const header =
    '# Ghi chú và task theo màn hình. Sửa được bằng tay, bằng "mflow note" hoặc trên viewer.\n' +
    `# status: ${NOTE_STATUSES.join(' | ')} · type: ${NOTE_TYPES.join(' | ')}\n`;
  fs.writeFileSync(project.notesFile, header + YAML.stringify({ notes }), 'utf8');
  project.notes = notes;
}

export function nextNoteId(notes) {
  const max = notes.reduce((m, n) => {
    const k = /^N-(\d+)$/.exec(n.id ?? '');
    return k ? Math.max(m, Number(k[1])) : m;
  }, 0);
  return `N-${max + 1}`;
}

/**
 * Vùng khoanh trên ảnh, tính theo tỉ lệ 0..1 của chiều rộng/cao ảnh, để không phụ thuộc
 * độ phân giải thiết bị. Nhận object {x, y, w, h} hoặc chuỗi "x,y,w,h".
 */
export function parseRegion(input) {
  if (input === undefined || input === null || input === '') return null;
  const parts = typeof input === 'string' ? input.split(',').map(Number) : [input.x, input.y, input.w, input.h].map(Number);
  const [x, y, w, h] = parts;
  const ok = parts.length === 4 && parts.every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.0001 && y + h <= 1.0001;
  if (!ok) throw new Error('region phải là x,y,w,h trong khoảng 0..1, ví dụ 0.1,0.6,0.8,0.1');
  const r = (v) => Math.round(v * 10000) / 10000;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

export function addNote(project, { screen, text, element, type, author, region }) {
  if (!project.screens[screen]) throw new Error(`Không có màn hình "${screen}" trong screens.yaml.`);
  if (!text || !String(text).trim()) throw new Error('Ghi chú cần có nội dung.');
  const t = type ?? 'bug';
  if (!NOTE_TYPES.includes(t)) throw new Error(`type phải là một trong: ${NOTE_TYPES.join(', ')}`);
  const reg = parseRegion(region);
  const snapshot = readSnapshots(project)[screen];
  const note = {
    id: nextNoteId(project.notes),
    screen,
    ...(element ? { element } : {}),
    ...(reg ? { region: reg, ...(snapshot ? { shot: snapshot.hash.slice(0, 8) } : {}) } : {}),
    type: t,
    status: 'open',
    text: String(text).trim(),
    author: author || process.env.USER || 'unknown',
    created: new Date().toISOString().slice(0, 19) + 'Z',
  };
  saveNotes(project, [...project.notes, note]);
  return note;
}

/** Sửa task: text, type, status, element, region (null = bỏ vùng). Trường không gửi thì giữ nguyên. */
export function updateNote(project, id, patch = {}) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Không có ghi chú ${id}.`);
  if ('text' in patch) {
    if (!patch.text || !String(patch.text).trim()) throw new Error('Ghi chú cần có nội dung.');
    note.text = String(patch.text).trim();
  }
  if ('type' in patch) {
    if (!NOTE_TYPES.includes(patch.type)) throw new Error(`type phải là một trong: ${NOTE_TYPES.join(', ')}`);
    note.type = patch.type;
  }
  if ('status' in patch) {
    if (!NOTE_STATUSES.includes(patch.status)) throw new Error(`status phải là một trong: ${NOTE_STATUSES.join(', ')}`);
    note.status = patch.status;
  }
  if ('element' in patch) {
    if (patch.element) note.element = patch.element;
    else delete note.element;
  }
  if ('region' in patch) {
    const reg = parseRegion(patch.region);
    if (reg) {
      note.region = reg;
      const snap = readSnapshots(project)[note.screen];
      if (snap) note.shot = snap.hash.slice(0, 8);
      else delete note.shot;
    } else {
      delete note.region;
      delete note.shot;
    }
  }
  note.updated = new Date().toISOString().slice(0, 19) + 'Z';
  saveNotes(project, project.notes);
  return note;
}

export function deleteNote(project, id) {
  const idx = project.notes.findIndex((n) => n.id === id);
  if (idx < 0) throw new Error(`Không có ghi chú ${id}.`);
  const [removed] = project.notes.splice(idx, 1);
  saveNotes(project, project.notes);
  return removed;
}

export function setNoteStatus(project, id, status) {
  if (!NOTE_STATUSES.includes(status)) throw new Error(`status phải là một trong: ${NOTE_STATUSES.join(', ')}`);
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Không có ghi chú ${id}.`);
  note.status = status;
  note.updated = new Date().toISOString().slice(0, 19) + 'Z';
  saveNotes(project, project.notes);
  return note;
}

export function readSnapshots(project) {
  const file = path.join(project.shotsDir, 'index.json');
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeSnapshots(project, data) {
  fs.mkdirSync(project.shotsDir, { recursive: true });
  fs.writeFileSync(path.join(project.shotsDir, 'index.json'), JSON.stringify(data, null, 2) + '\n');
}
