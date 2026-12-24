// App mở từ menu của hệ điều hành không có PATH/JAVA_HOME như trong terminal, nên không thấy adb, maestro, git.
// Lấy môi trường từ shell đăng nhập của người dùng, thêm các chỗ cài mặc định.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARK = '__MFLOW_ENV__';

function shellEnv() {
  if (process.platform === 'win32') return Promise.resolve({});
  const shell = process.env.SHELL || '/bin/sh';
  return new Promise((resolve) => {
    // -i để đọc cả .bashrc/.zshrc (nhiều máy đặt ANDROID_HOME ở đó); quá 5 giây thì bỏ qua.
    const child = execFile(shell, ['-ilc', `echo ${MARK}; env -0; echo ${MARK}`], { encoding: 'utf8', timeout: 5000, maxBuffer: 4 << 20, env: { ...process.env, DISABLE_AUTO_UPDATE: 'true' } }, (_err, out) => {
      const body = String(out ?? '').split(MARK)[1];
      if (!body) return resolve({});
      resolve(Object.fromEntries(body.replace(/^\n/, '').split('\0').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]).filter(([k]) => /^[A-Za-z_]\w*$/.test(k))));
    });
    child.stdin?.end();
  });
}

export async function userEnv() {
  const fromShell = await shellEnv();
  const env = { ...process.env };
  for (const k of ['PATH', 'JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'LANG']) if (fromShell[k]) env[k] = fromShell[k];
  const home = os.homedir();
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  const extra = [
    path.join(home, '.maestro', 'bin'),
    ...(sdk ? [path.join(sdk, 'platform-tools')] : []),
    path.join(home, 'Android', 'Sdk', 'platform-tools'),
    path.join(home, 'Library', 'Android', 'sdk', 'platform-tools'),
    ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools')] : []),
    '/opt/homebrew/bin', '/usr/local/bin',
  ];
  const cur = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  const all = [...cur, ...extra.filter((d) => !cur.includes(d) && fs.existsSync(d))];
  // AppImage thêm thư viện riêng vào LD_LIBRARY_PATH; để lại thì adb/java của hệ thống dùng nhầm thư viện.
  delete env.LD_LIBRARY_PATH;
  delete env.ELECTRON_RUN_AS_NODE;
  for (const k of Object.keys(env)) if (k !== 'PATH' && k.toUpperCase() === 'PATH') delete env[k]; // Windows đặt tên là Path; để cả hai thì tiến trình con lấy nhầm
  return { ...env, PATH: all.join(path.delimiter) };
}
