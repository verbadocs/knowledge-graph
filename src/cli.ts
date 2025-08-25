import fs from "fs";
import path from "path";
import { codeParser } from "./parser/CodeParser";
import { DirectoryScanner as DirectoryScannerLite } from "./scanner/DirectoryScanner";
import { DirectoryScannerPro } from "./scanner/DirectoryScannerPro";
import { ServiceFactory } from "./services/ServiceFactory";

async function parseSingleFile(target: string) {
  const blocks = await codeParser.parseFile(target);
  return {
    stats: { processed: 1, skipped: 0 },
    totalBlockCount: blocks.length,
    blocks,
  };
}

function getFlag(args: string[], name: string): string | undefined {
  // supports --out=foo.json or --out foo.json
  const eq = args.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.split("=")[1];
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith("--"))
    return args[idx + 1];
  return undefined;
}

function defaultOutPath(target: string, isDir: boolean) {
  const base = isDir
    ? path.basename(target) // folder name
    : path.basename(target, path.extname(target)); // file name w/o ext
  return path.resolve(process.cwd(), `${base}.chunks.json`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(
      "usage: node dist/cli.js <file|folder> [--pro] [--json] [--out <file.json>]"
    );
    process.exit(1);
  }

  const target = path.resolve(args[0]);
  const usePro = args.includes("--pro");
  const wantJsonFile = args.includes("--json");
  const stat = fs.statSync(target);
  const workspaceRoot = stat.isDirectory() ? target : path.dirname(target);

  const services = await new ServiceFactory().init(workspaceRoot);

  // Build embedder/vector only if pro
  const embedder = usePro ? services.createEmbedder() : (null as any);
  const vectorStore = usePro ? services.createVectorStore() : (null as any);
  await vectorStore.initialize();

  const scanner = usePro
    ? new DirectoryScannerPro(codeParser, embedder, vectorStore)
    : new DirectoryScannerLite(codeParser);

  const res = stat.isDirectory()
    ? await scanner.scanDirectory(target)
    : await parseSingleFile(target);

  // Always show a human summary in the terminal
  console.log(
    `Processed: ${res.stats.processed}, Skipped: ${res.stats.skipped}, Blocks: ${res.totalBlockCount}`
  );

  // If the user asked for JSON, write it to a file (no shell redirection required)
  if (wantJsonFile) {
    const outFromFlag = getFlag(args, "--out");
    const outPath = path.resolve(
      outFromFlag ?? defaultOutPath(target, stat.isDirectory())
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(res.blocks, null, 2), "utf8");
    console.log(`Wrote ${res.blocks.length} blocks → ${outPath}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
