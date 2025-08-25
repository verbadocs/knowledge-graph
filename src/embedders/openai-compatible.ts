import { IEmbedder } from "../interfaces";

export class OpenAICompatibleEmbedder implements IEmbedder {
  constructor(
    private baseUrl: string, // e.g. https://api.openai.com/v1  OR your-compatible-endpoint
    private apiKey: string,
    private model: string // e.g. text-embedding-3-small
  ) {}

  async createEmbeddings(texts: string[]) {
    const url = `${this.baseUrl.replace(/\/+$/, "")}/embeddings`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: this.model, input: texts }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`Embeddings failed: ${res.status} ${t}`);
    }
    const json: any = await res.json();
    const embeddings = (json.data || []).map((d: any) => d.embedding);
    return { embeddings };
  }

  async validateConfiguration() {
    if (!this.baseUrl || !this.apiKey || !this.model) {
      return { valid: false, error: "Missing baseUrl/apiKey/model" };
    }
    return { valid: true };
  }
}
