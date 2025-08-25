// build-utils.mjs
import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);

const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
const exists = (p) => {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
};
const copyFile = (from, to) => {
  ensureDir(path.dirname(to));
  fs.copyFileSync(from, to);
  console.log(`[copy] ${from} -> ${to}`);
};
const copyDir = (fromDir, toDir) => {
  if (!exists(fromDir)) return;
  for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
    const src = path.join(fromDir, entry.name);
    const dst = path.join(toDir, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else copyFile(src, dst);
  }
};

/**
 * Copy arbitrary paths.
 * pairs: [ [fromRelative, toRelative, { optional?: boolean }] , ...]
 * srcDir: root to resolve "from"
 * outDir: root to place "to"
 */
export function copyPaths(pairs, srcDir, outDir) {
  for (const [fromRel, toRel, opts] of pairs) {
    const from = path.resolve(srcDir, fromRel);
    const to = path.resolve(outDir, toRel);
    if (!exists(from)) {
      if (opts?.optional) continue;
      console.warn(`[copyPaths] missing ${from}`);
      continue;
    }
    const stat = fs.statSync(from);
    if (stat.isDirectory()) copyDir(from, to);
    else copyFile(from, to);
  }
}

/**
 * Copies tree-sitter WASMs (runtime + grammars) next to the bundled JS in dist/.
 * Sources checked (in order, all optional):
 *  1) web-tree-sitter runtime at node_modules/web-tree-sitter/tree-sitter.wasm
 *  2) prebuilt grammars from node_modules/tree-sitter-wasms/grammars/*
 *  3) your repo's vendor folder src/tree-sitter/wasm/*
 */
export function copyWasms(srcDir, distDir) {
  ensureDir(distDir);

  // 1) Runtime wasm
  let runtimeWasm;
  try {
    runtimeWasm = require.resolve("web-tree-sitter/tree-sitter.wasm");
  } catch {
    try {
      const pkg = require.resolve("web-tree-sitter/package.json");
      runtimeWasm = path.join(path.dirname(pkg), "tree-sitter.wasm");
    } catch {
      runtimeWasm = null;
    }
  }
  if (runtimeWasm && exists(runtimeWasm)) {
    copyFile(runtimeWasm, path.join(distDir, "tree-sitter.wasm"));
  } else {
    console.warn("[wasm] WARNING: web-tree-sitter runtime wasm not found");
  }

  // 2) Prebuilt grammar wasms (optional dependency)
  let prebuiltDir = null;
  try {
    const guess = require.resolve("tree-sitter-wasms/package.json");
    prebuiltDir = path.join(path.dirname(guess), "out");
  } catch {}
  if (prebuiltDir && exists(prebuiltDir)) {
    for (const f of fs.readdirSync(prebuiltDir)) {
      if (f.endsWith(".wasm")) {
        copyFile(path.join(prebuiltDir, f), path.join(distDir, f));
      }
    }
  }

  // 3) Vendored grammars in your repo (optional)
  // supports either src/tree-sitter/wasm or tree-sitter/wasm
  const vendor1 = path.join(srcDir, "src", "tree-sitter", "wasm");
  const vendor2 = path.join(srcDir, "tree-sitter", "wasm");
  for (const dir of [vendor1, vendor2]) {
    if (!exists(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".wasm")) {
        copyFile(path.join(dir, f), path.join(distDir, f));
      }
    }
  }
}

/**
 * Copies locales directory if present (src/locales -> dist/locales)
 */
export function copyLocales(srcDir, distDir) {
  const from = path.join(srcDir, "src", "locales");
  const to = path.join(distDir, "locales");
  if (exists(from)) copyDir(from, to);
}

/**
 * Simple watcher; no-op if chokidar missing.
 */
export function setupLocaleWatcher(srcDir, distDir) {
  let chokidar;
  try {
    chokidar = require("chokidar");
  } catch {
    console.warn("[locales] chokidar not installed; skipping watcher");
    return;
  }
  const from = path.join(srcDir, "src", "locales");
  if (!exists(from)) return;
  const to = path.join(distDir, "locales");
  ensureDir(to);
  const watcher = chokidar.watch(from, { ignoreInitial: true });
  watcher.on("all", () => copyLocales(srcDir, distDir));
  console.log("[locales] watching", from);
}
