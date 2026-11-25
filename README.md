# 🔮 SFi GraphQL & Semantic Gateway Microservice

[![Node.js Version](https://img.shields.io/badge/node.js-v22%2B-brightgreen.svg)](https://nodejs.org/)
[![GraphQL](https://img.shields.io/badge/API-GraphQL-e10098.svg)](https://graphql.org/)
[![Apollo Server](https://img.shields.io/badge/server-Apollo_Server_4-311C87.svg)](https://www.apollographql.com/)
[![GraphDB](https://img.shields.io/badge/knowledge_graph-Ontotext_GraphDB-orange.svg)](https://graphdb.ontotext.com/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**SFi-graphql-service** is the high-performance public semantic gateway for the **Semantic Flood Inventory System**. It connects client applications to the Ontotext GraphDB RDF repository, translating flexible GraphQL queries into optimized SPARQL 1.1 queries.

---

## 🏛️ Architecture & Role in System

```mermaid
flowchart LR
    FE["SFi-frontend\n(Map & Visual Graph)"] -->|GraphQL Queries /graphql| GQL["SFi-graphql-service\n(Port 4000)"]
    GQL -->|SPARQL 1.1 Protocol HTTP POST| GDB[(GraphDB RDF Repository\nPort 7200)]
```

---

## 🛠️ Technology Stack

* **Runtime:** Node.js (v22+) — Native ES Modules (`"type": "module"`)
* **GraphQL Engine:** Apollo Server 4 (`@apollo/server`) with Express 4 middleware
* **Schema Definition:** GraphQL SDL (`graphql-tag`)
* **Query Backend:** Ontotext GraphDB (SPARQL 1.1 HTTP REST Endpoint)
* **HTTP Client:** Axios with URL encoding and JSON SPARQL bindings parser
* **Middleware & Tools:** `cors`, `morgan`, `dotenv`

---

## 📂 Project Structure

```text
SFi-graphql-service/
├── docs/
│   ├── README.md               # Documentation directory index
│   ├── PROJECT_OVERVIEW.md     # Penjelasan proyek, fungsi & cara kerja sistem
│   ├── API_DOCUMENTATION.md    # Daftar endpoint, query GraphQL, req & res
│   └── AGENT_PROMPT.md         # Full specification & instructions for AI Agents
│
├── src/
│   ├── schema/
│   │   └── typeDefs.js         # GraphQL Schema SDL (Types, Queries, Enums)
│   ├── resolvers/
│   │   └── index.js            # SPARQL Query Resolvers & Field Resolvers
│   ├── services/
│   │   └── sparqlClient.js     # GraphDB SPARQL HTTP client & Health checker
│   └── server.js               # Apollo Server + Express initialization
│
├── .env.example                # Template for environment variables
└── package.json                # Project manifest and scripts
```

---

## 🔮 GraphQL Schema & Query Highlights

### Core Types:
* **`Province`**: Administrative Level 1 entity with coordinates, label, and aggregated flood event count.
* **`Location`**: Administrative districts, subdistricts, villages, and POIs.
* **`FloodEvent`**: Inundation disasters with date, summary, and links to locations and impacts.
* **`Impact`**: Categorized damages (`HumanImpact`, `StructuralImpact`, `HydrologicalMetric`).
* **`VisualGraphData`**: Formatted `{ nodes: [], edges: [] }` structure for Cytoscape.js and Vis-network.

### Example GraphQL Query:
```graphql
query GetFloodMapData {
  getProvinces {
    id
    nameEn
    lat
    lng
    eventCount
  }
  
  getEvacuationLocations(province: "Songkhla") {
    id
    nameEn
    lat
    lng
    formattedAddress
  }
  
  getSpatialStatistics {
    totalProvinces
    totalEvents
    totalFloodLocations
    totalEvacuationLocations
  }
}
```

---

## ⚡ Quick Start

### 1. Installation
```bash
cd SFi-graphql-service
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```env
PORT=4000
GRAPHDB_BASE_URL=http://localhost:7200
GRAPHDB_REPOSITORY=semantic-flood
```

### 3. Run Development Server
```bash
npm run dev
# Apollo Sandbox Explorer available at: http://localhost:4000/graphql
# Health check available at: http://localhost:4000/health
```

---

## 📄 License
This project is licensed under the MIT License.
