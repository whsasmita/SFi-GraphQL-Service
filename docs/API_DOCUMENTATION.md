# 📡 SFi GraphQL Service - Dokumentasi API & Endpoint

Dokumen ini memuat panduan lengkap mengenai daftar endpoint, skema kueri GraphQL, argumen yang didukung, serta contoh konkret *Request* dan *Response* untuk setiap endpoint pada **SFi-graphql-service**.

---

## 1. Informasi Akses & Protokol

| Properti | Detail |
| :--- | :--- |
| **Base URL** | `http://localhost:4000` (atau sesuai konfigurasi `PORT` di `.env`) |
| **GraphQL Endpoint** | `POST http://localhost:4000/graphql` |
| **REST Health Check** | `GET http://localhost:4000/health` |
| **Apollo Sandbox Explorer** | Buka `http://localhost:4000/graphql` di browser (GET) |
| **Format Header Request** | `Content-Type: application/json` |

### Format Standar Payload GraphQL Request
Setiap permintaan ke endpoint `/graphql` dikirim menggunakan metode **HTTP POST** dengan format JSON berikut:
```json
{
  "query": "query NamaOperasi { ... }",
  "variables": {
    "key": "value"
  }
}
```

---

## 2. Ringkasan Endpoint & Query

| Tipe | Nama Operasi / Endpoint | Deskripsi Singkat |
| :--- | :--- | :--- |
| **REST** | `GET /health` | Health check cepat level Express server & gateway. |
| **GraphQL** | `query getHealth` | Memeriksa koneksi real-time ke Ontotext GraphDB dan total triple RDF. |
| **GraphQL** | `query getSpatialStatistics` | Rekapitulasi jumlah agregat provinsi, kejadian, lokasi banjir, posko, dan dampak. |
| **GraphQL** | `query getProvinces` | Mengambil seluruh provinsi dengan koordinat dan jumlah kejadian banjir terkait. |
| **GraphQL** | `query getProvinceByName` | Mengambil detail spesifik satu provinsi berdasarkan pencarian nama. |
| **GraphQL** | `query getFloodEvents` | Mengambil daftar bencana banjir dengan filter provinsi serta dukungan paginasi. |
| **GraphQL** | `query getFloodEventById` | Mengambil detail lengkap 1 kejadian banjir beserta lokasi terdampak, posko, dan dampak. |
| **GraphQL** | `query getEvacuationLocations` | Mengambil daftar titik evakuasi / safe zone / posko pengungsian (bisa difilter per provinsi). |
| **GraphQL** | `query searchKnowledgeGraph` | Pencarian semantik fleksibel (*fuzzy search*) lintas provinsi, lokasi genangan, dan titik evakuasi. |
| **GraphQL** | `query getVisualGraph` | Menghasilkan struktur node dan relasi edge `{ nodes, edges }` untuk Cytoscape/Vis.js. |
| **GraphQL** | `query executeCustomSparql` | Menjalankan raw query SPARQL langsung ke GraphDB beserta metrik durasi eksekusi. |

---

## 3. Detail Endpoint & Contoh Request / Response

### 3.1. REST: Health Check Service (`GET /health`)
Digunakan oleh container orchestration (seperti Docker/Kubernetes) atau load balancer untuk mengecek status hidup service.

* **Method:** `GET`
* **URL:** `http://localhost:4000/health`

#### Contoh Request (cURL)
```bash
curl -X GET http://localhost:4000/health
```

#### Contoh Response
```json
{
  "status": "OK",
  "service": "SFi-graphql-service",
  "graphql_endpoint": "http://localhost:4000/graphql",
  "timestamp": "2026-10-29T06:15:00.000Z"
}
```

---

### 3.2. GraphQL: Cek Kesehatan GraphDB (`getHealth`)
Memverifikasi apakah repository GraphDB aktif dan dapat diakses, serta mengembalikan jumlah triple RDF di dalam repository.

#### Request (GraphQL Query)
```graphql
query CheckGraphDbStatus {
  getHealth {
    status
    repository
    tripleCount
    error
  }
}
```

#### Contoh Response
```json
{
  "data": {
    "getHealth": {
      "status": "CONNECTED",
      "repository": "flood-events-db",
      "tripleCount": 38450,
      "error": null
    }
  }
}
```

---

### 3.3. GraphQL: Statistik Spasial Global (`getSpatialStatistics`)
Mengambil metrik global mengenai data kebencanaan yang sudah ter-triplifikasi di dalam Knowledge Graph.

#### Request (GraphQL Query)
```graphql
query GetOverviewStatistics {
  getSpatialStatistics {
    totalProvinces
    totalEvents
    totalFloodLocations
    totalEvacuationLocations
    totalImpactRecords
  }
}
```

#### Contoh Response
```json
{
  "data": {
    "getSpatialStatistics": {
      "totalProvinces": 77,
      "totalEvents": 695,
      "totalFloodLocations": 1240,
      "totalEvacuationLocations": 180,
      "totalImpactRecords": 890
    }
  }
}
```

---

### 3.4. GraphQL: Daftar Provinsi & Frekuensi Kejadian (`getProvinces`)
Menampilkan seluruh provinsi di Thailand beserta koordinat pusat spasial (`lat`, `lng`), nama bahasa Thai, dan jumlah kejadian bencana yang pernah tercatat di provinsi tersebut.

#### Request (GraphQL Query)
```graphql
query FetchAllProvinces {
  getProvinces {
    id
    nameEn
    nameTh
    lat
    lng
    eventCount
  }
}
```

#### Contoh Response
```json
{
  "data": {
    "getProvinces": [
      {
        "id": "songkhla",
        "nameEn": "Songkhla",
        "nameTh": "สงขลา",
        "lat": 7.18976,
        "lng": 100.59538,
        "eventCount": 42
      },
      {
        "id": "chiang_mai",
        "nameEn": "Chiang Mai",
        "nameTh": "เชียงใหม่",
        "lat": 18.79528,
        "lng": 98.96200,
        "eventCount": 35
      },
      {
        "id": "narathiwat",
        "nameEn": "Narathiwat",
        "nameTh": "นราธิวาส",
        "lat": 6.42546,
        "lng": 101.82531,
        "eventCount": 28
      }
    ]
  }
}
```

---

### 3.5. GraphQL: Cari Provinsi Berdasarkan Nama (`getProvinceByName`)
Mencari satu data provinsi menggunakan string pencarian nama bahasa Inggris (misalnya `"Songkhla"` atau `"Chiang"`).

#### Argumen:
| Argumen | Tipe Data | Keterangan |
| :--- | :--- | :--- |
| `name` | `String!` | Nama atau fragmen nama provinsi. |

#### Request (GraphQL Query)
```graphql
query FindProvince($name: String!) {
  getProvinceByName(name: $name) {
    id
    uri
    nameEn
    nameTh
    lat
    lng
  }
}
```

#### Variables
```json
{
  "name": "Songkhla"
}
```

#### Contoh Response
```json
{
  "data": {
    "getProvinceByName": {
      "id": "loc_songkhla",
      "uri": "http://example.org/resource/loc_songkhla",
      "nameEn": "Songkhla",
      "nameTh": "สงขลา",
      "lat": 7.18976,
      "lng": 100.59538
    }
  }
}
```

---

### 3.6. GraphQL: Daftar Kejadian Banjir Terfilter & Paginasi (`getFloodEvents`)
Mengambil daftar ringkas kejadian bencana banjir (*Flood Events*) dengan filter opsional berdasarkan nama provinsi serta kontrol batasan (`limit`) dan offset (`offset`).

#### Argumen:
| Argumen | Tipe Data | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `province` | `String` | `null` | Filter provinsi lokasi banjir. |
| `limit` | `Int` | `50` | Jumlah maksimal data yang dikembalikan. |
| `offset` | `Int` | `0` | Pergeseran indeks (paginasi). |

#### Request (GraphQL Query)
```graphql
query ListFloodEvents($province: String, $limit: Int, $offset: Int) {
  getFloodEvents(province: $province, limit: $limit, offset: $offset) {
    id
    articleId
    titleEn
    publishDate
    url
    contentSummary
  }
}
```

#### Variables
```json
{
  "province": "Songkhla",
  "limit": 2,
  "offset": 0
}
```

#### Contoh Response
```json
{
  "data": {
    "getFloodEvents": [
      {
        "id": "event_1024",
        "articleId": 1024,
        "titleEn": "Heavy inundation across Hat Yai municipality following 24h tropical storm",
        "publishDate": "2024-11-28",
        "url": "https://news.thaipbs.or.th/content/1024",
        "contentSummary": "Continuous monsoon rainfall submerged 5 major roads in Hat Yai district, affecting over 1,200 households."
      },
      {
        "id": "event_1021",
        "articleId": 1021,
        "titleEn": "Songkhla Lake overflow inundates agricultural lands in Ranot",
        "publishDate": "2024-11-24",
        "url": "https://news.thaipbs.or.th/content/1021",
        "contentSummary": "Rising water levels from Songkhla Lake have flooded low-lying paddy fields and residential areas in Ranot district."
      }
    ]
  }
}
```

---

### 3.7. GraphQL: Detail Kejadian Banjir Lengkap & Nested Relations (`getFloodEventById`)
Mengambil profil mendalam dari satu kejadian bencana berdasarkan `id` (nomor `articleId`), termasuk relasi nested:
- `floodLocations`: Lokasi spesifik titik genangan banjir.
- `evacuationLocations`: Posko penampungan/titik aman yang disiapkan.
- `impacts`: Dampak kuantitatif (korban, tinggi air, rumah terendam).
- `times`: Catatan waktu kejadian dari NLP berita.

#### Argumen:
| Argumen | Tipe Data | Keterangan |
| :--- | :--- | :--- |
| `id` | `Int!` | ID artikel kejadian banjir. |

#### Request (GraphQL Query)
```graphql
query GetEventDetails($id: Int!) {
  getFloodEventById(id: $id) {
    id
    articleId
    titleEn
    titleTh
    publishDate
    url
    contentSummary
    floodLocations {
      id
      nameEn
      nameTh
      lat
      lng
      formattedAddress
    }
    evacuationLocations {
      id
      nameEn
      lat
      lng
      category
      formattedAddress
    }
    impacts {
      id
      impactType
      rawExpression
      quantityValue
    }
    times {
      id
      timeExpression
      calendarSystem
    }
  }
}
```

#### Variables
```json
{
  "id": 1024
}
```

#### Contoh Response
```json
{
  "data": {
    "getFloodEventById": {
      "id": "event_1024",
      "articleId": 1024,
      "titleEn": "Heavy inundation across Hat Yai municipality following 24h tropical storm",
      "titleTh": "น้ำท่วมหนักเทศบาลนครหาดใหญ่หลังฝนตกต่อเนื่อง 24 ชั่วโมง",
      "publishDate": "2024-11-28",
      "url": "https://news.thaipbs.or.th/content/1024",
      "contentSummary": "Continuous monsoon rainfall submerged 5 major roads in Hat Yai district, affecting over 1,200 households.",
      "floodLocations": [
        {
          "id": "loc_hat_yai",
          "nameEn": "Hat Yai",
          "nameTh": "หาดใหญ่",
          "lat": 7.00865,
          "lng": 100.47468,
          "formattedAddress": "Hat Yai District, Songkhla 90110, Thailand"
        }
      ],
      "evacuationLocations": [
        {
          "id": "loc_hat_yai_temp_shelter",
          "nameEn": "Hat Yai Municipal School 2 Evacuation Center",
          "lat": 7.01250,
          "lng": 100.48120,
          "category": "EvacuationCenter",
          "formattedAddress": "Tambon Hat Yai, Hat Yai District, Songkhla"
        }
      ],
      "impacts": [
        {
          "id": "impact_1024_1",
          "impactType": "HumanImpact",
          "rawExpression": "1,200 households affected",
          "quantityValue": 1200.0
        },
        {
          "id": "impact_1024_2",
          "impactType": "HydrologicalMetric",
          "rawExpression": "water depth 80 cm",
          "quantityValue": 80.0
        }
      ],
      "times": [
        {
          "id": "time_1024_1",
          "timeExpression": "28 พฤศจิกายน 2567",
          "calendarSystem": "BuddhistEra"
        }
      ]
    }
  }
}
```

---

### 3.8. GraphQL: Titik Posko Evakuasi (`getEvacuationLocations`)
Mengambil daftar titik evakuasi dan shelter pengungsian darurat, opsional difilter berdasarkan nama provinsi.

#### Argumen:
| Argumen | Tipe Data | Keterangan |
| :--- | :--- | :--- |
| `province` | `String` | Filter provinsi tertentu (opsional). |

#### Request (GraphQL Query)
```graphql
query GetSafeZones($province: String) {
  getEvacuationLocations(province: $province) {
    id
    nameEn
    nameTh
    lat
    lng
    category
    formattedAddress
  }
}
```

#### Variables
```json
{
  "province": "Songkhla"
}
```

#### Contoh Response
```json
{
  "data": {
    "getEvacuationLocations": [
      {
        "id": "loc_evac_1",
        "nameEn": "Hat Yai City Hall Temporary Shelter",
        "nameTh": "ศูนย์พักพิงชั่วคราวเทศบาลนครหาดใหญ่",
        "lat": 7.01050,
        "lng": 100.47890,
        "category": "EvacuationCenter",
        "formattedAddress": "Hat Yai, Songkhla"
      }
    ]
  }
}
```

---

### 3.9. GraphQL: Pencarian Semantik Multi-Entitas (`searchKnowledgeGraph`)
Mencari seluruh entitas di dalam Knowledge Graph (Provinsi, Titik Banjir, atau Posko Evakuasi) berdasarkan kata kunci teks latin atau Thai. Response juga mengembalikan query SPARQL internal yang dieksekusi.

#### Argumen:
| Argumen | Tipe Data | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `keyword` | `String!` | *wajib* | Kata kunci nama lokasi, distrik, atau alamat. |
| `limit` | `Int` | `15` | Batas maksimum hasil yang ditampilkan. |

#### Request (GraphQL Query)
```graphql
query SearchEntities($keyword: String!, $limit: Int) {
  searchKnowledgeGraph(keyword: $keyword, limit: $limit) {
    id
    nameEn
    nameTh
    type
    provinceName
    lat
    lng
    formattedAddress
  }
}
```

#### Variables
```json
{
  "keyword": "Hat Yai",
  "limit": 5
}
```

#### Contoh Response
```json
{
  "data": {
    "searchKnowledgeGraph": [
      {
        "id": "loc_hat_yai",
        "nameEn": "Hat Yai",
        "nameTh": "หาดใหญ่",
        "type": "FloodSite",
        "provinceName": "Songkhla",
        "lat": 7.00865,
        "lng": 100.47468,
        "formattedAddress": "Hat Yai District, Songkhla"
      },
      {
        "id": "loc_hat_yai_temp_shelter",
        "nameEn": "Hat Yai Municipal Shelter",
        "nameTh": "ศูนย์พักพิงเทศบาลหาดใหญ่",
        "type": "EvacuationHub",
        "provinceName": "Songkhla",
        "lat": 7.01250,
        "lng": 100.48120,
        "formattedAddress": "Tambon Hat Yai, Songkhla"
      }
    ]
  }
}
```

---

### 3.10. GraphQL: Ekstraksi Visual Graph Jejaring Jaringan (`getVisualGraph`)
Mengekstrak relasi semantik kejadian banjir dengan lokasi tergenang (`FLOODS_AT`), posko evakuasi (`EVACUATES_TO`), dan hierarki administratif provinsi (`LOCATED_IN`). Format output disesuaikan untuk visualizer seperti Cytoscape.js, Vis-network, atau D3.js.

#### Argumen:
| Argumen | Tipe Data | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `eventId` | `Int` | `null` | Filter visual graf untuk satu kejadian banjir tertentu. |
| `province` | `String` | `null` | Filter visual graf untuk satu provinsi tertentu. |
| `limit` | `Int` | `100` | Batas maksimal relasi triple yang diambil. |

#### Request (GraphQL Query)
```graphql
query GetNetworkTopology($eventId: Int, $limit: Int) {
  getVisualGraph(eventId: $eventId, limit: $limit) {
    nodes {
      id
      label
      type
    }
    edges {
      source
      target
      label
    }
  }
}
```

#### Variables
```json
{
  "eventId": 1024,
  "limit": 50
}
```

#### Contoh Response
```json
{
  "data": {
    "getVisualGraph": {
      "nodes": [
        {
          "id": "event_1024",
          "label": "Heavy inundation across Hat Yai municipality following 24h tropical storm",
          "type": "FloodEvent"
        },
        {
          "id": "loc_hat_yai",
          "label": "Hat Yai",
          "type": "Location"
        },
        {
          "id": "loc_hat_yai_temp_shelter",
          "label": "Hat Yai Municipal School 2 Evacuation Center",
          "type": "Location"
        },
        {
          "id": "loc_songkhla",
          "label": "Songkhla",
          "type": "Province"
        }
      ],
      "edges": [
        {
          "source": "event_1024",
          "target": "loc_hat_yai",
          "label": "FLOODS_AT"
        },
        {
          "source": "event_1024",
          "target": "loc_hat_yai_temp_shelter",
          "label": "EVACUATES_TO"
        },
        {
          "source": "loc_hat_yai",
          "target": "loc_songkhla",
          "label": "LOCATED_IN"
        }
      ]
    }
  }
}
```

---

### 3.11. GraphQL: Eksekusi SPARQL Dinamis (`executeCustomSparql`)
Memungkinkan developer atau sistem peneliti menjalankan kueri kustom SPARQL SELECT langsung ke GraphDB. Menyajikan hasil, daftar kolom variabel (`headers`), baris data (`rows`), serta metrik waktu eksekusi dalam milidetik.

#### Argumen:
| Argumen | Tipe Data | Keterangan |
| :--- | :--- | :--- |
| `sparql` | `String!` | String kueri SPARQL SELECT yang valid. |

#### Request (GraphQL Query)
```graphql
query RunRawSparql($sparql: String!) {
  executeCustomSparql(sparql: $sparql) {
    executionTimeMs
    totalResults
    headers
    rows
  }
}
```

#### Variables
```json
{
  "sparql": "PREFIX flood: <http://example.org/ontology/flood#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> SELECT ?p ?name WHERE { ?p a flood:Province ; rdfs:label ?name . } LIMIT 3"
}
```

#### Contoh Response
```json
{
  "data": {
    "executeCustomSparql": {
      "executionTimeMs": 14.85,
      "totalResults": 3,
      "headers": [
        "p",
        "name"
      ],
      "rows": [
        "{\"p\":\"http://example.org/resource/loc_songkhla\",\"name\":\"Songkhla\"}",
        "{\"p\":\"http://example.org/resource/loc_chiang_mai\",\"name\":\"Chiang Mai\"}",
        "{\"p\":\"http://example.org/resource/loc_narathiwat\",\"name\":\"Narathiwat\"}"
      ]
    }
  }
}
```

---

## 4. Contoh Integrasi Klien (Client Integration Examples)

### Contoh 1: cURL Terminal
```bash
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{
    "query": "query { getSpatialStatistics { totalEvents totalProvinces totalEvacuationLocations } }"
  }'
```

### Contoh 2: JavaScript (Fetch API di Browser / React / Node.js)
```javascript
const query = `
  query GetProvinceList {
    getProvinces {
      id
      nameEn
      lat
      lng
      eventCount
    }
  }
`;

async function fetchProvinces() {
  const response = await fetch('http://localhost:4000/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });

  const { data, errors } = await response.json();
  if (errors) {
    console.error('GraphQL Errors:', errors);
    return;
  }
  console.log('Provinces:', data.getProvinces);
}

fetchProvinces();
```

---

## 5. Ringkasan Kode Status & Penanganan Error

1. **HTTP 200 OK dengan `errors`:**
   Pada GraphQL, jika sintaks kueri salah atau resolver melempar exception (misal: koneksi GraphDB gagal), status HTTP tetap **200 OK**, namun payload memuat properti `errors`:
   ```json
   {
     "errors": [
       {
         "message": "GraphDB SPARQL Error: connect ECONNREFUSED 127.0.0.1:7200",
         "locations": [{ "line": 2, "column": 3 }],
         "path": ["getProvinces"]
       }
     ],
     "data": null
   }
   ```
2. **HTTP 400 Bad Request:**
   Terjadi jika payload JSON request rusak (*malformed JSON*).
3. **HTTP 404 Not Found:**
   Terjadi jika klien mengakses route URL selain `/graphql` atau `/health`.
