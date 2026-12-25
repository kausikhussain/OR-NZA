# Café Platform Architecture

## Purpose and Boundary

This repository is a configurable hospitality platform, not a hardcoded source of truth for an invented café. Business name, address, phone, opening hours, menu items, prices, tax rates, fulfilment methods, and payment credentials live in deployment configuration and the owner-protected `store_settings` table.

The browser is strictly untrusted: it holds display state, filters, and a local cart draft. Authoritative pricing, discounts, loyalty balances, tax/fees, stock deductions, table availability, payment states, and role permissions are computed and enforced exclusively by the backend.

## Runtime Topology

```text
Browser (Vite SPA + Three.js Hero)
  ├─ #home / #menu / #product / #cart / #checkout / #reserve / #account / #qr
  ├─ #admin / #kitchen (lazy-loaded bundle chunk, server-enforced RBAC)
  └─ API & Static Server (server/server.mjs)
       ├─ Static dist/ + hardened /uploads/ + /robots.txt + /sitemap.xml
       ├─ server/app.mjs (HTTP router, rate limiter, CORS, SSE hub, upload validation)
       ├─ server/auth.mjs (scrypt hashing, SHA-256 bearer sessions, RBAC permission matrix)
       ├─ server/settings-service.mjs (store_settings merge + versioned HMAC QR signing)
       ├─ server/commerce-service.mjs (quotes, coupons, orders, Razorpay, loyalty, feedback)
       ├─ server/operations-service.mjs (reservations, inventory/purchases, staff, reports, CSV)
       ├─ server/payments.mjs (Razorpay Orders/Payments/Refunds API + HMAC verification)
       └─ server/db.mjs (Node 22 built-in SQLite WAL adapter + BEGIN IMMEDIATE transactions)
```

## Repository Layout

| Path | Responsibility |
| --- | --- |
| `index.html`, `src/main.js`, `src/style.css` | Fullscreen interactive 3D café viewport, floating HUD, Floor Plan sidebar, seat bar, and dark ticket booking modal. |
| `src/scene/textures.js`, `lighting.js`, `architecture.js`, `furniture.js`, `audio.js` | Procedural PBR materials, `RoomEnvironment` IBL + `Sky` + `UnrealBloomPass` lighting (`Day`/`Sunset`/`Night`), multi-zone architectural interior/terrace, interactive furniture pins, and Web Audio ambience. |
| `src/motion.js` | GSAP + ScrollTrigger editorial choreography (`#story`) with `prefers-reduced-motion` safeguards. |
| `src/platform.js`, `src/platform-api.js`, `src/platform-helpers.js`, `src/platform.css` | Application router, API client, SSE subscriber, QR SVG generator, Razorpay loader, styles. |
| `src/views/home-view.js` | Editorial hospitality homepage powered strictly by live settings/catalog/reviews. |
| `src/views/customer-views.js` | Menu, customization, cart, checkout, order tracking, reservations, account & loyalty UI. |
| `src/views/admin-views.js` | Lazy-loaded RBAC admin dashboard, KDS board, QR cards, inventory, staff, and reports. |
| `server/*.mjs` | Modular Node HTTP API, domain services, database schema, security controls, and tests. |
| `scripts/` | Dev runner, production entrypoint, and automated smoke checks. |

## Code Splitting & Performance

- `vite.config.js` isolates `three` into a dedicated chunk (`manualChunks`).
- `src/views/admin-views.js` and `qrcode` are dynamically imported only when staff open `#admin` or `#kitchen` or generate QR codes, keeping the customer initial bundle fast and lightweight.
- Realtime KDS updates use an authenticated `fetch` SSE stream (`GET /api/admin/events`) so bearer tokens stay out of URL query strings, backed by a 12-second polling fallback.

## Local Persistence vs. Production Target

Local development and single-node deployments use Node's built-in `node:sqlite` (`WAL` mode + `busy_timeout = 5000` + `BEGIN IMMEDIATE` serialization). For horizontal multi-instance scaling, implement a PostgreSQL adapter preserving the exact transaction and unique-constraint semantics documented in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
