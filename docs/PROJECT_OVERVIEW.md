# 📘 SFi GraphQL Service - Project Overview & Cara Kerja

Dokumen ini menyajikan penjelasan menyeluruh mengenai arsitektur, fungsi, mekanisme kerja internal, serta komponen dari **SFi-graphql-service** (Semantic Flood Inventory GraphQL Gateway Microservice).

---

## 1. Ringkasan Proyek

**SFi-graphql-service** adalah microservice berbasis Node.js yang bertindak sebagai **Public Semantic Gateway** untuk *Semantic Flood Inventory System*. Layanan ini menyediakan antarmuka kueri publik berperforma tinggi menggunakan GraphQL untuk mengakses Knowledge Graph kebencanaan banjir (khususnya wilayah Thailand) yang tersimpan di dalam triplestore **Ontotext GraphDB**.

Layanan ini dirancang khusus untuk memisahkan kompleksitas Semantic Web / SPARQL dari aplikasi klien (seperti web frontend GIS dan visualizer graf) dengan menyediakan GraphQL Schema Definition Language (SDL) yang deklaratif, aman, dan mudah dikonsumsi.

---

## 2. Posisi dalam Ekosistem Sistem SFi

Dalam ekosistem *Semantic Flood Inventory (SFi)*, terdapat 4 pilar arsitektur utama:

```mermaid
flowchart TD
    subgraph Data Pipeline
        S1["1. Semantic-Flood-Inventory\n(Python NLP, Thai NER, Geocoding, RDF Triplification)"]
        S2["2. SFi-admin-service\n(REST API, MySQL DB, Ingestion, Staging, Triplification Trigger)"]
    end

    subgraph Storage
        GDB[("Ontotext GraphDB\n(RDF Triplestore / SPARQL 1.1 Endpoint)")]
    end

    subgraph Gateway & Frontend
        S3["3. SFi-graphql-service\n(Node.js + Apollo Server 4 Gateway)\n👉 PROYEK INI"]
        S4["4. SFi-frontend\n(React 19, Leaflet Map GIS, Cytoscape Visual Graph)"]
    end

    S1 -->|Push RDF Triples| GDB
    S2 -->|Manajemen Staging & Sinkronisasi| S1
    S4 -->|HTTP POST /graphql| S3
    S3 -->|SPARQL HTTP Protocol / POST| GDB
```

| Komponen | Peran & Tanggung Jawab |
| :--- | :--- |
| **Semantic-Flood-Inventory** | Mesin pemrosesan teks berita (Python NLP), Named Entity Recognition (NER bahasa Thai), geocoding alamat ke koordinat lintang/bujur, serta pembuatan RDF Triple (Ontology). |
| **SFi-admin-service** | Backend administratif berbasis REST API & database relasional (MySQL) untuk validasi data, staging artikel berita, dan memicu triplifikasi ke GraphDB. |
| **SFi-graphql-service** *(Layanan Ini)* | **Semantic Query Gateway Read-Only** yang menerjemahkan kueri GraphQL dari klien menjadi kueri SPARQL 1.1 teroptimasi ke GraphDB, serta menyajikan format data graf `{ nodes, edges }` untuk visualisasi jaringan. |
| **SFi-frontend** | Dashboard pengguna berbasis web (React 19 + Vite) yang menampilkan visualisasi peta interaktif GIS (Leaflet) dan visualisasi topologi jejaring pengetahuan (Cytoscape / Vis.js). |

---

## 3. Fungsi Utama Layanan

1. **GraphQL-to-SPARQL Query Translation:**
   Mengabstraksi sintaks SPARQL yang kompleks menjadi kueri GraphQL yang terstruktur dan mudah dipelajari oleh developer frontend.
2. **Geo-Spatial & Hierarchical Location Queries:**
   Menyediakan data lokasi geografis hierarki administratif (Provinsi, Distrik, Sub-distrik) beserta titik koordinat lintang (*lat*) dan bujur (*lng*), serta posko evakuasi/titik pengungsian darurat.
3. **Disaster Intelligence & Impact Aggregations:**
   Menyajikan data kejadian bencana banjir (*Flood Events*), artikel berita terkait, rentang waktu kejadian, serta agregasi dampak bencana (korban luka/jiwa, pengungsi, rumah rusak, dan ketinggian genangan air).
4. **Visual Network Graph Engine:**
   Mentransformasikan relasi RDF semantik (`flood:hasLocation_Flood`, `flood:hasLocation_Evacuation`, `flood:hasParentLocation`) menjadi struktur jaringan `{ nodes: [], edges: [] }` yang siap dipakai langsung oleh library graf seperti Cytoscape.js atau Vis-network.
5. **Semantic Search & Live SPARQL Execution:**
   Menyediakan fitur pencarian multi-entitas (*fuzzy matching*) lintas provinsi, lokasi tergenang, dan titik evakuasi, serta endpoint eksekusi SPARQL dinamis (*raw query*) untuk keperluan debugging dan riset.
6. **Health & Reliability Monitoring:**
   Memeriksa konektivitas real-time ke Ontotext GraphDB beserta kalkulasi jumlah triple data aktif.

---

## 4. Arsitektur & Cara Kerja Sistem (Request Lifecycle)

Mekanisme alur kerja ketika sebuah permintaan diproses oleh layanan ini:

```mermaid
sequenceDiagram
    autonumber
    actor Client as SFi-frontend / Client
    participant Express as Express.js & Morgan
    participant Apollo as Apollo Server 4 (GraphQL Engine)
    participant Resolver as GraphQL Resolvers
    participant ClientSPARQL as SPARQL Service (sparqlClient.js)
    participant GraphDB as Ontotext GraphDB (Port 7200)

    Client->>Express: POST /graphql (Query + Variables)
    Express->>Apollo: Middleware Apollo Server
    Apollo->>Apollo: Validasi Query terhadap typeDefs (Schema SDL)
    Apollo->>Resolver: Panggil resolver yang bersangkutan (misal: getFloodEvents)
    Resolver->>Resolver: Sanitasi parameter input (cegah SPARQL Injection)
    Resolver->>Resolver: Bangun string query SPARQL 1.1 teroptimasi
    Resolver->>ClientSPARQL: querySparql(sparqlString)
    ClientSPARQL->>GraphDB: HTTP POST /repositories/{repo} (x-www-form-urlencoded)
    GraphDB-->>ClientSPARQL: application/sparql-results+json (RDF Bindings)
    ClientSPARQL->>ClientSPARQL: Parse bindings ke Array of Plain Objects
    ClientSPARQL-->>Resolver: Return parsed rows
    opt Nested Field Resolution
        Resolver->>Resolver: Eksekusi Field Resolvers (floodLocations, impacts, dll)
    end
    Resolver-->>Apollo: Hasil data terstruktur sesuai GraphQL Type
    Apollo-->>Express: JSON Response payload { data, errors? }
    Express-->>Client: 200 OK (Data JSON)
```

### Penjelasan Tahapan Alur Kerja:

1. **Penerimaan Permintaan (Incoming Request):**
   Klien mengirimkan HTTP POST ke `/graphql` dengan payload JSON yang memuat kueri GraphQL dan variabel terkait.
2. **Validasi Skema (Schema Validation):**
   Apollo Server 4 memvalidasi apakah struktur field, tipe data, dan argumen yang diminta sesuai dengan skema SDL yang didefinisikan di [`src/schema/typeDefs.js`](file:///d:/Developments/Project/SFi-graphql-service/src/schema/typeDefs.js).
3. **Pemetaan ke Resolver (Resolver Invocation):**
   Apollo meneruskan eksekusi ke fungsi resolver yang relevan di [`src/resolvers/index.js`](file:///d:/Developments/Project/SFi-graphql-service/src/resolvers/index.js).
4. **Sanitasi Parameter & Penyusunan SPARQL:**
   Argumen dari pengguna (seperti nama provinsi atau kata kunci pencarian) disanitasi menggunakan `.replace(/"/g, '')` untuk mengeliminasi risiko injeksi karakter tanda kutip pada blok query SPARQL.
5. **Pengiriman Kueri ke Ontotext GraphDB:**
   Melalui [`src/services/sparqlClient.js`](file:///d:/Developments/Project/SFi-graphql-service/src/services/sparqlClient.js), query SPARQL dienkripsi via URL encoding dan dikirim melalui metode HTTP POST ke endpoint GraphDB repository (`/repositories/<GRAPHDB_REPOSITORY>`) dengan header `Accept: application/sparql-results+json`.
6. **Parsing RDF Bindings:**
   Respon JSON dari GraphDB berupa variabel bindings (seperti `?event`, `?label`, `?lat`) diekstraksi menjadi objek JavaScript standar yang bersih.
7. **Resolusi Field Bertingkat (Nested Resolvers):**
   Jika query meminta relasi mendalam seperti `floodLocations`, `evacuationLocations`, atau `impacts` dari `FloodEvent`, resolver tingkat field secara asinkron menjalankan SPARQL terarah menggunakan URI entity induk (`<parent.uri>`).
8. **Pengiriman Respon Akhir:**
   Apollo mengemas hasil dalam format standar GraphQL `{ data: { ... } }` dan dikembalikan ke klien dengan status 200 OK.

---

## 5. Ontologi & Prefix Semantik yang Digunakan

Kueri SPARQL yang dibangun di dalam resolver memanfaatkan namespace semantik berikut:

| Prefix | URI Namespace | Keterangan |
| :--- | :--- | :--- |
| `flood:` | `http://example.org/ontology/flood#` | Kosakata ontologi utama kejadian banjir, relasi spasial, tipe dampak, dan posko evakuasi. |
| `res:` | `http://example.org/resource/` | Namespace untuk instance entitas individu (provinsi, kejadian, titik lokasi, dampak). |
| `geo:` | `http://www.w3.org/2003/01/geo/wgs84_pos#` | Standar W3C representasi spasial koordinat geospasial (`geo:lat`, `geo:long`). |
| `rdfs:` | `http://www.w3.org/2000/01/rdf-schema#` | Standar schema RDF untuk label nama entitas (`rdfs:label`). |

---

## 6. Struktur Direktori Proyek

```text
SFi-graphql-service/
├── docs/
│   ├── AGENT_PROMPT.md            # Panduan teknis AI Agent
│   ├── PROJECT_OVERVIEW.md        # Dokumen ini (Penjelasan & Cara Kerja)
│   ├── API_DOCUMENTATION.md       # Dokumentasi Lengkap Endpoint, Query, Request & Response
│   └── README.md                  # Indeks dokumentasi direktori /docs
│
├── src/
│   ├── schema/
│   │   └── typeDefs.js            # Definisi GraphQL SDL (Types, Queries, Enums)
│   ├── resolvers/
│   │   └── index.js               # Resolvers GraphQL & Field Resolvers ke SPARQL
│   ├── services/
│   │   └── sparqlClient.js        # Klien HTTP Axios ke GraphDB & Health Checker
│   └── server.js                  # Inisialisasi Express & Apollo Server 4
│
├── .env.example                   # Contoh konfigurasi environment variable
├── package.json                   # Konfigurasi dependensi dan skrip proyek
└── README.md                      # Dokumentasi pengantar repositori
```

---

## 7. Aturan Desain & Praktik Terbaik

1. **Read-Heavy Query Gateway:** Layanan ini dirancang khusus untuk operasi pembacaan data. Mutasi data, pembaruan triple, atau penghapusan data di GraphDB dilakukan secara terisolasi oleh layanan ingestor (`SFi-admin-service`).
2. **Perlindungan terhadap SPARQL Injection:** Setiap parameter teks dinamis yang disuntikkan ke dalam klausa string SPARQL wajib dibersihkan dari karakter berbahaya dan tanda kutip ganda.
3. **Efisiensi Kueri SPARQL:** Menggunakan klausa `OPTIONAL`, `SAMPLE()`, `GROUP BY`, serta batasan `LIMIT` dan `OFFSET` agar waktu eksekusi pada GraphDB tetap rendah di bawah beban tinggi.
4. **Graceful Error Handling:** Jika GraphDB tidak dapat dihubungi atau mengalami kendala jaringan, klien HTTP menangkap error dan mengembalikan pesan informatif pada level resolver GraphQL maupun health check.
