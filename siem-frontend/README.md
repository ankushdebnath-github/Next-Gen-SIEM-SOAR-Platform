# 🖥️ SIEM / SOAR — Frontend

> Angular 17 · Leaflet.js · D3.js · Socket.io · RxJS

![Angular](https://img.shields.io/badge/Angular-17.3-red?style=for-the-badge&logo=angular)
![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue?style=for-the-badge&logo=typescript)
![D3.js](https://img.shields.io/badge/D3.js-7.x-orange?style=for-the-badge&logo=d3.js)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-green?style=for-the-badge&logo=leaflet)
![Socket.io](https://img.shields.io/badge/Socket.io-4.x-black?style=for-the-badge&logo=socket.io)

The "AEGIS SIEM" dashboard. All components are standalone and use `OnPush`
change detection.

---

## 📁 Folder Structure

```
siem-frontend/
│
├── 📄 angular.json
├── 📄 package.json
├── 📄 tsconfig.json
├── 📄 proxy.conf.json              ← proxies /api + /socket.io → :5000
│
└── 📁 src/
    ├── 📄 main.ts
    ├── 📄 index.html
    ├── 📄 styles.css               ← global dark theme
    │
    └── 📁 app/
        ├── 📄 app.config.ts
        ├── 📄 app.routes.ts
        ├── 📄 app.component.ts
        │
        ├── 📁 models/
        │   ├── 📄 threat-event.model.ts    ← ThreatEvent + socket payloads
        │   └── 📄 osint.model.ts           ← OSINT response + graph types
        │
        ├── 📁 services/
        │   ├── 📄 socket.service.ts        ← Socket.io client (shared streams)
        │   ├── 📄 osint.service.ts         ← GET /api/v1/osint/:ip
        │   └── 📄 playbook.service.ts      ← POST /api/v1/playbooks/block
        │
        ├── 📁 utils/
        │   └── 📄 severity.utils.ts        ← severity colour / weight helpers
        │
        ├── 📁 pages/
        │   └── 📁 dashboard/               ← the one page of the app
        │
        └── 📁 shared/
            ├── 📁 stats-strip/             ← summary counters bar
            ├── 📁 live-map/                ← live world map (dashboard)
            ├── 📁 triage-queue/            ← threat table
            ├── 📁 workbench-drawer/        ← investigation drawer (5 tabs)
            ├── 📁 attack-map/              ← one attack's path map (in drawer)
            ├── 📁 osint-graph/             ← D3.js relationship graph (in drawer)
            ├── 📁 node-detail-card/        ← details of the clicked graph node
            └── 📁 execution-playbooks/     ← SOAR playbooks panel (in drawer)
```

---

## 🏠 Dashboard Layout

```
┌─────────────────────────────────────────────────────────────────────┐
│  🛡 AEGIS SIEM  ·  SECURITY OPERATIONS CENTER      ● LIVE  12:00 UTC │
├─────────────────────────────────────────────────────────────────────┤
│  📊 STATS STRIP                                                     │
│  Total events · 🔴 Critical · 🟠 High · 🔒 Blocked ·                 │
│  ⚡ Top attack type · 🌍 Top source · 📈 Events / min                │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  🗺️ LIVE THREAT MAP                                   [⛶ fullscreen] │
│                                                                     │
│     [world map with attack arcs, source → target]                   │
│                                                                     │
│     🎯 FOCUSED: <ip>  +  IP ACTIVITY TIMELINE sparkline             │
│        (only while an IP is selected)                               │
│                                                                     │
│  ● Low  ● Medium  ● High  ● Critical          arcs fade after 5 s   │
├─────────────────────────────────────────────────────────────────────┤
│  ⚡ TRIAGE QUEUE  12/200                                             │
│  [Search IP, country, attack…] [⏸ PAUSE] [ALL][Critical][High]...   │
│                                                                     │
│  🔍  TIME  SEVERITY  ATTACK TYPE  SOURCE IP  ORIGIN  TARGET IP  ... │
│  ───────────────────────────────────────────────────────────────    │
│      click any row → opens the OSINT Investigation Workbench        │
└─────────────────────────────────────────────────────────────────────┘
```

The workbench is a drawer that slides in from the right, over the dashboard:

```
┌─────────────────────────────────────────────────────────────────────┐
│  🔬 OSINT INVESTIGATION WORKBENCH   <ip>                             │
│     [attack type] [severity] [packets] [time]     RISK: High 72/100 ✕│
├─────────────────────────────────────────────────────────────────────┤
│ ⚔ ATTACK PATH │ ⬡ RELATIONSHIP GRAPH │ 📡 SHODAN │ 🛡 VT VERDICTS │ ⚡ RESPONSE │
├───────────────────────────────────────────────┬─────────────────────┤
│                                               │  NODE DETAIL        │
│   content of the selected tab                 │  (node clicked in   │
│                                               │   the graph)        │
└───────────────────────────────────────────────┴─────────────────────┘
```

---

## 🔄 Real-Time Data Flow

```
  Backend emits  'history' (once, on connect)  and  'live-threat'
         │
         ▼
  SocketService (socket.service.ts)   one listener per event, shared Subjects
         │
    ┌────┴─────────────────────────────────────┐
    ▼                  ▼                       ▼
 LiveMap           TriageQueue            StatsStrip
 draws an arc      adds a row on top      updates counters
                       │
                       ▼ (analyst clicks a row)
                   Dashboard
                   ├─► LiveMap [selectedIp]   other arcs dim, sparkline shows
                   └─► WorkbenchDrawer [ip] [event]
                            │
                            ▼
                   OsintService.fetchForIp(ip)
                   GET /api/v1/osint/:ip
                            │
                            ▼
                   Tabs render VirusTotal, Shodan and the graph
                            │
                            ▼ (Response tab → Execute)
                   PlaybookService.blockIp(ip)
                   POST /api/v1/playbooks/block
                            │
                            ▼  backend emits 'threat-mitigated'
        ┌───────────────────┼────────────────────────┐
        ▼                   ▼                        ▼
   TriageQueue          StatsStrip             WorkbenchDrawer
   removes the rows     BLOCKED counter +n     "blocked" badge,
   of that IP                                  graph IP node turns green
```

---

## 🧩 Component Reference

### 📊 Stats Strip — `app-stats-strip`

```
stats-strip.component.ts
│
├── Input: history + live-threat + threat-mitigated streams
│
├── Shows:
│   ├── TOTAL EVENTS      (events seen since the page was opened)
│   ├── CRITICAL
│   ├── HIGH
│   ├── BLOCKED           (events mitigated by the Block-IP playbook)
│   ├── TOP ATTACK TYPE
│   ├── TOP SOURCE        (country)
│   └── EVENTS / MIN      (rolling 60 seconds)
│
└── Redraws at most every 500 ms, and only when something changed
```

---

### 🗺️ Live Map — `app-live-map`

```
live-map.component.ts
│
├── Uses: Leaflet.js, canvas renderer, CartoDB dark tiles
├── Input: [selectedIp]  — IP to focus on (or null)
│
├── On 'live-threat' ──► draws a curved arc, source → target
│                        colour and thickness = severity
│                        Critical arcs are dashed
│
├── Source position = the event's coordinates
│   Target position = centre of the target country (small random offset)
│
├── Arcs fade out after 5 s; at most 120 arcs on screen
├── On connect, the newest 15 history events are drawn
├── Nothing is drawn while the browser tab is in the background
│
├── IP focus: arcs from other IPs are dimmed, and a sparkline shows that
│   IP's activity (5 s buckets, last 5 minutes)
│
└── Fullscreen toggle button in the header
```

---

### ⚡ Triage Queue — `app-triage-queue`

```
triage-queue.component.ts
│
├── Input: history + live-threat streams (newest on top, max 200 rows)
├── Output: (rowClick) — the clicked ThreatEvent
│
├── Columns:
│   TIME · SEVERITY · ATTACK TYPE · SOURCE IP · ORIGIN ·
│   TARGET IP · DESTINATION · PACKETS
│
├── Header controls:
│   ├── Search box        → matches IP, country or attack type
│   ├── ⏸ PAUSE / ▶ RESUME → holds new rows back, shows "N new"
│   └── Filter chips      → ALL · Critical · High · Medium · Low (with counts)
│
├── Click a row ──► opens the workbench for that source IP
│
└── On 'threat-mitigated' ──► removes every row from the blocked IP
```

---

### 🔬 Workbench Drawer — `app-workbench-drawer`

```
workbench-drawer.component.ts
│
├── Inputs: [ip], [event]      Output: (drawerClosed)
├── Opens when a triage row is clicked; slides in from the right
├── Loads data with OsintService.fetchForIp(ip)
│   (loading spinner, error message with a Retry button)
│
├── Header: event chips, RISK level and score
│
├── Tabs:
│   ├── ⚔ ATTACK PATH         → source → target flow, path map,
│   │                           event details, VT donut chart,
│   │                           risk gauge, exposed-ports chart
│   ├── ⬡ RELATIONSHIP GRAPH  → D3 graph + node detail card
│   ├── 📡 SHODAN             → org / ISP / ASN / OS, tags,
│   │                           services, CVEs, banners, ports table
│   ├── 🛡 VT VERDICTS        → malicious / suspicious / harmless /
│   │                           undetected totals, per-engine table
│   └── ⚡ RESPONSE           → SOAR playbooks (Block IP)
│
└── Closes on: backdrop click, [✕] button, or the Esc key
```

---

### 📍 Attack Map — `app-attack-map`

```
attack-map.component.ts
│
├── Uses: Leaflet.js
├── Input: [event]  — the one ThreatEvent being investigated
│
├── Draws that single attack as an arc from source to target
└── Zooms the map to fit both ends
```

Shown inside the **Attack Path** tab of the drawer. The dashboard's world map
is `app-live-map`.

---

### ⬡ OSINT Graph — `app-osint-graph`

```
osint-graph.component.ts
│
├── Uses: D3.js force-directed simulation
├── Inputs: [graph] { nodes, edges } from /api/v1/osint/:ip
│           [mitigated] — true after the IP was blocked
├── Output: (nodeSelected)
│
├── Node types:
│   ├── ip      ⬡  the investigated IP (centre)
│   ├── vt      🛡  VirusTotal
│   ├── engine  ⚠  an antivirus engine that flagged the IP (max 8)
│   ├── shodan  📡  Shodan
│   ├── asn     🌐  network owner (ASN)
│   └── port    🔌  an open port / service (max 10)
│
├── Edge labels:
│   analyzed_by · detected_by · scanned_by · belongs_to · exposes
│
├── Hover a node ──► tooltip with its main values
├── Click a node ──► details in the Node Detail card
│
└── After Block IP: the IP node turns green with a 🔒 icon
```

---

### 🗂️ Node Detail Card — `app-node-detail-card`

```
node-detail-card.component.ts
│
├── Input: [node]      Output: (closed)
└── Shows the data of the graph node that was clicked
    (risk score, engine verdict, port / service / CVEs, ASN …)
```

---

### ▶️ Execution Playbooks — `app-execution-playbooks`

```
execution-playbooks.component.ts
│
├── Uses: PlaybookService
├── Input: [ip]      Output: (playbookExecuted)
│
├── Playbooks:
│   ├── 🔒 Quarantine Asset / Block IP   ← working
│   ├── 📧 Notify SOC Team               ← "Coming Soon" (disabled)
│   └── 🔁 Isolate Endpoint              ← "Coming Soon" (disabled)
│
├── On Execute:
│   POST /api/v1/playbooks/block   { ip }
│
└── Shows: running / mitigated state, error message, execution log
```

Shown in the **Response** tab of the drawer.

---

## 🔌 Services

### SocketService

```typescript
// One shared stream per socket event
connected$        : BehaviorSubject<boolean>         // connect / disconnect
liveThreat$       : Subject<ThreatEvent>             // 'live-threat'
history$          : Subject<ThreatHistoryPayload>    // 'history'
threatMitigated$  : Subject<ThreatMitigatedEvent>    // 'threat-mitigated'
osintResult$      : Subject<OsintResult>             // 'osint-result' (not sent
                                                     //  by the backend yet)
// Same streams as Observables
onLiveThreat()  onHistory()  onThreatMitigated()  onOsintResult()

// Emits to backend
filterThreats({ severity?, attack_type? })   // 'filter-threats'
acknowledgeThreat(threatId)                  // 'acknowledge-threat'
```

The socket reconnects automatically (up to 10 attempts, 2 s apart). After a
reconnect the backend sends the history again; the components skip events
they already have.

### OsintService

```typescript
fetchForIp(ip: string): Observable<OsintResponse>
  → GET /api/v1/osint/:ip

data$     // BehaviorSubject<OsintResponse | null>
loading$  // BehaviorSubject<boolean>
error$    // BehaviorSubject<string | null>
clear()   // reset when the drawer closes
```

### PlaybookService

```typescript
blockIp(ip: string, threat_event_id?: string): Observable<BlockIpResponse>
  → POST /api/v1/playbooks/block

blocking$    // true while the request is running
blockError$  // last error message
mitigated$   // the 'threat-mitigated' socket stream
```

---

## ⚙️ Configuration

### Proxy (proxy.conf.json)

`npm start` serves the app on port 4200 and forwards API and socket traffic
to the backend on port 5000:

```json
{
  "/api": {
    "target": "http://localhost:5000",
    "secure": false,
    "changeOrigin": true
  },
  "/socket.io": {
    "target": "http://localhost:5000",
    "secure": false,
    "changeOrigin": true,
    "ws": true
  }
}
```

### Severity Utility (severity.utils.ts)

```
severityColor(severity):
  Critical  →  #ef4444  (red)
  High      →  #f97316  (orange)
  Medium    →  #f59e0b  (amber)
  Low       →  #22c55e  (green)

severityWeight(severity)      → arc thickness (2.5 / 2.0 / 1.5 / 1.0)
severityGlow(severity, alpha) → rgba colour for the arc glow
severityBadgeClass(severity)  → CSS class of the severity badge
```

---

## ⚡ Performance Notes

- The map draws all arcs on one canvas and runs outside Angular's change
  detection, so arcs and fades do not re-check the whole app.
- The triage table has fixed column widths and adds new rows once per
  animation frame.
- For the smoothest result use a production build (`npm run build`) instead
  of the development server.
- Animations are reduced when the operating system asks for reduced motion.

---

## 🚀 Getting Started

The backend must be running first (see the backend README).

```bash
cd siem-frontend
npm install
npm start           # → http://localhost:4200
```

The top-right badge shows **LIVE** when the socket is connected and
**OFFLINE** when the backend cannot be reached.

### Scripts

```
npm start        → ng serve --proxy-config proxy.conf.json
npm run build    → ng build  (production output → dist/siem-soar-frontend/)
npm run watch    → ng build --watch --configuration development
```

---

## 📜 License

MIT
