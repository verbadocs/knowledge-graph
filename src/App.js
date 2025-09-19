import React, { useState } from 'react';
import FileUploader from './components/FileUploader';
import TextUploader from './components/TextUploader';
import './App.css';

function App() {
  const [activeTab, setActiveTab] = useState('file');

  return (
    <div className="container">
      <h1>S3 File Uploader</h1>

      <div className="tabs">
        <button
          className={`tab ${activeTab === 'file' ? 'active' : ''}`}
          onClick={() => setActiveTab('file')}
        >
          Upload File
        </button>
        <button
          className={`tab ${activeTab === 'text' ? 'active' : ''}`}
          onClick={() => setActiveTab('text')}
        >
          Upload Text
        </button>
      </div>

      <div className="tab-content">
        {activeTab === 'file' && <FileUploader />}
        {activeTab === 'text' && <TextUploader />}
      </div>
    </div>
  );
}

export default App;