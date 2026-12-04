import gql from 'graphql-tag';

export const typeDefs = gql`
  input BBoxInput {
    west: Float!
    south: Float!
    east: Float!
    north: Float!
  }

  type PageInfo {
    endCursor: String
    hasNextPage: Boolean!
    totalCount: Int!
  }

  """
  Level 1 (MapSummary): Payload super-ringan khusus titik/cluster peta (< 10–30KB)
  """
  type MapSummaryItem {
    id: ID!
    lat: Float!
    lng: Float!
    type: String!
    count: Int!
    label: String
  }

  type MapViewportPayload {
    notModified: Boolean!
    serverTimestamp: String!
    totalInViewport: Int!
    items: [MapSummaryItem!]!
  }

  """
  Level 2 (LocationPopup): Data ringkas khusus popup ringkas saat marker diklik (< 2KB)
  """
  type PopupReportPreview {
    articleId: Int!
    titleEn: String
    publishDate: String
    times: [TimeEntity]
    primaryImpact: Impact
  }

  type LocationPopupSummary {
    id: ID!
    uri: String
    nameEn: String!
    nameTh: String
    role: String!
    adminLevel: Int
    category: String
    lat: Float
    lng: Float
    formattedAddress: String
    reportCount: Int!
    latestReport: PopupReportPreview
  }

  """
  Level 3 (EventDetail Triples): Paginasi cursor-based untuk pernyataan RDF & Turtle
  """
  type RdfTriple {
    subject: String!
    predicate: String!
    object: String!
    category: String!
  }

  type RdfTripleEdge {
    cursor: String!
    node: RdfTriple!
  }

  type RdfTripleConnection {
    edges: [RdfTripleEdge!]!
    pageInfo: PageInfo!
    turtle: String
  }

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

  type FloodEventEdge {
    cursor: String!
    node: FloodEvent!
  }

  type FloodEventConnection {
    edges: [FloodEventEdge!]!
    pageInfo: PageInfo!
  }

  type Impact {
    id: ID!
    uri: String
    impactType: String!
    rawExpression: String!
    quantityValue: Float
    unit: String
    scope: String
    locationId: String
    locationName: String
  }

  type TimeEntity {
    id: ID!
    uri: String
    timeExpression: String!
    calendarSystem: String
  }

  type GraphNode {
    id: String!
    label: String!
    type: String!
    adminLevel: Int
  }

  type GraphEdge {
    source: String!
    target: String!
    label: String!
  }

  type VisualGraphData {
    nodes: [GraphNode!]!
    edges: [GraphEdge!]!
  }

  type SpatialStatistics {
    totalProvinces: Int!
    totalEvents: Int!
    totalFloodLocations: Int!
    totalEvacuationLocations: Int!
    totalImpactRecords: Int!
  }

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

  type SearchResultEdge {
    cursor: String!
    node: SearchResult!
  }

  type SearchResultConnection {
    edges: [SearchResultEdge!]!
    pageInfo: PageInfo!
  }

  type SparqlQueryResult {
    query: String!
    executionTimeMs: Float!
    totalResults: Int!
    headers: [String!]!
    rows: [String!]!
  }

  type GraphDbHealth {
    status: String!
    repository: String!
    tripleCount: Int
    error: String
  }

  type Query {
    # --- 3-Level Optimized Web GIS Queries ---
    mapViewport(
      bbox: BBoxInput
      zoom: Int = 6
      province: String
      layers: [String]
      limit: Int = 500
      updatedSince: String
    ): MapViewportPayload!

    locationPopup(id: ID!, role: String): LocationPopupSummary

    eventsConnection(
      province: String
      bbox: BBoxInput
      first: Int = 20
      after: String
      updatedSince: String
    ): FloodEventConnection!

    searchConnection(
      keyword: String!
      first: Int = 15
      after: String
    ): SearchResultConnection!

    eventTriplesConnection(
      articleId: Int!
      first: Int = 50
      after: String
      includeTurtle: Boolean = false
    ): RdfTripleConnection!

    # --- Existing Backward-Compatible Queries ---
    getProvinces: [Province!]!
    getProvinceByName(name: String!): Province
    getLocationsByAdminLevel(adminLevel: Int!): [Location!]!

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
    getEvacuationLocations(province: String): [Location!]!
    getSpatialStatistics: SpatialStatistics!
    searchKnowledgeGraph(keyword: String!, limit: Int = 15): [SearchResult!]!
    executeCustomSparql(sparql: String!): SparqlQueryResult!
    getVisualGraph(eventId: Int, province: String, limit: Int = 100): VisualGraphData!
    getHealth: GraphDbHealth!
  }
`;
