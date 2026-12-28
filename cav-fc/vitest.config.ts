import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Le prove sul database locale hanno una configurazione a parte (npm run test:db)
export default defineConfig({
  plugins: [react()],
  test: { exclude: [...configDefaults.exclude, 'tests/db/**'] },
});
