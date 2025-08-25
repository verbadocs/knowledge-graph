import { DirectoryScanner as DirectoryScannerLite } from "./DirectoryScanner";
import {
  CodeBlock,
  ICodeParser,
  IEmbedder,
  IDirectoryScanner,
  IVectorStore,
} from "../interfaces";

const DEFAULT_BATCH = 128;
const MAX_RETRIES = 3;

export class DirectoryScannerPro implements IDirectoryScanner {
  private lite: DirectoryScannerLite;

  constructor(
    private readonly codeParser: ICodeParser,
    private readonly embedder: IEmbedder,
    private readonly vector: IVectorStore,
    private readonly options?: {
      batchSize?: number;
      concurrency?: number;
      extraIgnore?: string[];
      retryMs?: number;
    }
  ) {
    this.lite = new DirectoryScannerLite(this.codeParser, {
      concurrency: options?.concurrency ?? 8,
      extraIgnore: options?.extraIgnore,
    } as any);
  }

  async scanDirectory(rootDir: string) {
    const res = await this.lite.scanDirectory(rootDir);
    if (res.blocks.length === 0) return res;

    const B = Math.max(1, this.options?.batchSize ?? DEFAULT_BATCH);
    const retryMs = this.options?.retryMs ?? 500;

    for (let i = 0; i < res.blocks.length; i += B) {
      const slice = res.blocks.slice(i, i + B);
      const texts = slice.map((b) => b.content.trim());

      // embeddings with retries
      let embeddings: number[][];
      for (let attempt = 1; ; attempt++) {
        try {
          embeddings = (await this.embedder.createEmbeddings(texts)).embeddings;
          break;
        } catch (e) {
          if (attempt >= MAX_RETRIES) throw e;
          await new Promise((r) => setTimeout(r, retryMs * attempt));
        }
      }

      const points = slice.map((b, j) => ({
        id: b.segmentHash, // deterministic id
        vector: embeddings![j], // embedding for that chunk
        payload: {
          filePath: b.file_path,
          startLine: b.start_line,
          endLine: b.end_line,
          segmentHash: b.segmentHash,
          type: b.type,
          identifier: b.identifier,
          // Store full content as document field separately, not in metadata
          document: b.content,
        },
      }));

      // upsert with retries
      for (let attempt = 1; ; attempt++) {
        try {
          await this.vector.upsertPoints(points);
          break;
        } catch (e) {
          if (attempt >= MAX_RETRIES) throw e;
          await new Promise((r) => setTimeout(r, retryMs * attempt));
        }
      }
    }

    return res;
  }
}
