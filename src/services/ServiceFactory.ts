import path from "path";
import { getEnvFrom as getEnv } from "../config/env";
import { IEmbedder, IVectorStore } from "../interfaces";
import { OpenAiEmbedder } from "../embedders/openai";
import { OpenAICompatibleEmbedder } from "../embedders/openai-compatible";
import { ChromaVectorStore } from "../vector-store/chroma-client";
import { QdrantVectorStore } from "../vector-store/qdrant-client";

export class ServiceFactory {
  private rootDir!: string;
  private env!: ReturnType<typeof getEnv>;

  async init(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    this.env = getEnv(this.rootDir);
    return this;
  }

  createEmbedder(): IEmbedder {
    const { provider, modelId } = this.env;

    if (provider === "openai") {
      return new OpenAiEmbedder(this.env.openai.apiKey!, modelId);
    }

    return new OpenAICompatibleEmbedder(
      this.env.openaiCompatible.baseUrl,
      this.env.openaiCompatible.apiKey!,
      modelId
    );
  }

  createVectorStore(collectionNameOverride?: string): IVectorStore {
    const { vectorDb, qdrant, chroma, resolvedModelDimension } = this.env;
    if (vectorDb === "chroma" && chroma) {
      const collectionName = collectionNameOverride || chroma.collection;
      if (!collectionName) {
        throw new Error("Collection name must be provided either via environment (CHROMA_COLLECTION) or as a parameter");
      }
      
      return new ChromaVectorStore(this.rootDir, {
        apiKey: chroma.apiKey, // if using Cloud
        tenant: chroma.tenant,
        database: chroma.database,
        host: chroma.host, // if self-hosted
        port: chroma.port,
        ssl: chroma.ssl,
        collection: collectionName,
        space: chroma.space ?? "cosine",
        dimension: resolvedModelDimension,
      }) as unknown as IVectorStore;
    }
    if ((vectorDb === "qdrant" || !vectorDb) && qdrant?.url) {
      return new QdrantVectorStore(
        this.rootDir,
        qdrant.url,
        resolvedModelDimension,
        qdrant.apiKey
      );
    }
    return {
      async upsertPoints() {},
      async deletePointsByFilePath() {},
      async deletePointsByMultipleFilePaths() {},
      async search() {
        return [];
      },
      async clearCollection() {},
      async deleteCollection() {},
      async collectionExists() {
        return false;
      },
      async initialize() {
        return false;
      },
    } as unknown as IVectorStore;
  }

  getResolvedModelDimension() {
    return this.env.resolvedModelDimension;
  }
}
