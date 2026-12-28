// Anteprima locale con backend SIMULATO in memoria: non fa parte dell'app e non finisce nella build.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('.'),
  plugins: [react()],
  server: { port: 5174, strictPort: true, fs: { allow: [here('../..')] } },
  resolve: { alias: { qrcode: here('./stub/qrcode.ts') } },
});
