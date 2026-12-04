import DataLoader from 'dataloader';
import { querySparql } from './sparqlClient.js';

function formatUriValues(uris) {
  return uris
    .map((u) => `<${String(u).replace(/[<>"]/g, '')}>`)
    .join(' ');
}

/**
 * Per-Request Batched SPARQL DataLoaders
 * Eliminates the 4N + 2 SPARQL query storm when resolving lists of FloodEvent.
 * Instead of 400 HTTP calls for 100 events, batches all URIs into single VALUES clauses.
 */
export function createSparqlDataLoaders() {
  const floodLocationsByEvent = new DataLoader(async (eventUris) => {
    const sparql = `
      PREFIX flood: <http://example.org/ontology/flood#>
      PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
      PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

      SELECT ?event ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
      WHERE {
        VALUES ?event { ${formatUriValues(eventUris)} }
        ?event flood:hasLocation_Flood ?loc .
        ?loc rdfs:label ?label .
        OPTIONAL { ?loc flood:nameTh ?nameTh . }
        OPTIONAL { ?loc flood:adminLevel ?adminLevel . }
        OPTIONAL { ?loc flood:category ?category . }
        OPTIONAL { ?loc geo:lat ?lat ; geo:long ?lng . }
        OPTIONAL { ?loc flood:formattedAddress ?address . }
      }
    `;
    const rows = await querySparql(sparql);
    const grouped = new Map(eventUris.map((u) => [u, []]));

    for (const r of rows) {
      const list = grouped.get(r.event);
      if (!list) continue;
      list.push({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
      });
    }

    return eventUris.map((u) => grouped.get(u) || []);
  });

  const evacLocationsByEvent = new DataLoader(async (eventUris) => {
    const sparql = `
      PREFIX flood: <http://example.org/ontology/flood#>
      PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
      PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>

      SELECT ?event ?loc ?label ?nameTh ?adminLevel ?category ?lat ?lng ?address
      WHERE {
        VALUES ?event { ${formatUriValues(eventUris)} }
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
    const grouped = new Map(eventUris.map((u) => [u, []]));

    for (const r of rows) {
      const list = grouped.get(r.event);
      if (!list) continue;
      list.push({
        id: r.loc.split('/').pop(),
        uri: r.loc,
        nameEn: r.label,
        nameTh: r.nameTh || null,
        adminLevel: r.adminLevel ? parseInt(r.adminLevel, 10) : null,
        category: r.category || null,
        lat: r.lat ? Number(parseFloat(r.lat).toFixed(5)) : null,
        lng: r.lng ? Number(parseFloat(r.lng).toFixed(5)) : null,
        formattedAddress: r.address || null,
      });
    }

    return eventUris.map((u) => grouped.get(u) || []);
  });

  const impactsByEvent = new DataLoader(async (eventUris) => {
    const sparql = `
      PREFIX flood: <http://example.org/ontology/flood#>
      PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

      SELECT ?event ?impact ?type ?expr ?val ?unit ?scope ?loc ?locLabel
      WHERE {
        VALUES ?event { ${formatUriValues(eventUris)} }
        ?event flood:hasImpact ?impact .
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
    const grouped = new Map(eventUris.map((u) => [u, []]));

    for (const r of rows) {
      const list = grouped.get(r.event);
      if (!list) continue;
      list.push({
        id: r.impact.split('/').pop(),
        uri: r.impact,
        impactType: r.type.split('#').pop() || 'Impact',
        rawExpression: r.expr,
        quantityValue: r.val ? parseFloat(r.val) : null,
        unit: r.unit || null,
        scope: r.scope || 'EVENT_AGGREGATE',
        locationId: r.loc ? r.loc.split('/').pop() : null,
        locationName: r.locLabel || null,
      });
    }

    return eventUris.map((u) => grouped.get(u) || []);
  });

  const timesByEvent = new DataLoader(async (eventUris) => {
    const sparql = `
      PREFIX flood: <http://example.org/ontology/flood#>

      SELECT ?event ?time ?expr ?cal
      WHERE {
        VALUES ?event { ${formatUriValues(eventUris)} }
        ?event flood:occursOnDate ?time .
        ?time flood:timeExpression ?expr .
        OPTIONAL { ?time flood:calendarSystem ?cal . }
      }
    `;
    const rows = await querySparql(sparql);
    const grouped = new Map(eventUris.map((u) => [u, []]));

    for (const r of rows) {
      const list = grouped.get(r.event);
      if (!list) continue;
      list.push({
        id: r.time.split('/').pop(),
        uri: r.time,
        timeExpression: r.expr,
        calendarSystem: r.cal || 'CommonEra',
      });
    }

    return eventUris.map((u) => grouped.get(u) || []);
  });

  return {
    floodLocationsByEvent,
    evacLocationsByEvent,
    impactsByEvent,
    timesByEvent,
  };
}
