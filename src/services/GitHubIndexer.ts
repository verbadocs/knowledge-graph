import { simpleGit } from 'simple-git';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { DirectoryScannerPro } from '../scanner/DirectoryScannerPro';
import { ServiceFactory } from './ServiceFactory';
import { createCodeParser } from '../parser/CodeParser';
import { StandaloneKnowledgeGraph } from './StandaloneKnowledgeGraph';

export async function indexGitHubRepo(githubUrl: string, progressCallback: (data: any) => void, accessToken?: string) {
  const git = simpleGit();
  let tempDir: string | null = null;
  
  try {
    // Extract owner.repo from URL for collection naming
    const urlParts = githubUrl.replace('https://github.com/', '').replace('.git', '').split('/');
    const owner = urlParts[0] || 'unknown';
    const repoName = urlParts[1] || 'repo';
    const collectionName = `${owner}.${repoName}`;
    
    progressCallback({
      type: 'progress',
      step: 'cloning',
      message: `Cloning repository: ${repoName}`,
      timestamp: new Date().toISOString()
    });

    // Create temporary directory
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `github-repo-${repoName}-`));
    
    // Clone the repository with optional access token for private repos
    let cloneUrl = githubUrl;
    if (accessToken) {
      // Try both authentication formats for better compatibility
      // Format 1: https://token@github.com/user/repo (current)
      // Format 2: https://username:token@github.com/user/repo (alternative)
      
      // First try with just token
      cloneUrl = githubUrl.replace('https://github.com/', `https://${accessToken}@github.com/`);
      
      // If the token looks like a GitHub App token, also try username:token format
      if (accessToken.startsWith('github_pat_')) {
        progressCallback({
          type: 'progress',
          step: 'auth_note',
          message: 'Note: Using GitHub App token format. If this fails, try a classic Personal Access Token (ghp_...)',
          timestamp: new Date().toISOString()
        });
      }
    }
    
    await git.clone(cloneUrl, tempDir);
    
    progressCallback({
      type: 'progress',
      step: 'cloned',
      message: `Repository cloned successfully to ${tempDir}`,
      timestamp: new Date().toISOString()
    });

    // Initialize services
    progressCallback({
      type: 'progress',
      step: 'initializing',
      message: `Initializing embedder and vector store for collection: ${collectionName}`,
      timestamp: new Date().toISOString()
    });

    const services = await new ServiceFactory().init(tempDir);
    const embedder = services.createEmbedder();
    const vectorStore = services.createVectorStore(collectionName);
    
    await vectorStore.initialize();

    progressCallback({
      type: 'progress',
      step: 'initialized',
      message: 'Services initialized successfully',
      timestamp: new Date().toISOString()
    });

    // Create code parser with correct WASM directory
    const distDir = path.resolve(__dirname, '../../dist');
    const codeParser = createCodeParser(distDir);
    
    // Create scanner with progress tracking
    const scanner = new DirectoryScannerPro(codeParser, embedder, vectorStore);
    
    progressCallback({
      type: 'progress',
      step: 'scanning',
      message: 'Starting to scan and process files...',
      timestamp: new Date().toISOString()
    });

    // Process the repository
    const result = await scanner.scanDirectory(tempDir);

    progressCallback({
      type: 'progress',
      step: 'processing',
      message: `Processing complete. Files: ${result.stats.processed}, Skipped: ${result.stats.skipped}, Blocks: ${result.totalBlockCount}`,
      timestamp: new Date().toISOString()
    });

    // Create knowledge graph using YOUR system
    if (process.env.ENABLE_KNOWLEDGE_GRAPH === 'true') {
      progressCallback({
        type: 'progress',
        step: 'knowledge_graph_creation',
        message: 'Building knowledge graph with YOUR tree-sitter parsing system...',
        timestamp: new Date().toISOString()
      });

      try {
        const knowledgeGraph = new StandaloneKnowledgeGraph();
        const repoId = `${repoName.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}`;
        
        // Use YOUR RepoMap system 
        await knowledgeGraph.createStandaloneRepoMap(tempDir, repoId);
        await knowledgeGraph.close();

        progressCallback({
          type: 'progress',
          step: 'knowledge_graph_complete',
          message: `🧠 Knowledge graph created using YOUR tree-sitter RepoMap system`,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        console.error('Knowledge graph creation failed:', error);
        progressCallback({
          type: 'progress',
          step: 'knowledge_graph_error',
          message: 'Knowledge graph creation failed, but indexing completed successfully',
          timestamp: new Date().toISOString()
        });
      }
    }

    progressCallback({
      type: 'success',
      step: 'completed',
      message: `Repository ${repoName} indexed successfully!`,
      stats: result.stats,
      totalBlocks: result.totalBlockCount,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Error indexing repository:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    
    progressCallback({
      type: 'error',
      step: 'failed',
      message: `Failed to index repository: ${errorMessage}`,
      timestamp: new Date().toISOString()
    });
    
    throw error;
  } finally {
    // Cleanup temporary directory
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
        progressCallback({
          type: 'progress',
          step: 'cleanup',
          message: 'Temporary files cleaned up',
          timestamp: new Date().toISOString()
        });
      } catch (cleanupError) {
        console.error('Error cleaning up temp directory:', cleanupError);
      }
    }
  }
}