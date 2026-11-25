import { querySparql, executeRawSparql, checkGraphDbHealth } from '../services/sparqlClient.js';

export const resolvers = {
  Query: {
    // 1. Get all provinces with event statistics (deduplicated by label)
    getProvinces: async () => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT ?label (SAMPLE(?prov) AS ?provUri) (SAMPLE(?nameTh) AS ?thName) (SAMPLE(?lat) AS ?latitude) (SAMPLE(?lng) AS ?longitude) (COUNT(DISTINCT ?event) AS ?eventCount)
        WHERE {
          ?prov a flood:Province ;
                rdfs:label ?label .
          OPTIONAL { ?prov flood:nameTh ?nameTh . }
          OPTIONAL { ?prov geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL {
            ?loc flood:hasParentLocation* ?prov .
            ?event flood:hasLocation_Flood ?loc .
          }
        }
        GROUP BY ?label
        ORDER BY DESC(?eventCount)
      `;

      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.provUri ? r.provUri.split('/').pop() : r.label.toLowerCase().replace(/\W+/g, '_'),
        uri: r.provUri || `http://example.org/resource/loc_${r.label.toLowerCase().replace(/\W+/g, '_')}`,
        nameEn: r.label,
        nameTh: r.thName || null,
        lat: r.latitude ? parseFloat(r.latitude) : null,
        lng: r.longitude ? parseFloat(r.longitude) : null,
        eventCount: parseInt(r.eventCount || '0', 10)
      }));
    },

    // 2. Get Province by Name with nested flood events
    getProvinceByName: async (_, { name }) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT ?prov ?label ?nameTh ?lat ?lng
        WHERE {
          ?prov a flood:Province ;
                rdfs:label ?label .
          OPTIONAL { ?prov flood:nameTh ?nameTh . }
          OPTIONAL { ?prov geo:lat ?lat ; geo:long ?lng . }
          FILTER(CONTAINS(LCASE(?label), LCASE("${name.replace(/"/g, '')}")))
        }
        LIMIT 1
      `;
      const rows = await querySparql(sparql);
      if (rows.length === 0) return null;

      const r = rows[0];
      return {
        id: r.prov.split('/').pop(),
        uri: r.prov,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        lat: r.lat ? parseFloat(r.lat) : null,
        lng: r.lng ? parseFloat(r.lng) : null
      };
    },

    // 3. Get Flood Events with filtering
    getFloodEvents: async (_, { province, startDate, endDate, impactType, limit = 50, offset = 0 }) => {
      let filterProv = '';
      if (province && province.trim() && province.toLowerCase() !== 'all') {
        const cleanProv = province.replace(/["\\]/g, '').trim();
        filterProv = `
          ?loc flood:hasParentLocation* ?prov .
          ?prov a flood:Province ; rdfs:label ?provLabel .
          FILTER(CONTAINS(LCASE(?provLabel), LCASE("${cleanProv}")))
        `;
      }

      let filterImpact = '';
      if (impactType && impactType.trim() && impactType.toUpperCase() !== 'ALL') {
        const cleanImp = impactType.replace(/[^a-zA-Z0-9_]/g, '').trim();
        filterImpact = `
          ?event flood:hasImpact ?impactMatch .
          ?impactMatch a flood:${cleanImp} .
        `;
      }

      let filterDate = '';
      if (startDate && startDate.trim()) {
        const cleanStart = startDate.replace(/["\\]/g, '').trim();
        filterDate += `\nFILTER(BOUND(?publishDate) && ?publishDate >= "${cleanStart}")`;
      }
      if (endDate && endDate.trim()) {
        const cleanEnd = endDate.replace(/["\\]/g, '').trim();
        filterDate += `\nFILTER(BOUND(?publishDate) && ?publishDate <= "${cleanEnd}")`;
      }

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT DISTINCT ?event ?articleId ?title ?titleEn ?titleTh ?publishDate ?url ?contentSummary
        WHERE {
          ?event a flood:FloodEvent ;
                 flood:articleId ?articleId .
          OPTIONAL { ?event rdfs:label ?title . }
          OPTIONAL { ?event flood:titleEn ?titleEn . }
          OPTIONAL { ?event flood:titleTh ?titleTh . }
          OPTIONAL { ?event flood:publishDate ?publishDate . }
          OPTIONAL { ?event flood:url ?url . }
          OPTIONAL { ?event flood:contentSummary ?contentSummary . }
          
          ${filterProv ? `?event flood:hasLocation_Flood ?loc . ${filterProv}` : ''}
          ${filterImpact}
          ${filterDate}
        }
        ORDER BY DESC(?articleId)
        LIMIT ${parseInt(limit, 10)}
        OFFSET ${parseInt(offset, 10)}
      `;

      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.event.split('/').pop(),
        uri: r.event,
        articleId: parseInt(r.articleId, 10),
        title: r.title,
        titleEn: r.titleEn || r.title,
        titleTh: r.titleTh || null,
        publishDate: r.publishDate || null,
        url: r.url || null,
        contentSummary: r.contentSummary || null
      }));
    },

    // 3b. Count Flood Events matching filter
    getFloodEventsCount: async (_, { province, startDate, endDate, impactType }) => {
      let filterProv = '';
      if (province && province.trim() && province.toLowerCase() !== 'all') {
        const cleanProv = province.replace(/["\\]/g, '').trim();
        filterProv = `
          ?event flood:hasLocation_Flood ?loc .
          ?loc flood:hasParentLocation* ?prov .
          ?prov a flood:Province ; rdfs:label ?provLabel .
          FILTER(CONTAINS(LCASE(?provLabel), LCASE("${cleanProv}")))
        `;
      }

      let filterImpact = '';
      if (impactType && impactType.trim() && impactType.toUpperCase() !== 'ALL') {
        const cleanImp = impactType.replace(/[^a-zA-Z0-9_]/g, '').trim();
        filterImpact = `
          ?event flood:hasImpact ?impactMatch .
          ?impactMatch a flood:${cleanImp} .
        `;
      }

      let filterDate = '';
      if (startDate && startDate.trim()) {
        const cleanStart = startDate.replace(/["\\]/g, '').trim();
        filterDate += `\nFILTER(BOUND(?publishDate) && ?publishDate >= "${cleanStart}")`;
      }
      if (endDate && endDate.trim()) {
        const cleanEnd = endDate.replace(/["\\]/g, '').trim();
        filterDate += `\nFILTER(BOUND(?publishDate) && ?publishDate <= "${cleanEnd}")`;
      }

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT (COUNT(DISTINCT ?event) AS ?count)
        WHERE {
          ?event a flood:FloodEvent .
          ${(startDate || endDate) ? 'OPTIONAL { ?event flood:publishDate ?publishDate . }' : ''}
          ${filterProv}
          ${filterImpact}
          ${filterDate}
        }
      `;

      const rows = await querySparql(sparql);
      if (rows.length === 0) return 0;
      return parseInt(rows[0].count, 10) || 0;
    },

    // 4. Get Flood Event by ID
    getFloodEventById: async (_, { id }) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT ?event ?articleId ?title ?titleEn ?titleTh ?publishDate ?url ?contentSummary
        WHERE {
          ?event a flood:FloodEvent ;
                 flood:articleId ${parseInt(id, 10)} ;
                 flood:articleId ?articleId .
          OPTIONAL { ?event rdfs:label ?title . }
          OPTIONAL { ?event flood:titleEn ?titleEn . }
          OPTIONAL { ?event flood:titleTh ?titleTh . }
          OPTIONAL { ?event flood:publishDate ?publishDate . }
          OPTIONAL { ?event flood:url ?url . }
          OPTIONAL { ?event flood:contentSummary ?contentSummary . }
        }
        LIMIT 1
      `;
      const rows = await querySparql(sparql);
      if (rows.length === 0) return null;
      const r = rows[0];
      return {
        id: r.event.split('/').pop(),
        uri: r.event,
        articleId: parseInt(r.articleId, 10),
        title: r.title,
        titleEn: r.titleEn,
        titleTh: r.titleTh,
        publishDate: r.publishDate,
        url: r.url,
        contentSummary: r.contentSummary
      };
    },

    // 5. Get Evacuation Locations
    getEvacuationLocations: async (_, { province }) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT DISTINCT ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
        WHERE {
          ?event flood:hasLocation_Evacuation ?loc .
          ?loc rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
          ${province ? `
            ?loc flood:hasParentLocation* ?prov .
            ?prov a flood:Province ; rdfs:label ?provLabel .
            FILTER(CONTAINS(LCASE(?provLabel), LCASE("${province.replace(/"/g, '')}")))
          ` : ''}
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? parseFloat(r.lat) : null,
        lng: r.lng ? parseFloat(r.lng) : null,
        formattedAddress: r.address || null
      }));
    },

    // 6. Spatial Statistics
    getSpatialStatistics: async () => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        SELECT 
          (COUNT(DISTINCT ?prov) AS ?totalProvinces)
          (COUNT(DISTINCT ?event) AS ?totalEvents)
          (COUNT(DISTINCT ?floodLoc) AS ?totalFloodLocs)
          (COUNT(DISTINCT ?evacLoc) AS ?totalEvacLocs)
          (COUNT(DISTINCT ?impact) AS ?totalImpacts)
        WHERE {
          { ?prov a flood:Province . }
          UNION { ?event a flood:FloodEvent . }
          UNION { ?event flood:hasLocation_Flood ?floodLoc . }
          UNION { ?event flood:hasLocation_Evacuation ?evacLoc . }
          UNION { ?impact a ?type . FILTER(?type IN (flood:HumanImpact, flood:StructuralImpact, flood:HydrologicalMetric, flood:ImpactEntity)) }
        }
      `;
      const rows = await querySparql(sparql);
      const r = rows[0] || {};
      return {
        totalProvinces: parseInt(r.totalProvinces || '77', 10),
        totalEvents: parseInt(r.totalEvents || '695', 10),
        totalFloodLocations: parseInt(r.totalFloodLocs || '0', 10),
        totalEvacuationLocations: parseInt(r.totalEvacLocs || '0', 10),
        totalImpactRecords: parseInt(r.totalImpacts || '0', 10)
      };
    },

    // 7. Semantic Search Across Knowledge Graph
    searchKnowledgeGraph: async (_, { keyword, limit = 15 }) => {
      const clean = keyword.replace(/"/g, '').trim();
      if (!clean) return [];

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT DISTINCT ?entity ?label ?nameTh ?type ?lat ?lng ?address ?provLabel
        WHERE {
          {
            # 1. Match Province
            ?entity a flood:Province ;
                    rdfs:label ?label .
            OPTIONAL { ?entity flood:nameTh ?nameTh . }
            OPTIONAL { ?entity geo:lat ?lat ; geo:long ?lng . }
            BIND("Province" AS ?type)
            BIND(?label AS ?provLabel)
            FILTER(CONTAINS(LCASE(?label), LCASE("${clean}")) || (BOUND(?nameTh) && CONTAINS(?nameTh, "${clean}")))
          }
          UNION
          {
            # 2. Match Inundated Location
            ?event flood:hasLocation_Flood ?entity .
            ?entity rdfs:label ?label .
            OPTIONAL { ?entity flood:nameTh ?nameTh . }
            OPTIONAL { ?entity geo:lat ?lat ; geo:long ?lng . }
            OPTIONAL { ?entity flood:formattedAddress ?address . }
            OPTIONAL {
              ?entity flood:hasParentLocation* ?prov .
              ?prov a flood:Province ; rdfs:label ?provLabel .
            }
            BIND("FloodSite" AS ?type)
            FILTER(CONTAINS(LCASE(?label), LCASE("${clean}")) || (BOUND(?nameTh) && CONTAINS(?nameTh, "${clean}")) || (BOUND(?address) && CONTAINS(LCASE(?address), LCASE("${clean}"))))
          }
          UNION
          {
            # 3. Match Evacuation Center
            ?event flood:hasLocation_Evacuation ?entity .
            ?entity rdfs:label ?label .
            OPTIONAL { ?entity flood:nameTh ?nameTh . }
            OPTIONAL { ?entity geo:lat ?lat ; geo:long ?lng . }
            OPTIONAL { ?entity flood:formattedAddress ?address . }
            OPTIONAL {
              ?entity flood:hasParentLocation* ?prov .
              ?prov a flood:Province ; rdfs:label ?provLabel .
            }
            BIND("EvacuationHub" AS ?type)
            FILTER(CONTAINS(LCASE(?label), LCASE("${clean}")) || (BOUND(?nameTh) && CONTAINS(?nameTh, "${clean}")) || (BOUND(?address) && CONTAINS(LCASE(?address), LCASE("${clean}"))))
          }
        }
        LIMIT ${parseInt(limit, 10)}
      `;

      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.entity.split('/').pop(),
        uri: r.entity,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        type: r.type,
        provinceName: r.provLabel || null,
        lat: r.lat ? parseFloat(r.lat) : null,
        lng: r.lng ? parseFloat(r.lng) : null,
        formattedAddress: r.address || null,
        sparqlQuery: sparql.trim()
      }));
    },

    // 8. Execute Custom Raw SPARQL
    executeCustomSparql: async (_, { sparql }) => {
      return await executeRawSparql(sparql);
    },

    // 9. Visual Graph Data (Nodes + Edges for Cytoscape / Vis.js)
    getVisualGraph: async (_, { eventId, province, limit = 100 }) => {
      let filterClause = '';
      if (eventId) {
        filterClause += `FILTER(?event = <http://example.org/resource/event_${eventId}>) `;
      }
      if (province) {
        filterClause += `
          ?loc flood:hasParentLocation* ?prov .
          ?prov a flood:Province ; rdfs:label ?provLabel .
          FILTER(CONTAINS(LCASE(?provLabel), LCASE("${province.replace(/"/g, '')}")))
        `;
      }

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT ?event ?eventLabel ?rel ?loc ?locLabel ?locType ?prov ?provLabel
        WHERE {
          ?event a flood:FloodEvent ;
                 rdfs:label ?eventLabel ;
                 ?rel ?loc .
          FILTER(?rel IN (flood:hasLocation_Flood, flood:hasLocation_Evacuation))
          ?loc rdfs:label ?locLabel ;
               a ?locType .
          OPTIONAL {
            ?loc flood:hasParentLocation ?prov .
            ?prov a flood:Province ; rdfs:label ?provLabel .
          }
          ${filterClause}
        }
        LIMIT ${parseInt(limit, 10)}
      `;

      const rows = await querySparql(sparql);
      const nodeMap = new Map();
      const edges = [];

      for (const r of rows) {
        const eventId = r.event.split('/').pop();
        const locId = r.loc.split('/').pop();

        if (!nodeMap.has(eventId)) {
          nodeMap.set(eventId, { id: eventId, label: r.eventLabel, type: 'FloodEvent' });
        }
        if (!nodeMap.has(locId)) {
          nodeMap.set(locId, { id: locId, label: r.locLabel, type: r.locType.split('#').pop() || 'Location' });
        }

        const relName = r.rel.split('#').pop();
        edges.push({
          source: eventId,
          target: locId,
          label: relName === 'hasLocation_Evacuation' ? 'EVACUATES_TO' : 'FLOODS_AT'
        });

        if (r.prov && r.provLabel) {
          const provId = r.prov.split('/').pop();
          if (!nodeMap.has(provId)) {
            nodeMap.set(provId, { id: provId, label: r.provLabel, type: 'Province' });
          }
          edges.push({
            source: locId,
            target: provId,
            label: 'LOCATED_IN'
          });
        }
      }

      // If inspecting a specific event, also fetch associated impact entities and their relations
      if (eventId) {
        const impactSparql = `
          PREFIX flood: <http://example.org/ontology/flood#>
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

          SELECT ?impact ?impactLabel ?impactType ?scope ?loc
          WHERE {
            <http://example.org/resource/event_${eventId}> flood:hasImpact ?impact .
            ?impact rdfs:label ?impactLabel ;
                    a ?impactType .
            FILTER(?impactType != flood:ImpactEntity)
            OPTIONAL { ?impact flood:impactScope ?scope . }
            OPTIONAL { ?impact flood:hasImpactLocation ?loc . }
          }
          LIMIT 30
        `;
        try {
          const impactRows = await querySparql(impactSparql);
          for (const ir of impactRows) {
            const impId = ir.impact.split('/').pop();
            const impType = ir.impactType.split('#').pop() || 'Impact';
            const scope = ir.scope || 'EVENT_AGGREGATE';
            if (!nodeMap.has(impId)) {
              nodeMap.set(impId, {
                id: impId,
                label: ir.impactLabel || impId,
                type: impType,
              });
            }
            edges.push({
              source: `event_${eventId}`,
              target: impId,
              label: scope === 'LOCATION_SPECIFIC' ? 'HAS_SITE_IMPACT' : 'HAS_EVENT_IMPACT',
            });
            if (ir.loc) {
              const targetLocId = ir.loc.split('/').pop();
              if (nodeMap.has(targetLocId)) {
                edges.push({
                  source: impId,
                  target: targetLocId,
                  label: 'IMPACTS_SITE',
                });
              }
            }
          }
        } catch (e) {
          console.warn('Could not fetch impact nodes for visual graph:', e);
        }
      }

      return {
        nodes: Array.from(nodeMap.values()),
        edges
      };
    },

    // 10. Health Check
    getHealth: async () => {
      return await checkGraphDbHealth();
    }
  },

  // Field Resolvers for nested relations
  FloodEvent: {
    floodLocations: async (parent) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
        WHERE {
          <${parent.uri}> flood:hasLocation_Flood ?loc .
          ?loc rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? parseFloat(r.lat) : null,
        lng: r.lng ? parseFloat(r.lng) : null,
        formattedAddress: r.address || null
      }));
    },
    evacuationLocations: async (parent) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
        WHERE {
          <${parent.uri}> flood:hasLocation_Evacuation ?loc .
          ?loc rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? parseFloat(r.lat) : null,
        lng: r.lng ? parseFloat(r.lng) : null,
        formattedAddress: r.address || null
      }));
    },
    impacts: async (parent) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT ?impact ?type ?expr ?val ?unit ?scope ?loc ?locLabel
        WHERE {
          <${parent.uri}> flood:hasImpact ?impact .
          ?impact a ?type ;
                  flood:rawImpactExpression ?expr .
          OPTIONAL { ?impact flood:quantityValue ?val . }
          OPTIONAL { ?impact flood:unit ?unit . }
          OPTIONAL { ?impact flood:impactScope ?scope . }
          OPTIONAL {
            ?impact flood:hasImpactLocation ?loc .
            OPTIONAL { ?loc rdfs:label ?locLabel . }
          }
          FILTER(?type != flood:ImpactEntity)
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.impact.split('/').pop(),
        uri: r.impact,
        impactType: r.type.split('#').pop() || 'Impact',
        rawExpression: r.expr,
        quantityValue: r.val ? parseFloat(r.val) : null,
        unit: r.unit || null,
        scope: r.scope || 'EVENT_AGGREGATE',
        locationId: r.loc ? r.loc.split('/').pop() : null,
        locationName: r.locLabel || null
      }));
    },
    times: async (parent) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT ?time ?expr ?cal
        WHERE {
          <${parent.uri}> flood:occursOnDate ?time .
          ?time flood:timeExpression ?expr .
          OPTIONAL { ?time flood:calendarSystem ?cal . }
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map(r => ({
        id: r.time.split('/').pop(),
        uri: r.time,
        timeExpression: r.expr,
        calendarSystem: r.cal || 'CommonEra'
      }));
    }
  }
};
