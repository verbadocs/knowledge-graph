import fs from "fs";
import path from "path";
import { config as dotenvConfig } from "dotenv";
import dotenvExpand from "dotenv-expand";
import { z } from "zod";

export function findNearestEnvRoot(startDir: string): string | null {
  let dir = path.resolve(startDir);
  const root = path.parse(dir).root;

  while (true) {
    if (
      fs.existsSync(path.join(dir, ".env")) ||
      fs.existsSync(path.join(dir, "package.json")) ||
      fs.existsSync(path.join(dir, ".git"))
    ) {
      return dir;
    }
    if (dir === root) return null;
    dir = path.dirname(dir);
  }
}

function tryLoadEnv(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const r = dotenvConfig({ path: filePath, override: true });
  if (r.parsed) {
    for (const [k, v] of Object.entries(r.parsed)) {
      // simple ${VAR} expansion
      process.env[k] = String(v).replace(
        /\$\{([^}]+)\}/g,
        (_, n) => process.env[n] ?? ""
      );
    }
  }
}

export function loadEnvLayered(rootDir: string) {
  const env = process.env.NODE_ENV || "development";
  const candidates = [
    path.join(rootDir, ".env"),
    path.join(rootDir, ".env.local"),
    path.join(rootDir, `.env.${env}`),
    path.join(rootDir, `.env.${env}.local`),
  ];
  for (const p of candidates) tryLoadEnv(p);
}
// --------- Validation ---------
const ProviderEnum = z.enum(["openai", "openai-compatible"]);
const VectorDbEnum = z.enum(["qdrant", "chroma", "none"]).default("none");

const RawEnv = z
  .object({
    // Core
    EMBEDDER_PROVIDER: ProviderEnum.default("openai-compatible"),
    MODEL_ID: z.string().default("text-embedding-3-small"),
    MODEL_DIM: z.string().optional(),

    // OpenAI native
    OPENAI_API_KEY: z.string().optional(),

    // OpenAI-compatible
    OPENAI_COMPATIBLE_BASE_URL: z.string().optional(),
    OPENAI_COMPATIBLE_API_KEY: z.string().optional(),

    // Vector DB selector
    VECTOR_DB: VectorDbEnum.optional(),

    // Qdrant
    QDRANT_URL: z.string().optional(),
    QDRANT_API_KEY: z.string().optional(),

    // Chroma (Cloud or self-hosted)
    CHROMA_API_KEY: z.string().optional(), // Cloud
    CHROMA_TENANT: z.string().optional(), // Cloud
    CHROMA_DATABASE: z.string().optional(), // Cloud
    CHROMA_HOST: z.string().optional(), // Self-hosted
    CHROMA_PORT: z.string().optional(), // Self-hosted (coerced to number)
    CHROMA_SSL: z.string().optional(), // "true"/"false"
    CHROMA_COLLECTION: z.string().optional(),
    CHROMA_SPACE: z.enum(["cosine", "l2", "ip"]).optional(),
  })
  .transform((v) => {
    // Coerce MODEL_DIM
    const dim =
      v.MODEL_DIM && v.MODEL_DIM.trim().length
        ? Number(v.MODEL_DIM)
        : undefined;
    if (Number.isNaN(dim as any)) throw new Error("MODEL_DIM must be numeric");

    const provider = v.EMBEDDER_PROVIDER;
    const modelId = v.MODEL_ID;

    const compatBase = v.OPENAI_COMPATIBLE_BASE_URL?.trim().length
      ? v.OPENAI_COMPATIBLE_BASE_URL
      : "https://api.openai.com/v1";

    // Determine vector DB (explicit wins; else infer)
    const vectorDb: z.infer<typeof VectorDbEnum> =
      v.VECTOR_DB ??
      (v.QDRANT_URL ? "qdrant" : (v.CHROMA_COLLECTION || v.CHROMA_API_KEY || v.CHROMA_HOST) ? "chroma" : "none");

    const chromaPort = v.CHROMA_PORT ? Number(v.CHROMA_PORT) : undefined;
    if (v.CHROMA_PORT && Number.isNaN(chromaPort)) {
      throw new Error("CHROMA_PORT must be numeric");
    }
    const chromaSsl = v.CHROMA_SSL === "true";

    return {
      provider,
      modelId,
      modelDimension: dim, // may be undefined; resolved later

      openai: { apiKey: v.OPENAI_API_KEY },
      openaiCompatible: {
        baseUrl: compatBase,
        apiKey: v.OPENAI_COMPATIBLE_API_KEY,
      },

      vectorDb, // "qdrant" | "chroma" | "none"

      qdrant: v.QDRANT_URL
        ? { url: v.QDRANT_URL, apiKey: v.QDRANT_API_KEY }
        : undefined,

      chroma: (v.CHROMA_COLLECTION || v.CHROMA_API_KEY || v.CHROMA_HOST)
        ? {
            // Cloud (use these if provided)
            apiKey: v.CHROMA_API_KEY,
            tenant: v.CHROMA_TENANT,
            database: v.CHROMA_DATABASE,
            // Self-hosted (use these if provided)
            host: v.CHROMA_HOST,
            port: chromaPort,
            ssl: chromaSsl,
            // Common
            collection: v.CHROMA_COLLECTION, // This can now be undefined
            space: v.CHROMA_SPACE ?? "cosine",
          }
        : undefined,
    };
  });

export type ResolvedEnv = z.infer<typeof RawEnv> & {
  resolvedModelDimension: number;
};

const KNOWN_MODEL_DIMS: Record<string, number> = {
  "text-embedding-3-small": 1536,
  "text-embedding-3-large": 3072,
  "text-embedding-ada-002": 1536,
};

function resolveModelDimension(modelId: string, explicit?: number) {
  if (explicit && explicit > 0) return explicit;
  if (KNOWN_MODEL_DIMS[modelId] != null) return KNOWN_MODEL_DIMS[modelId];
  return 1536;
}

export function getEnvFrom(startDir: string): ResolvedEnv {
  const envRoot = findNearestEnvRoot(startDir) || process.cwd();
  loadEnvLayered(envRoot);
  if (envRoot !== process.cwd()) loadEnvLayered(process.cwd());

  const parsed = RawEnv.parse(process.env);

  // Embedder keys
  if (parsed.provider === "openai") {
    if (!parsed.openai.apiKey)
      throw new Error(
        "OPENAI_API_KEY is required when EMBEDDER_PROVIDER=openai"
      );
  } else {
    if (!parsed.openaiCompatible.apiKey)
      throw new Error(
        "OPENAI_COMPATIBLE_API_KEY is required when EMBEDDER_PROVIDER=openai-compatible"
      );
  }

  // Vector DB validation
  if (parsed.vectorDb === "qdrant") {
    if (!parsed.qdrant?.url)
      throw new Error("QDRANT_URL is required when VECTOR_DB=qdrant");
  }
  if (parsed.vectorDb === "chroma") {
    const c = parsed.chroma;
    if (!c) {
      throw new Error("Chroma configuration is required when VECTOR_DB=chroma");
    }
    const hasCloud = !!(c.apiKey && c.tenant && c.database);
    const hasSelfHosted = !!c.host; // port/ssl optional
    if (!hasCloud && !hasSelfHosted) {
      throw new Error(
        "Configure Chroma Cloud (CHROMA_API_KEY, CHROMA_TENANT, CHROMA_DATABASE) or self-hosted (CHROMA_HOST[, CHROMA_PORT, CHROMA_SSL])"
      );
    }
    // Note: collection name is now optional and can be provided dynamically
  }

  const resolvedModelDimension = resolveModelDimension(
    parsed.modelId,
    (parsed as any).modelDimension
  );
  return { ...parsed, resolvedModelDimension };
}
