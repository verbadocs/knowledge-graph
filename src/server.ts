import express from 'express';
import cors from 'cors';
import path from 'path';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config({ path: '.env.local' });
dotenv.config(); // fallback to .env
import { indexGitHubRepo } from './services/GitHubIndexer';
import { queryRepository } from './services/RepositoryQueryService';
import { ServiceFactory } from './services/ServiceFactory';
import { StandaloneKnowledgeGraph } from './services/StandaloneKnowledgeGraph';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// WebSocket connections for progress updates
const clients = new Set<any>();

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.on('close', () => {
    clients.delete(ws);
  });
});

// Broadcast progress to all connected clients
export function broadcastProgress(data: any) {
  clients.forEach(client => {
    if (client.readyState === 1) { // OPEN
      client.send(JSON.stringify(data));
    }
  });
}

// API Routes
app.post('/api/index-repo', async (req, res) => {
  try {
    const { githubUrl, accessToken } = req.body;
    
    if (!githubUrl) {
      return res.status(400).json({ error: 'GitHub URL is required' });
    }

    // Validate GitHub URL format
    const githubUrlRegex = /^https:\/\/github\.com\/[^\/]+\/[^\/]+$/;
    if (!githubUrlRegex.test(githubUrl)) {
      return res.status(400).json({ error: 'Invalid GitHub URL format' });
    }

    // Start indexing in background
    res.json({ message: 'Indexing started', status: 'started' });
    
    // Run indexing process
    indexGitHubRepo(githubUrl, broadcastProgress, accessToken).catch(error => {
      broadcastProgress({
        type: 'error',
        message: error.message,
        timestamp: new Date().toISOString()
      });
    });

  } catch (error) {
    console.error('Error starting indexing:', error);
    res.status(500).json({ error: 'Failed to start indexing process' });
  }
});

app.post('/api/query', async (req, res) => {
  try {
    const { question, enhanced = false } = req.body;
    
    if (!question) {
      return res.status(400).json({ error: 'Question is required' });
    }

    let result;
    
    if (enhanced && process.env.ENABLE_KNOWLEDGE_GRAPH === 'true') {
      // Use YOUR RepoMap knowledge graph system
      const knowledgeGraph = new StandaloneKnowledgeGraph();
      // Find the most recent repository dynamically
      const repoId = await knowledgeGraph.getLatestRepoId();
      if (!repoId) {
        throw new Error('No repositories found in knowledge graph');
      }
      result = await knowledgeGraph.queryKnowledgeGraph(question, repoId);
      await knowledgeGraph.close();
    } else {
      // Use standard ChromaDB query
      result = await queryRepository(question);
    }

    res.json(result);

  } catch (error) {
    console.error('Error processing query:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    res.status(500).json({ error: `Failed to process query: ${errorMessage}` });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/status', async (req, res) => {
  try {
    const workspaceRoot = process.cwd();
    const services = await new ServiceFactory().init(workspaceRoot);
    const vectorStore = services.createVectorStore();
    
    await vectorStore.initialize();
    const hasData = await vectorStore.collectionExists();
    
    res.json({ 
      hasIndexedRepositories: hasData,
      timestamp: new Date().toISOString() 
    });
  } catch (error) {
    res.json({ 
      hasIndexedRepositories: false,
      timestamp: new Date().toISOString() 
    });
  }
});

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});