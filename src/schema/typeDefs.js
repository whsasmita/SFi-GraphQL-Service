import gql from 'graphql-tag';

export const typeDefs = gql`
  """
  Representasi entitas Provinsi dalam Knowledge Graph
  """
  type Province {
    id: ID!
    uri: String!
    nameEn: String!
    nameTh: String
    lat: Float
    lng: Float
    eventCount: Int
    floodEventCount: Int
    evacuationCount: Int
    subLocations: [Location]
    floodEvents: [FloodEvent]
  }

  """
  Representasi entitas Lokasi Administratif / POI
  """
  type Location {
    id: ID!
    uri: String!
    nameEn: String!
    nameTh: String
    adminLevel: Int
    category: String
    lat: Float
    lng: Float
    formattedAddress: String
    parentLocation: Province
  }

  """
  Representasi kejadian banjir (Flood Event)
  """
  type FloodEvent {
    id: ID!
    uri: String!
    articleId: Int
    title: String
    titleEn: String
    titleTh: String
    publishDate: String
    url: String
    contentSummary: String
    floodLocations: [Location]
    evacuationLocations: [Location]
    impacts: [Impact]
    times: [TimeEntity]
  }

  """
  Dampak bencana (Korban jiwa, pengungsi, rumah rusak, tinggi air)
  """
  type Impact {
    id: ID!
    uri: String!
    impactType: String!
    rawExpression: String!
    quantityValue: Float
    unit: String
    scope: String
    locationId: String
    locationName: String
  }

  """
  Entitas Waktu Kejadian
  """
  type TimeEntity {
    id: ID!
    uri: String!
    timeExpression: String!
    calendarSystem: String
  }

  """
  Node dalam Network Graph Visualizer
  """
  type GraphNode {
    id: String!
    label: String!
    type: String!
    adminLevel: Int
  }

  """
  Edge/Relasi dalam Network Graph Visualizer
  """
  type GraphEdge {
    source: String!
    target: String!
    label: String!
  }

  """
  Data lengkap Visual Graph untuk Cytoscape / Vis.js
  """
  type VisualGraphData {
    nodes: [GraphNode!]!
    edges: [GraphEdge!]!
  }

  """
  Statistik spasial dan agregasi kejadian banjir
  """
  type SpatialStatistics {
    totalProvinces: Int!
    totalEvents: Int!
    totalFloodLocations: Int!
    totalEvacuationLocations: Int!
    totalImpactRecords: Int!
  }

  """
  Hasil pencarian semantik pada Knowledge Graph
  """
  type SearchResult {
    id: ID!
    uri: String!
    nameEn: String!
    nameTh: String
    type: String!
    provinceName: String
    lat: Float
    lng: Float
    formattedAddress: String
    sparqlQuery: String
  }

  """
  Hasil eksekusi kueri SPARQL mentah
  """
  type SparqlQueryResult {
    query: String!
    executionTimeMs: Float!
    totalResults: Int!
    headers: [String!]!
    rows: [String!]!
  }

  """
  Status kesehatan koneksi GraphDB
  """
  type GraphDbHealth {
    status: String!
    repository: String!
    tripleCount: Int
    error: String
  }

  type Query {
    # 1. Lokasi & Hierarki
    getProvinces: [Province!]!
    getProvinceByName(name: String!): Province
    getLocationsByAdminLevel(adminLevel: Int!): [Location!]!

    # 2. Kejadian Banjir
    getFloodEvents(
      province: String
      startDate: String
      endDate: String
      impactType: String
      limit: Int = 50
      offset: Int = 0
    ): [FloodEvent!]!

    getFloodEventsCount(
      province: String
      startDate: String
      endDate: String
      impactType: String
    ): Int!

    getFloodEventById(id: Int!): FloodEvent

    # 3. Evakuasi & Posko Pengungsian
    getEvacuationLocations(province: String): [Location!]!

    # 4. Statistik & Agregasi
    getSpatialStatistics: SpatialStatistics!

    # 5. Semantic Search & Live SPARQL Execution
    searchKnowledgeGraph(keyword: String!, limit: Int = 15): [SearchResult!]!
    executeCustomSparql(sparql: String!): SparqlQueryResult!

    # 6. Network Graph Visualization (CONSTRUCT equivalent)
    getVisualGraph(
      eventId: Int
      province: String
      limit: Int = 100
    ): VisualGraphData!

    # 7. System Health
    getHealth: GraphDbHealth!
  }
`;
