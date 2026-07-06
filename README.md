# SAHYTA — Disaster Management & Emergency Response Platform

SAHYTA is an advanced, high-performance Progressive Web Application (PWA) designed for disaster management, rescue operations, and relief logistics in India. It is built to operate under extreme conditions, featuring a robust offline-first architecture, local on-device AI, and native mobile packaging.

---

## 🌟 Key Features

* **Live SOS Broadcasts**: Geotagged, category-specific SOS requests with claimant tracking.
* **Interactive Relief Camp Registry**:
  - Dynamic map indicators displaying real-time occupancy.
  - **Nearby Camp Search**: Radius-filtered search (100m to 5km) from user position or map center.
  - Convert candidate public structures (schools, halls) directly into active camps.
* **Response Team & Volunteer Geotracking**:
  - Real-time coordinates displayed on a dark-themed Leaflet map.
  - Distinct marker styling: Rescuers coded in blue/orange (`👷`), Volunteers coded in emerald green (`🙋`).
  - **Automatic Background Reporting**: Automated uploads every 5 minutes for active personnel.
* **Offline-First & Outbox Queueing**: Automatically queue field reports, resource updates, and GPS tracks in IndexedDB when offline, replaying them once connection is restored.
* **Dual-Layer Offline AI Assistant**:
  - **Layer 1**: Instant keyword lookup in a bundled knowledge base for first-aid (CPR, shock, fractures) and disaster prep.
  - **Layer 2**: Local generative inference using a quantized **TinyLlama-1.1B** model running inside WebAssembly/WebGPU via Transformers.js (zero internet required).
  - **Medical Guardrails**: Restricts diagnostic/severity scoring requests, prompting users to consult qualified human medical officers.
* **Hospital & Patient Management**: Live bed counts, blood bank registers, critical medicine tracking, and triage queues.
* **Multilingual with Voice Command Support**: Translation support for 12 Indian languages with text-to-speech feedback and voice activation ("Send SOS", "Find Camp", "I am Safe").

---

## 🛠️ Technology Stack

* **Frontend**: React (Vite), Leaflet.js (Offline tile caching), Lucide Icons, IndexedDB (idb wrapper), Capacitor (Android Native Scaffolding).
* **Backend**: Cloudflare Workers (Serverless), Cloudflare D1 (SQLite), Cloudflare R2 (Asset/Photo storage), Cloudflare KV (Rate limiting).

---

## 📁 Repository Structure

```
sahyta/
├── frontend/             # React PWA Web App & Capacitor Scaffolding
│   ├── src/
│   │   ├── components/   # UI panels (AI, Maps, Volunteers, Hospitals)
│   │   ├── data/         # Offline rule-based AI knowledge base (ai-kb.json)
│   │   ├── i18n/         # Language resource files (12 Indian languages)
│   │   └── utils/        # API wrapper, IndexedDB helpers, offline AI class
│   └── package.json
└── worker/               # Serverless Worker API & Database Schema
    ├── src/
    │   ├── db/           # SQLite schema (schema.sql)
    │   ├── middleware/   # Rate limiter, CORS, JWT Auth
    │   ├── routes/       # API endpoints (camps, tracks, locations, alerts)
    │   └── utils/        # JWT & response utility modules
    ├── package.json
    └── wrangler.toml     # Cloudflare deployment settings
```

---

## 🚀 Setup & Installation

### 1. Local Development (Quick Start)

#### Backend (Worker API)
Navigate to `worker/`:
```bash
# Install dependencies
npm install

# Initialize local SQLite D1 database
npm run db:init

# Launch local API worker server
npm run dev
```

#### Frontend (React Client)
Navigate to `frontend/`:
```bash
# Install dependencies
npm install

# Launch web application
npm run dev
```

---

### 2. Cloudflare Production Deployment

Configure your production edge environment using Cloudflare resources:

1. **Log in to Cloudflare:**
   ```bash
   npx wrangler login
   ```
2. **Provision Database, Cache, and Media Buckets:**
   ```bash
   npx wrangler d1 create sahyta-db
   npx wrangler kv namespace create RATE_LIMIT
   npx wrangler r2 bucket create sahyta-media
   ```
3. **Configure bindings in `worker/wrangler.toml`** using the generated resource IDs.
4. **Deploy database tables & Worker API:**
   ```bash
   # Initialize SQLite schema
   npm run db:init:remote

   # Create authentication secret key
   npx wrangler secret put JWT_SECRET

   # Deploy edge endpoints
   npm run deploy
   ```

---

### 3. Native Android Compilation

To package the PWA as an APK via Capacitor:

1. **Build production assets:**
   ```bash
   npm run build
   ```
2. **Scaffold native project folders:**
   ```bash
   npx cap init Sahyta com.sahyta.app --web-dir=dist
   npx cap add android
   npx cap sync
   ```
3. **Compile package:**
   ```bash
   npx cap open android
   ```
   Wait for Android Studio to index the project, then build the APK by going to **Build > Build Bundle(s) / APK(s) > Build APK(s)**.



Resume this session with:
claude --resume 6a28740b-9ada-4a1d-b365-e8dae2c90e6f


