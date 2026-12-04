import axios from 'axios';
import http from 'node:http';
import https from 'node:https';
import dotenv from 'dotenv';
import { performance } from 'perf_hooks';

dotenv.config();

const GRAPHDB_BASE_URL = process.env.GRAPHDB_BASE_URL || 'http://localhost:7200';
const GRAPHDB_REPOSITORY = process.env.GRAPHDB_REPOSITORY || 'flood-events-db';

const SPARQL_ENDPOINT = `${GRAPHDB_BASE_URL}/repositories/${GRAPHDB_REPOSITORY}`;

const sparqlHttp = axios.create({
  timeout: 15000,
  httpAgent: new http.Agent({ keepAlive: true, maxSockets: 32 }),
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 32 }),
});

/**
 * Execute a SPARQL SELECT query against GraphDB and return parsed bindings
 * @param {string} query SPARQL Query string
 * @returns {Promise<Array<Object>>} List of formatted row objects
 */
export const querySparql = async (query) => {
  try {
    const response = await sparqlHttp.post(
      SPARQL_ENDPOINT,
      `query=${encodeURIComponent(query)}`,
      {
        headers: {
          'Accept': 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    const bindings = response.data?.results?.bindings || [];
    
    // Map bindings to clean key-value object
    return bindings.map(row => {
      const formatted = {};
      for (const [key, valObj] of Object.entries(row)) {
        formatted[key] = valObj.value;
      }
      return formatted;
    });
  } catch (error) {
    console.error('SPARQL Query Execution Error:', error.response?.data || error.message);
    throw new Error(`GraphDB SPARQL Error: ${error.response?.data || error.message}`);
  }
};

/**
 * Execute raw SPARQL query with execution time and header metadata
 * @param {string} query SPARQL Query string
 */
export const executeRawSparql = async (query) => {
  const startTime = performance.now();
  try {
    const response = await axios.post(
      SPARQL_ENDPOINT,
      `query=${encodeURIComponent(query)}`,
      {
        headers: {
          'Accept': 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );
    const endTime = performance.now();
    const vars = response.data?.head?.vars || [];
    const bindings = response.data?.results?.bindings || [];
    
    const rows = bindings.map(row => {
      const formatted = {};
      for (const [key, valObj] of Object.entries(row)) {
        formatted[key] = valObj.value;
      }
      return formatted;
    });

    return {
      query,
      executionTimeMs: parseFloat((endTime - startTime).toFixed(2)),
      totalResults: rows.length,
      headers: vars,
      rows: rows.map(r => JSON.stringify(r))
    };
  } catch (error) {
    console.error('Raw SPARQL Execution Error:', error.response?.data || error.message);
    throw new Error(`GraphDB SPARQL Error: ${error.response?.data || error.message}`);
  }
};

/**
 * Check GraphDB repository health & triple count
 */
export const checkGraphDbHealth = async () => {
  try {
    const sizeResponse = await axios.get(`${GRAPHDB_BASE_URL}/repositories/${GRAPHDB_REPOSITORY}/size`);
    return {
      status: 'CONNECTED',
      repository: GRAPHDB_REPOSITORY,
      tripleCount: parseInt(sizeResponse.data, 10)
    };
  } catch (error) {
    return {
      status: 'DISCONNECTED',
      repository: GRAPHDB_REPOSITORY,
      error: error.message
    };
  }
};
