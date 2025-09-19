import { useState, useRef } from 'react';
import { uploadFileToS3 } from '../services/api';

const FileUploader = () => {
  const [file, setFile] = useState(null);
  const [bucketName, setBucketName] = useState(process.env.REACT_APP_DEFAULT_BUCKET || '');
  const [s3Key, setS3Key] = useState('');
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileSelect = (selectedFile) => {
    setFile(selectedFile);
    if (!s3Key) {
      setS3Key(selectedFile.name);
    }
    setStatus(null);
  };

  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file || !bucketName || !s3Key) {
      setStatus({ type: 'error', message: 'Please fill in all fields and select a file' });
      return;
    }

    setUploading(true);
    setStatus({ type: 'loading', message: 'Uploading file...' });

    try {
      const result = await uploadFileToS3(file, bucketName, s3Key);

      if (result.success) {
        setStatus({ type: 'success', message: `File uploaded successfully to s3://${bucketName}/${s3Key}` });
        setFile(null);
        setS3Key('');
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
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
      <h2>Upload File to S3</h2>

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
          placeholder="folder/filename.ext"
        />
      </div>

      <div
        className={`upload-area ${dragOver ? 'dragover' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="file-input"
          onChange={handleFileInputChange}
        />

        {file ? (
          <div>
            <p>Selected file: <strong>{file.name}</strong></p>
            <p>Size: {(file.size / 1024 / 1024).toFixed(2)} MB</p>
            <p>Click to choose a different file</p>
          </div>
        ) : (
          <div>
            <p>Drag and drop a file here, or click to select</p>
          </div>
        )}
      </div>

      <button
        className="upload-button"
        onClick={handleUpload}
        disabled={uploading || !file || !bucketName || !s3Key}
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

export default FileUploader;