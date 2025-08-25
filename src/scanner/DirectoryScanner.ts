// src/scanner/DirectoryScanner.ts
import { promises as fs, Dirent } from "fs";
import * as path from "path";
import ignore from "ignore";
import { CodeBlock, ICodeParser, IDirectoryScanner } from "../interfaces";
import { scannerExtensions } from "../parser/supported-extensions";
import { MAX_FILE_SIZE_BYTES } from "../constants";

type WalkOpts = {
  root: string;
  ig: ignore.Ignore;
  hardIgnores: Set<string>;
};

async function exists(p: string) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function loadIgnore(root: string, extra?: string[]) {
  const ig = ignore();

  // Defaults that are almost always noise
  ig.add([
    "node_modules/",
    ".git/",
    ".cache/",
    "dist/",
    "build/",
    "out/",
    "**/.DS_Store",
    "**/Thumbs.db",
    ".vscode/",
    // Test and fixture directories
    "**/test/",
    "**/tests/", 
    "**/spec/",
    "**/specs/",
    "**/__tests__/",
    "**/__mocks__/",
    "**/fixtures/",
    "**/fixture/",
    "**/.tmp/",
    "**/tmp/",
    "**/temp/",
    // Documentation and meta files
    "**/docs/",
    "**/documentation/",
    "**/*.md",
    "**/LICENSE",
    "**/CHANGELOG*",
    // Config files that are rarely useful for understanding code
    "**/.prettierrc*",
    "**/.eslintrc*",
    "**/babel.config.*",
    "**/jest.config.*",
    "**/.gitignore",
    "**/.gitmodules",
  ]);

  // Project .gitignore (if present)
  const gi = path.join(root, ".gitignore");
  if (await exists(gi)) {
    const raw = await fs.readFile(gi, "utf8");
    ig.add(raw.split(/\r?\n/));
  }

  // Any caller-provided extras
  if (extra && extra.length) ig.add(extra);

  return ig;
}

function toPosix(p: string) {
  return p.split(path.sep).join("/");
}

async function* walk(
  dir: string,
  { root, ig, hardIgnores }: WalkOpts
): AsyncGenerator<string> {
  let dirents: Dirent[];
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return; // unreadable dir; skip
  }

  for (const d of dirents) {
    const abs = path.join(dir, d.name);
    // critical: compute RELATIVE path from the scan root
    const rel = path.relative(root, abs);
    const relPosix = toPosix(rel);

    // prune common junk by name (fast)
    if (hardIgnores.has(d.name)) continue;

    if (d.isDirectory()) {
      // ignore dirs via trailing slash pattern
      if (ig.ignores(relPosix + "/")) continue;
      yield* walk(abs, { root, ig, hardIgnores });
      continue;
    }

    if (!d.isFile()) continue;

    // filter files with ignore
    if (ig.ignores(relPosix)) continue;

    // skip OS junk files explicitly (defense in depth)
    if (d.name === ".DS_Store" || d.name === "Thumbs.db") continue;

    yield abs;
  }
}

function isSupported(filePath: string) {
  const ext = path.extname(filePath).toLowerCase(); // includes the leading "."
  return scannerExtensions.includes(ext);
}

export class DirectoryScanner implements IDirectoryScanner {
  constructor(
    private readonly codeParser: ICodeParser,
    private readonly options?: {
      concurrency?: number;
      maxFileSizeBytes?: number;
      extraIgnore?: string[]; // e.g. ["coverage/", "*.min.js"]
    }
  ) {}

  public async scanDirectory(rootDir: string): Promise<{
    stats: { processed: number; skipped: number };
    totalBlockCount: number;
    blocks: CodeBlock[];
  }> {
    const root = path.resolve(rootDir);
    const ig = await loadIgnore(root, this.options?.extraIgnore);

    // names we can drop immediately when seen in a directory listing
    const hardIgnores = new Set<string>([
      ".git",
      "node_modules",
      ".cache",
      "dist",
      "build",
      "out",
    ]);

    const maxSize =
      this.options?.maxFileSizeBytes ?? MAX_FILE_SIZE_BYTES ?? 10 * 1024 * 1024;
    const concurrency = Math.max(1, this.options?.concurrency ?? 8);

    // collect candidate files
    const files: string[] = [];
    for await (const p of walk(root, { root, ig, hardIgnores })) {
      if (isSupported(p)) files.push(p);
    }

    let processed = 0;
    let skipped = 0;
    const blocks: CodeBlock[] = [];

    // simple worker pool
    let idx = 0;
    const worker = async () => {
      while (true) {
        const i = idx++;
        if (i >= files.length) break;
        const file = files[i];
        try {
          const st = await fs.stat(file);
          if (st.size > maxSize) {
            skipped++;
            continue;
          }
          const b = await this.codeParser.parseFile(file);
          blocks.push(...b);
          processed++;
        } catch {
          skipped++; // treat errors as skipped (or collect/report if you prefer)
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    return {
      stats: { processed, skipped },
      totalBlockCount: blocks.length,
      blocks,
    };
  }
}
