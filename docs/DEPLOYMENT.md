# Deployment Guide

## Cloud PaaS Deployment (Render / Railway / Fly.io — Recommended)

This repository includes [`Dockerfile`](../Dockerfile), [`.dockerignore`](../.dockerignore), [`render.yaml`](../render.yaml), and [`fly.toml`](../fly.toml) preconfigured for persistent **Node.js 22 + built-in SQLite + `/var/data` volume** deployment (`HOST=0.0.0.0`, `PORT=8787`, `/api/health`).

- **Render (Blueprint):** In Render Dashboard choose **New → Blueprint**, select `https://github.com/kausikhussain/OR-NZA`, set `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD` (12+ chars), plus `PUBLIC_BASE_URL` / `ALLOWED_ORIGINS` (your Render URL) and optional Razorpay secrets. Render provisions the `/var/data` disk and `QR_SIGNING_SECRET` automatically.
- **Railway:** Create **New Project → Deploy from GitHub Repo** (`kausikhussain/OR-NZA`), attach a persistent **Volume** mounted at `/var/data`, and set `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD`, and `QR_SIGNING_SECRET` (`Dockerfile` sets `HOST`, `PORT`, `NODE_ENV`, `CAFE_DATABASE_PATH`, and `UPLOADS_DIRECTORY`).
- **Fly.io:** Run `fly volume create or_nza_data --size 1 --region sin`, set secrets with `fly secrets set QR_SIGNING_SECRET=... BOOTSTRAP_OWNER_EMAIL=... BOOTSTRAP_OWNER_PASSWORD=...`, and run `fly deploy`.

## Prerequisites (Self-Hosted / VPS)

- **Runtime:** Node.js 22.5+ (provides built-in `node:sqlite`) and `npm`.
- **Reverse Proxy / TLS:** Managed HTTPS termination (Nginx, Caddy, Cloud Run, Render, Fly.io, Railway, or VPS) forwarding to `127.0.0.1:8787`.
- **Persistent Volume:** Mount persistent storage for `CAFE_DATABASE_PATH` and `UPLOADS_DIRECTORY` (or attach an external database/object bucket if moving to multi-instance scaling).

## Build & Start

```bash
npm install
npm test
npm run build
NODE_ENV=production npm start
```

When `NODE_ENV=production` (or `SERVE_STATIC=true`), `server/server.mjs` serves:
- `/api/*` JSON API and SSE streams
- `/uploads/*` validated uploaded menu imagery
- `/robots.txt` and `/sitemap.xml`
- Static assets from `dist/` with immutable cache headers on hashed chunks and SPA fallback to `dist/index.html`.

## Environment Variables ([`server/.env.example`](../server/.env.example))

| Variable | Required in Prod | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Yes (`production`) | Disables demo seeding, enables HSTS and static asset serving. |
| `PORT` / `HOST` | Optional | Listening address (defaults `127.0.0.1:8787`). |
| `PUBLIC_BASE_URL` | Recommended | Canonical URL used in `sitemap.xml` / `robots.txt`. |
| `ALLOWED_ORIGINS` | Yes | Comma-separated exact HTTPS origins allowed by CORS. |
| `CAFE_DATABASE_PATH` | Yes | Path to SQLite file on persistent volume. |
| `UPLOADS_DIRECTORY` | Yes | Persistent directory for uploaded menu images. |
| `BOOTSTRAP_OWNER_EMAIL` / `BOOTSTRAP_OWNER_PASSWORD` | First run | Creates initial `owner` account if absent (password 12+ chars). |
| `QR_SIGNING_SECRET` | Yes | Long random HMAC secret for table QR codes. |
| `CAFE_BRAND_NAME`, `CAFE_CURRENCY`, `CAFE_TIMEZONE` | Recommended | Initial business metadata (also editable in Admin Settings). |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | If online pay enabled | Enables real Razorpay order creation, verification, webhooks, and refunds. |

Never expose secret variables (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `QR_SIGNING_SECRET`, `BOOTSTRAP_OWNER_PASSWORD`) with a `VITE_` prefix.

## External Services Requiring Owner Credentials

1. **Razorpay Merchant Account:** Required for live UPI/Card/Netbanking checkout and webhook reconciliation. Configure webhook URL `https://<your-domain>/api/webhooks/payments/razorpay` for `payment.captured`, `payment.failed`, and `refund.processed`.
2. **Email / SMS Provider (Optional):** Not bundled. Verification and password-reset endpoints generate and store hashed tokens securely; wire your verified SMTP/Postmark/Resend transport before relying on automated customer emails in production.
3. **Database Backups:** Schedule consistent backups (e.g., SQLite online `.backup` or volume snapshots) and test restores before schema changes.
