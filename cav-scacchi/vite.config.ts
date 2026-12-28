import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false, target: 'es2022', rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom'], supabase: ['@supabase/supabase-js'], scacchi: ['chess.js'] } } } },
  server: { watch: { ignored: ['**/locale/dati/**'] } },
});
