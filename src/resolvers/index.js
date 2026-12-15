import { querySparql, executeRawSparql, checkGraphDbHealth } from '../services/sparqlClient.js';
import {
  ensureSpatialIndex,
  queryViewportSpatialIndex,
} from '../services/spatialIndexCache.js';

function encodeCursor(offset) {
  return Buffer.from(`cursor:${offset}`, 'utf8').toString('base64');
}

function decodeCursor(after) {
  if (!after) return 0;
  try {
    const raw = Buffer.from(String(after), 'base64').toString('utf8');
    const match = raw.match(/^cursor:(\d+)$/);
    return match ? parseInt(match[1], 10) + 1 : 0;
  } catch {
    return 0;
  }
}

export const resolvers = {
  Query: {
    // --- LEVEL 1: Viewport & Server-Aggregated Map Summary ---
    mapViewport: async (_, args) => {
      const safeLimit = Math.min(Math.max(args.limit || 500, 1), 1000);
      return queryViewportSpatialIndex({ ...args, limit: safeLimit });
    },

    // --- LEVEL 2: Lightweight Single-Marker Popup Summary (< 1.5KB) ---
    locationPopup: async (_, { id, role = 'FLOOD' }) => {
      const cleanId = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
      const locUri = cleanId.startsWith('loc_')
        ? `http://example.org/resource/${cleanId}`
        : `http://example.org/resource/loc_${cleanId}`;
      const isEvac = String(role).toUpperCase().includes('EVAC');
      const pred = isEvac ? 'flood:hasLocation_Evacuation' : 'flood:hasLocation_Flood';

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
               (COUNT(DISTINCT ?event) AS ?reportCount)
               (MAX(?artId) AS ?latestArtId)
        WHERE {
          BIND(<${locUri}> AS ?loc)
          ?loc rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
          OPTIONAL {
            ?event ${pred} ?loc ;
                   flood:articleId ?artId .
          }
        }
        GROUP BY ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
        LIMIT 1
      `;

      const rows = await querySparql(sparql);
      if (rows.length === 0) return null;
      const r = rows[0];
      const latestArtId = r.latestArtId ? parseInt(r.latestArtId, 10) : null;

      let latestReport = null;
      if (latestArtId) {
        const evRows = await querySparql(`
          PREFIX flood: <http://example.org/ontology/flood#>
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          SELECT ?title ?titleEn ?publishDate ?time ?timeExpression ?calendarSystem
                 ?imp ?impType ?impExpr ?impVal ?impUnit
          WHERE {
            ?event a flood:FloodEvent ;
                   flood:articleId ${latestArtId} .
            OPTIONAL { ?event rdfs:label ?title . }
            OPTIONAL { ?event flood:titleEn ?titleEn . }
            OPTIONAL { ?event flood:publishDate ?publishDate . }
            OPTIONAL {
              ?event flood:occursOnDate ?time .
              ?time flood:timeExpression ?timeExpression .
              OPTIONAL { ?time flood:calendarSystem ?calendarSystem . }
            }
            OPTIONAL {
              ?event flood:hasImpact ?imp .
              ?imp a ?impType ; flood:rawImpactExpression ?impExpr .
              FILTER(?impType != flood:ImpactEntity)
              OPTIONAL { ?imp flood:quantityValue ?impVal . }
              OPTIONAL { ?imp flood:unit ?impUnit . }
            }
          }
          LIMIT 1
        `);

        if (evRows.length > 0) {
          const er = evRows[0];
          latestReport = {
            articleId: latestArtId,
            titleEn: er.titleEn || er.title || null,
            publishDate: er.publishDate || null,
            times: er.time && er.timeExpression
              ? [{
                  id: er.time.split('/').pop(),
                  uri: er.time,
                  timeExpression: er.timeExpression,
                  calendarSystem: er.calendarSystem || 'CommonEra',
                }]
              : [],
            primaryImpact: er.imp
              ? {
                  id: er.imp.split('/').pop(),
                  impactType: er.impType?.split('#').pop() || 'Impact',
                  rawExpression: er.impExpr,
                  quantityValue: er.impVal ? parseFloat(er.impVal) : null,
                  unit: er.impUnit || null,
                }
              : null,
          };
        }
      }

      return {
        id: cleanId,
        uri: locUri,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        role: isEvac ? 'EVACUATION' : 'FLOOD',
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
        reportCount: parseInt(r.reportCount || '0', 10),
        latestReport,
      };
    },

    // --- Relay Cursor-Paginated Flood Events ---
    eventsConnection: async (
      _,
      { province, bbox, first = 20, after, updatedSince },
      context
    ) => {
      const safeFirst = Math.min(Math.max(first || 20, 1), 50);
      const offset = decodeCursor(after);

      let leadClause = '';
      let filterClause = '';
      if (province && province.trim() && province.toLowerCase() !== 'all') {
        const idx = await ensureSpatialIndex();
        const target = province.replace(/\s+Province/i, '').trim().toLowerCase();
        const matchedProvs = idx.provinces.filter((p) =>
          p.nameEn.toLowerCase().includes(target)
        );
        const allUris = [
          ...new Set(matchedProvs.flatMap((p) => (p.uris && p.uris.length ? p.uris : [p.uri]))),
        ].filter(Boolean);
        if (allUris.length > 0) {
          const uriValues = allUris.map((u) => `<${u}>`).join(' ');
          leadClause = `
            VALUES ?prov { ${uriValues} }
            ?loc flood:hasParentLocation* ?prov .
            ?event flood:hasLocation_Flood ?loc .
          `;
        } else {
          const cleanProv = province
            .replace(/\s+Province$/i, '')
            .replace(/["\\]/g, '')
            .trim();
          leadClause = `
            ?prov a flood:Province ; rdfs:label ?provLabel .
            FILTER(CONTAINS(LCASE(?provLabel), LCASE("${cleanProv}")))
            ?loc flood:hasParentLocation* ?prov .
            ?event flood:hasLocation_Flood ?loc .
          `;
        }
      } else if (bbox) {
        leadClause = `
          ?loc <http://www.w3.org/2003/01/geo/wgs84_pos#lat> ?bLat ;
               <http://www.w3.org/2003/01/geo/wgs84_pos#long> ?bLng .
          FILTER(?bLat >= ${Number(bbox.south)} && ?bLat <= ${Number(bbox.north)} && ?bLng >= ${Number(bbox.west)} && ?bLng <= ${Number(bbox.east)})
          ?event flood:hasLocation_Flood ?loc .
        `;
      }

      if (updatedSince && updatedSince.trim()) {
        const cleanSince = updatedSince.replace(/["\\]/g, '').trim();
        filterClause += `\nFILTER(!BOUND(?publishDate) || ?publishDate >= "${cleanSince}")`;
      }

      const [rows, countRows] = await Promise.all([
        querySparql(`
          PREFIX flood: <http://example.org/ontology/flood#>
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          SELECT DISTINCT ?event ?articleId ?title ?titleEn ?titleTh ?publishDate ?url
          WHERE {
            ${leadClause}
            ?event a flood:FloodEvent ;
                   flood:articleId ?articleId .
            OPTIONAL { ?event rdfs:label ?title . }
            OPTIONAL { ?event flood:titleEn ?titleEn . }
            OPTIONAL { ?event flood:titleTh ?titleTh . }
            OPTIONAL { ?event flood:publishDate ?publishDate . }
            OPTIONAL { ?event flood:url ?url . }
            ${filterClause}
          }
          ORDER BY DESC(?articleId)
          LIMIT ${safeFirst + 1}
          OFFSET ${offset}
        `),
        querySparql(`
          PREFIX flood: <http://example.org/ontology/flood#>
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          SELECT (COUNT(DISTINCT ?event) AS ?total)
          WHERE {
            ${leadClause}
            ?event a flood:FloodEvent .
            ${updatedSince ? 'OPTIONAL { ?event flood:publishDate ?publishDate . }' : ''}
            ${filterClause}
          }
        `),
      ]);

      const hasNextPage = rows.length > safeFirst;
      const slice = hasNextPage ? rows.slice(0, safeFirst) : rows;
      const totalCount = parseInt(countRows[0]?.total || String(slice.length), 10);

      const edges = slice.map((r, idx) => ({
        cursor: encodeCursor(offset + idx),
        node: {
          id: r.event.split('/').pop(),
          uri: r.event,
          articleId: parseInt(r.articleId, 10),
          title: r.title,
          titleEn: r.titleEn || r.title,
          titleTh: r.titleTh || null,
          publishDate: r.publishDate || null,
          url: r.url || null,
          contentSummary: null,
        },
      }));

      return {
        edges,
        pageInfo: {
          endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null,
          hasNextPage,
          totalCount,
        },
      };
    },

    // --- Relay Cursor-Paginated Search ---
    searchConnection: async (_, { keyword, first = 15, after }) => {
      const safeFirst = Math.min(Math.max(first || 15, 1), 50);
      const offset = decodeCursor(after);
      const all = await resolvers.Query.searchKnowledgeGraph(
        _,
        { keyword, limit: offset + safeFirst + 1 }
      );
      const slice = all.slice(offset, offset + safeFirst);
      const hasNextPage = all.length > offset + safeFirst;
      const edges = slice.map((item, idx) => ({
        cursor: encodeCursor(offset + idx),
        node: item,
      }));
      return {
        edges,
        pageInfo: {
          endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null,
          hasNextPage,
          totalCount: all.length,
        },
      };
    },

    // --- LEVEL 3: Relay Cursor-Paginated Event RDF Triples & Optional Turtle ---
    eventTriplesConnection: async (
      _,
      { articleId, first = 50, after, includeTurtle = false }
    ) => {
      const safeFirst = Math.min(Math.max(first || 50, 1), 200);
      const offset = decodeCursor(after);
      const eventUri = `http://example.org/resource/event_${parseInt(articleId, 10)}`;

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        SELECT ?s ?p ?o
        WHERE {
          {
            BIND(<${eventUri}> AS ?s)
            ?s ?p ?o .
          }
          UNION
          {
            <${eventUri}> ?rel ?s .
            FILTER(?rel IN (flood:hasLocation_Flood, flood:hasLocation_Evacuation, flood:hasImpact, flood:occursOnDate))
            ?s ?p ?o .
          }
        }
      `;

      const rows = await querySparql(sparql);
      const triples = rows.map((r) => {
        const sShort = r.s.replace('http://example.org/resource/', 'res:');
        const pShort = r.p
          .replace('http://example.org/ontology/flood#', 'flood:')
          .replace('http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'rdf:')
          .replace('http://www.w3.org/2000/01/rdf-schema#', 'rdfs:')
          .replace('http://www.w3.org/2003/01/geo/wgs84_pos#', 'geo:');
        const isUri = r.o.startsWith('http://') || r.o.startsWith('https://');
        const oShort = isUri
          ? r.o
              .replace('http://example.org/resource/', 'res:')
              .replace('http://example.org/ontology/flood#', 'flood:')
          : `"${r.o}"`;
        const category =
          pShort === 'rdf:type'
            ? 'ClassAssertion'
            : isUri
              ? 'ObjectProperty'
              : 'DatatypeProperty';
        return { subject: sShort, predicate: pShort, object: oShort, category };
      });

      const slice = triples.slice(offset, offset + safeFirst);
      const hasNextPage = triples.length > offset + safeFirst;
      const edges = slice.map((node, idx) => ({
        cursor: encodeCursor(offset + idx),
        node,
      }));

      let turtle = null;
      if (includeTurtle) {
        turtle = [
          '@prefix flood: <http://example.org/ontology/flood#> .',
          '@prefix res:   <http://example.org/resource/> .',
          '@prefix rdfs:  <http://www.w3.org/2000/01/rdf-schema#> .',
          '@prefix geo:   <http://www.w3.org/2003/01/geo/wgs84_pos#> .',
          '',
          ...triples.map((t) => `${t.subject} ${t.predicate} ${t.object} .`),
        ].join('\n');
      }

      return {
        edges,
        pageInfo: {
          endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null,
          hasNextPage,
          totalCount: triples.length,
        },
        turtle,
      };
    },

    // --- Fast Cached Backward-Compatible Queries ---
    getProvinces: async () => {
      const idx = await ensureSpatialIndex();
      return idx.provinces;
    },

    getSpatialStatistics: async () => {
      const idx = await ensureSpatialIndex();
      return (
        idx.stats || {
          totalProvinces: idx.provinces.length,
          totalEvents: 0,
          totalFloodLocations: idx.points.length,
          totalEvacuationLocations: 0,
          totalImpactRecords: 0,
        }
      );
    },

    getProvinceByName: async (_, { name }) => {
      const idx = await ensureSpatialIndex();
      const target = String(name || '').toLowerCase().trim();
      return (
        idx.provinces.find((p) => p.nameEn.toLowerCase().includes(target)) || null
      );
    },

    getLocationsByAdminLevel: async (_, { adminLevel }) => {
      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>
        SELECT ?loc ?label ?nameTh ?category ?lat ?lng ?address
        WHERE {
          ?loc flood:adminLevel ${parseInt(adminLevel, 10)} ;
               rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
        }
        LIMIT 200
      `;
      const rows = await querySparql(sparql);
      return rows.map((r) => ({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: parseInt(adminLevel, 10),
        category: r.category || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
      }));
    },

    getFloodEvents: async (
      _,
      { province, startDate, endDate, impactType, limit = 50, offset = 0 }
    ) => {
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
      const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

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
        LIMIT ${safeLimit}
        OFFSET ${safeOffset}
      `;

      const rows = await querySparql(sparql);
      return rows.map((r) => ({
        id: r.event.split('/').pop(),
        uri: r.event,
        articleId: parseInt(r.articleId, 10),
        title: r.title,
        titleEn: r.titleEn || r.title,
        titleTh: r.titleTh || null,
        publishDate: r.publishDate || null,
        url: r.url || null,
        contentSummary: r.contentSummary || null,
      }));
    },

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
          ${startDate || endDate ? 'OPTIONAL { ?event flood:publishDate ?publishDate . }' : ''}
          ${filterProv}
          ${filterImpact}
          ${filterDate}
        }
      `;

      const rows = await querySparql(sparql);
      if (rows.length === 0) return 0;
      return parseInt(rows[0].count, 10) || 0;
    },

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
        contentSummary: r.contentSummary,
      };
    },

    getEvacuationLocations: async (_, { province }) => {
      let provFilterClause = '';
      if (province && province.trim() && province.toLowerCase() !== 'all') {
        const idx = await ensureSpatialIndex();
        const target = province.replace(/\s+Province$/i, '').trim().toLowerCase();
        const matchedProvs = idx.provinces.filter((p) =>
          p.nameEn.toLowerCase().includes(target)
        );
        const allUris = [
          ...new Set(
            matchedProvs.flatMap((p) => (p.uris && p.uris.length ? p.uris : [p.uri]))
          ),
        ].filter(Boolean);

        if (allUris.length > 0) {
          const uriValues = allUris.map((u) => `<${u}>`).join(' ');
          provFilterClause = `
            VALUES ?prov { ${uriValues} }
            ?loc flood:hasParentLocation* ?prov .
          `;
        } else {
          const cleanProv = province
            .replace(/\s+Province$/i, '')
            .replace(/["\\]/g, '')
            .trim();
          provFilterClause = `
            ?loc flood:hasParentLocation* ?prov .
            ?prov a flood:Province ; rdfs:label ?provLabel .
            FILTER(CONTAINS(LCASE(?provLabel), LCASE("${cleanProv}")))
          `;
        }
      }

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT DISTINCT ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
        WHERE {
          ${provFilterClause}
          ?event flood:hasLocation_Evacuation ?loc .
          ?loc rdfs:label ?label .
          OPTIONAL { ?loc flood:nameTh ?nameTh . }
          OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
          OPTIONAL { ?loc flood:category ?category . }
          OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
          OPTIONAL { ?loc flood:formattedAddress ?address . }
        }
      `;
      const rows = await querySparql(sparql);
      return rows.map((r) => ({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
      }));
    },

    searchKnowledgeGraph: async (_, { keyword, limit = 15 }) => {
      const clean = keyword.replace(/"/g, '').trim();
      if (!clean) return [];
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 100);

      const sparql = `
        PREFIX flood: <http://example.org/ontology/flood#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

        SELECT DISTINCT ?entity ?label ?nameTh ?type ?lat ?lng ?address ?provLabel
        WHERE {
          {
            ?entity a flood:Province ; rdfs:label ?label .
            OPTIONAL { ?entity flood:nameTh ?nameTh . }
            OPTIONAL { ?entity geo:lat ?lat ; geo:long ?lng . }
            BIND("Province" AS ?type)
            BIND(?label AS ?provLabel)
            FILTER(CONTAINS(LCASE(?label), LCASE("${clean}")) || (BOUND(?nameTh) && CONTAINS(?nameTh, "${clean}")))
          }
          UNION
          {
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
        LIMIT ${safeLimit}
      `;

      const rows = await querySparql(sparql);
      return rows.map((r) => ({
        id: r.entity.split('/').pop(),
        uri: r.entity,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        type: r.type,
        provinceName: r.provLabel || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
        sparqlQuery: sparql.trim(),
      }));
    },

    executeCustomSparql: async (_, { sparql }) => {
      return executeRawSparql(sparql);
    },

    getVisualGraph: async (_, { eventId, province, limit = 100 }) => {
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 200);
      let filterClause = '';
      if (eventId) {
        filterClause += `FILTER(?event = <http://example.org/resource/event_${parseInt(eventId, 10)}>) `;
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
        LIMIT ${safeLimit}
      `;

      const rows = await querySparql(sparql);
      const nodeMap = new Map();
      const edges = [];

      for (const r of rows) {
        const evKey = r.event.split('/').pop();
        const locId = r.loc.split('/').pop();

        if (!nodeMap.has(evKey)) {
          nodeMap.set(evKey, { id: evKey, label: r.eventLabel, type: 'FloodEvent' });
        }
        if (!nodeMap.has(locId)) {
          nodeMap.set(locId, {
            id: locId,
            label: r.locLabel,
            type: r.locType.split('#').pop() || 'Location',
          });
        }

        const relName = r.rel.split('#').pop();
        edges.push({
          source: evKey,
          target: locId,
          label: relName === 'hasLocation_Evacuation' ? 'EVACUATES_TO' : 'FLOODS_AT',
        });

        if (r.prov && r.provLabel) {
          const provId = r.prov.split('/').pop();
          if (!nodeMap.has(provId)) {
            nodeMap.set(provId, { id: provId, label: r.provLabel, type: 'Province' });
          }
          edges.push({
            source: locId,
            target: provId,
            label: 'LOCATED_IN',
          });
        }
      }

      return { nodes: Array.from(nodeMap.values()), edges };
    },

    getHealth: async () => checkGraphDbHealth(),
  },

  // --- Batched DataLoader Field Resolvers (Zero N+1!) ---
  FloodEvent: {
    floodLocations: async (parent, _, context) =>
      context.loaders.floodLocationsByEvent.load(parent.uri),
    evacuationLocations: async (parent, _, context) =>
      context.loaders.evacLocationsByEvent.load(parent.uri),
    impacts: async (parent, _, context) =>
      context.loaders.impactsByEvent.load(parent.uri),
    times: async (parent, _, context) =>
      context.loaders.timesByEvent.load(parent.uri),
  },
};
