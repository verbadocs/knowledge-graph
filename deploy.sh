#!/bin/bash

# S3 Uploader Application Deployment Script

set -e

echo "🚀 Starting deployment of S3 Uploader Application..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if AWS CLI is installed
if ! command -v aws &> /dev/null; then
    echo -e "${RED}❌ AWS CLI is not installed. Please install it first.${NC}"
    exit 1
fi

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed. Please install it first.${NC}"
    exit 1
fi

# Check if CDK is installed
if ! command -v cdk &> /dev/null; then
    echo -e "${YELLOW}⚠️  AWS CDK is not installed globally. Installing it now...${NC}"
    npm install -g aws-cdk
fi

echo "📦 Installing Lambda dependencies..."
cd lambda
npm install
cd ..

echo "📦 Installing CDK dependencies..."
cd cdk
npm install

echo "🔨 Building CDK project..."
npm run build

echo "🚀 Deploying Lambda functions and API Gateway..."
npm run deploy

echo "📝 Extracting API Gateway URL..."
API_URL=$(aws cloudformation describe-stacks --stack-name S3UploaderStack --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' --output text)

if [ -z "$API_URL" ]; then
    echo -e "${RED}❌ Could not retrieve API Gateway URL. Please check the deployment.${NC}"
    exit 1
fi

echo -e "${GREEN}✅ API Gateway deployed successfully!${NC}"
echo -e "${GREEN}📍 API URL: ${API_URL}${NC}"

cd ..

echo "🌐 Setting up React application environment..."
if [ ! -f ".env.local" ]; then
    cp .env.example .env.local
    sed -i "" "s|https://your-api-gateway-id.execute-api.us-east-1.amazonaws.com/prod|${API_URL}|g" .env.local
    echo -e "${GREEN}✅ Created .env.local with API URL${NC}"
else
    echo -e "${YELLOW}⚠️  .env.local already exists. Please update REACT_APP_API_URL manually:${NC}"
    echo -e "${YELLOW}   REACT_APP_API_URL=${API_URL}${NC}"
fi

echo "📦 Installing React app dependencies..."
npm install

echo "🏗️  Building React application..."
npm run build

echo -e "${GREEN}🎉 Deployment completed successfully!${NC}"
echo ""
echo -e "${YELLOW}📋 Next steps:${NC}"
echo "1. Update .env.local with your API Gateway URL if not done automatically"
echo "2. Create an S3 bucket for testing"
echo "3. Run 'npm start' to start the React development server"
echo "4. Navigate to http://localhost:3000 to use the application"
echo ""
echo -e "${GREEN}📍 API Gateway URL: ${API_URL}${NC}"
echo -e "${GREEN}📁 React build files are in: ./build/${NC}"