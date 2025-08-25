export type EmbedderProvider = "openai" | "openai-compatible";

export type CodeIndexConfig = {
  embedderProvider: EmbedderProvider;
  modelId: string;
  modelDimension: number; // MUST match your model
  // openai:
  openaiApiKey?: string;
  // openai-compatible:
  baseUrl?: string;
  apiKey?: string;

  // qdrant:
  qdrantUrl?: string; // if missing, Pro mode will throw unless you run --dry-run
  qdrantCollection?: string; // default "code_blocks"
};

export function loadConfigFromEnv(): CodeIndexConfig {
  return {
    embedderProvider:
      (process.env.EMBEDDER_PROVIDER as EmbedderProvider) ||
      "openai-compatible",
    modelId: process.env.EMBED_MODEL_ID || "text-embedding-3-small",
    modelDimension: Number(process.env.EMBED_DIM || 1536),
    openaiApiKey: process.env.OPENAI_API_KEY,
    baseUrl: process.env.OA_BASE_URL || "https://api.openai.com/v1",
    apiKey: process.env.OA_API_KEY || process.env.OPENAI_API_KEY,
    qdrantUrl: process.env.QDRANT_URL,
    qdrantCollection: process.env.QDRANT_COLLECTION || "code_blocks",
  };
}
