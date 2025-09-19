const AWS = require('aws-sdk');

const s3 = new AWS.S3();

const writeToS3 = async (bucketName, key, data, contentType = null) => {
  try {
    const params = {
      Bucket: bucketName,
      Key: key,
      Body: data,
    };

    if (contentType) {
      params.ContentType = contentType;
    }

    const result = await s3.putObject(params).promise();

    console.log(`Successfully uploaded ${key} to ${bucketName}`);
    return {
      success: true,
      etag: result.ETag,
      location: `s3://${bucketName}/${key}`
    };

  } catch (error) {
    console.error(`Failed to upload ${key} to ${bucketName}:`, error);
    throw error;
  }
};

const writeFileToS3 = async (bucketName, key, fileBuffer, contentType = null) => {
  return writeToS3(bucketName, key, fileBuffer, contentType);
};

const writeTextToS3 = async (bucketName, key, text, contentType = 'text/plain') => {
  const buffer = Buffer.from(text, 'utf-8');
  return writeToS3(bucketName, key, buffer, contentType);
};

module.exports = {
  writeToS3,
  writeFileToS3,
  writeTextToS3
};