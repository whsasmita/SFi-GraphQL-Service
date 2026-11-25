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

// GraphQL Endpoint
app.use('/graphql', expressMiddleware(server));

// REST Health Check Endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    service: 'SFi-graphql-service',
    graphql_endpoint: `http://localhost:${PORT}/graphql`,
    timestamp: new Date().toISOString()
  });
});

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 SFi GraphQL Service is running on http://localhost:${PORT}`);
  console.log(`📡 GraphQL Playground: http://localhost:${PORT}/graphql`);
  console.log(`📡 Health Check: http://localhost:${PORT}/health`);
  console.log(`====================================================`);
});
