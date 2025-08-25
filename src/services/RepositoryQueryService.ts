import path from "path";
import { ServiceFactory } from "./ServiceFactory";

export interface QueryResult {
  answer: string;
  sources: Array<{
    file_path: string;
    content: string;
    line_start?: number;
    line_end?: number;
    relevance_score: number;
  }>;
  query: string;
  timestamp: string;
}

export async function queryRepository(question: string, collectionName?: string): Promise<QueryResult> {
  // Initialize services for current working directory
  const workspaceRoot = process.cwd();
  const services = await new ServiceFactory().init(workspaceRoot);

  // Get embedder and vector store (with optional collection override)
  const embedder = services.createEmbedder();
  const vectorStore = services.createVectorStore(collectionName);

  // Initialize vector store if needed
  await vectorStore.initialize();

  // Check if we have any indexed data
  const hasData = await vectorStore.collectionExists();
  if (!hasData) {
    return {
      answer:
        "No indexed repositories found. Please index a repository first using the 'Index Repository' tab.",
      sources: [],
      query: question,
      timestamp: new Date().toISOString(),
    };
  }

  try {
    // Create embedding for the question
    const { embeddings } = await embedder.createEmbeddings([question]);
    const queryEmbedding = embeddings[0];

    // Search for relevant code blocks
    const searchResults = await vectorStore.search({
      queryEmbedding,
      topK: 15, // Get more results to filter through
      includeEmbeddings: false,
    });

    // Format sources with correct field names
    const sources = searchResults.map((result) => ({
      file_path: result.metadata?.filePath || "Unknown file",
      content: result.document || result.metadata?.codeChunk || "",
      line_start: result.metadata?.startLine,
      line_end: result.metadata?.endLine,
      relevance_score: 1 - (result.distance || 0), // Convert distance to relevance score
    }));

    // Generate answer using the retrieved context
    const answer = await generateAnswerWithContext(question, sources, embedder);

    return {
      answer,
      sources,
      query: question,
      timestamp: new Date().toISOString(),
    };
  } catch (error) {
    console.error("Error in queryRepository:", error);
    throw error;
  }
}

async function generateAnswerWithContext(
  question: string,
  sources: QueryResult["sources"],
  embedder: any
): Promise<string> {
  // Filter relevant sources
  const relevantSources = sources.filter((s) => s.relevance_score > 0.35);

  if (relevantSources.length === 0) {
    return `I couldn't find very relevant code for "${question}". The search returned some matches, but they don't seem closely related. Try being more specific or asking about:
    
- **Specific functions or classes** (e.g., "show me the User class")
- **Technical concepts** (e.g., "how is authentication handled")
- **File patterns** (e.g., "find API routes" or "show database models")`;
  }

  try {
    // Use OpenAI to generate intelligent answer
    const { OpenAI } = require("openai");
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    // Prepare context from code sources
    const context = relevantSources
      .slice(0, 5)
      .map((source, index) => {
        const fileName = source.file_path.split("/").pop() || source.file_path;
        return `## Source ${index + 1}: ${fileName} (${source.file_path})
Lines ${source.line_start}-${source.line_end} | Relevance: ${(
          source.relevance_score * 100
        ).toFixed(1)}%

\`\`\`
${
  source.content.length > 800
    ? source.content.substring(0, 800) + "..."
    : source.content
}
\`\`\``;
      })
      .join("\n\n");

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are an expert code analyst helping developers understand their codebase. 

Your task is to analyze the provided code snippets and answer the user's question accurately and helpfully.

Guidelines:
- Provide clear, technical explanations
- Reference specific functions, classes, and patterns you see in the code
- Include relevant code examples from the provided sources
- Use markdown formatting for better readability
- Be concise but comprehensive
- If you see architectural patterns or design decisions, explain them
- Focus on practical insights that help the developer understand their code

Format your response with:
- A clear answer to their question
- Key technical details and explanations
- Relevant code snippets with file references
- Any architectural insights or patterns you notice`,
        },
        {
          role: "user",
          content: `Question: ${question}

Here are the most relevant code snippets from the codebase:

${context}

Please analyze these code snippets and provide a comprehensive answer to the question.`,
        },
      ],
      temperature: 0.3,
      max_tokens: 1500,
    });

    return (
      completion.choices[0].message.content ||
      "I couldn't generate an analysis of the code."
    );
  } catch (error) {
    console.error("Error generating AI answer:", error);

    // Fallback to basic analysis if OpenAI fails
    const filesList = relevantSources
      .map((source, index) => {
        const fileName = source.file_path.split("/").pop() || source.file_path;
        return `${index + 1}. **${fileName}** (${(
          source.relevance_score * 100
        ).toFixed(1)}% match)\n   \`${source.file_path}\`\n   Lines ${
          source.line_start
        }-${source.line_end}`;
      })
      .join("\n\n");

    return `## 📋 Analysis for: "${question}"

Found ${
      relevantSources.length
    } relevant code sections, but I couldn't generate an AI analysis due to an error.

### 📁 **Relevant Files:**
${filesList}

### 💡 **Code Snippets:**
${relevantSources
  .slice(0, 2)
  .map((source) => {
    const fileName = source.file_path.split("/").pop();
    return `**${fileName}:**
\`\`\`
${
  source.content.length > 400
    ? source.content.substring(0, 400) + "..."
    : source.content
}
\`\`\``;
  })
  .join("\n\n")}`;
  }
}
