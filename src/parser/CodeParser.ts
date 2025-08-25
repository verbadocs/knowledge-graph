import { readFile } from "fs/promises";
import { createHash } from "crypto";
import * as path from "path";
// Use the correct type from web-tree-sitter and alias it as Node to match your code
import type { Node } from "web-tree-sitter";
import {
  LanguageParser,
  loadRequiredLanguageParsers,
} from "../tree-sitter/languageParser";
import { parseMarkdown } from "../tree-sitter/markdownParser";
import { ICodeParser, CodeBlock } from "../interfaces";
import {
  scannerExtensions,
  shouldUseFallbackChunking,
} from "./supported-extensions";
import {
  MAX_BLOCK_CHARS,
  MIN_BLOCK_CHARS,
  MIN_CHUNK_REMAINDER_CHARS,
  MAX_CHARS_TOLERANCE_FACTOR,
} from "../constants";

export class CodeParser implements ICodeParser {
  private loadedParsers: LanguageParser = {};
  private pendingLoads: Map<string, Promise<LanguageParser>> = new Map();
  
  constructor(private sourceDirectory?: string) {}

  async parseFile(
    filePath: string,
    options?: { content?: string; fileHash?: string }
  ): Promise<CodeBlock[]> {
    const ext = path.extname(filePath).toLowerCase();
    if (!scannerExtensions.includes(ext)) return [];

    const content = options?.content ?? (await readFile(filePath, "utf8"));
    const fileHash =
      options?.fileHash ?? createHash("sha256").update(content).digest("hex");
    return this.parseContent(filePath, content, fileHash);
  }

  private async parseContent(
    filePath: string,
    content: string,
    fileHash: string
  ): Promise<CodeBlock[]> {
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const seen = new Set<string>();

    // Markdown handled specially
    if (ext === "md" || ext === "markdown") {
      return this.parseMarkdownContent(filePath, content, fileHash, seen);
    }

    // Fallback-only extensions
    if (shouldUseFallbackChunking(`.${ext}`)) {
      return this._performFallbackChunking(filePath, content, fileHash, seen);
    }

    // Lazy-load parser for this extension (with deduped concurrent loads)
    if (!this.loadedParsers[ext]) {
      const pending =
        this.pendingLoads.get(ext) ?? loadRequiredLanguageParsers([filePath], this.sourceDirectory);
      this.pendingLoads.set(ext, pending);
      const newParsers = await pending;
      this.loadedParsers = { ...this.loadedParsers, ...newParsers };
      this.pendingLoads.delete(ext);
    }

    const language = this.loadedParsers[ext];
    if (!language) return [];

    const tree = language.parser.parse(content);
    const captures = tree ? language.query.captures(tree.rootNode) : [];
    if (captures.length === 0) {
      if (content.length >= MIN_BLOCK_CHARS)
        return this._performFallbackChunking(filePath, content, fileHash, seen);
      return [];
    }

    const results: CodeBlock[] = [];
    const queue: Node[] = captures.map((c: any) => c.node as Node);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const text = current.text as string;

      if (text.length < MIN_BLOCK_CHARS) continue;

      if (text.length > MAX_BLOCK_CHARS * MAX_CHARS_TOLERANCE_FACTOR) {
        // children is always present in SyntaxNode typings; cast once to Node[]
        const kids: Node[] = (current.children as unknown as Node[]) ?? [];
        if (kids.length > 0) {
          queue.push(...kids);
        } else {
          results.push(
            ...this._chunkLeafNodeByLines(current, filePath, fileHash, seen)
          );
        }
        continue;
      }

      const identifier =
        current.childForFieldName?.("name")?.text ||
        current.children?.find((c: any) => c?.type === "identifier")?.text ||
        null;

      const start_line = current.startPosition.row + 1;
      const end_line = current.endPosition.row + 1;
      const preview = text.slice(0, 100);
      const segmentHash = createHash("sha256")
        .update(
          `${filePath}-${start_line}-${end_line}-${text.length}-${preview}`
        )
        .digest("hex");

      if (!seen.has(segmentHash)) {
        seen.add(segmentHash);
        results.push({
          file_path: filePath,
          identifier,
          type: current.type,
          start_line,
          end_line,
          content: text,
          segmentHash,
          fileHash,
        });
      }
    }
    return results;
  }

  private _performFallbackChunking(
    filePath: string,
    content: string,
    fileHash: string,
    seen: Set<string>
  ): CodeBlock[] {
    const lines = content.split("\n");
    return this._chunkTextByLines(
      lines,
      filePath,
      fileHash,
      "fallback_chunk",
      seen
    );
  }

  private _chunkLeafNodeByLines(
    node: Node,
    filePath: string,
    fileHash: string,
    seen: Set<string>
  ): CodeBlock[] {
    const lines = node.text.split("\n");
    const baseStart = node.startPosition.row + 1;
    return this._chunkTextByLines(
      lines,
      filePath,
      fileHash,
      node.type,
      seen,
      baseStart
    );
  }

  private _chunkTextByLines(
    lines: string[],
    filePath: string,
    fileHash: string,
    chunkType: string,
    seen: Set<string>,
    baseStartLine = 1
  ): CodeBlock[] {
    const chunks: CodeBlock[] = [];
    let buf: string[] = [];
    let bufLen = 0;
    let chunkStartIdx = 0;
    const max = MAX_BLOCK_CHARS * MAX_CHARS_TOLERANCE_FACTOR;

    const finalize = (endIdx: number) => {
      if (bufLen >= MIN_BLOCK_CHARS && buf.length > 0) {
        const content = buf.join("\n");
        const start = baseStartLine + chunkStartIdx;
        const end = baseStartLine + endIdx;
        const preview = content.slice(0, 100);
        const hash = createHash("sha256")
          .update(`${filePath}-${start}-${end}-${content.length}-${preview}`)
          .digest("hex");
        if (!seen.has(hash)) {
          seen.add(hash);
          chunks.push({
            file_path: filePath,
            identifier: null,
            type: chunkType,
            start_line: start,
            end_line: end,
            content,
            segmentHash: hash,
            fileHash,
          });
        }
      }
      buf = [];
      bufLen = 0;
      chunkStartIdx = endIdx + 1;
    };

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const lnLen = ln.length + (i < lines.length - 1 ? 1 : 0);
      if (bufLen > 0 && bufLen + lnLen > max) {
        // re-balance if tail would be tiny
        let splitIdx = i - 1;
        let remainder = 0;
        for (let j = i; j < lines.length; j++)
          remainder += lines[j].length + (j < lines.length - 1 ? 1 : 0);
        if (
          bufLen >= MIN_BLOCK_CHARS &&
          remainder < MIN_CHUNK_REMAINDER_CHARS &&
          buf.length > 1
        ) {
          for (let k = i - 2; k >= chunkStartIdx; k--) {
            const left =
              lines.slice(chunkStartIdx, k + 1).join("\n").length + 1;
            const right = lines.slice(k + 1).join("\n").length + 1;
            if (left >= MIN_BLOCK_CHARS && right >= MIN_CHUNK_REMAINDER_CHARS) {
              splitIdx = k;
              break;
            }
          }
        }
        finalize(splitIdx);
        buf.push(ln);
        bufLen += lnLen;
      } else {
        buf.push(ln);
        bufLen += lnLen;
      }
    }
    if (buf.length > 0) finalize(lines.length - 1);
    return chunks;
  }

  private parseMarkdownContent(
    filePath: string,
    content: string,
    fileHash: string,
    seen: Set<string>
  ): CodeBlock[] {
    // minimal MD handling
    const lines = content.split("\n");
    const needChunk =
      content.length > MAX_BLOCK_CHARS * MAX_CHARS_TOLERANCE_FACTOR ||
      lines.some(
        (l) => l.length > MAX_BLOCK_CHARS * MAX_CHARS_TOLERANCE_FACTOR
      );

    if (needChunk)
      return this._chunkTextByLines(
        lines,
        filePath,
        fileHash,
        "markdown_content",
        seen,
        1
      );
    if (content.trim().length < MIN_BLOCK_CHARS) return [];

    const preview = content.slice(0, 100);
    const hash = createHash("sha256")
      .update(`${filePath}-1-${lines.length}-${content.length}-${preview}`)
      .digest("hex");
    return [
      {
        file_path: filePath,
        identifier: null,
        type: "markdown_content",
        start_line: 1,
        end_line: lines.length,
        content,
        segmentHash: hash,
        fileHash,
      },
    ];
  }
}

// Default instance for backwards compatibility
export const codeParser = new CodeParser();

// Factory function for creating instances with custom source directory
export const createCodeParser = (sourceDirectory?: string) => new CodeParser(sourceDirectory);
