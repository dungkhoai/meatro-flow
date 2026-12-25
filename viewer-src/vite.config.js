import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

// Build ra ../viewer (được commit) để `mflow serve` chạy không cần build.
// Dev: chạy `mflow serve` ở cổng 4600 rồi `npm run dev:viewer` (proxy /api, /p/<id>/api…).
export default defineConfig({
  root: here,
  base: '/',
  plugins: [react()],
  build: { outDir: '../viewer', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4600', '^/p/[^/]+/(api|shots|runs|qc)/': 'http://127.0.0.1:4600' },
  },
});
