import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import * as path from 'path';

export class S3UploaderStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // IAM role for Lambda functions with S3 permissions
    const lambdaRole = new iam.Role(this, 'S3UploaderLambdaRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
      inlinePolicies: {
        S3WritePolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                's3:PutObject',
                's3:PutObjectAcl',
                's3:GetObject',
                's3:GetObjectAcl',
                's3:DeleteObject'
              ],
              resources: ['arn:aws:s3:::*/*'] // Allow access to all S3 objects
            }),
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                's3:ListBucket',
                's3:GetBucketLocation'
              ],
              resources: ['arn:aws:s3:::*'] // Allow access to all S3 buckets
            })
          ]
        })
      }
    });

    // Lambda function for file uploads
    const uploadFileLambda = new lambda.Function(this, 'UploadFileFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'upload-file-handler.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../lambda')),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(30),
      memorySize: 512,
      environment: {
        NODE_ENV: 'production',
      },
    });

    // Lambda function for text uploads
    const uploadTextLambda = new lambda.Function(this, 'UploadTextFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'upload-text-handler.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../lambda')),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
      environment: {
        NODE_ENV: 'production',
      },
    });

    // API Gateway
    const api = new apigateway.RestApi(this, 'S3UploaderApi', {
      restApiName: 'S3 Uploader API',
      description: 'API for uploading files and text to S3',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: [
          'Content-Type',
          'X-Amz-Date',
          'Authorization',
          'X-Api-Key',
          'X-Amz-Security-Token',
          'X-Amz-User-Agent'
        ],
      },
    });

    // Lambda integrations
    const uploadFileIntegration = new apigateway.LambdaIntegration(uploadFileLambda, {
      requestTemplates: { 'application/json': '{ "statusCode": "200" }' },
    });

    const uploadTextIntegration = new apigateway.LambdaIntegration(uploadTextLambda, {
      requestTemplates: { 'application/json': '{ "statusCode": "200" }' },
    });

    // API endpoints
    const uploadFileResource = api.root.addResource('upload-file');
    uploadFileResource.addMethod('POST', uploadFileIntegration);
    uploadFileResource.addMethod('OPTIONS', new apigateway.MockIntegration({
      integrationResponses: [{
        statusCode: '200',
        responseParameters: {
          'method.response.header.Access-Control-Allow-Headers': "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,X-Amz-User-Agent'",
          'method.response.header.Access-Control-Allow-Origin': "'*'",
          'method.response.header.Access-Control-Allow-Methods': "'OPTIONS,POST'",
        },
      }],
      passthroughBehavior: apigateway.PassthroughBehavior.NEVER,
      requestTemplates: {
        'application/json': '{"statusCode": 200}',
      },
    }), {
      methodResponses: [{
        statusCode: '200',
        responseParameters: {
          'method.response.header.Access-Control-Allow-Headers': true,
          'method.response.header.Access-Control-Allow-Methods': true,
          'method.response.header.Access-Control-Allow-Origin': true,
        },
      }],
    });

    const uploadTextResource = api.root.addResource('upload-text');
    uploadTextResource.addMethod('POST', uploadTextIntegration);
    uploadTextResource.addMethod('OPTIONS', new apigateway.MockIntegration({
      integrationResponses: [{
        statusCode: '200',
        responseParameters: {
          'method.response.header.Access-Control-Allow-Headers': "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,X-Amz-User-Agent'",
          'method.response.header.Access-Control-Allow-Origin': "'*'",
          'method.response.header.Access-Control-Allow-Methods': "'OPTIONS,POST'",
        },
      }],
      passthroughBehavior: apigateway.PassthroughBehavior.NEVER,
      requestTemplates: {
        'application/json': '{"statusCode": 200}',
      },
    }), {
      methodResponses: [{
        statusCode: '200',
        responseParameters: {
          'method.response.header.Access-Control-Allow-Headers': true,
          'method.response.header.Access-Control-Allow-Methods': true,
          'method.response.header.Access-Control-Allow-Origin': true,
        },
      }],
    });

    // Output the API endpoint URL
    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: api.url,
      description: 'API Gateway endpoint URL for S3 uploader',
      exportName: 'S3UploaderApiUrl',
    });

    // Output the individual Lambda function ARNs
    new cdk.CfnOutput(this, 'UploadFileLambdaArn', {
      value: uploadFileLambda.functionArn,
      description: 'ARN of the upload file Lambda function',
    });

    new cdk.CfnOutput(this, 'UploadTextLambdaArn', {
      value: uploadTextLambda.functionArn,
      description: 'ARN of the upload text Lambda function',
    });
  }
}