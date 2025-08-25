class GitHubIndexer {
    constructor() {
        // Index tab elements
        this.form = document.getElementById('indexForm');
        this.urlInput = document.getElementById('githubUrl');
        this.accessTokenInput = document.getElementById('accessToken');
        this.indexBtn = document.getElementById('indexBtn');
        this.progressSection = document.getElementById('progressSection');
        this.progressFill = document.getElementById('progressFill');
        this.logContainer = document.getElementById('logContainer');
        
        // Query tab elements
        this.queryInput = document.getElementById('queryInput');
        this.queryBtn = document.getElementById('queryBtn');
        this.enhancedMode = document.getElementById('enhancedMode');
        this.chatMessages = document.getElementById('chatMessages');
        
        // Tab elements
        this.tabBtns = document.querySelectorAll('.tab-btn');
        this.tabContents = document.querySelectorAll('.tab-content');
        
        this.ws = null;
        this.currentStep = 0;
        this.totalSteps = 6; // cloning, cloned, initializing, initialized, scanning, completed
        
        this.setupEventListeners();
        this.checkRepositoryStatus();
    }

    setupEventListeners() {
        this.form.addEventListener('submit', (e) => this.handleSubmit(e));
        this.queryBtn.addEventListener('click', () => this.handleQuery());
        this.queryInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.handleQuery();
            }
        });
        
        // Tab switching
        this.tabBtns.forEach(btn => {
            btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
        });
    }

    switchTab(tabName) {
        // Update tab buttons
        this.tabBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });
        
        // Update tab contents
        this.tabContents.forEach(content => {
            content.classList.toggle('active', content.id === `${tabName}Tab`);
        });
    }

    async checkRepositoryStatus() {
        try {
            const response = await fetch('/api/status');
            if (response.ok) {
                const status = await response.json();
                if (status.hasIndexedRepositories) {
                    this.enableQueryTab();
                } else {
                    this.disableQueryTab();
                }
            } else {
                this.disableQueryTab();
            }
        } catch (error) {
            console.error('Error checking repository status:', error);
            this.disableQueryTab();
        }
    }

    disableQueryTab() {
        this.queryInput.disabled = true;
        this.queryBtn.disabled = true;
        this.queryInput.placeholder = "Index a repository first to ask questions...";
        
        // Update welcome message to indicate no repositories are indexed
        const welcomeMsg = this.chatMessages.querySelector('.welcome-message');
        if (welcomeMsg) {
            welcomeMsg.innerHTML = `
                <h3>📂 No repositories indexed yet</h3>
                <p>Go to the "Index Repository" tab first to index a GitHub repository, then come back here to ask questions about the code.</p>
            `;
        }
    }

    async handleQuery() {
        const question = this.queryInput.value.trim();
        if (!question) return;

        // Disable input and button
        this.queryInput.disabled = true;
        this.queryBtn.disabled = true;
        this.queryBtn.textContent = 'Thinking...';

        // Add user message
        this.addMessage(question, 'user');
        
        // Add loading message
        const loadingId = this.addMessage('Analyzing your question<span class="loading-dots"></span>', 'loading');

        // Clear input
        this.queryInput.value = '';

        try {
            const enhanced = this.enhancedMode.checked;
            const response = await fetch('/api/query', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ question, enhanced }),
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Failed to process query');
            }

            // Remove loading message
            this.removeMessage(loadingId);

            // Add assistant response
            this.addAssistantMessage(result.answer, result.sources);

        } catch (error) {
            // Remove loading message
            this.removeMessage(loadingId);
            
            // Add error message
            this.addMessage(`Error: ${error.message}`, 'error');
        } finally {
            // Re-enable input and button
            this.queryInput.disabled = false;
            this.queryBtn.disabled = false;
            this.queryBtn.textContent = 'Ask Question';
            this.queryInput.focus();
        }
    }

    addMessage(content, type) {
        const messageId = `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        messageDiv.id = messageId;
        messageDiv.innerHTML = content;

        this.chatMessages.appendChild(messageDiv);
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;

        return messageId;
    }

    removeMessage(messageId) {
        const message = document.getElementById(messageId);
        if (message) {
            message.remove();
        }
    }

    addAssistantMessage(answer, sources) {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message assistant';
        
        // Format the answer with markdown-like formatting
        const formattedAnswer = this.formatMarkdown(answer);
        
        let sourcesHtml = '';
        if (sources && sources.length > 0) {
            sourcesHtml = `
                <div class="context-sources">
                    <strong>Sources:</strong>
                    ${sources.map(source => 
                        `<span class="source">${source.file_path}:${source.line_start || '?'}-${source.line_end || '?'}</span>`
                    ).join('')}
                </div>
            `;
        }
        
        messageDiv.innerHTML = formattedAnswer + sourcesHtml;
        
        this.chatMessages.appendChild(messageDiv);
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    formatMarkdown(text) {
        return text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\n\n/g, '</p><p>')
            .replace(/\n/g, '<br>')
            .replace(/^/, '<p>')
            .replace(/$/, '</p>');
    }

    async handleSubmit(e) {
        e.preventDefault();
        
        const githubUrl = this.urlInput.value.trim();
        const accessToken = this.accessTokenInput.value.trim();
        
        if (!this.validateGitHubUrl(githubUrl)) {
            alert('Please enter a valid GitHub repository URL');
            return;
        }

        this.startIndexing(githubUrl, accessToken);
    }

    validateGitHubUrl(url) {
        const githubUrlRegex = /^https:\/\/github\.com\/[^\/]+\/[^\/]+$/;
        return githubUrlRegex.test(url);
    }

    async startIndexing(githubUrl, accessToken) {
        // Disable form
        this.indexBtn.disabled = true;
        this.indexBtn.textContent = 'Indexing...';
        
        // Show progress section
        this.progressSection.classList.add('show');
        this.clearLogs();
        this.updateProgress(0);

        // Connect WebSocket for real-time updates
        this.connectWebSocket();

        try {
            const response = await fetch('/api/index-repo', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ 
                    githubUrl,
                    ...(accessToken && { accessToken })
                }),
            });

            const result = await response.json();
            
            if (!response.ok) {
                throw new Error(result.error || 'Failed to start indexing');
            }

            this.addLogEntry('info', 'Indexing request sent successfully', 'progress');
            
        } catch (error) {
            this.addLogEntry('error', `Failed to start indexing: ${error.message}`, 'error');
            this.resetForm();
        }
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.ws = new WebSocket(wsUrl);
        
        this.ws.onopen = () => {
            console.log('WebSocket connected');
        };
        
        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleProgressUpdate(data);
            } catch (error) {
                console.error('Error parsing WebSocket message:', error);
            }
        };
        
        this.ws.onclose = () => {
            console.log('WebSocket disconnected');
        };
        
        this.ws.onerror = (error) => {
            console.error('WebSocket error:', error);
        };
    }

    handleProgressUpdate(data) {
        const { type, step, message, timestamp, stats, totalBlocks } = data;
        
        // Update progress based on step
        this.updateProgressByStep(step);
        
        // Add log entry
        this.addLogEntry(message, timestamp, type);
        
        // Handle completion
        if (type === 'success' || step === 'completed') {
            this.handleCompletion(stats, totalBlocks);
        } else if (type === 'error') {
            this.handleError(message);
        }
    }

    updateProgressByStep(step) {
        const stepMap = {
            'cloning': 1,
            'cloned': 2,
            'initializing': 3,
            'initialized': 4,
            'scanning': 5,
            'processing': 5,
            'completed': 6,
            'cleanup': 6
        };
        
        const stepNumber = stepMap[step] || this.currentStep;
        this.currentStep = Math.max(this.currentStep, stepNumber);
        
        const progress = (this.currentStep / this.totalSteps) * 100;
        this.updateProgress(progress);
    }

    updateProgress(percentage) {
        this.progressFill.style.width = `${percentage}%`;
    }

    addLogEntry(message, timestamp, type = 'progress') {
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        
        const timeStr = timestamp ? new Date(timestamp).toLocaleTimeString() : new Date().toLocaleTimeString();
        
        logEntry.innerHTML = `
            <div>${message}</div>
            <div class="timestamp">${timeStr}</div>
        `;
        
        this.logContainer.appendChild(logEntry);
        this.logContainer.scrollTop = this.logContainer.scrollHeight;
    }

    handleCompletion(stats, totalBlocks) {
        this.updateProgress(100);
        
        if (stats && totalBlocks) {
            this.addLogEntry(
                `✅ Indexing completed! Processed: ${stats.processed} files, Skipped: ${stats.skipped} files, Total blocks: ${totalBlocks}`,
                new Date().toISOString(),
                'success'
            );
        }
        
        // Enable query functionality
        this.enableQueryTab();
        
        setTimeout(() => {
            this.resetForm();
        }, 2000);
    }

    enableQueryTab() {
        this.queryInput.disabled = false;
        this.queryBtn.disabled = false;
        this.queryInput.placeholder = "Ask a question about your indexed repositories...";
        
        // Show a success message in the query tab
        const welcomeMsg = this.chatMessages.querySelector('.welcome-message');
        if (welcomeMsg) {
            const successNotice = document.createElement('div');
            successNotice.className = 'message assistant';
            successNotice.innerHTML = `
                <strong>🎉 Repository indexed successfully!</strong><br>
                You can now ask questions about the code. Try asking:
                <ul>
                    <li>"What are the main components?"</li>
                    <li>"How does authentication work?"</li>
                    <li>"Show me the API endpoints"</li>
                </ul>
            `;
            welcomeMsg.appendChild(successNotice);
        }
    }

    handleError(message) {
        this.addLogEntry(`❌ ${message}`, new Date().toISOString(), 'error');
        setTimeout(() => {
            this.resetForm();
        }, 3000);
    }

    resetForm() {
        this.indexBtn.disabled = false;
        this.indexBtn.textContent = 'Index Repository';
        this.currentStep = 0;
        
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }

    clearLogs() {
        this.logContainer.innerHTML = '';
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new GitHubIndexer();
});