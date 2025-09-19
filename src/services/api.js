import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'https://your-api-gateway-url.execute-api.us-east-1.amazonaws.com/prod';

export const uploadFileToS3 = async (file, bucketName, s3Key) => {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('bucketName', bucketName);
    formData.append('s3Key', s3Key);

    const response = await axios.post(`${API_BASE_URL}/upload-file`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 30000, // 30 seconds timeout
    });

    return response.data;
  } catch (error) {
    console.error('File upload error:', error);

    if (error.response) {
      return {
        success: false,
        error: error.response.data.message || 'Server error occurred'
      };
    } else if (error.request) {
      return {
        success: false,
        error: 'Network error - please check your connection'
      };
    } else {
      return {
        success: false,
        error: error.message
      };
    }
  }
};

export const uploadTextToS3 = async (text, bucketName, s3Key, contentType = 'text/plain') => {
  try {
    const payload = {
      text,
      bucketName,
      s3Key,
      contentType
    };

    const response = await axios.post(`${API_BASE_URL}/upload-text`, payload, {
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: 30000, // 30 seconds timeout
    });

    return response.data;
  } catch (error) {
    console.error('Text upload error:', error);

    if (error.response) {
      return {
        success: false,
        error: error.response.data.message || 'Server error occurred'
      };
    } else if (error.request) {
      return {
        success: false,
        error: 'Network error - please check your connection'
      };
    } else {
      return {
        success: false,
        error: error.message
      };
    }
  }
};