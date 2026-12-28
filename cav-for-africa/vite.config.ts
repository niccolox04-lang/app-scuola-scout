import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Percorsi relativi: la cartella dist funziona anche se caricata a mano su Netlify.
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    // Il motore 3D sta in un file a parte, caricato solo quando serve.
    chunkSizeWarningLimit: 1200,
  },
});
