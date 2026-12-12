# IntelliPOS Enterprise

Intelligent Point of Sale and Retail Management System featuring real-time telemetry, automated Mobile Money payment processing, inventory governance, and multi-tier role access.

---

## Key Capabilities

- **Enterprise Role-Based Access Control:** Configurable permissions for Administrators, Store Managers, and Cashiers.
- **Fast-Lane POS Checkout:** Non-scrollable cashier interface optimized for high-volume barcode scanning and rapid tender (Cash, Mobile Money, and Split payments).
- **Mobile Money Processing:** Built-in STK push initiation, asynchronous customer authorization polling, and automatic transaction ledger reconciliation.
- **Real-Time Retail Analytics:** Hourly transaction velocity graphs, inventory category distributions, cashier performance metrics, and printable End-of-Day (Z-Reports).
- **Inventory & Reorder Automation:** Stock ledger tracking, automatic low-stock alerts, category hierarchies, and instant supplier reordering workflows.
- **Store & Receipt Customization:** Comprehensive management for multi-rate VAT/NHIL/GETFund taxes, thermal printer sizing (58mm/80mm), QR codes, and digital receipt delivery.
- **Audit & Compliance:** Detailed logs for transaction voids with mandatory reason logging, user activity tracking, and customer communication records.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite, Tailwind CSS, Lucide Icons, Recharts |
| **Backend** | Node.js, Express, Zod Schema Validation |
| **Database** | SQLite via `better-sqlite3` (WAL Mode enabled) |
| **Authentication** | JSON Web Tokens (JWT) + bcrypt password hashing |

---

## Getting Started

### 🚀 Fast Start (macOS / Linux)

Start all services simultaneously:
```bash
./start.sh
```

Check running services:
```bash
./status.sh
```

Stop services:
```bash
./stop.sh
```

*(On Windows, run `start.bat` and `stop.bat`)*

---

### Manual Setup & Execution

#### 1. Backend Server

```bash
cd backend
npm install
npm run seed     # Initializes database tables and seed catalogue
npm run dev      # Launches Express API on port 5050
```

- API Base URL: `http://localhost:5050`
- API Health Status: `http://localhost:5050/api/v1/health`

#### 2. Frontend Application

```bash
cd frontend
npm install
npm run dev      # Launches Vite dev server on port 5173
```

- Application URL: `http://localhost:5173`

---

---

## Multi-Tenant Architecture (Enterprise Scale)

IntelliPOS implements the **Shared Database, Shared Schema** multi-tenant model specified in the *Scaling POS Architecture* guide, engineered to the **Enterprise Scale (High-Performance & High-Availability)** standard.

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                       IntelliPOS Multi-Tenant Stack                         │
└─────────────────────────────────────────────────────────────────────────────┘

 [Client Apps / Cashiers]         [Platform Owner / Execs]
    Tech Haven (Shop 1)             Superadmin Master
    Morning Brew (Shop 2)                   │
            │                               │
            ▼                               ▼
 ┌───────────────────────┐       ┌───────────────────────┐
 │ API & Auth Middleware │       │ Superadmin Controller │
 │  - JWT Shop Claims    │       │  - Cross-Tenant Scope │
 │  - Anti-Spillage Rule │       │  - MRR & Subscriptions│
 │  - Query Rewriter     │       │  - Shard Rebalancing  │
 └──────────┬────────────┘       └──────────┬────────────┘
            │                               │
 ┌──────────▼───────────────────────────────▼────────────┐
 │  Data Isolation & Horizontal Sharding Engine          │
 │  - Forced: SELECT * FROM table WHERE shop_id = ?      │
 │  - Shard Router: getShardForTenant(shopId)            │
 └──────────────────────────┬────────────────────────────┘
                            │
            ┌───────────────┴───────────────┐
            ▼                               ▼
    ┌───────────────┐               ┌───────────────┐
    │  Primary DB   │               │ Read Replicas │
    │  (WAL + MMAP) │──────────────►│ (Load Balanced│
    │  All Tenants  │  Replication  │ Read Queries) │
    └───────────────┘               └───────────────┘
            │
    ┌───────▼───────────────────────────────────────┐
    │ Async Worker Queues & Event Streaming Broker  │
    │ (Offloads ML analytics & background rollups)  │
    └───────────────────────────────────────────────┘
```

### The 4 Architectural Tiers

1. **The Database Level (Data Isolation):**
   - Core `shops` (tenants) table partitions all business entities.
   - `shop_id` foreign key indexed across all tenant-specific tables: `users`, `products`, `sales`, `sale_items`, `categories`, `branches`, `stock_movements`, `storeroom_transfers`, `store_settings`, `audit_logs`, and `notification_logs`.
   - Replicated and sharded architecture with `getShardForTenant(shopId)` routing.

2. **The Authentication Level:**
   - On login, user credentials determine shop membership; `shop_id` is cryptographically signed into the JWT payload.
   - **Critical Security Rule:** Never rely on the frontend client to send `shop_id` in request bodies or query strings. The backend strictly extracts `shop_id` from the cryptographically verified JWT, neutralizing tampering attempts.

3. **The API Level (Query Filtering & Anti-Spillage):**
   - `tenantIsolation` middleware intercepts every HTTP request and WebSocket event.
   - Automatically enforces tenant boundaries by rewriting queries to `WHERE shop_id = ?`.
   - Rejects queries lacking tenant scope, eliminating cross-tenant data spillage.

4. **The Superadmin Dashboard (`/superadmin`):**
   - Completely separate master platform control plane operating outside tenant middleware constraints.
   - Capabilities:
     - Real-time Platform Telemetry (GMV, MRR, Active Shops, Cluster Health).
     - Automated Shop Provisioning & Infrastructure Allocation.
     - Subscription Tier & Billing Management.
     - Account Suspension with instant cross-cluster worker lockout.
     - Live Cryptographic Data Isolation Proof engine.

---

## Default System Accounts

Password for all seed accounts: `1234`

### Platform Master & Multi-Tenant Demo Accounts
| Role | Email | Tenant / Scope | Description |
|---|---|---|---|
| **Superadmin** | `superadmin@intellipos.com` | **Global Platform** | Master administrative dashboard (`/superadmin`), tenant provisioning & global telemetry |
| **Shop Admin (Tech Haven)** | `admin@techhaven.com` | `Tech Haven (Shop 1)` | Tech Haven electronics shop (Items 1001 Wireless Mouse, 1002 Mechanical Keyboard) |
| **Cashier (Tech Haven)** | `cashier@techhaven.com` | `Tech Haven (Shop 1)` | Fast-lane POS checkout scoped to Tech Haven |
| **Shop Admin (Morning Brew)** | `admin@morningbrew.com` | `Morning Brew (Shop 2)` | Morning Brew café shop (Items 1003 Espresso Beans, 1004 Ceramic Mug) |
| **Cashier (Morning Brew)** | `cashier@morningbrew.com` | `Morning Brew (Shop 2)` | Fast-lane POS checkout scoped to Morning Brew |
| **Default System Admin** | `admin@intellipos.com` | `BCS SUPER MARKET` | Retail supermarket flagship tenant |

---

## Role Permissions Matrix

| Capability | Cashier | Manager | Shop Admin | Superadmin |
|---|---|---|---|---|
| POS Checkout & Sales | ✓ | ✓ | ✓ | |
| Personal Shift History | ✓ | ✓ | ✓ | |
| Scoped Sales & Voids | | ✓ | ✓ | |
| Scoped Inventory & Categories | | ✓ | ✓ | |
| Scoped Analytics & Z-Reports | | ✓ | ✓ | |
| Scoped Staff Management | | | ✓ | |
| Scoped Store Settings | | | ✓ | |
| Global Multi-Tenant Metrics | | | | ✓ |
| Tenant Provisioning & Billing | | | | ✓ |
| Cross-Tenant Isolation Proof | | | | ✓ |
| Tenant Account Suspension | | | | ✓ |

---

## Configuration & Environment

Configuration parameters can be modified in `backend/.env`:

```env
PORT=5050
JWT_SECRET=your_jwt_secret_key_here
CORS_ORIGIN=http://localhost:5173
PAYMENT_PROVIDER=mock
MOMO_MOCK_MODE=auto_success
```

---

## 🛡️ Local-First, Event-Driven Offline Architecture

IntelliPOS implements a production-grade **Local-First, Event-Driven Architecture** ensuring zero checkout interruption when internet connectivity drops or local routers fail. The browser acts as the primary server during checkout, and the cloud database acts as an eventual consistency ledger catching up whenever connectivity allows.

```text
[ Browser Cache / Service Worker ]  --> Serves UI straight from disk in milliseconds
                 │
                 ▼
       [ IndexedDB Engine ]
   ├── catalog & categories (Local search & instant barcode lookup)
   ├── staff (Offline PIN hashes scoped to shop_id for instant shift switching)
   ├── local_sales (Immediate receipt rendering & daily register totals)
   └── sync_outbox (Delta queue waiting for cloud synchronization)
                 │
           (When Online)
                 ▼
[ Idempotent Sync Reconciler (Node.js) ]
   ├── Deduplication: Sale UUIDs checked to prevent double sales on re-transmission
   ├── Delta Inventory: Applies -qty reductions (never naive overwritten state)
   └── Checkpoint Cursor: GET /api/v1/sync/catalog?since=<cursor> pulls only modified SKUs
```

### 1. App Shell & Offline Shift Switching (PWA + Service Workers)
- **Asset Caching:** The Service Worker (`frontend/public/sw.js`) intercepts page loads and serves the React App Shell straight from disk storage in milliseconds.
- **Offline Staff Authentication:** Staff profiles are synced with salted cryptographic SHA-256 PIN hashes scoped to `shop_id` (`GET /api/v1/sync/staff`). Cashiers can lock screens, unlock terminals, or switch active cashiers completely offline without hitting an online authentication API.

### 2. Local Storage & Collision Trap Avoidance (IndexedDB + UUIDs)
- **Zero Auto-Increment IDs Offline:** Avoids cross-terminal ID collisions (e.g. Terminal 1 and Terminal 2 both creating Sale #105 while offline).
- **Client-Generated UUIDs:** Every sale, receipt, and line item is assigned a client-generated UUID (`crypto.randomUUID()`) in the browser before touching the cloud server.
- **Register-Prefixed Receipt Codes:** Human-readable receipt codes are scoped by shop slug and register ID (e.g. `SHOP-REG1-00042`, `SHOP-REG2-00018`), guaranteeing uniqueness across distributed offline registers.

### 3. Sync Engine: Syncing "Deltas," Not "State"
- **The Outbox Queue (Push):** Every completed sale is written atomically to `local_sales` (instant UI updates and local register totals) and `sync_outbox` (queue of JSON payloads waiting for cloud connectivity).
- **Idempotency Keys (Preventing Double Sales):** On flaky or intermittent networks, retry requests containing the sale's unique UUID are checked against PostgreSQL/SQLite. If already present, the server safely responds with `IDEMPOTENT_ALREADY_EXISTS` (200 OK) without double-decrementing stock.
- **Delta Inventory Deduction:** Sales deduct transaction quantities (`stock_qty = stock_qty - ?`) and log audit movement entries with reason `OFFLINE_SALE_DELTA`.
- **Checkpoint Cursors (Pull):** When reconnecting, the terminal avoids full catalogue re-downloads by requesting `GET /api/v1/sync/catalog?since=<ISO_TIMESTAMP>`, returning only products and categories modified after that cursor.

### 4. What Works Offline vs. What Needs a Fallback
- **100% Offline Capable:** Barcode scanning, cart calculations, VAT/tax computations, cash checkouts, local thermal receipt printing (ESC/POS or print dialog), and shift total inspections.
- **Workflow Fallback:** For Mobile Money transactions without internet, the POS allows the cashier to log an **External/Manual Payment Reference** (e.g., verifying a customer's SMS approval code or card slip manually) to record the tender into the offline sale.

---

## Directory Structure

```text
├── backend/
│   ├── data/           # SQLite database files (Primary + Read Replicas)
│   ├── src/
│   │   ├── db/         # Multi-tenant schema & migrations (shops, shop_id indexes)
│   │   ├── enterprise/ # Cluster replication, sharding router, event broker, worker queues
│   │   ├── middleware/ # Tenant isolation, JWT verification, and Superadmin guard
│   │   ├── routes/     # Scoped API routes & /superadmin master controller
│   │   ├── services/   # Business logic, barcode scanner & payment services
│   │   └── server.js   # Express entrypoint with Prometheus metrics & clusters
├── frontend/
│   ├── src/
│   │   ├── components/ # Reusable UI components & layouts
│   │   ├── context/    # Auth, Branch, and Multi-Tenant context
│   │   ├── pages/      # POS, Inventory, Superadmin Dashboard (/superadmin)
│   │   └── main.jsx    # React application root
├── start.sh            # Production startup orchestration
├── status.sh           # System health monitor
└── stop.sh             # Graceful shutdown script
```
