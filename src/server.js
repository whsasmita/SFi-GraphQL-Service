import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { typeDefs } from './schema/typeDefs.js';
import { resolvers } from './resolvers/index.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

const server = new ApolloServer({
  typeDefs,
  resolvers,
  formatError: (formattedError) => {
    console.error('GraphQL Execution Error:', formattedError);
    return formattedError;
  }
});

// Start Apollo Server
await server.start();

// Middlewares
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

const API_PREFIX = '/api/v1';
const GRAPHQL_PATH = `${API_PREFIX}/graphql`;

// GraphQL Endpoint (/api/v1/graphql)
app.use(GRAPHQL_PATH, expressMiddleware(server));

// REST Health Check Endpoints (/api/v1/health & /health)
const healthHandler = (req, res) => {
  const publicBase = process.env.PUBLIC_BASE_URL
    ? process.env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '')
    : `${req.protocol}://${req.get('host')}`;
  res.json({
    status: 'OK',
    service: 'SFi-graphql-service',
    graphql_endpoint: `${publicBase}${GRAPHQL_PATH}`,
    timestamp: new Date().toISOString()
  });
};

app.get(`${API_PREFIX}/health`, healthHandler);
app.get('/health', healthHandler);

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 SFi GraphQL Service is running on http://localhost:${PORT}`);
  console.log(`📡 GraphQL Endpoint  : http://localhost:${PORT}${GRAPHQL_PATH}`);
  console.log(`📡 Health Check      : http://localhost:${PORT}${API_PREFIX}/health`);
  console.log(`====================================================`);
});
