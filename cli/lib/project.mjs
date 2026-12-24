// Đọc và ghi dữ liệu trong thư mục .mflow của một app.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import crypto from 'node:crypto';
import { relPath } from './rel.mjs';

export const ID_RE = /^[a-z][a-z0-9_]*$/;
export const NOTE_STATUSES = ['open', 'in_progress', 'review', 'done'];
export const NOTE_TYPES = ['bug', 'design', 'copy', 'question'];
export const screenTag = (id) => `screen_${id}`;
/** Id của trạng thái trong màn: <màn>@<trạng thái>, vd cart@empty. */
export const STATE_SEP = '@';
export const stateId = (screen, state) => `${screen}${STATE_SEP}${state}`;

/**
 * Dấu vân tay phần khai báo ảnh hưởng tới ảnh chụp của một màn (cách vào, chờ gì, bấm gì). Không phụ thuộc định dạng,
 * comment hay việc tách file, nên git clone / mflow split không làm màn thành "cần chụp lại".
 */
export function declHash(s) {
  const pick = { requires: s.requires, deepLink: s.deepLink, ready: s.ready, timeout: s.timeout, shotIgnore: s.shotIgnore,
    from: s.from ?? null, steps: s.steps ?? null, actions: s.actions.map((a) => [a.id, a.to, a.steps ?? null]) };
  return crypto.createHash('sha1').update(JSON.stringify(pick)).digest('hex').slice(0, 12);
}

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

/**
 * Màn khai báo ở đâu: mỗi màn một file `.mflow/screens/<id>.yaml` (có thể chia thư mục con theo nhóm),
 * hoặc khối `screens:` trong screens.yaml (cách cũ, vẫn đọc). Trả về { defs: {id: {def, source}}, issues }.
 */
export const screensDirOf = (mflowDir) => path.join(mflowDir, 'screens');

function readScreenDefs(root, mflowDir, raw) {
  const defs = {}, issues = [];
  const rel = (f) => relPath(root, f);
  for (const [id, def] of Object.entries(raw.screens ?? {})) defs[id] = { def: def ?? {}, source: rel(path.join(mflowDir, 'screens.yaml')), folder: null };
  const dir = screensDirOf(mflowDir);
  const walk = (d, folder) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { walk(full, folder ? `${folder}/${e.name}` : e.name); continue; }
      if (!/\.ya?ml$/.test(e.name)) continue;
      const id = e.name.replace(/\.ya?ml$/, '');
      let def = readYaml(full);
      // Lỡ bọc thêm một tầng `<id>:` như trong screens.yaml cũ: bỏ tầng đó.
      const keys = Object.keys(def);
      if (keys.length === 1 && keys[0] === id && def[id] && typeof def[id] === 'object') def = def[id];
      if (defs[id]) { issues.push({ screen: id, message: `Màn "${id}" khai báo hai lần: ${defs[id].source} và ${rel(full)}.` }); continue; }
      defs[id] = { def, source: rel(full), folder };
    }
  };
  walk(dir, null);
  return { defs, issues };
}

function readYaml(file) {
  if (!fs.existsSync(file)) return {};
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch (err) {
    throw new Error(`Lỗi cú pháp YAML trong ${file}: ${err.message}`);
  }
}

/**
 * app.mock: bật server mock API khi chụp. true = mặc định. Địa chỉ server đi vào app qua launch argument `arg`.
 * target: API thật (để `mflow mock record`); passthrough: API chưa có mock thì gọi API thật thay vì báo thiếu.
 */
function mockConfig(m) {
  if (!m) return null;
  const o = m === true ? {} : typeof m === 'object' ? m : {};
  return {
    arg: typeof o.arg === 'string' && o.arg ? o.arg : 'api',
    port: Number.isInteger(o.port) && o.port > 0 ? o.port : 4010,
    base: typeof o.base === 'string' && o.base ? o.base : 'base',
    target: typeof o.target === 'string' && o.target ? o.target : null,
    passthrough: o.passthrough === true,
    host: typeof o.host === 'string' && o.host ? o.host : null,
  };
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
      // mock: bộ mock API (.mflow/mocks/<bộ>) dùng khi màn cần dữ liệu này. Chuỗi = tên bộ khác tên subflow.
      mock: def.mock === true ? name : typeof def.mock === 'string' && def.mock ? def.mock : null,
    };
  }

  const screens = {};
  const actionsOf = (list) => (Array.isArray(list) ? list : []).map((a) => ({
    id: a?.id,
    label: a?.label ?? a?.id,
    to: a?.to ?? null,
    steps: a?.steps ?? null,
  }));
  const { defs, issues: loadIssues } = readScreenDefs(root, mflowDir, raw);
  for (const [id, { def: d, source, folder }] of Object.entries(defs)) {
    const def = d ?? {};
    const stateDefs = def.states && typeof def.states === 'object' && !Array.isArray(def.states) ? def.states : {};
    screens[id] = {
      id,
      name: def.name ?? id,
      group: def.group ?? folder ?? null, // file trong thư mục con: tên thư mục là nhóm mặc định
      description: def.description ?? null,
      source, // file khai báo màn (và các trạng thái của nó)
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
        source: parent.source,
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
    screensDir: screensDirOf(mflowDir),
    loadIssues,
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
      keepRunArtifacts: Number.isInteger(app.keepRunArtifacts) && app.keepRunArtifacts >= 0 ? app.keepRunArtifacts : null, // số lượt giữ output Maestro của màn lỗi
      keepRuns: Number.isInteger(app.keepRuns) && app.keepRuns > 0 ? app.keepRuns : null, // số lượt chạy (R-*.json) giữ lại, mặc định 50
      build: app.build ?? null,
      url: app.url ?? null,
      timeout: Number(app.timeout) > 0 ? Number(app.timeout) : null, // ms chờ mỗi màn, mặc định của Maestro nếu bỏ trống
      retries: Number.isInteger(app.retries) && app.retries >= 0 ? app.retries : 1, // chạy lại flow lỗi (API chập chờn)
      launchArgs: app.launchArgs && typeof app.launchArgs === 'object' ? app.launchArgs : null, // truyền vào mọi launchApp
      // Web: cỡ cửa sổ trình duyệt khi chụp, "1280x800" (mặc định của Maestro 1024x768).
      screenSize: typeof app.screenSize === 'string' && /^\d+x\d+$/.test(app.screenSize) ? app.screenSize : null,
      mock: mockConfig(app.mock),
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

/** image: ảnh QC mà vùng được khoanh trên đó (xem qc.mjs); khi đó `screen` có thể bỏ trống nếu QC chưa biết là màn nào. */
export function addNote(project, { screen, text, element, type, author, region, image, build }) {
  if (!(image && !screen) && !project.screens[screen]) throw new Error(`Không có màn hình "${screen}" trong screens.yaml.`);
  if (!text || !String(text).trim()) throw new Error('Ghi chú cần có nội dung.');
  const t = type ?? 'bug';
  if (!NOTE_TYPES.includes(t)) throw new Error(`type phải là một trong: ${NOTE_TYPES.join(', ')}`);
  const reg = parseRegion(region);
  const snapshot = readSnapshots(project)[screen];
  const note = {
    id: nextNoteId(project.notes),
    ...(screen ? { screen } : {}),
    ...(image ? { image } : {}),
    ...(build ? { build: String(build) } : {}),
    ...(element ? { element } : {}),
    ...(reg ? { region: reg, ...(snapshot && !image ? { shot: snapshot.hash.slice(0, 8) } : {}) } : {}),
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
  if ('screen' in patch) {
    if (patch.screen ? !project.screens[patch.screen] : !note.image) throw new Error(`Không có màn hình "${patch.screen ?? ''}".`);
    if (patch.screen) note.screen = patch.screen;
    else delete note.screen;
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
      if (snap && !note.image) note.shot = snap.hash.slice(0, 8);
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
