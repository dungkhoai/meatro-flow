// App desktop Meatro Flow: chạy lõi (`mflow serve --jobs`, gồm viewer, hàng đợi chụp và cổng MCP) trong tiến trình riêng,
// mở viewer trong cửa sổ, nằm ở khay hệ thống để agent vẫn nối được khi đóng cửa sổ.
import { BrowserWindow, Menu, Notification, Tray, app, clipboard, dialog, ipcMain, nativeImage, shell, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { userEnv } from './env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const KIT = app.isPackaged ? path.join(process.resourcesPath, 'kit') : path.join(here, 'kit');
const PORT = Number(process.env.MFLOW_APP_PORT ?? 4610); // cố định: agent lưu địa chỉ MCP này
const BASE = `http://127.0.0.1:${PORT}`;
const MCP = `${BASE}/mcp`;
const BAR = { dark: { color: '#181818', symbolColor: '#cccccc' }, light: { color: '#f8f8f8', symbolColor: '#3b3b3b' } }; // khớp --chrome trong viewer
const icon = (name) => nativeImage.createFromPath(path.join(here, 'build', name));

let win = null;
let tray = null;
let core = null;
let quitting = false;
let logs = [];

/** null = cổng trống; { other: true } = chương trình khác đang dùng. */
const info = async () => {
  try {
    const r = await fetch(`${BASE}/api/info`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? await r.json() : { other: true };
  } catch (e) {
    return e.cause?.code === 'ECONNREFUSED' ? null : { other: true };
  }
};

function openWindow(target = '/') {
  const url = new URL(target, BASE).href;
  if (win) {
    if (target !== '/') win.loadURL(url);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 420, minHeight: 480, title: 'Meatro Flow', icon: icon('icon.png'), autoHideMenuBar: true, backgroundColor: '#1f1f1f',
    titleBarStyle: 'hidden', titleBarOverlay: process.platform === 'darwin' ? true : { ...BAR.dark, height: 36 },
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Cửa sổ chỉ hiện trang của app; link ra ngoài mở bằng trình duyệt.
  const external = (u) => { if (/^https?:/.test(u)) shell.openExternal(u); };
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    // Link "tab mới" tới trang của app (Ctrl+bấm một project…) thì mở ngay trong cửa sổ này; ảnh, tệp thì bỏ qua.
    if (new URL(u).origin !== BASE) external(u);
    else if (/^\/(p\/[^/]+\/?)?$/.test(new URL(u).pathname)) win.loadURL(u);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, u) => { if (new URL(u).origin !== BASE) { e.preventDefault(); external(u); } });
  win.on('closed', () => { win = null; });
  win.loadURL(url);
}

function startCore(env) {
  return new Promise((resolve, reject) => {
    logs = [];
    core = utilityProcess.fork(path.join(KIT, 'dist', 'mflow.mjs'), ['serve', '--jobs', '--port', String(PORT)], { env, cwd: app.getPath('home'), stdio: 'pipe', serviceName: 'Meatro Flow core' });
    const keep = (d) => { logs.push(String(d)); if (logs.length > 200) logs.shift(); };
    core.stdout.on('data', keep);
    core.stderr.on('data', keep);
    let ready = false;
    const timer = setTimeout(() => reject(new Error('Lõi không khởi động được sau 20 giây.')), 20_000);
    core.on('message', (m) => {
      if (m.type === 'listening') { ready = true; clearTimeout(timer); resolve(); }
      if (m.type === 'agent-message') notify(m);
    });
    core.on('exit', (code) => {
      clearTimeout(timer);
      core = null;
      if (quitting) return;
      if (ready) crashed(code, env);
      else reject(new Error(`Lõi dừng khi khởi động (mã ${code}).`));
    });
  });
}

async function crashed(code, env) {
  const { response } = await dialog.showMessageBox({
    type: 'error', title: 'Meatro Flow', message: 'Phần lõi của app vừa dừng.', detail: `Mã ${code}. Lượt chụp đang chạy (nếu có) đã bị ngắt.\n\n${logs.join('').slice(-1200)}`,
    buttons: ['Chạy lại', 'Thoát'], defaultId: 0, cancelId: 1,
  });
  if (response !== 0) { quit(true); return; }
  try { await startCore(env); win?.reload(); } catch (e) { fail(e); }
}

function fail(e) {
  dialog.showErrorBox('Meatro Flow', `${e.message}\n\n${logs.join('').slice(-1500)}`);
  quit(true);
}

const TITLE = { approval: 'Agent xin chụp', question: 'Agent hỏi', message: 'Agent báo' };
function notify({ project, projectName, message: m }) {
  if (win?.isFocused() || !Notification.isSupported()) return;
  const n = new Notification({
    title: `${TITLE[m.kind] ?? 'Agent'} · ${projectName}`,
    body: m.kind === 'approval' ? `${m.agent} muốn chụp ${m.count} màn${m.text ? `: ${m.text}` : ''}` : m.text,
    icon: icon('icon.png'),
  });
  n.on('click', () => openWindow(`/p/${encodeURIComponent(project)}/#/agent`));
  n.show();
}

async function quit(force = false) {
  if (quitting) return;
  if (!force) {
    const i = core && await info();
    if (i?.capturing) {
      const { response } = await dialog.showMessageBox({ type: 'warning', message: `Đang chụp ${i.capturing}.`, detail: 'Thoát bây giờ sẽ ngắt lượt chụp.', buttons: ['Ở lại', 'Thoát'], defaultId: 0, cancelId: 0 });
      if (response !== 1) return;
    }
  }
  quitting = true;
  core?.kill();
  app.quit();
}

function setupTray() {
  // macOS tính theo điểm ảnh logic: ảnh 44px là bản @2x của biểu tượng 22px.
  const img = process.platform === 'darwin' ? nativeImage.createFromBuffer(fs.readFileSync(path.join(here, 'build', 'tray.png')), { scaleFactor: 2 }) : icon('tray.png');
  try { tray = new Tray(img); } catch { return; } // máy không có khay hệ thống
  tray.setToolTip('Meatro Flow');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mở Meatro Flow', click: () => openWindow() },
    { label: 'Mở trong trình duyệt', click: () => shell.openExternal(BASE) },
    { label: 'Copy địa chỉ MCP', click: () => clipboard.writeText(MCP) },
    { type: 'separator' },
    { label: 'Thoát', click: () => quit() },
  ]));
  tray.on('click', () => openWindow());
}

app.setAppUserModelId('dev.meatroflow.app'); // Windows cần để hiện thông báo
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (core) openWindow(); });
  app.on('activate', () => { if (core) openWindow(); });
  // Đóng cửa sổ thì app vẫn chạy ở khay để agent nối được. Không có khay thì thoát.
  app.on('window-all-closed', () => { if (!tray && process.platform !== 'darwin') quit(); });
  app.on('before-quit', (e) => { if (!quitting) { e.preventDefault(); quit(); } });
  ipcMain.handle('pick-folder', async (e) => {
    if (new URL(e.senderFrame.url).origin !== BASE) return null;
    const r = await dialog.showOpenDialog(win, { title: 'Chọn thư mục app', properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.on('theme', (e, name) => {
    if (e.sender !== win?.webContents || !Object.hasOwn(BAR, name)) return;
    if (process.platform !== 'darwin') win.setTitleBarOverlay({ ...BAR[name], height: 36 });
  });

  app.whenReady().then(async () => {
    try {
      const busy = await info();
      if (busy) throw new Error(`Cổng ${PORT} đang có chương trình khác dùng${busy.app === 'meatro-flow' ? ' (một bản Meatro Flow khác)' : ''}. Tắt chương trình đó rồi mở lại app.`);
      if (!fs.existsSync(KIT)) throw new Error('Thiếu thư mục kit. Chạy: npm run build:kit');
      Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null);
      await startCore(await userEnv());
      setupTray();
      openWindow();
    } catch (e) { fail(e); }
  });
}
