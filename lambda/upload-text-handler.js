const { writeTextToS3 } = require('./s3-writer');

exports.handler = async (event) => {
  console.log('Upload text handler invoked', JSON.stringify(event, null, 2));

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

    let requestData;
    try {
      requestData = JSON.parse(event.body);
    } catch (parseError) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Invalid JSON in request body'
        })
      };
    }

    const { text, bucketName, s3Key, contentType = 'text/plain' } = requestData;

    if (!text || !bucketName || !s3Key) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Missing required fields: text, bucketName, or s3Key'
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

    // Validate text content
    if (typeof text !== 'string' || text.trim().length === 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          message: 'Text content must be a non-empty string'
        })
      };
    }

    // Upload text to S3
    const result = await writeTextToS3(bucketName, s3Key, text, contentType);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: `Text uploaded successfully to s3://${bucketName}/${s3Key}`,
        etag: result.etag,
        location: result.location,
        contentType,
        size: Buffer.byteLength(text, 'utf8')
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