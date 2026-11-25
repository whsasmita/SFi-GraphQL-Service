# 📚 Dokumentasi SFi GraphQL Service

Selamat datang di direktori dokumentasi **SFi-graphql-service** (*Semantic Flood Inventory GraphQL Gateway Microservice*).

Berikut adalah daftar dokumen teknis yang tersedia di direktori ini:

---

## 📑 Daftar Dokumen

### 1. [📘 Penjelasan Proyek & Cara Kerja (`PROJECT_OVERVIEW.md`)](./PROJECT_OVERVIEW.md)
Dokumen ini menjelaskan:
* Latar belakang dan tujuan pengembangan proyek.
* Posisi dan integrasi dalam 4 pilar arsitektur sistem *Semantic Flood Inventory*.
* Fungsi-fungsi utama layanan (GraphQL-to-SPARQL translation, visual graph engine, dsb.).
* Alur kerja (*request lifecycle*) end-to-end dari aplikasi klien hingga Ontotext GraphDB.
* Prefix ontologi semantik (`flood:`, `geo:`, `rdfs:`).
* Struktur repositori dan aturan desain kode.

---

### 2. [📡 Dokumentasi API & Endpoint (`API_DOCUMENTATION.md`)](./API_DOCUMENTATION.md)
Dokumen ini menyajikan:
* URL akses protokol REST (`/health`) dan GraphQL (`/graphql`).
* Ringkasan seluruh operasi query GraphQL yang didukung.
* Spesifikasi argumen input, tipe data kembalian, dan field relations.
* Contoh nyata *Request* (GraphQL Query & Variables) dan *Response* (JSON) untuk setiap endpoint.
* Contoh integrasi menggunakan cURL dan Fetch API JavaScript.
* Standar penanganan error dan respon status code.

---

### 3. [🤖 Panduan AI Agent (`AGENT_PROMPT.md`)](./AGENT_PROMPT.md)
Spesifikasi teknis, aturan resolver, dan panduan arsitektur bagi AI Agent dan developer inti yang bertugas melakukan refactoring atau penambahan fitur pada repositori ini.
