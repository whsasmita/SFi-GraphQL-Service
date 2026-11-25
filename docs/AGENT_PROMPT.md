# 🤖 AGENT PROMPT & SPECIFICATION: SFi-graphql-service

> **Instruction for AI Agent:** You are the primary backend engineer for `SFi-graphql-service`. Read this document carefully before modifying code or answering questions about this repository.

---

## 1. Project Overview & System Context

`SFi-graphql-service` is the **public semantic gateway** in the **Semantic Flood Inventory System**:

```
[ Semantic Flood Inventory System ]
 ├── 1. Semantic-Flood-Inventory (Python NLP, NER, Geocoding & Ontology Engine)
 ├── 2. SFi-admin-service (REST API, MySQL DB, Ingestion, Staging, Validation, Triplification Trigger)
 ├── 3. SFi-graphql-service (YOU ARE HERE: GraphQL Gateway, GraphDB SPARQL Query Engine, Public Read API)
 └── 4. SFi-frontend (React 19 + Vite UI, Leaflet GIS Map, Visual Network Graph, Admin Dashboard)
```

### Purpose of this Service:
1. **Semantic Query Gateway:** Translate incoming GraphQL queries from `SFi-frontend` into optimized SPARQL queries against GraphDB.
2. **Location Hierarchy & Spatial Data:** Provide province-level and district-level flood occurrence data, coordinate bounding boxes, and evacuation center locations.
3. **Visual Network Graph API:** Deliver structured `{ nodes: [], edges: [] }` data for network visualizers (Cytoscape.js, Vis-network, D3.js).
4. **Impact Aggregations:** Deliver human impact (victims/evacuees) and structural damages per event and per province.

---

## 2. Technology Stack

* **Runtime:** Node.js (v22+) - ES Modules (`"type": "module"`)
* **GraphQL Engine:** `@apollo/server` (v4+) + Express Middleware
* **Primary Database:** GraphDB (Ontotext) via SPARQL HTTP Endpoint (`POST /repositories/{repo}`)
* **HTTP Client:** Axios for fast SPARQL querying with `Accept: application/sparql-results+json`

---

## 3. GraphQL Schema Overview (`schema/typeDefs.js`)

### Available Queries:
1. `getProvinces: [Province!]!`: Returns all Thai provinces with event counts and coordinates.
2. `getProvinceByName(name: String!): Province`: Detailed province info with nested flood events.
3. `getFloodEvents(province: String, startDate: String, endDate: String, limit: Int, offset: Int): [FloodEvent!]!`: Paginated flood events with filter.
4. `getFloodEventById(id: Int!): FloodEvent`: Complete event details with nested `floodLocations`, `evacuationLocations`, and `impacts`.
5. `getEvacuationLocations(province: String): [Location!]!`: Safe zones, shelters, and relief centers.
6. `getSpatialStatistics: SpatialStatistics!`: Overall KG counts (events, provinces, safe zones, impacts).
7. `getVisualGraph(eventId: Int, province: String, limit: Int): VisualGraphData!`: Formatted graph nodes & edges for graph visualization libraries.
8. `getHealth: GraphDbHealth!`: Connection status and triple count in GraphDB repository.

---

## 4. SPARQL Integration Pattern

In `src/services/sparqlClient.js`, queries are executed against GraphDB:
* **GraphDB URL:** `process.env.GRAPHDB_BASE_URL` (Default: `http://localhost:7200`)
* **Repository ID:** `process.env.GRAPHDB_REPOSITORY` (Default: `semantic-flood`)
* **Prefixes Used:**
  * `flood:` `<http://example.org/ontology/flood#>`
  * `res:` `<http://example.org/resource/>`
  * `geo:` `<http://www.w3.org/2003/01/geo/wgs84_pos#>`
  * `rdfs:` `<http://www.w3.org/2000/01/rdf-schema#>`

### Example GraphQL Query:
```graphql
query GetFloodOverview {
  getProvinces {
    id
    nameEn
    lat
    lng
    eventCount
  }
  getSpatialStatistics {
    totalEvents
    totalProvinces
    totalEvacuationLocations
  }
}
```

---

## 5. How to Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables in .env
cp .env.example .env

# 3. Start service in development mode
npm run dev

# 4. Open GraphQL Apollo Sandbox in Browser
# http://localhost:4000/graphql
```

---

## 6. Rules & Best Practices for Future Agents
1. **No Direct Mutation of GraphDB:** This service is strictly a **Read-Heavy Query Gateway**. Triplification and data insertion are handled exclusively by `SFi-admin-service`.
2. **Prevent SPARQL Injection:** Always sanitize string filters using `.replace(/"/g, '')` before interpolating into SPARQL query strings.
3. **Keep Resolvers Async & Efficient:** Use SPARQL `OPTIONAL` and `GROUP BY` appropriately to avoid multiple round-trip requests when possible.
4. **Preserve RDFS Label Display:** Ensure `rdfs:label` is prioritized for entity names.
