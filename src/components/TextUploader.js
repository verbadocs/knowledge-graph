import { useState } from 'react';
import { uploadTextToS3 } from '../services/api';

const TextUploader = () => {
  const [text, setText] = useState('');
  const [bucketName, setBucketName] = useState(process.env.REACT_APP_DEFAULT_BUCKET || '');
  const [s3Key, setS3Key] = useState('');
  const [contentType, setContentType] = useState('text/plain');
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState(null);

  const handleUpload = async () => {
    if (!text.trim() || !bucketName || !s3Key) {
      setStatus({ type: 'error', message: 'Please fill in all fields' });
      return;
    }

    setUploading(true);
    setStatus({ type: 'loading', message: 'Uploading text...' });

    try {
      const result = await uploadTextToS3(text, bucketName, s3Key, contentType);

      if (result.success) {
        setStatus({ type: 'success', message: `Text uploaded successfully to s3://${bucketName}/${s3Key}` });
        setText('');
        setS3Key('');
      } else {
        setStatus({ type: 'error', message: result.error || 'Upload failed' });
      }
    } catch (error) {
      setStatus({ type: 'error', message: 'Upload failed: ' + error.message });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="upload-card">
      <h2>Upload Text to S3</h2>

      <div className="form-group">
        <label className="form-label">S3 Bucket Name</label>
        <input
          type="text"
          className="form-input"
          value={bucketName}
          onChange={(e) => setBucketName(e.target.value)}
          placeholder="my-bucket-name"
        />
      </div>

      <div className="form-group">
        <label className="form-label">S3 Key (file path)</label>
        <input
          type="text"
          className="form-input"
          value={s3Key}
          onChange={(e) => setS3Key(e.target.value)}
          placeholder="folder/filename.txt"
        />
      </div>

      <div className="form-group">
        <label className="form-label">Content Type</label>
        <select
          className="form-input"
          value={contentType}
          onChange={(e) => setContentType(e.target.value)}
        >
          <option value="text/plain">text/plain</option>
          <option value="text/html">text/html</option>
          <option value="application/json">application/json</option>
          <option value="text/csv">text/csv</option>
          <option value="application/xml">application/xml</option>
        </select>
      </div>

      <div className="form-group">
        <label className="form-label">Text Content</label>
        <textarea
          className="form-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enter your text content here..."
          rows={10}
          style={{ resize: 'vertical', minHeight: '150px' }}
        />
      </div>

      <div style={{ marginBottom: '10px' }}>
        <small>Character count: {text.length}</small>
      </div>

      <button
        className="upload-button"
        onClick={handleUpload}
        disabled={uploading || !text.trim() || !bucketName || !s3Key}
      >
        {uploading ? 'Uploading...' : 'Upload to S3'}
      </button>

      {status && (
        <div className={`status-message status-${status.type}`}>
          {status.message}
        </div>
      )}
    </div>
  );
};

export default TextUploader;