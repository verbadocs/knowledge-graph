import * as path from "path";
import type {
  Parser as ParserT,
  Language as LanguageT,
  Query as QueryT,
} from "web-tree-sitter"; // <-- types only

import {
  javascriptQuery,
  typescriptQuery,
  tsxQuery,
  pythonQuery,
} from "./queries";

export interface LanguageParser {
  [key: string]: { parser: ParserT; query: QueryT };
}

let initPromise: Promise<void> | null = null;

async function ensureTreeSitterInitialized(baseDir?: string) {
  const { Parser } = require("web-tree-sitter"); // <-- single module instance
  if (!initPromise) {
    initPromise = Parser.init({
      locateFile: (name: string) => path.join(baseDir || __dirname, name), // loads dist/tree-sitter.wasm
    }).catch((e: unknown) => {
      initPromise = null; // allow retry on next call
      throw e;
    });
  }
  return initPromise;
}

async function loadLanguage(langName: string, sourceDirectory?: string) {
  const { Language } = require("web-tree-sitter"); // <-- same instance
  const baseDir = sourceDirectory || __dirname;
  const wasmPath = path.join(baseDir, `tree-sitter-${langName}.wasm`);
  return await Language.load(wasmPath); // loads dist/tree-sitter-<lang>.wasm
}

export async function loadRequiredLanguageParsers(
  filesToParse: string[],
  sourceDirectory?: string
) {
  const { Parser, Query } = require("web-tree-sitter"); // <-- same instance

  // Always await init BEFORE any new Parser()
  await ensureTreeSitterInitialized(sourceDirectory);

  const extensionsToLoad = new Set(
    filesToParse.map((f) => path.extname(f).toLowerCase().slice(1))
  );
  const parsers: LanguageParser = {};

  for (const ext of extensionsToLoad) {
    let language: LanguageT;
    let query: QueryT;
    let key = ext;

    switch (ext) {
      case "js":
      case "jsx":
      case "json":
        language = await loadLanguage("javascript", sourceDirectory);
        query = new Query(language, javascriptQuery);
        break;
      case "ts":
        language = await loadLanguage("typescript", sourceDirectory);
        query = new Query(language, typescriptQuery);
        break;
      case "tsx":
        language = await loadLanguage("tsx", sourceDirectory);
        query = new Query(language, tsxQuery);
        break;
      case "py":
        language = await loadLanguage("python", sourceDirectory);
        query = new Query(language, pythonQuery);
        break;
      default:
        throw new Error(`Unsupported language: ${ext}`);
    }

    const parser = new Parser();
    parser.setLanguage(language);
    parsers[key] = { parser, query };
  }

  return parsers;
}
