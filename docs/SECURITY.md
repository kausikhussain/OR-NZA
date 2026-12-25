# Security Guide

## Security Architecture

This platform enforces defense-in-depth across client input, authentication, authorization, payments, uploads, QR menus, and static hosting:

1. **Zero Client Trust:** The server recomputes all line prices, variants, add-ons, discounts, loyalty deductions, taxes, fees, order transitions, and reservation conflicts from database records.
2. **Passwords & Sessions:** Passwords require 12–256 characters and are hashed with salted `crypto.scrypt` (`64`-byte derived key, `timingSafeEqual` verification). Session bearer tokens are 32 random bytes stored only as SHA-256 hashes.
3. **Granular Server-Side RBAC:** `server/auth.mjs` maps explicit permissions to `owner`, `admin`, `manager`, `cashier`, `kitchen`, `inventory`, and `customer`. Staff endpoints call `requirePermission(user, ...)`. Self-role-escalation is blocked; only an `owner` can create or alter another `owner` account; non-staff callers receive `403 FORBIDDEN`.
4. **Payment Integrity:** Online payment fails closed (`503`) unless Razorpay credentials are configured. Checkout success callbacks are verified server-side via HMAC-SHA256 signature AND a server-to-server Razorpay Payment API fetch. Webhooks verify `x-razorpay-signature` over the raw request bytes and deduplicate via `payment_webhook_events(provider_event_id)`. Card details are never stored.
5. **QR Menu Integrity & Revocation:** Table tokens carry HMAC-SHA256 signatures, expiration timestamps, and `qr_key_version`. Arbitrary `?table=` inputs are ignored. Rotating a table's QR version (`POST /api/admin/tables/:id/qr-revoke`) immediately invalidates previously printed codes.
6. **File Upload Safety:** `POST /api/admin/uploads` enforces a 5 MB limit, inspects raw binary magic bytes (PNG, JPEG, WebP only — rejecting SVG/HTML/scripts), stores files under server-generated UUID names outside the client bundle, and serves `/uploads/*` with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
7. **Static & HTTP Hardening:** Static serving rejects `%2e%2e`, backslashes, null bytes, and prefix-escaping path traversal with `403 Forbidden`. Responses include `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, strict CSP, and HSTS in production.
8. **CSV Export Hardening:** Report exports neutralize spreadsheet formula injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
9. **Rate Limiting & CORS:** Auth endpoints limit to 20 req/min/IP and general API endpoints to 180 req/min/IP. Production mode rejects any `Origin` not listed in `ALLOWED_ORIGINS`.

## Pre-Launch Security Checklist

- [ ] Replace local `server/data/` SQLite database or run isolated production storage with automated encrypted backups.
- [ ] Populate `ALLOWED_ORIGINS`, `QR_SIGNING_SECRET` (32+ random bytes), and `BOOTSTRAP_OWNER_EMAIL` / `BOOTSTRAP_OWNER_PASSWORD` via your host's encrypted secret manager.
- [ ] Set `SEED_DEMO_DATA=0` and `NODE_ENV=production`.
- [ ] Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` for live/test gateway mode.
- [ ] Terminate TLS (HTTPS) in front of Node (`server/server.mjs`) via reverse proxy / managed host.
- [ ] Swap the in-memory rate limiter for a shared Redis/edge limiter before running multiple API replicas.
