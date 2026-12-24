// Bundle CLI (gồm yaml, pngjs, MCP SDK) thành một file, dùng chung cho plugin và app desktop.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** pngjs là CommonJS nên cần require thật trong bản ESM. */
export const bundleCli = (outfile) => build({
  entryPoints: [path.join(ROOT, 'cli', 'mflow.mjs')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  banner: { js: "import { createRequire as __mflowRequire } from 'node:module'; const require = __mflowRequire(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});
