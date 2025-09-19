const { writeFileToS3 } = require('./s3-writer');
const multipart = require('multipart-parser');

const parseMultipartData = (body, contentType) => {
  const boundary = contentType.split('boundary=')[1];
  if (!boundary) {
    throw new Error('No boundary found in content-type header');
  }

  const parts = multipart.parse(Buffer.from(body, 'base64'), boundary);
  const parsedData = {};

  parts.forEach(part => {
    const name = part.name;
    if (name === 'file') {
      parsedData.file = {
        data: part.data,
        filename: part.filename,
        type: part.type
      };
    } else {
      parsedData[name] = part.data.toString();
    }
  });

  return parsedData;
};

exports.handler = async (event) => {
  console.log('Upload file handler invoked', JSON.stringify(event, null, 2));

  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  // Handle preflight OPTIONS request
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ message: 'CORS preflight successful' })
    };
  }

  try {
    if (!event.body) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'No request body provided'
        })
      };
    }

    const contentType = event.headers['content-type'] || event.headers['Content-Type'];
    if (!contentType || !contentType.includes('multipart/form-data')) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Content-Type must be multipart/form-data'
        })
      };
    }

    // Parse multipart form data
    const parsedData = parseMultipartData(event.body, contentType);

    const { bucketName, s3Key } = parsedData;
    const file = parsedData.file;

    if (!bucketName || !s3Key || !file) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Missing required fields: bucketName, s3Key, or file'
        })
      };
    }

    // Validate bucket name format
    if (!/^[a-z0-9.\-_]{1,255}$/.test(bucketName)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Invalid bucket name format'
        })
      };
    }

    // Upload file to S3
    const result = await writeFileToS3(bucketName, s3Key, file.data, file.type);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: `File uploaded successfully to s3://${bucketName}/${s3Key}`,
        etag: result.etag,
        location: result.location,
        filename: file.filename,
        size: file.data.length
      })
    };

  } catch (error) {
    console.error('Upload error:', error);

    let statusCode = 500;
    let message = 'Internal server error';

    if (error.code === 'NoSuchBucket') {
      statusCode = 404;
      message = 'S3 bucket not found';
    } else if (error.code === 'AccessDenied') {
      statusCode = 403;
      message = 'Access denied to S3 bucket';
    } else if (error.code === 'InvalidBucketName') {
      statusCode = 400;
      message = 'Invalid bucket name';
    }

    return {
      statusCode,
      headers,
      body: JSON.stringify({
        success: false,
        message,
        error: error.message
      })
    };
  }
};