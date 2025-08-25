import { spawn } from 'child_process';
import * as neo4j from 'neo4j-driver';
import path from 'path';

export interface KnowledgeGraphResult {
  answer: string;
  sources: Array<{
    file_path: string;
    content: string;
    line_start?: number;
    line_end?: number;
    relevance_score: number;
    node_type: string;
    source_type: 'knowledge_graph';
  }>;
  query: string;
  timestamp: string;
}

export class StandaloneKnowledgeGraph {
  private driver: neo4j.Driver;

  constructor() {
    const neo4jUri = process.env.NEO4J_URI;
    const neo4jUser = process.env.NEO4J_USERNAME || process.env.NEO4J_USER;
    const neo4jPassword = process.env.NEO4J_PASSWORD;

    if (!neo4jUri || !neo4jUser || !neo4jPassword) {
      throw new Error('Neo4j credentials not provided');
    }

    this.driver = neo4j.driver(
      neo4jUri,
      neo4j.auth.basic(neo4jUser, neo4jPassword)
    );
  }

  async createStandaloneRepoMap(repoPath: string, repoId: string): Promise<void> {
    console.log('🔧 Creating knowledge graph using YOUR RepoMap logic...');

    // Create a standalone Python script that uses YOUR RepoMap logic
    const standaloneScript = `
import sys
import os
sys.path.append('${path.join(__dirname, '../knowledge-graph')}')

import logging
import networkx as nx
from neo4j import GraphDatabase
from graph_construction.parsing_repomap import RepoMap

# Minimal implementations to replace missing dependencies
class SimpleIO:
    def read_text(self, fname):
        try:
            with open(fname, "r", encoding="utf-8") as f:
                return f.read()
        except UnicodeDecodeError:
            logging.warning(f"Could not read {fname} as UTF-8. Skipping this file.")
            return ""

    def tool_error(self, message):
        logging.error(f"Error: {message}")

    def tool_output(self, message):
        logging.info(message)

class SimpleTokenCounter:
    def token_count(self, text):
        return len(text.split())

def create_knowledge_graph(repo_path, repo_id, neo4j_uri, neo4j_user, neo4j_password):
    print(f"🔧 Processing repository: {repo_path}")
    print(f"📍 Repository ID: {repo_id}")
    
    # Create RepoMap using YOUR logic
    repo_map = RepoMap(
        root=repo_path,
        verbose=True,
        main_model=SimpleTokenCounter(),
        io=SimpleIO(),
    )
    
    # Create graph using YOUR create_graph method
    nx_graph = repo_map.create_graph(repo_path)
    
    print(f"📊 Created graph with {nx_graph.number_of_nodes()} nodes")
    
    # Store in Neo4j using YOUR storage logic
    driver = GraphDatabase.driver(neo4j_uri, auth=(neo4j_user, neo4j_password))
    
    with driver.session() as session:
        # Clear existing data for this repo
        session.run("MATCH (n:NODE {repoId: $repo_id}) DETACH DELETE n", repo_id=repo_id)
        
        # Create nodes using YOUR batch processing logic
        batch_size = 1000
        node_count = nx_graph.number_of_nodes()
        
        for i in range(0, node_count, batch_size):
            batch_nodes = list(nx_graph.nodes(data=True))[i : i + batch_size]
            nodes_to_create = []

            for node_id, node_data in batch_nodes:
                # Get the node type using YOUR logic
                node_type = node_data.get("type", "UNKNOWN")
                if node_type == "UNKNOWN":
                    continue
                
                # Initialize labels with NODE
                labels = ["NODE"]
                
                # Add specific type label if it's a valid type
                if node_type in ["FILE", "CLASS", "FUNCTION", "INTERFACE"]:
                    labels.append(node_type)

                # Prepare node data using YOUR actual RepoMap structure
                processed_node = {
                    "name": node_data.get("name", node_id),
                    "file_path": node_data.get("file", ""),
                    "start_line": node_data.get("line", -1),
                    "end_line": node_data.get("end_line", -1),
                    "node_id": node_id,
                    "repoId": repo_id,
                    "type": node_type,
                    "class_name": node_data.get("class_name", ""),
                }
                
                # Add content field based on node type using YOUR RepoMap logic
                if node_type == "FILE":
                    # For FILE nodes, store the full file content
                    processed_node["content"] = node_data.get("text", "")
                else:
                    # For CLASS/FUNCTION/INTERFACE nodes, create meaningful content
                    content_parts = []
                    if node_data.get("class_name"):
                        content_parts.append(f"class {node_data.get('class_name')}")
                    content_parts.append(f"{node_type.lower()} {node_data.get('name', node_id)}")
                    processed_node["content"] = " ".join(content_parts)
                
                nodes_to_create.append((labels, processed_node))
            
            # Batch create nodes
            for labels, node_data in nodes_to_create:
                label_str = ":".join(labels)
                session.run(
                    f"CREATE (n:{label_str}) SET n = $props",
                    props=node_data
                )
        
        print(f"✅ Stored {node_count} nodes in Neo4j")
        
        # Create relationships using YOUR logic
        relationship_count = 0
        for source, target, edge_data in nx_graph.edges(data=True):
            rel_type = edge_data.get("relationship", "RELATED_TO")
            session.run(
                "MATCH (a:NODE {node_id: $source, repoId: $repo_id}) "
                "MATCH (b:NODE {node_id: $target, repoId: $repo_id}) "
                f"CREATE (a)-[r:{rel_type}]->(b) "
                "SET r = $props",
                source=source, target=target, repo_id=repo_id, props=edge_data
            )
            relationship_count += 1
        
        print(f"✅ Created {relationship_count} relationships")
    
    driver.close()
    print("🎉 Knowledge graph creation completed!")

if __name__ == "__main__":
    repo_path = sys.argv[1]
    repo_id = sys.argv[2] 
    neo4j_uri = sys.argv[3]
    neo4j_user = sys.argv[4]
    neo4j_password = sys.argv[5]
    
    create_knowledge_graph(repo_path, repo_id, neo4j_uri, neo4j_user, neo4j_password)
`;

    // Write the standalone script
    const scriptPath = path.join(__dirname, 'standalone_repomap.py');
    require('fs').writeFileSync(scriptPath, standaloneScript);

    // Run the Python script with YOUR RepoMap logic
    return new Promise((resolve, reject) => {
      const pythonProcess = spawn('python3', [
        scriptPath,
        repoPath,
        repoId,
        process.env.NEO4J_URI!,
        process.env.NEO4J_USERNAME || process.env.NEO4J_USER!,
        process.env.NEO4J_PASSWORD!
      ]);

      let stdout = '';
      let stderr = '';

      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
        console.log('RepoMap:', data.toString().trim());
      });

      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
        console.error('RepoMap Error:', data.toString().trim());
      });

      pythonProcess.on('close', (code) => {
        // Clean up script
        require('fs').unlinkSync(scriptPath);
        
        if (code === 0) {
          console.log('✅ YOUR RepoMap knowledge graph creation completed');
          resolve();
        } else {
          console.error('❌ YOUR RepoMap knowledge graph creation failed');
          reject(new Error(`Python process exited with code ${code}: ${stderr}`));
        }
      });
    });
  }

  async queryKnowledgeGraph(query: string, repoId: string): Promise<KnowledgeGraphResult> {
    console.log('🔍 Querying YOUR knowledge graph system...');
    
    const database = process.env.NEO4J_DATABASE || 'neo4j';
    const session = this.driver.session({ database });
    
    try {

      // Query using YOUR Neo4j schema and actual RepoMap structure
      const result = await session.run(`
        MATCH (n:NODE {repoId: $repoId})
        WHERE n.content IS NOT NULL AND n.content <> ''
        WITH n, n.content as content
        WHERE content CONTAINS toLower($queryKeywords) 
           OR n.name CONTAINS toLower($queryKeywords)
           OR n.file_path CONTAINS toLower($queryKeywords)
        RETURN n.node_id as node_id,
               n.name as name,
               n.file_path as file_path,  
               n.start_line as start_line,
               n.end_line as end_line,
               n.type as type,
               n.class_name as class_name,
               content,
               1.0 as score
        ORDER BY 
          CASE 
            WHEN n.name = $queryKeywords THEN 1
            WHEN n.name CONTAINS $queryKeywords THEN 2
            WHEN content CONTAINS $queryKeywords THEN 3
            ELSE 4
          END
        LIMIT 10
      `, { repoId, queryKeywords: query.toLowerCase() });

      const sources = result.records.map(record => ({
        file_path: record.get('file_path') || '',
        content: record.get('content') || record.get('name') || '',
        line_start: record.get('start_line'),
        line_end: record.get('end_line'),
        relevance_score: record.get('score') || 1.0,
        node_type: record.get('type') || 'UNKNOWN',
        source_type: 'knowledge_graph' as const
      }));

      return {
        answer: this.generateAnswer(query, sources),
        sources,
        query,
        timestamp: new Date().toISOString()
      };

    } finally {
      await session.close();
    }
  }

  private generateAnswer(query: string, sources: any[]): string {
    let answer = `## 🧠 Knowledge Graph Analysis (using YOUR RepoMap system) for: "${query}"\n\n`;

    if (sources.length === 0) {
      answer += 'No results found in knowledge graph.\n';
      return answer;
    }

    // Group sources by type using YOUR node types
    const typeGroups = sources.reduce((acc, source) => {
      const type = source.node_type || 'UNKNOWN';
      if (!acc[type]) acc[type] = [];
      acc[type].push(source);
      return acc;
    }, {} as Record<string, any[]>);

    answer += `### 🔍 **Knowledge Graph Results (YOUR RepoMap):**\n`;
    
    // Show results by type using YOUR schema
    Object.entries(typeGroups).forEach(([type, typeSources]) => {
      answer += `\n**${type} Elements:**\n`;
      (typeSources as any[]).slice(0, 3).forEach((source: any) => {
        const fileName = source.file_path?.split('/').pop() || 'unknown';
        answer += `- \`${source.content?.substring(0, 50) || 'unnamed'}\` in ${fileName}\n`;
        if (source.content && source.content.length > 50) {
          answer += `  ${source.content.substring(0, 200)}...\n`;
        }
      });
    });

    answer += `\n### 📊 **Summary:**\n`;
    answer += `Found ${sources.length} relevant elements across ${new Set(sources.map(s => s.file_path)).size} files using YOUR RepoMap system.\n`;

    return answer;
  }

  async getLatestRepoId(): Promise<string | null> {
    const database = process.env.NEO4J_DATABASE || 'neo4j';
    const session = this.driver.session({ database });
    
    try {
      const result = await session.run(`
        MATCH (n:NODE)
        WHERE n.repoId IS NOT NULL
        RETURN n.repoId as repoId, count(n) as nodeCount
        ORDER BY nodeCount DESC
        LIMIT 1
      `);
      
      if (result.records.length > 0) {
        const repoId = result.records[0].get('repoId');
        const nodeCount = result.records[0].get('nodeCount').toNumber();
        console.log(`🔍 Using repository: ${repoId} (${nodeCount} nodes)`);
        return repoId;
      }
      
      return null;
    } finally {
      await session.close();
    }
  }

  async close(): Promise<void> {
    await this.driver.close();
  }
}