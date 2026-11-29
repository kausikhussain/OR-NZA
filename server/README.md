# Local API

This API deliberately uses Node's built-in HTTP, crypto and SQLite facilities. Run it with a Node version that provides `node:sqlite`:

```bash
node --experimental-sqlite server/server.mjs
```

It stores local data in `server/data/cafe-platform.sqlite` by default. That file is intentionally ignored. Development fixtures are inserted only outside production unless `SEED_DEMO_DATA=1` is explicitly set. Production must configure approved menu, table, capacity and business records before accepting customer requests.

Required owner setup is environment-based: set `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD` before first startup. Never commit these values. Set `CAFE_DATABASE_PATH`, `CAFE_CURRENCY`, `CAFE_BRAND_NAME`, `CAFE_TIMEZONE`, `ALLOWED_ORIGINS`, `RESERVATION_HOURS`, `CUSTOMER_REGISTRATION_ENABLED`, `GUEST_CHECKOUT_ENABLED`, `CASH_PAYMENTS_ENABLED`, `TAX_BASIS_POINTS`, and `QR_SIGNING_SECRET` according to the real business.

Online payment is intentionally unavailable: it must be added with a real hosted payment provider, server-side payment-order creation, signature-verified webhooks and idempotency before it can be enabled.

`POST /api/orders` accepts an optional `Idempotency-Key` header (8–128 URL-safe characters). The API records the request fingerprint and atomically replays the original order for an identical retry; it rejects a changed payload or a different authenticated customer attempting to reuse that key.
