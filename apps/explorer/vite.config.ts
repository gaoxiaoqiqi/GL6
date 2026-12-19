import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// gl6 is linked from the repository root (file:../..), so Vite must be allowed to
// serve files from there. Build GL6 first with `npm run build` at the root.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { fs: { allow: ['../..'] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
