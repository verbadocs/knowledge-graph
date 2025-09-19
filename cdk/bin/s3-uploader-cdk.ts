#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { S3UploaderStack } from '../lib/s3-uploader-stack';

const app = new cdk.App();
new S3UploaderStack(app, 'S3UploaderStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});