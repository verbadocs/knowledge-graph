import * as esbuild from "esbuild";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import process from "node:process";
import * as console from "node:console";

import {
  copyPaths,
  copyWasms,
  copyLocales,
  setupLocaleWatcher,
} from "./build-utils.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const name = "extension";
  const production = process.argv.includes("--production");
  const watch = process.argv.includes("--watch");
  const minify = production;
  const sourcemap = true;

  /** @type {import('esbuild').BuildOptions} */
  const buildOptions = {
    bundle: true,
    minify,
    sourcemap,
    logLevel: "silent",
    format: "cjs",
    sourcesContent: false,
    platform: "node",
  };

  const srcDir = __dirname;
  const buildDir = __dirname;
  const distDir = path.join(buildDir, "dist");

  if (fs.existsSync(distDir)) {
    console.log(`[${name}] Cleaning dist directory: ${distDir}`);
    fs.rmSync(distDir, { recursive: true, force: true });
  }

  /** @type {import('esbuild').Plugin[]} */
  const plugins = [
    {
      name: "copyFiles",
      setup(build) {
        build.onEnd(() => {
          copyPaths(
            [
              ["../README.md", "README.md"],
              ["../CHANGELOG.md", "CHANGELOG.md"],
              ["../LICENSE", "LICENSE"],
              ["../.env", ".env", { optional: true }],
              [
                "node_modules/vscode-material-icons/generated",
                "assets/vscode-material-icons",
              ],
              ["../webview-ui/audio", "webview-ui/audio"],
            ],
            srcDir,
            buildDir
          );
        });
      },
    },
    {
      name: "copyWasms",
      setup(build) {
        build.onEnd(() => copyWasms(srcDir, distDir)); // <-- THIS copies runtime + grammar .wasm to dist/
      },
    },
    {
      name: "copyLocales",
      setup(build) {
        build.onEnd(() => copyLocales(srcDir, distDir));
      },
    },
    {
      name: "esbuild-problem-matcher",
      setup(build) {
        build.onStart(() => console.log("[esbuild-problem-matcher#onStart]"));
        build.onEnd((result) => {
          result.errors.forEach(({ text, location }) => {
            console.error(`✘ [ERROR] ${text}`);
            if (location && location.file) {
              console.error(
                `    ${location.file}:${location.line}:${location.column}:`
              );
            }
          });
          console.log("[esbuild-problem-matcher#onEnd]");
        });
      },
    },
  ];

  /** @type {import('esbuild').BuildOptions} */
  const extensionConfig = {
    ...buildOptions,
    plugins,
    entryPoints: ["src/cli.ts"],
    outfile: "dist/cli.js",
    external: ["vscode"],
  };

  const ctx = await esbuild.context(extensionConfig);

  if (watch) {
    await ctx.watch();
    copyLocales(srcDir, distDir);
    setupLocaleWatcher(srcDir, distDir);
  } else {
    await ctx.rebuild();
    await ctx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
