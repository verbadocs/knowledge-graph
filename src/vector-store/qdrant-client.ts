import { IVectorStore } from "../interfaces";

export class QdrantVectorStore implements IVectorStore {
  constructor(
    private rootDir: string,
    private baseUrl: string, // e.g. http://localhost:6333
    private vectorSize: number, // must match your embedder dimension
    private apiKey?: string
  ) {
    this.collection = 'code_blocks';
  }

  private collection: string;

  private headers() {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (this.apiKey) h["api-key"] = this.apiKey;
    return h;
  }

  async initialize(): Promise<boolean> {
    await this.ensureCollection();
    return true;
  }

  private async ensureCollection() {
    const url = `${this.baseUrl}/collections/${this.collection}`;
    const info = await fetch(url, { headers: this.headers() });
    if (info.ok) return;
    const create = await fetch(url, {
      method: "PUT",
      headers: this.headers(),
      body: JSON.stringify({
        vectors: { size: this.vectorSize, distance: "Cosine" },
      }),
    });
    if (!create.ok) {
      const t = await create.text().catch(() => "");
      throw new Error(`Qdrant create failed: ${create.status} ${t}`);
    }
  }

  async collectionExists(): Promise<boolean> {
    try {
      const url = `${this.baseUrl}/collections/${this.collection}`;
      const res = await fetch(url, { headers: this.headers() });
      return res.ok;
    } catch {
      return false;
    }
  }

  async deleteCollection(): Promise<void> {
    const url = `${this.baseUrl}/collections/${this.collection}`;
    await fetch(url, { method: "DELETE", headers: this.headers() });
  }

  async clearCollection(): Promise<void> {
    await this.deleteCollection();
    await this.initialize();
  }

  async upsertPoints(points: { id: string; vector: number[]; payload: any }[]) {
    await this.ensureCollection();
    const url = `${this.baseUrl}/collections/${this.collection}/points?wait=true`;
    const res = await fetch(url, {
      method: "PUT",
      headers: this.headers(),
      body: JSON.stringify({ points }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`Qdrant upsert failed: ${res.status} ${t}`);
    }
  }

  async deletePointsByFilePath(filePath: string): Promise<void> {
    const url = `${this.baseUrl}/collections/${this.collection}/points/delete?wait=true`;
    await fetch(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        filter: {
          must: [{ key: "file_path", match: { value: filePath } }]
        }
      }),
    });
  }

  async deletePointsByMultipleFilePaths(filePaths: string[]): Promise<void> {
    if (!filePaths.length) return;
    const url = `${this.baseUrl}/collections/${this.collection}/points/delete?wait=true`;
    await fetch(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        filter: {
          must: [{ key: "file_path", match: { any: filePaths } }]
        }
      }),
    });
  }

  async search(params: {
    queryEmbedding: number[];
    topK: number;
    where?: Record<string, any>;
    includeEmbeddings?: boolean;
  }): Promise<Array<{
    id: string;
    distance: number | null;
    metadata?: Record<string, any> | null;
    document?: string | null;
    embedding?: number[] | null;
  }>> {
    const url = `${this.baseUrl}/collections/${this.collection}/points/search`;
    const body: any = {
      vector: params.queryEmbedding,
      limit: params.topK,
      with_payload: true,
    };

    if (params.includeEmbeddings) {
      body.with_vector = true;
    }

    if (params.where) {
      body.filter = { must: Object.entries(params.where).map(([key, value]) => ({
        key,
        match: { value }
      })) };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`Qdrant search failed: ${res.status} ${t}`);
    }

    const data = await res.json();
    return data.result.map((item: any) => ({
      id: item.id,
      distance: item.score ?? null,
      metadata: item.payload ?? null,
      document: item.payload?.document ?? null,
      embedding: item.vector ?? null,
    }));
  }
}
