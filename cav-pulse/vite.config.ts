import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5188, strictPort: true },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 30000,
    hookTimeout: 90000, // l'avvio di PGlite può essere lento con poca memoria libera
    pool: "threads", // processi separati esauriscono la memoria virtuale su Windows con PGlite
    fileParallelism: false,
  },
});
