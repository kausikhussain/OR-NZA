<div align="center">

<a id="top"></a>

# ORÉNZA · `OR-NZA`

**An immersive, configurable 3D café pavilion & full-stack hospitality commerce platform — powered by Three.js WebGL, Vite, and Node 22 built-in SQLite.**

[![Node >=22.5](https://img.shields.io/badge/Node.js-22.5%2B%20SQLite%20WAL-1C1512?style=for-the-badge&logo=node.js&logoColor=E8C78B)](#quick-start)
[![Three.js](https://img.shields.io/badge/Three.js-0.181%20WebGL%20%2B%20Bloom-8E422E?style=for-the-badge&logo=threedotjs&logoColor=F4EFE6)](#capabilities)
[![Vite](https://img.shields.io/badge/Vite-7%20SPA%20%C2%B7%2087%20Modules-9E7B47?style=for-the-badge&logo=vite&logoColor=white)](#architecture)
[![Security](https://img.shields.io/badge/Zero%20Trust-7--Role%20RBAC%20%2B%20HMAC%20QR-4C563F?style=for-the-badge)](#security)
[![Tests Passing](https://img.shields.io/badge/Tests-15%20Smoke%20%2B%20API%20%2B%20Static-2A201B?style=for-the-badge)](#quick-start)

[Capabilities](#capabilities) · [3D & Booking Showcase](#showcase-3d) · [Storefront & KDS](#showcase-commerce) · [Ops & Mobile](#showcase-ops-mobile) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Deploy](#deploy) · [Security & Launch](#security) · [Docs](#docs)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.png" />
  <img src="docs/assets/hero-dark.png" alt="ORÉNZA — Walkable Three.js Café Pavilion, Espresso Bar, and Responsive 390px HUD" width="100%" />
</picture>

<br />

*First-person walkable 3D café (`Day` / `Sunset` / `Night`) · Elevated floor plan with 5-min seat holds · Editorial `#story` monograph · Server-validated menu & checkout · Razorpay + HMAC QR · Live SSE KDS & 7-role RBAC Console.*

</div>

---

> [!IMPORTANT]
> **Configurable Business Facts & Demo Isolation** — Café name, tagline, address, phone, opening hours, menu catalogue, pricing, service modes, tax rules, payment credentials, and bootstrap owner login are configured via environment variables or the protected Store Settings console ([`server/config.mjs`](server/config.mjs)). Sample fixtures are gated behind `SEED_DEMO_DATA` for local development and are never enabled by default in production.

---

<a id="capabilities"></a>
## Platform Capabilities

| Layer | Highlights | Core Modules |
| :--- | :--- | :--- |
| **3D Café Pavilion** | First-person walkable Three.js sanctuary featuring procedural PBR marble & timber textures, `RoomEnvironment` IBL, `Sky` + `UnrealBloomPass` lighting (`Day` / `Sunset` / `Night`), carved jali screens, arched espresso bar, banquette lounge, reflecting pool terrace, 10 Photo Views, chair sitting (`<` `>`), PNG capture, Web Audio ambience, and a 2D accessible fallback. | [`src/main.js`](src/main.js) · [`src/scene/architecture.js`](src/scene/architecture.js) · [`src/scene/lighting.js`](src/scene/lighting.js) |
| **Floor Plan & Live Seat Holds** | Roof-cutaway 3D Floor Plan synced with a zone sidebar (`Bar`, `Dining room`, `Lounge`, `Poolside terrace`, `Sunset deck`), atomic 5-minute holds (`POST /api/reservations/hold`), real-time SSE broadcasts (`/api/venue/events`), `.ics` calendar export, and two-pane dark Reservation Ticket modal. | [`index.html`](index.html) · [`src/platform-api.js`](src/platform-api.js) |
| **Editorial `#story` & Digital Menu** | Limestone monograph storefront ([`home-view.js`](src/views/home-view.js)) animated with GSAP ScrollTrigger (`prefers-reduced-motion` aware), paired with live search, category tabs, dietary filters, out-of-stock indicators, allergen notes, size variants, add-ons, and kitchen instructions. | [`src/motion.js`](src/motion.js) · [`src/views/customer-views.js`](src/views/customer-views.js) |
| **Zero-Trust Cart, Coupons & Pay** | Authoritative server quote engine (`POST /api/pricing/quote`), multi-rule coupons, loyalty redemption, fulfilment modes (`dine_in`, `takeaway`, `pickup`, `delivery`), idempotent order creation (`Idempotency-Key`), and Razorpay order creation + HMAC verification/webhooks + refunds. | [`server/commerce-service.mjs`](server/commerce-service.mjs) · [`server/payments.mjs`](server/payments.mjs) |
| **Signed & Revocable QR Menus** | HMAC-SHA256 signed, expiring, per-table versioned (`qr_key_version`) QR tokens, dynamic SVG card generation (`qrcode`), instant table key rotation (`POST /api/admin/tables/:id/qr-revoke`), and menu-only vs. table-ordering modes. | [`server/settings-service.mjs`](server/settings-service.mjs) · [`src/platform.js`](src/platform.js) |
| **Accounts, Loyalty & Ops/KDS** | Registration/login (`scrypt` + SHA-256 sessions), saved addresses, membership tiers & reward vouchers, verified post-order reviews, 7-role RBAC console (`#admin`) with magic-byte upload validation, inventory/purchases, CSV formula-safe reports, and live SSE Kitchen Display System (`#kitchen`). | [`src/views/admin-views.js`](src/views/admin-views.js) · [`server/operations-service.mjs`](server/operations-service.mjs) |

---

<a id="showcase-3d"></a>
## 3D Pavilion, Atmospheres & Atomic Seat Reservations

Switch real-time lighting modes (`Day`, `Sunset`, `Night`), jump between 10 architectural **Photo Views**, inspect live table rings from the elevated roof-cutaway **Floor Plan**, and lock in a seat with a 5-minute reservation hold before completing the two-pane booking folio.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-3d-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/showcase-3d-light.png" />
  <img src="docs/assets/showcase-3d-dark.png" alt="Reflecting Pool Terrace Day View, Espresso Bar Night Bloom, 3D Floor Plan & Two-Pane Table Reservation Ticket" width="100%" />
</picture>

---

<a id="showcase-commerce"></a>
## Editorial Storefront (`#story`), Catalogue, Bag & Live KDS

Transition smoothly between the 3D scene and the limestone storefront (`#story` → `#menu` → `#cart`), where every price, variant delta, coupon rule, tax breakdown, and active kitchen ticket (`CAF-EEBF69`, `CAF-A65D55`) is enforced server-side.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-commerce-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/showcase-commerce-light.png" />
  <img src="docs/assets/showcase-commerce-dark.png" alt="Maison Editorial Monograph (#story), Digital Menu, Authoritative Order Bag Quote & Live Kitchen Display System" width="100%" />
</picture>

---

<a id="showcase-ops-mobile"></a>
## RBAC Operations Control Center & Responsive Mobile Viewport

Authorized staff access a lazy-loaded operations dashboard (`#admin`) covering completed revenue trends, item velocity, reservations & QR printing, inventory ledger, and settings—while mobile guests (`390×844`) navigate the 3D space via a virtual touch joystick and slide-over drawers with `0px` horizontal overflow.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ops-mobile-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/showcase-ops-mobile-light.png" />
  <img src="docs/assets/showcase-ops-mobile-dark.png" alt="RBAC Operations Control Center Dashboard & 390x844 Responsive Mobile Views" width="100%" />
</picture>

---

<a id="architecture"></a>
## System Architecture & Code Splitting

`vite.config.js` isolates `three` into its own vendor chunk (`three-*.js`) and code-splits `admin-views.js` plus `qrcode` on demand so initial customer boot stays fast. All mutations flow through pure Node HTTP services backed by **Node 22 built-in SQLite (`node:sqlite`)** in `WAL` mode with `BEGIN IMMEDIATE` reservation serialization (`reservations_active_slot_idx`).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-light.png" />
  <img src="docs/assets/architecture-dark.png" alt="OR-NZA Three.js Frontend, Zero-Trust Node API, SQLite WAL Persistence & Multi-Host Deployment Architecture" width="100%" />
</picture>

<details>
<summary><strong>Explore Complete Repository Structure (Client · 3D Scene · Node Server · Deploy Configs)</strong></summary>

```text
OR-NZA/
├── index.html                  # HUD bar, Floor Plan drawer, Seat Bar, Ticket Modal & #cafe-jsonld
├── vite.config.js              # Portable ./ base, dedicated Three.js chunk & /api + /uploads dev proxy
├── vercel.json                 # Vercel SPA + api/index.mjs Serverless Functions & security headers
├── Dockerfile                  # Two-stage Node 22 build with /var/data volume & /api/health probe
├── render.yaml                 # Render Blueprint with persistent disk & auto-generated QR_SIGNING_SECRET
├── fly.toml                    # Fly.io multi-stage Docker deploy with persistent volume & TLS check
├── api/
│   └── index.mjs               # Vercel serverless handler wrapping server/server.mjs
├── src/
│   ├── main.js                 # Fullscreen Three.js 3D café engine, Photo Views, Floor Plan & holds
│   ├── style.css               # Luxury 3D HUD tokens, limestone/espresso palette, drawer & modals
│   ├── motion.js               # GSAP + ScrollTrigger editorial motion with reduced-motion guard
│   ├── platform.js             # Hash SPA router, SSE listener, QR handler & cart persistence
│   ├── platform-api.js         # Fetch client, Bearer session header & Idempotency-Key wrapper
│   ├── platform-helpers.js     # Currency formatting, SVG QR generator, Razorpay loader & .ics helper
│   ├── platform.css            # Storefront, Menu, Cart, Account, Ops & Kitchen Display styles
│   ├── scene/
│   │   ├── textures.js         # Procedural PBR limestone, terrazzo, walnut & brass canvas maps
│   │   ├── lighting.js         # RoomEnvironment IBL, Sky Dome, Sun/Mood rigs & UnrealBloomPass
│   │   ├── architecture.js     # Pavilion structure, jali screens, bar arches & reflecting pool
│   │   ├── furniture.js        # Tables, chairs, barstools, seat colliders & interactive floor pins
│   │   └── audio.js            # Procedural Web Audio ambient café soundscape
│   └── views/
│       ├── home-view.js        # Editorial #story storefront driven by live API settings & feedback
│       ├── customer-views.js   # Menu, customization modal, cart, checkout, booking lookup & loyalty
│       └── admin-views.js      # Lazy-loaded 7-role Ops Control Center & Kitchen Display (KDS)
├── server/
│   ├── server.mjs              # HTTP/Static entrypoint (createPlatformHandler / createPlatformServer)
│   ├── app.mjs                 # REST + SSE router, per-IP rate limiter, CORS & upload serving
│   ├── auth.mjs                # scrypt password hashing, SHA-256 sessions & RBAC permission matrix
│   ├── config.mjs              # Environment parser, Razorpay flags & development-only demoSeed
│   ├── db.mjs                  # SQLite WAL initialization, schema migrations & transactional helpers
│   ├── commerce-service.mjs    # Server pricing quotes, coupons, orders, Razorpay & loyalty awards
│   ├── operations-service.mjs  # Reservations, atomic holds, inventory ledger, staff & CSV exports
│   ├── settings-service.mjs    # Store settings management & versioned HMAC-SHA256 QR tokens
│   ├── payments.mjs            # Razorpay Orders/Payments/Refunds client & webhook HMAC verifier
│   ├── http-utils.mjs          # Request parsing, validation & security header helpers
│   ├── tests.mjs               # API integration & security suite
│   ├── static-tests.mjs        # Path traversal & HTTP security header suite
│   └── .env.example            # Production environment variable template
└── scripts/
    ├── dev.mjs                 # Runs API server + Vite dev server concurrently
    ├── start.mjs               # Production runner
    └── smoke-test.mjs          # 15 architectural & API contract invariants
```

</details>

---

<a id="quick-start"></a>
## Quick Start & Verification

> [!NOTE]
> **Runtime Prerequisite:** **Node.js 22.5+** is required for built-in `node:sqlite`.

```bash
git clone https://github.com/kausikhussain/OR-NZA.git
cd OR-NZA
npm install
npm run dev
```

- **Frontend (Vite):** `http://localhost:5173` (proxies `/api` and `/uploads` to the backend)
- **Backend API:** `http://127.0.0.1:8787`

### Verify, Build & Run Production

```bash
npm test         # 15 smoke checks + API/security integration tests + static server security tests
npm run build    # bundles Vite client into dist/ (87 modules; isolated Three.js & lazy admin chunks)
npm start        # serves dist/ + /api/* + /uploads/* + /robots.txt + /sitemap.xml
```

**Observed verification on Node `v22.18.0`:**
- `npm test` — `Smoke test passed (15 checks)`, `API integration & security tests passed`, and `Static server tests passed`.
- `npm run build` — `✓ 87 modules transformed` cleanly into `dist/`.
- Live headless preview (`1440×900` desktop & `390×844` mobile) — WebGL active (`webglActive: true`), `10` Camera Views across `3` atmospheres, and `0px` horizontal overflow on both viewports.

---

<a id="deploy"></a>
## Multi-Host Deployment

Choose a persistent Node PaaS with attached SQLite storage for full stateful operation, or Vercel for edge static delivery backed by Node Serverless Functions:

| Target | Configuration | Highlights |
| :--- | :--- | :--- |
| **Vercel (Vite + Serverless API)** | [`vercel.json`](vercel.json) + [`api/index.mjs`](api/index.mjs) | Routes `/api/*`, `/uploads/*`, `/robots.txt`, and `/sitemap.xml` to the serverless Node adapter while serving `dist/` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and SPA rewrites. |
| **Docker / VPS** | [`Dockerfile`](Dockerfile) + [`.dockerignore`](.dockerignore) | Two-stage `node:22-bookworm-slim` non-root container (`PORT=8787`, `/var/data` volume mount, `/api/health` check). |
| **Render Blueprint** | [`render.yaml`](render.yaml) | Auto-creates persistent `1 GB` `/var/data` disk, `QR_SIGNING_SECRET`, and `SEED_DEMO_DATA="false"` on deploy. |
| **Fly.io** | [`fly.toml`](fly.toml) | Preconfigured for `sin` region, `or_nza_data` volume mount at `/var/data`, HTTPS enforcement, and `/api/health` probe. |

For detailed provisioning commands and persistent database backup steps, see [`DEPLOYMENT.md`](DEPLOYMENT.md).

---

<a id="security"></a>
## Security Controls & Owner Pre-Launch Checklist

1. **Zero Client Trust:** Prices, variant deltas, add-ons, coupons, loyalty points, tax rates, reservation slot locking (`BEGIN IMMEDIATE`), and RBAC permissions are computed strictly on the server.
2. **Fail-Closed Payments:** Card/UPI payments return `503 PAYMENT_PROVIDER_NOT_CONFIGURED` until `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are supplied. Checkout callbacks verify HMAC signatures + server-to-server Razorpay API state + webhook raw-body replay protection.
3. **Hardened Sessions, Uploads & Static Serving:** Passwords (`12–256` chars) use salted `scrypt`; bearer tokens use `32` random bytes stored as SHA-256 digests; menu uploads inspect raw binary magic bytes (PNG/JPEG/WebP only); CSV exports neutralize formula prefixes; path traversal (`%2e%2e`, backslashes, null bytes) is rejected with `403`.

### Supply Before Going Live with Real Customers

- [ ] **Business Identity & Rules:** Configure café name, address, contact phone/email, timezone, currency, opening hours, menu items, variants, add-ons, and table capacities (env or Store Settings).
- [ ] **Bootstrap Secrets:** Set `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD` (12+ characters), `ALLOWED_ORIGINS` (exact HTTPS origins), and `QR_SIGNING_SECRET` (`32+` random bytes); ensure `NODE_ENV=production` and `SEED_DEMO_DATA=0`.
- [ ] **Payment Credentials:** Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in your host's encrypted secret manager (never prefix secrets with `VITE_`).
- [ ] **Hosting, Email & Backups:** Provision TLS termination, durable SQLite/PostgreSQL storage backups, original venue photography ([`ASSET_CHECKLIST.md`](ASSET_CHECKLIST.md)), and outbound SMTP transport for email verification/password resets.

---

<a id="docs"></a>
## Detailed Documentation Index

| Document | Scope |
| :--- | :--- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Runtime topology, code-splitting strategy & SQLite WAL vs. PostgreSQL scaling guidance |
| [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) | Relational tables, constraints, unique slot indexes & audit logs |
| [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md) | Full REST endpoint contracts, SSE streams, idempotency & QR token routes |
| [`SECURITY.md`](SECURITY.md) | RBAC matrix, `scrypt` / HMAC specs, upload magic bytes & launch security checklist |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Vercel, Render, Railway, Fly.io, Docker & environment variable reference |
| [`OWNER_GUIDE.md`](OWNER_GUIDE.md) | Day-to-day store setup, table management, QR rotation & KDS workflow |
| [`ASSET_CHECKLIST.md`](ASSET_CHECKLIST.md) | Commercial photography & bespoke branding replacement guide |
| [`docs/CREDITS.md`](docs/CREDITS.md) | Original 3D architectural making-of & asset attributions ([How We Made It](docs/how-we-made-it.md)) |
| [`server/README.md`](server/README.md) | Standalone backend server architecture & environment notes |

---

<div align="center">

Built by **[Sk Kausik Hussain](https://github.com/kausikhussain)** · [Back to Top](#top)

</div>
