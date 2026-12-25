# API Documentation

Base URL: `/api`. All request and response payloads are JSON unless explicitly noted (SSE stream, CSV export). Errors follow `{ "error": { "code", "message" } }`.

## Public Routes

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check. |
| `GET` | `/api/settings` | Public configured brand identity, currency, hours, fulfilment modes, feature flags, and public `razorpayKeyId` (only when configured). |
| `GET` | `/api/menu/categories` | Active menu categories sorted by display order. |
| `GET` | `/api/menu/items` | Menu catalogue supporting `category`, `dietary`, `featured=true`, `bestSellers=true`, `includeUnavailable=true`, `q`, `sort=price_asc\|price_desc\|name`. |
| `GET` | `/api/menu/items/:id` | Single product detail with variants, add-ons, ingredients, and allergens. |
| `GET` | `/api/coupons/public` | Currently active public featured offers. |
| `GET` | `/api/feedback` | Approved authentic customer reviews and aggregate rating (empty when none exist). |
| `GET` | `/api/loyalty/rewards` | Active loyalty reward catalogue. |
| `POST` | `/api/pricing/quote` | Authoritative server recalculation for items, variants, add-ons, coupons, loyalty point redemption, tax, and fees. |
| `GET` | `/api/venue/availability` | Live table status map (`available`, `held`, `held_by_you`, `reserved`, `too_small`) + 3D spatial coordinates (`sceneX`, `sceneZ`, `tableType`, `minimumSpendMinor`) for `?date=&time=&guests=`. |
| `GET` | `/api/venue/events` | Public non-PII SSE stream broadcasting live table reservation/hold state updates to open Floor Plans and 3D views. |
| `POST` | `/api/reservations/availability` | Filtered available tables for `{ date, time, guests }` against configured service hours and active holds. |
| `POST` / `DELETE` | `/api/reservations/hold` / `/api/reservations/hold/:id` | Places or releases a 5-minute session-scoped atomic hold while completing the booking ticket. |
| `POST` | `/api/reservations` | Transaction-safe reservation creation returning reference `RES-...` (`seatLabel` & `occasion` supported). |
| `GET` | `/api/reservations/:reference` | Reservation lookup (requires matching `?phone=` or authenticated booking owner/staff). |
| `POST` | `/api/reservations/:reference/cancel` | Customer reservation cancellation with ownership/phone verification. |
| `GET` | `/api/qr/menu?token=` | Verifies HMAC signature, expiry, and `qr_key_version`, returning table context, active menu, and `orderingEnabled` mode. |

## Authentication & Customer Account Routes

Send `Authorization: Bearer <token>`.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Customer registration (requires `CUSTOMER_REGISTRATION_ENABLED` / setting enabled; 12–256 char password). |
| `POST` | `/api/auth/login` | Verifies credentials and returns bearer session token + user permissions. |
| `POST` | `/api/auth/logout` | Revokes the active session token. |
| `POST` | `/api/auth/logout-all` | Revokes all sessions for the current user. |
| `GET` | `/api/auth/me` | Returns authenticated user profile, role, and permissions. |
| `POST` | `/api/auth/resend-verification` | Issues an email verification token. |
| `POST` | `/api/auth/verify-email` | Marks email verified for a valid unused token. |
| `POST` | `/api/auth/forgot-password` | Uniform 200 response issuing a reset token if active account exists. |
| `POST` | `/api/auth/reset-password` | Consumes reset token, updates `scrypt` password hash, revokes existing sessions. |
| `GET` | `/api/account/summary` | Authenticated customer's orders, reservations, saved addresses, loyalty balance/tier/transactions/rewards. |
| `PATCH` | `/api/account/profile` | Updates `displayName` and `phone`. |
| `GET` / `POST` / `DELETE` | `/api/account/addresses` | Saved delivery address management. |
| `POST` | `/api/account/delete-request` | Password-confirmed deletion request; disables login and revokes sessions. |
| `POST` | `/api/loyalty/redeem` | Atomically converts loyalty points into a single-use personal voucher code. |
| `POST` | `/api/feedback` | Submits 1–5 rating + comment for a customer's own `completed` order (enters `pending` moderation). |

## Orders & Payments

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/orders` | Creates order after server quote validation; supports `Idempotency-Key` header. Rejects `online` with `503 PAYMENT_PROVIDER_NOT_CONFIGURED` unless Razorpay is configured. Enforces QR `tableToken` verification & `qrOrderingEnabled`. |
| `GET` | `/api/orders` / `/api/orders/:id` | Customer's own orders or staff operational orders. |
| `POST` | `/api/orders/:id/cancel` | Allows customer cancellation while `status === 'pending'`. |
| `POST` | `/api/orders/:id/payment-intent` | Creates a Razorpay order server-side for an unpaid online order. |
| `POST` | `/api/orders/:id/payment-verify` | Verifies Razorpay Checkout HMAC signature and server-fetches Razorpay payment status before marking order `paid`. |
| `POST` | `/api/webhooks/payments/razorpay` | Verifies `x-razorpay-signature` over raw body and idempotently processes `payment.captured`, `payment.failed`, and `refund.processed`. |

## Admin, Kitchen & Operations (RBAC Protected)

Every route enforces a granular server-side permission via `requirePermission`:

- **Live Stream & Dashboard:** `GET /api/admin/events` (SSE), `GET /api/admin/dashboard`, `GET /api/admin/audit-logs`.
- **Orders & Kitchen:** `GET /api/admin/orders`, `POST /api/admin/orders/:id/status` (supports `expectedStatus` optimistic concurrency), `POST /api/admin/orders/:id/payment` (cash confirmation), `POST /api/admin/orders/:id/refund` (`orders.refund`).
- **Reservations & QR:** `GET /api/admin/reservations`, `POST /api/admin/reservations/:id/status`, `POST /api/admin/reservations/:id/assign-table`, `GET/POST /api/admin/tables`, `POST /api/admin/tables/:id/qr-token`, `POST /api/admin/tables/:id/qr-revoke`.
- **Menu & Uploads:** `GET /api/admin/menu`, `POST/DELETE /api/admin/menu/categories`, `POST/DELETE /api/admin/menu/items`, `PUT /api/admin/menu/items/:id/recipe`, `POST /api/admin/uploads` (base64 PNG/JPEG/WebP up to 5 MB with magic-byte verification).
- **Inventory & Procurement:** `GET/POST /api/admin/inventory`, `POST /api/admin/inventory/:id/adjust`, `POST /api/admin/inventory/:id/waste`, `GET /api/admin/inventory/movements`, `GET/POST /api/admin/suppliers`, `GET/POST /api/admin/purchases`.
- **Engagement:** `GET/POST /api/admin/coupons`, `GET/POST /api/admin/loyalty/rewards`, `GET /api/admin/feedback`, `POST /api/admin/feedback/:id/moderate`.
- **Staff, Settings & Reports:** `GET/POST/PATCH /api/admin/staff`, `GET/PATCH /api/admin/settings`, `GET /api/admin/reports`, `GET /api/admin/reports/export?format=csv|json`.
