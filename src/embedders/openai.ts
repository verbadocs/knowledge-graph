import { OpenAICompatibleEmbedder } from "./openai-compatible";

export class OpenAiEmbedder extends OpenAICompatibleEmbedder {
  constructor(apiKey: string, model: string) {
    super("https://api.openai.com/v1", apiKey, model);
  }
}
