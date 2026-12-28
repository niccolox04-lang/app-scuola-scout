// Compila un test .mts con esbuild (risolvendo gli import `npm:` di Deno) ed eseguilo con node.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
const f = process.argv[2], out = `.test-${f.split("/").pop().replace(/\W/g, "_")}.mjs`;
await build({ entryPoints: [f], bundle: true, platform: "node", format: "esm", outfile: out, packages: "external", logLevel: "error",
  plugins: [{ name: "npm-deno", setup(b) { b.onResolve({ filter: /^npm:/ }, (a) => ({ path: a.path.replace(/^npm:/, "").replace(/@[\d.]+$/, ""), external: true })); } }] });
const r = spawnSync("node", [out], { stdio: "inherit" });
import("node:fs").then((fs) => { fs.rmSync(out, { force: true }); process.exit(r.status ?? 1); });
