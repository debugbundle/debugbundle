import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(rootDir, "dist", "runtime");
const assetsOutDir = join(rootDir, "dist", "assets");

function loadEsbuild() {
  const candidates = [
    join(rootDir, "package.json"),
    join(rootDir, "apps", "cli", "package.json"),
    join(rootDir, "apps", "mcp", "package.json")
  ];
  for (const pkgPath of candidates) {
    try {
      return createRequire(pkgPath)("esbuild");
    } catch {
      /* Try next workspace package with esbuild. */
    }
  }
  throw new Error("esbuild could not be resolved from workspace dependencies.");
}

const esbuild = loadEsbuild();

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const entryPoints = {
  api: join(rootDir, "apps", "api", "src", "main.ts"),
  worker: join(rootDir, "apps", "worker", "src", "main.ts"),
  "migrate-storage": join(rootDir, "scripts", "migrate-storage.ts"),
  "report-pdf-child": join(rootDir, "packages", "smart-reports", "src", "report-pdf-child.ts"),
  "alert-outbound-guard": join(rootDir, "packages", "storage", "src", "alert-outbound-guard.ts")
};

await esbuild.build({
  entryPoints,
  outdir: outDir,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  packages: "external",
  sourcemap: false,
  minifySyntax: true,
  logLevel: "info"
});

// Copy bundled report PDF fonts adjacent to dist/runtime (../assets relative to dist/runtime/*.mjs)
const smartReportAssetsDir = join(rootDir, "packages", "smart-reports", "assets");
mkdirSync(assetsOutDir, { recursive: true });
for (const entry of readdirSync(smartReportAssetsDir)) {
  const src = join(smartReportAssetsDir, entry);
  if (statSync(src).isFile()) {
    copyFileSync(src, join(assetsOutDir, entry));
  }
}

console.log(`Built compiled runtime bundles into ${outDir}`);
