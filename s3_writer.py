import boto3
from botocore.exceptions import ClientError, NoCredentialsError
from botocore.config import Config
import logging
from typing import Optional, Union
import io
import ssl
import certifi
import re

def validate_bucket_name(bucket_name: str) -> bool:
    """
    Validate S3 bucket name according to AWS naming rules for security.

    Args:
        bucket_name: The bucket name to validate

    Returns:
        bool: True if valid, False otherwise
    """
    if not bucket_name or len(bucket_name) < 3 or len(bucket_name) > 63:
        return False

    # Check for valid characters (lowercase letters, numbers, dots, hyphens)
    if not re.match(r'^[a-z0-9.\-]+$', bucket_name):
        return False

    # Must start and end with alphanumeric character
    if not re.match(r'^[a-z0-9].*[a-z0-9]$', bucket_name):
        return False

    # Must not contain consecutive periods
    if '..' in bucket_name:
        return False

    # Must not be formatted as IP address
    if re.match(r'^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$', bucket_name):
        return False

    # Must not start with 'xn--' (punycode)
    if bucket_name.startswith('xn--'):
        return False

    # Must not end with '-s3alias'
    if bucket_name.endswith('-s3alias'):
        return False

    return True

def validate_object_key(key: str) -> bool:
    """
    Validate S3 object key for security concerns.

    Args:
        key: The object key to validate

    Returns:
        bool: True if valid, False otherwise
    """
    if not key or len(key) > 1024:
        return False

    # Check for potentially dangerous characters
    dangerous_chars = ['\\', '\0', '\r', '\n']
    for char in dangerous_chars:
        if char in key:
            return False

    # Prevent directory traversal
    if '../' in key or '..\\' in key:
        return False

    return True

def write_to_s3(
    bucket_name: str,
    key: str,
    data: Union[str, bytes, io.IOBase],
    aws_access_key_id: Optional[str] = None,
    aws_secret_access_key: Optional[str] = None,
    aws_session_token: Optional[str] = None,
    region_name: str = 'us-east-1',
    content_type: Optional[str] = None,
    use_ssl: bool = True,
    verify_ssl: bool = True,
    server_side_encryption: str = 'AES256'
) -> bool:
    """
    Write data to an S3 bucket with secure communication.

    Args:
        bucket_name: Name of the S3 bucket
        key: S3 object key (file path in bucket)
        data: Data to write (string, bytes, or file-like object)
        aws_access_key_id: AWS access key (optional if using IAM roles/env vars)
        aws_secret_access_key: AWS secret key (optional if using IAM roles/env vars)
        aws_session_token: AWS session token (optional)
        region_name: AWS region (default: us-east-1)
        content_type: Content type for the object (optional)
        use_ssl: Use HTTPS for communication (default: True)
        verify_ssl: Verify SSL certificates (default: True)
        server_side_encryption: Server-side encryption method (default: AES256)

    Returns:
        bool: True if successful, False otherwise
    """
    try:
        # Create secure configuration
        config = Config(
            use_ssl=use_ssl,
            signature_version='s3v4',  # Use latest signature version
            s3={
                'addressing_style': 'virtual'  # Use virtual hosted-style addressing
            },
            retries={
                'max_attempts': 3,
                'mode': 'adaptive'
            },
            max_pool_connections=50
        )

        # Set up SSL context for certificate verification
        if verify_ssl and use_ssl:
            ssl_context = ssl.create_default_context(cafile=certifi.where())
            ssl_context.check_hostname = True
            ssl_context.verify_mode = ssl.CERT_REQUIRED

        # Create S3 client with secure configuration
        s3_client = boto3.client(
            's3',
            aws_access_key_id=aws_access_key_id,
            aws_secret_access_key=aws_secret_access_key,
            aws_session_token=aws_session_token,
            region_name=region_name,
            config=config,
            verify=verify_ssl if use_ssl else False
        )

        # Prepare upload arguments with security settings
        upload_args = {
            'ServerSideEncryption': server_side_encryption
        }
        if content_type:
            upload_args['ContentType'] = content_type

        # Add bucket key encryption if using KMS
        if server_side_encryption.startswith('aws:kms'):
            upload_args['BucketKeyEnabled'] = True

        # Handle different data types
        if isinstance(data, str):
            # Convert string to bytes
            data = data.encode('utf-8')
            if not content_type:
                upload_args['ContentType'] = 'text/plain; charset=utf-8'

        if isinstance(data, bytes):
            # Upload bytes data
            s3_client.put_object(
                Bucket=bucket_name,
                Key=key,
                Body=data,
                **upload_args
            )
        elif hasattr(data, 'read'):
            # Upload file-like object
            s3_client.upload_fileobj(data, bucket_name, key, ExtraArgs=upload_args)
        else:
            raise ValueError("Data must be string, bytes, or file-like object")

        logging.info(f"Successfully uploaded {key} to {bucket_name}")
        return True

    except NoCredentialsError:
        logging.error("AWS credentials not found. Please configure your credentials.")
        return False
    except ClientError as e:
        error_code = e.response['Error']['Code']
        if error_code == 'NoSuchBucket':
            logging.error(f"Bucket {bucket_name} does not exist")
        elif error_code == 'AccessDenied':
            logging.error(f"Access denied to bucket {bucket_name}")
        elif error_code == 'InvalidBucketName':
            logging.error(f"Invalid bucket name: {bucket_name}")
        else:
            logging.error(f"Failed to upload {key} to {bucket_name}: {e}")
        return False
    except ssl.SSLError as e:
        logging.error(f"SSL/TLS error during upload: {e}")
        return False
    except Exception as e:
        logging.error(f"Unexpected error uploading {key} to {bucket_name}: {e}")
        return False


def write_file_to_s3(
    local_file_path: str,
    bucket_name: str,
    s3_key: str,
    aws_access_key_id: Optional[str] = None,
    aws_secret_access_key: Optional[str] = None,
    aws_session_token: Optional[str] = None,
    region_name: str = 'us-east-1',
    use_ssl: bool = True,
    verify_ssl: bool = True,
    server_side_encryption: str = 'AES256'
) -> bool:
    """
    Upload a local file to S3 with secure communication.

    Args:
        local_file_path: Path to the local file to upload
        bucket_name: Name of the S3 bucket
        s3_key: S3 object key (file path in bucket)
        aws_access_key_id: AWS access key (optional if using IAM roles/env vars)
        aws_secret_access_key: AWS secret key (optional if using IAM roles/env vars)
        aws_session_token: AWS session token (optional)
        region_name: AWS region (default: us-east-1)
        use_ssl: Use HTTPS for communication (default: True)
        verify_ssl: Verify SSL certificates (default: True)
        server_side_encryption: Server-side encryption method (default: AES256)

    Returns:
        bool: True if successful, False otherwise
    """
    try:
        # Create secure configuration
        config = Config(
            use_ssl=use_ssl,
            signature_version='s3v4',  # Use latest signature version
            s3={
                'addressing_style': 'virtual'  # Use virtual hosted-style addressing
            },
            retries={
                'max_attempts': 3,
                'mode': 'adaptive'
            },
            max_pool_connections=50
        )

        # Set up SSL context for certificate verification
        if verify_ssl and use_ssl:
            ssl_context = ssl.create_default_context(cafile=certifi.where())
            ssl_context.check_hostname = True
            ssl_context.verify_mode = ssl.CERT_REQUIRED

        # Create S3 client with secure configuration
        s3_client = boto3.client(
            's3',
            aws_access_key_id=aws_access_key_id,
            aws_secret_access_key=aws_secret_access_key,
            aws_session_token=aws_session_token,
            region_name=region_name,
            config=config,
            verify=verify_ssl if use_ssl else False
        )

        # Prepare upload arguments with security settings
        extra_args = {
            'ServerSideEncryption': server_side_encryption
        }

        # Add bucket key encryption if using KMS
        if server_side_encryption.startswith('aws:kms'):
            extra_args['BucketKeyEnabled'] = True

        # Upload the file with security settings
        s3_client.upload_file(local_file_path, bucket_name, s3_key, ExtraArgs=extra_args)

        logging.info(f"Successfully uploaded {local_file_path} to s3://{bucket_name}/{s3_key}")
        return True

    except FileNotFoundError:
        logging.error(f"Local file not found: {local_file_path}")
        return False
    except NoCredentialsError:
        logging.error("AWS credentials not found. Please configure your credentials.")
        return False
    except ClientError as e:
        error_code = e.response['Error']['Code']
        if error_code == 'NoSuchBucket':
            logging.error(f"Bucket {bucket_name} does not exist")
        elif error_code == 'AccessDenied':
            logging.error(f"Access denied to bucket {bucket_name}")
        elif error_code == 'InvalidBucketName':
            logging.error(f"Invalid bucket name: {bucket_name}")
        else:
            logging.error(f"Failed to upload {local_file_path} to s3://{bucket_name}/{s3_key}: {e}")
        return False
    except ssl.SSLError as e:
        logging.error(f"SSL/TLS error during upload: {e}")
        return False
    except Exception as e:
        logging.error(f"Unexpected error uploading {local_file_path}: {e}")
        return False


# Example usage
if __name__ == "__main__":
    # Example 1: Write string data to S3
    success = write_to_s3(
        bucket_name="my-bucket",
        key="data/my-file.txt",
        data="Hello, S3!",
        aws_access_key_id="YOUR_ACCESS_KEY",
        aws_secret_access_key="YOUR_SECRET_KEY"
    )

    # Example 2: Write bytes data to S3
    success = write_to_s3(
        bucket_name="my-bucket",
        key="data/binary-file.bin",
        data=b"Binary data here",
        content_type="application/octet-stream"
    )

    # Example 3: Upload a local file
    success = write_file_to_s3(
        local_file_path="/path/to/local/file.txt",
        bucket_name="my-bucket",
        s3_key="uploads/file.txt"
    )