# OR-NZA — 3D Café & Hospitality Platform

A configurable, full-stack hospitality platform combining an interactive walkable 3D café entrance, an editorial storefront (`#story`), live digital menu, server-validated shopping cart & checkout, Razorpay payment integration (when configured), transactional table reservations, signed/revocable QR table menus, customer accounts & loyalty rewards, and a role-protected operations & kitchen display console.

> **Configurable business facts:** Café name, tagline, address, phone, opening hours, menu items, prices, service modes, tax/fee rules, payment credentials, and owner login are configurable via environment variables or the protected Store Settings console. Development fixtures are strictly isolated to non-production (`SEED_DEMO_DATA`) and never deployed as real business records.

## Run it locally

Node.js **22.5+** is required (for Node's built-in `node:sqlite` adapter).

```bash
npm install
npm run dev
```

- **Frontend (Vite):** `http://localhost:5173` (proxies `/api` and `/uploads` to the API server)
- **Backend API:** `http://127.0.0.1:8787`

### Verify & build

```bash
npm test         # smoke checks + API/security integration tests + static server tests
npm run build    # outputs production bundle into dist/
npm start        # runs production server serving dist/ + /api/* + /uploads/*
```

## Owner setup before production launch

Supply and verify the following before taking real orders:

1. **Business Identity & Policy:** Café name, address, phone, email, timezone, currency, opening hours, approved menu items, prices, variants, add-ons, and table capacity.
2. **Bootstrap Admin:** Set `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD` (12+ characters) and configure `ALLOWED_ORIGINS` + `QR_SIGNING_SECRET`.
3. **Payment Provider (India / Razorpay):** Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the server secret store. Online payments fail closed (`503 PAYMENT_PROVIDER_NOT_CONFIGURED`) unless configured; card payments are never simulated.
4. **Email / Hosting / Backups:** Provision managed HTTPS hosting, durable storage/backups, and transactional email delivery before exposing public email verification or password-reset links.

## Implemented capabilities

- **Fullscreen 3D Architectural Experience:** First-person walkable Three.js café pavilion (`Day` / `Sunset` / `Night` atmosphere switcher, procedural PBR textures, `RoomEnvironment` IBL, `Sky` + `UnrealBloomPass`, carved jali screens, arched espresso bar, banquette lounge, reflecting pool terrace, click-floor walking, click-chair sitting `<` `>`, Photo Views camera presets, PNG capture, Web Audio café ambience, accessible 2D schematic fallback).
- **Synchronized Floor Plan & Temporary Seat Holds:** Elevated roof-cutaway 3D Floor Plan + live Zone sidebar with atomic 5-minute seat holds (`POST /api/reservations/hold`) and live SSE venue broadcasts (`/api/venue/events`), paired with a dark two-pane reservation ticket modal and optional `#story` editorial monograph route.
- **Digital Menu & Customization:** Search, category tabs, sorting, dietary filtering, out-of-stock badges, ingredients/allergens, size variants, add-ons, and special kitchen instructions.
- **Server-Validated Cart, Coupons & Checkout:** Authoritative server quote calculation (`POST /api/pricing/quote`), coupon eligibility (fixed, percent, min order, category-specific, first-order-only, usage limits), loyalty point redemption, fulfilment modes (`dine_in`, `takeaway`, `pickup`, `delivery`), idempotent order creation (`Idempotency-Key`), and Razorpay order creation + HMAC-verified checkout/webhooks + refunds.
- **Transactional Table Reservations:** Opening-hours checks, collision-safe `BEGIN IMMEDIATE` table booking with unique partial index, `.ics` calendar download, customer lookup & cancellation, and admin table reassignment + schedule matrix.
- **QR Digital Menu:** HMAC-signed, expiring, per-table versioned (`qr_key_version`) QR tokens, scannable SVG QR generation & printable table cards, menu-only vs table-ordering toggle, and instant QR revocation.
- **Customer Accounts & Loyalty:** Registration/login, email verification & password-reset tokens, profile & saved addresses, order/reservation history, points & membership tiers, reward voucher catalogue, verified post-order feedback submission, and account deletion request.
- **Operations Console & Kitchen Display (KDS):** Strict server-side RBAC (`owner`, `admin`, `manager`, `cashier`, `kitchen`, `inventory`), realtime SSE event stream (`GET /api/admin/events`) + polling fallback, optimistic concurrency status transitions, cash confirmation & refunds, menu/recipe CRUD + secure magic-byte validated image uploads, inventory/suppliers/purchases/waste tracking, feedback moderation, and CSV/JSON reports.

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Database Schema](DATABASE_SCHEMA.md)
- [API Documentation](API_DOCUMENTATION.md)
- [Security Controls](SECURITY.md)
- [Deployment Checklist](DEPLOYMENT.md)
- [Owner Guide](OWNER_GUIDE.md)
- [Photography & Asset Checklist](ASSET_CHECKLIST.md)
- [Original 3D Making-Of & Asset Credits](docs/CREDITS.md)
