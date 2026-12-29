# 🔧 SIEM / SOAR — Backend

> Node.js · Express · Socket.io · MongoDB · VirusTotal · Shodan

![Node.js](https://img.shields.io/badge/Node.js-18%2B-green?style=for-the-badge&logo=node.js)
![Express](https://img.shields.io/badge/Express-4.x-lightgrey?style=for-the-badge&logo=express)
![Socket.io](https://img.shields.io/badge/Socket.io-4.x-black?style=for-the-badge&logo=socket.io)
![Mongoose](https://img.shields.io/badge/Mongoose-8.x-brightgreen?style=for-the-badge&logo=mongodb)

---

## 📁 Folder Structure

```
siem-backend/
│
├── 📄 package.json
├── 📄 .env.example                        ← settings template (placeholders only)
├── 📄 .gitignore                          ← keeps .env and node_modules out of git
├── 📄 API-KEYS.md                         ← how to add VirusTotal / Shodan keys
│
└── 📁 src/
    ├── 📄 server.js                       ← Entry point: REST API + Socket.io
    │
    ├── 📁 config/
    │   └── 📄 database.js                 ← Mongoose connection
    │
    ├── 📁 models/
    │   ├── 📄 ThreatEvent.js              ← Attack event schema
    │   └── 📄 ThreatIntelligence.js       ← OSINT intel schema
    │
    └── 📁 services/
        ├── 📄 threatGenerator.js          ← Creates simulated threat events
        ├── 📄 threatWorker.js             ← Runs the generator on an interval
        └── 📄 osint-enrichment.service.js ← VirusTotal + Shodan (mock or real)
```

---

## 🔄 How the Backend Works — Full Flow

```
  ┌─────────────────────────────────────────────────────────────────┐
  │                        server.js boots                          │
  └───────────────┬───────────────┬────────────────┬───────────────┘
                  │               │                │
                  ▼               ▼                ▼
         ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐
         │   MongoDB    │  │  Express +   │  │  History cache   │
         │   connects   │  │  Socket.io   │  │  loaded (last 50 │
         │              │  │  listen      │  │  Active events)  │
         └──────────────┘  └──────────────┘  └──────────────────┘
                                                       │
                                                       ▼
                                           ┌───────────────────────┐
                                           │    Threat Worker      │
                                           │   starts interval     │
                                           │   (default 1200 ms)   │
                                           └───────────┬───────────┘
                                                       │
                                                       ▼
                                           ┌───────────────────────┐
                                           │  threatGenerator.js   │
                                           │  creates new event    │
                                           └───────────┬───────────┘
                                                       │
                     ┌─────────────────────────────────┼──────────────────────┐
                     ▼                                 ▼                      ▼
          ┌─────────────────┐              ┌─────────────────────┐  ┌──────────────────┐
          │  Save to        │              │  Emit via socket    │  │  Add to history  │
          │  MongoDB        │              │  'live-threat'      │  │  cache (max 50)  │
          └─────────────────┘              └──────────┬──────────┘  └──────────────────┘
                                                       │
                              ┌────────────────────────┼────────────────┐
                              ▼                        ▼                ▼
                   ┌─────────────────┐   ┌─────────────────┐  ┌──────────────┐
                   │  Live Map       │   │  Triage Queue   │  │  Stats Strip │
                   │  draws an arc   │   │  new row        │  │  counters    │
                   └─────────────────┘   └─────────────────┘  └──────────────┘
```

If a database write is still running when the next tick fires, that tick is
skipped, so a slow MongoDB cannot pile up work.

---

## 🌐 REST API Endpoints

```
┌──────────┬──────────────────────────────┬──────────────────────────────────────┐
│  Method  │  Endpoint                    │  Description                         │
├──────────┼──────────────────────────────┼──────────────────────────────────────┤
│  GET     │  /api/health                 │  Server health check                 │
│  GET     │  /api/threats                │  Latest threat events                │
│  GET     │  /api/threats/stats          │  Counts by attack type and severity  │
│  GET     │  /api/threats/:id/intel      │  OSINT records linked to one event   │
│  GET     │  /api/intel/:ip              │  Stored OSINT records for an IP      │
│  GET     │  /api/intel/stats            │  Risk-level totals, top risky IPs    │
│  POST    │  /api/intel/enrich           │  Run OSINT enrichment for an IP      │
│  GET     │  /api/v1/osint/:ip           │  OSINT + graph for the workbench  ★  │
│  POST    │  /api/v1/playbooks/block     │  Block-IP SOAR playbook           ★  │
└──────────┴──────────────────────────────┴──────────────────────────────────────┘
  ★ used by the Angular dashboard. The others are available for tools and tests.
```

Unknown routes return `404 { "error": "Route not found" }`.

### GET /api/health
```json
{
  "status": "ok",
  "service": "siem-soar-backend",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "uptime": 123.45
}
```

### GET /api/threats

Query parameters: `limit` (1–500, default 100), `severity` (`Low` | `Medium` |
`High` | `Critical`), `type` (an attack type).

```json
{
  "count": 1,
  "data": [
    {
      "_id": "665f1c2e9b1d4a0012345678",
      "source_ip": "185.220.101.42",
      "target_ip": "104.18.12.33",
      "source_country": "Russia",
      "target_country": "United States",
      "coordinates": { "lat": 55.75, "long": 37.61 },
      "attack_type": "DDoS",
      "severity": "Critical",
      "description": "…",
      "packet_count": 48211,
      "timestamp": "2026-01-01T00:00:00.000Z",
      "status": "Active",
      "created_at": "2026-01-01T00:00:00.000Z"
    }
  ]
}
```

### GET /api/v1/osint/:ip

Returns the newest completed OSINT record for the IP. If none is stored yet,
the enrichment runs first (VirusTotal and Shodan in parallel) and the result
is saved.

```json
{
  "ip": "185.220.101.42",
  "meta": {
    "risk_score": 72,
    "risk_level": "High",
    "enrichment_status": "completed",
    "enriched_at": "2026-01-01T00:00:00.000Z",
    "created_at": "2026-01-01T00:00:00.000Z"
  },
  "virustotal": { "last_analysis_stats": { "malicious": 9, "suspicious": 2, "harmless": 60, "undetected": 14 }, "engine_results": [], "…": "…" },
  "shodan":     { "org": "…", "isp": "…", "asn": "AS…", "open_ports": [], "total_ports": 4, "…": "…" },
  "graph": {
    "nodes": [ { "id": "n0", "type": "ip", "label": "185.220.101.42", "data": {} } ],
    "edges": [ { "source": "n0", "target": "n1", "label": "analyzed_by" } ]
  }
}
```

Graph node types: `ip`, `vt`, `engine` (malicious engines, max 8), `shodan`,
`asn`, `port` (max 10).
Edge labels: `analyzed_by`, `detected_by`, `scanned_by`, `belongs_to`, `exposes`.

Errors: `400` invalid IPv4 address, `502` enrichment failed.

### POST /api/v1/playbooks/block

Body:

```json
{ "ip": "185.220.101.42", "threat_event_id": "optional event id" }
```

What it does:

1. Finds every `Active` event from that source IP (or only the given event).
2. Sets `status: "Mitigated"`, `mitigated_at`, `mitigated_by: "block-ip"`.
3. Broadcasts `threat-mitigated` to all connected clients.
4. Removes those events from the in-memory history cache.

Response:

```json
{
  "success": true,
  "ip": "185.220.101.42",
  "playbook": "block-ip",
  "mitigated_count": 3,
  "mitigated_ids": ["…", "…", "…"],
  "executed_at": "2026-01-01T00:00:00.000Z"
}
```

Errors: `400` invalid IPv4 address, `404` no active events for that IP.

> This playbook changes the event status inside this platform. It does not
> configure a real firewall.

### POST /api/intel/enrich

Body `{ "ip": "1.2.3.4" }`. Runs the enrichment and returns `202` with a short
summary (`risk_score`, `risk_level`, `vt_malicious`, `shodan_ports`, …).

---

## 🔌 Socket.io Events

```
┌──────────────────────────────────────────────────────────────────────┐
│                       SOCKET.IO EVENT BUS                            │
│                                                                      │
│   SERVER  ───────────────────────────────────────────►  CLIENT      │
│                                                                      │
│   history             ──►  { count, data[] }  last 50 Active events │
│                            sent once, right after a client connects │
│   live-threat         ──►  one new attack event                     │
│   threat-mitigated    ──►  { ip, mitigated_ids[], mitigated_count,  │
│                              playbook, executed_at }                │
│   filtered-threats    ──►  { count, data[] }  reply to a filter     │
│   threat-acknowledged ──►  { threatId, acknowledgedBy }             │
│                                                                      │
│   CLIENT  ───────────────────────────────────────────►  SERVER      │
│                                                                      │
│   filter-threats      ──►  { severity?, attack_type? }              │
│   acknowledge-threat  ──►  { threatId }                             │
└──────────────────────────────────────────────────────────────────────┘
```

`live-threat` / `history` event shape:

```json
{
  "id": "665f1c2e9b1d4a0012345678",
  "source_ip": "185.220.101.42",
  "target_ip": "104.18.12.33",
  "source_country": "Russia",
  "target_country": "United States",
  "coordinates": { "lat": 55.75, "long": 37.61 },
  "attack_type": "DDoS",
  "severity": "Critical",
  "description": "…",
  "packet_count": 48211,
  "timestamp": "2026-01-01T00:00:00.000Z",
  "status": "Active"
}
```

Notes:

- The history cache is kept in memory (50 events). It is loaded from MongoDB
  once at start-up and updated by the worker on every new event.
- The Angular client also has a listener for an `osint-result` event. The
  backend does not send that event in this version: OSINT data is fetched on
  demand over HTTP when an analyst opens an IP.

---

## 🔬 OSINT Enrichment Pipeline

Enrichment is **on demand only** — it runs when an analyst opens an IP in the
workbench, not for every generated event. This protects the API quota.

```
  GET /api/v1/osint/:ip   (or POST /api/intel/enrich)
           │
           ▼
  ┌─────────────────────────┐
  │  osint-enrichment       │      OSINT_MOCK=true  → made-up but consistent
  │  .service.js            │                         data for each IP
  └────────────┬────────────┘      OSINT_MOCK=false → real API calls
               │
       ┌───────┴────────┐          (private / reserved IPs always get mock
       ▼                ▼           data; they are never sent outside)
  ┌──────────┐     ┌──────────┐
  │VirusTotal│     │  Shodan  │      both requests run in parallel
  │  API v3  │     │  API     │
  └────┬─────┘     └────┬─────┘
       │                │
       ▼                ▼
  Reputation        Open ports + services
  Engine verdicts   Org / ISP / ASN / OS
  Country, ASN      CVEs, banners
  Tags              Hostnames, tags
       │                │
       └────────┬───────┘
                ▼
  ┌─────────────────────────┐
  │  Risk score 0–100       │
  │  + risk level           │
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  ThreatIntelligence     │
  │  saved to MongoDB       │
  └────────────┬────────────┘
               ▼
  HTTP response with VirusTotal, Shodan and the graph nodes/edges
```

### Risk score

| Points | Source                              | Scaled against |
|--------|-------------------------------------|----------------|
| 40     | VirusTotal malicious engine count   | 15 engines     |
| 20     | VirusTotal suspicious engine count  | 15 engines     |
| 20     | Shodan open ports                   | 10 ports       |
| 20     | CVEs found on those ports           | 5 CVEs         |

Level: `Critical` ≥ 80 · `High` ≥ 60 · `Medium` ≥ 40 · `Low` ≥ 20 · `None` below 20.

---

## 🗄️ Data Models

### ThreatEvent — collection `threat_events`

```
ThreatEvent {
  ┌─────────────────┬──────────────────────────────────────────────┐
  │ Field           │ Type / Values                                │
  ├─────────────────┼──────────────────────────────────────────────┤
  │ _id             │ ObjectId (sent to clients as "id")           │
  │ source_ip       │ String (IPv4)                                │
  │ target_ip       │ String (IPv4)                                │
  │ source_country  │ String                                       │
  │ target_country  │ String                                       │
  │ coordinates     │ { lat, long }  attacker location             │
  │ attack_type     │ one of the 10 types below                    │
  │ severity        │ Low | Medium | High | Critical               │
  │ description     │ String (max 500)                             │
  │ packet_count    │ Number                                       │
  │ timestamp       │ Date                                         │
  │ status          │ Active | Mitigated | Dismissed               │
  │ mitigated_at    │ Date   (set by a playbook)                   │
  │ mitigated_by    │ String (e.g. "block-ip")                     │
  │ created_at      │ Date   (added automatically)                 │
  └─────────────────┴──────────────────────────────────────────────┘
}
```

Attack types: `SSH Brute Force`, `SQL Injection`, `DDoS`, `Port Scan`,
`Malware`, `Phishing`, `Man-in-the-Middle`, `Zero-Day Exploit`, `Ransomware`,
`DNS Spoofing`.

### ThreatIntelligence — collection `threat_intelligence`

```
ThreatIntelligence {
  ┌───────────────────┬────────────────────────────────────────────┐
  │ Field             │ Type / Values                              │
  ├───────────────────┼────────────────────────────────────────────┤
  │ ip                │ String (IPv4)                              │
  │ threat_event_id   │ ObjectId → ThreatEvent (optional)          │
  │ virustotal        │ reputation, last_analysis_stats,           │
  │                   │ engine_results[], country, as_owner, asn,  │
  │                   │ network, tags[], last_analysis_date        │
  │ shodan            │ org, isp, asn, os, open_ports[],           │
  │                   │ hostnames[], tags[], last_update,          │
  │                   │ total_ports                                │
  │ shodan.open_ports │ port, protocol, service, banner, product,  │
  │                   │ version, cves[]                            │
  │ risk_score        │ Number 0–100                               │
  │ risk_level        │ None | Low | Medium | High | Critical      │
  │ enrichment_status │ pending | in_progress | completed | failed │
  │ enriched_at       │ Date                                       │
  │ error_message     │ String (when failed)                       │
  │ created_at /      │ Date (added automatically)                 │
  │ updated_at        │                                            │
  └───────────────────┴────────────────────────────────────────────┘
}
```

---

## 🛡️ Middleware Stack

```
Incoming Request
      │
      ▼
  ┌─────────┐
  │ Helmet  │  ← sets security headers
  └────┬────┘
       ▼
  ┌─────────┐
  │  CORS   │  ← only allows the origins in CORS_ORIGIN
  └────┬────┘
       ▼
  ┌─────────────────┐
  │  Body Parser    │  ← JSON and URL-encoded, limit 10kb
  └────┬────────────┘
       ▼
  ┌─────────┐
  │ Morgan  │  ← HTTP request logger (off when NODE_ENV=test)
  └────┬────┘
       ▼
  ┌─────────────┐
  │  Route      │  ← /api/health, /api/threats, /api/v1/…
  │  Handlers   │
  └────┬────────┘
       ▼
  ┌─────────────────────┐
  │ 404 + error handler │
  └─────────────────────┘
```

---

## ⚙️ Environment Variables

| Variable                | Required          | Default                 | Description                                   |
|-------------------------|-------------------|-------------------------|-----------------------------------------------|
| `PORT`                  | ❌                | `5000`                  | HTTP / Socket.io port                         |
| `NODE_ENV`              | ❌                | `development`           | `development`, `production` or `test`         |
| `MONGODB_URI`           | ❌                | `mongodb://127.0.0.1:27017/siem_soar` | MongoDB connection string (local or Atlas) |
| `CORS_ORIGIN`           | ❌                | `http://localhost:4200` | Allowed frontend origin(s), comma separated   |
| `THREAT_INTERVAL_MS`    | ❌                | `1200`                  | Milliseconds between generated events         |
| `THREAT_RETENTION_DAYS` | ❌                | `0` (keep everything)   | Auto-delete events older than this many days  |
| `OSINT_MOCK`            | ❌                | `true`                  | `true` = mock data, `false` = real API calls  |
| `VT_API_KEY`            | Only in real mode | —                       | VirusTotal v3 API key                         |
| `SHODAN_API_KEY`        | Only in real mode | —                       | Shodan API key                                |

Notes:

- `.env.example` sets `THREAT_INTERVAL_MS=800`. Remove that line, or raise the
  number, for a calmer feed.
- At the default rate the worker stores roughly 70,000 events a day. Set
  `THREAT_RETENTION_DAYS` (for example `7`) so MongoDB removes old events by
  itself. If you later turn it off again, drop the `retention_ttl` index on
  `threat_events` by hand.
- Keys and mock mode are explained in [API-KEYS.md](./API-KEYS.md).
  **Never commit `.env` or a real key.**

---

## 🚀 Getting Started

```bash
cd siem-backend
cp .env.example .env      # Windows: copy .env.example .env
npm install
npm run dev               # starts on http://localhost:5000
```

MongoDB must be running and reachable at `MONGODB_URI` before you start.

Check it is up:

```bash
curl http://localhost:5000/api/health
```

### Scripts

```
npm start       → node src/server.js        (production)
npm run dev     → nodemon src/server.js     (development, auto-restart)
npm run lint    → eslint src/**/*.js        (code linting)
```

---

## 📜 License

MIT
