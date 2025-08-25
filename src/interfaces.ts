// src/interfaces.ts
export interface CodeBlock {
  file_path: string;
  identifier: string | null;
  type: string;
  start_line: number;
  end_line: number;
  content: string;
  fileHash: string;
  segmentHash: string;
}

export interface ICodeParser {
  parseFile(
    filePath: string,
    options?: { content?: string; fileHash?: string }
  ): Promise<CodeBlock[]>;
}

export interface IDirectoryScanner {
  scanDirectory(directory: string): Promise<{
    stats: { processed: number; skipped: number };
    totalBlockCount: number;
    blocks: CodeBlock[];
  }>;
}

export interface IEmbedder {
  createEmbeddings(texts: string[]): Promise<{ embeddings: number[][] }>;
  validateConfiguration?(): Promise<{ valid: boolean; error?: string }>;
}

export interface IVectorStore {
  initialize(): Promise<boolean>;
  upsertPoints(
    points: { id: string; vector: number[]; payload: any }[]
  ): Promise<void>;
  deletePointsByFilePath(filePath: string): Promise<void>;
  deletePointsByMultipleFilePaths(filePaths: string[]): Promise<void>;
  search(params: {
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
  }>>;
  clearCollection(): Promise<void>;
  deleteCollection(): Promise<void>;
  collectionExists(): Promise<boolean>;
}
