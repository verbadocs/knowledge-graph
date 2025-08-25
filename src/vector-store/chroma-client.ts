// pnpm add chromadb
import path from "path";
import {
  ChromaClient,
  CloudClient,
  type Collection,
  IncludeEnum,
  type Where,
} from "chromadb";
import { IVectorStore } from "../interfaces";

type VectorPoint = { id: string; vector: number[]; payload: any };

type ChromaOptions = {
  // Choose ONE of the following connection modes:
  // Cloud
  apiKey?: string;
  tenant?: string;
  database?: string;

  // Self-hosted
  host?: string;
  port?: number;
  ssl?: boolean;

  // Common
  collection: string;
  space?: "cosine" | "l2" | "ip";
  dimension?: number; // informational; not enforced by Chroma
};

type UpsertItem = {
  id: string;
  embedding: number[];
  metadata: Record<string, any>;
  document?: string; // optional text
  uri?: string; // optional uri
};

export class ChromaVectorStore implements IVectorStore {
  private rootDir: string;
  private opts: ChromaOptions;
  private client!: ChromaClient;
  private collection!: Collection;

  constructor(rootDir: string, opts: ChromaOptions) {
    this.rootDir = path.resolve(rootDir);
    this.opts = opts;
  }

  async initialize(): Promise<boolean> {
    this.client = this.opts.apiKey
      ? new CloudClient({
          apiKey: this.opts.apiKey,
          tenant: this.opts.tenant,
          database: this.opts.database,
        })
      : new ChromaClient({
          host: this.opts.host!,
          port: this.opts.port ?? 8000,
          ssl: !!this.opts.ssl,
        });

    this.collection = await this.client.getOrCreateCollection({
      name: this.opts.collection,
      configuration: { hnsw: { space: this.opts.space ?? "cosine" } },
      metadata: {
        source: "verba",
        rootDir: this.rootDir,
        dim: this.opts.dimension ?? null,
      },
      embeddingFunction: null, // <- prevents default EF (and the onnxruntime dep)
    });

    console.log("FACTS");
    console.log(this.collection);

    return true;
  }

  async collectionExists(): Promise<boolean> {
    try {
      await this.client.getCollection({ name: this.opts.collection });
      return true;
    } catch {
      return false;
    }
  }

  async deleteCollection(): Promise<void> {
    await this.client.deleteCollection({ name: this.opts.collection });
  }

  async clearCollection(): Promise<void> {
    // fastest: drop & recreate
    await this.deleteCollection().catch(() => {});
    await this.initialize();
  }

  async upsertPoints(points: VectorPoint[]): Promise<void> {
    if (!points.length) return;

    const ids = points.map((p) => p.id);
    const embeddings = points.map((p) => p.vector);
    
    // Extract documents and URIs from payload, and create clean metadata without them
    const metadatas = points.map((p) => {
      const { document, uri, ...cleanPayload } = p.payload;
      return cleanPayload;
    });

    // Optional doc/uri: only include if ALL records provide the field,
    // because Chroma requires arrays to match ids length when supplied.
    const allDocs = points.every(
      (p) => typeof p.payload?.document === "string"
    );
    const allUris = points.every((p) => typeof p.payload?.uri === "string");

    const args: Parameters<typeof this.collection.upsert>[0] = {
      ids,
      embeddings,
      metadatas,
      ...(allDocs
        ? { documents: points.map((p) => p.payload.document as string) }
        : {}),
      ...(allUris ? { uris: points.map((p) => p.payload.uri as string) } : {}),
    };

    await this.collection.upsert(args);
  }

  async deletePointsByFilePath(filePath: string): Promise<void> {
    await this.collection.delete({ where: { file_path: filePath } as Where });
  }

  async deletePointsByMultipleFilePaths(filePaths: string[]): Promise<void> {
    if (!filePaths.length) return;
    await this.collection.delete({
      where: { file_path: { $in: filePaths } } as Where,
    });
  }

  async search(params: {
    queryEmbedding: number[];
    topK: number;
    where?: Record<string, any>;
    includeEmbeddings?: boolean;
  }): Promise<
    Array<{
      id: string;
      distance: number | null;
      metadata?: Record<string, any> | null;
      document?: string | null;
      embedding?: number[] | null;
    }>
  > {
    const include = [
      IncludeEnum.distances,
      IncludeEnum.metadatas,
      IncludeEnum.documents,
    ] as any[];

    if (params.includeEmbeddings) include.push(IncludeEnum.embeddings);

    const res = await this.collection.query({
      queryEmbeddings: [params.queryEmbedding],
      nResults: params.topK,
      where: (params.where ?? undefined) as Where | undefined,
      include,
    });

    // Flatten to a simple array of results (first query only)
    const rows = res.rows()[0] ?? [];
    return rows.map((r) => ({
      id: r.id,
      distance: r.distance ?? null, // smaller is closer for cosine/l2
      metadata: r.metadata ?? null,
      document: r.document ?? null,
      embedding: r.embedding ?? null,
    }));
  }
}
