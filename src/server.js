import express from 'express';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { typeDefs } from './schema/typeDefs.js';
import { resolvers } from './resolvers/index.js';
import { createSparqlDataLoaders } from './services/sparqlDataLoaders.js';
import { ensureSpatialIndex } from './services/spatialIndexCache.js';
import { createDepthAndComplexityRule } from './utils/queryValidation.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

/**
 * Apollo Plugin to attach CDN & Browser Cache-Control headers on public read-only queries
 * (Overrides Apollo Server's default `Cache-Control: no-store` for GET/APQ & read-only POST,
 *  while strictly preventing caching of GraphQL errors such as `PersistedQueryNotFound` or empty cold-start responses)
 */
const httpCacheHeadersPlugin = {
  async requestDidStart() {
    return {
      async willSendResponse({ request, response }) {
        if (!response.http?.headers) return;

        const queryText = request.query || '';
        const isDynamicRawSparql = queryText.includes('executeCustomSparql');
        const singleResult =
          response.body?.kind === 'single' ? response.body.singleResult : null;
        const hasErrors =
          Boolean(singleResult?.errors?.length) ||
          (response.http.status != null && response.http.status >= 400);
        const hasEmptyProvinces =
          Array.isArray(singleResult?.data?.getProvinces) &&
          singleResult.data.getProvinces.length === 0;

        if (isDynamicRawSparql || hasErrors || hasEmptyProvinces) {
          response.http.headers.set('Cache-Control', 'no-store');
          return;
        }

        response.http.headers.set(
          'Cache-Control',
          'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
        );
        response.http.headers.set('Vary', 'Accept-Encoding');
      },
    };
  },
};

const server = new ApolloServer({
  typeDefs,
  resolvers,
  // Query depth <= 6 & max field count <= 140
  validationRules: [createDepthAndComplexityRule({ maxDepth: 6, maxFields: 140 })],
  // Enable GET + Automatic Persisted Queries (APQ) out-of-the-box with safe CSRF header check
  csrfPrevention: {
    requestHeaders: [
      'x-apollo-operation-name',
      'apollo-require-preflight',
      'content-type',
    ],
  },
  plugins: [httpCacheHeadersPlugin],
  formatError: (formattedError) => {
    console.error('GraphQL Execution Error:', formattedError.message);
    return formattedError;
  },
});

await server.start();

// Middlewares: CORS + Gzip/Deflate Compression + JSON parser
app.use(cors());
app.use(
  compression({
    threshold: 512,
    level: 6,
  })
);
app.use(express.json({ limit: '256kb' }));
app.use(morgan('short'));

const API_PREFIX = '/api/v1';
const GRAPHQL_PATH = `${API_PREFIX}/graphql`;

// GraphQL Endpoint (/api/v1/graphql) supporting both GET (APQ / CDN cacheable) and POST
app.use(
  GRAPHQL_PATH,
  expressMiddleware(server, {
    context: async () => ({
      loaders: createSparqlDataLoaders(),
    }),
  })
);

const healthHandler = (req, res) => {
  const publicBase = process.env.PUBLIC_BASE_URL
    ? process.env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '')
    : `${req.protocol}://${req.get('host')}`;
  res.setHeader('Cache-Control', 'public, max-age=15');
  res.json({
    status: 'OK',
    service: 'SFi-graphql-service',
    graphql_endpoint: `${publicBase}${GRAPHQL_PATH}`,
    apq: true,
    dataloader: true,
    timestamp: new Date().toISOString(),
  });
};

app.get(`${API_PREFIX}/health`, healthHandler);
app.get('/health', healthHandler);

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 SFi GraphQL Service (Stage 2 Optimized) on http://localhost:${PORT}`);
  console.log(`📡 GraphQL Endpoint  : http://localhost:${PORT}${GRAPHQL_PATH}`);
  console.log(`====================================================`);

  // Non-blocking startup warm-up so spatial index is ready before first browser request
  ensureSpatialIndex()
    .then((idx) => {
      console.log(
        `✅ Spatial index warmed up: ${idx.provinces.length} provinces, ${idx.points.length} map points`
      );
    })
    .catch((err) => {
      console.warn(
        `⚠️ Initial spatial index warm-up deferred (will retry on request): ${err.message}`
      );
    });
});
