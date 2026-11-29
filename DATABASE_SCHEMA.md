# Database Schema

## Conventions

- Primary keys are opaque UUID/prefixed text identifiers.
- Monetary amounts are stored exclusively as **integer minor units** (e.g., paise/cents) paired with ISO currency code. Floating-point arithmetic is never used for pricing or balances.
- Inventory quantities use **integer milliunits** (e.g., milligrams, microliters, milli-pieces) with `CHECK(quantity_milliunits >= 0)`.
- Timestamps are server-generated UTC ISO-8601 strings.

## Implemented Tables (`server/db.mjs`)

| Area | Table | Key Constraints & Purpose |
| --- | --- | --- |
| Identity | `users` | Unique normalized email (`COLLATE NOCASE`), `scrypt` password hash, server-enforced `role`, `email_verified_at`, `deletion_requested_at`, `disabled_at`. |
| Identity | `sessions` | SHA-256 `token_hash`, expiry, cascades on user deletion. |
| Identity | `auth_tokens` | Hashed single-use expiring tokens for `email_verify` and `password_reset`. |
| Identity | `user_addresses` | Saved customer delivery addresses scoped by `user_id`. |
| Config | `store_settings` | Key/JSON configuration (`business_profile`) updated by owner/admin with audit trail. |
| Catalog | `menu_categories` | Display-ordered active/inactive categories. |
| Catalog | `menu_items` | `price_minor >= 0`, `dietary`, `ingredients`, `allergens`, `available`, `featured`, `archived_at`. |
| Catalog | `product_variants` | Active/inactive item size/style options with integer `price_delta_minor`. |
| Catalog | `product_addons` | Active/inactive item add-ons with integer `price_delta_minor`. |
| Media | `media_uploads` | Tracks validated server-generated image files (`filename`, `mime_type`, `byte_size`). |
| Dining | `restaurant_tables` | `label` unique, `zone`, `description`, `seats > 0`, `minimum_spend_minor`, spatial coords (`map_x`, `map_y`, `scene_x`, `scene_z`, `table_type`), `qr_key_version` (incremented to revoke old QR codes). |
| Dining | `reservations` | Unique `reference`, `seat_label`, `occasion`, partial unique index `reservations_active_slot_idx(table_id, service_date, service_time) WHERE status IN ('pending','confirmed')`. |
| Dining | `reservation_holds` | Ephemeral 5-minute atomic seat locks (`table_id`, `seat_label`, `service_date`, `service_time`, `session_token`, `expires_at`) preventing checkout race conditions. |
| Orders | `orders` | Unique `reference`, snapshot totals (`subtotal_minor`, `discount_minor`, `loyalty_discount_minor`, `tax_minor`, `fee_minor`, `total_minor`), fulfilment & delivery JSON. |
| Orders | `order_items` | Immutable line snapshots (`name_snapshot`, `variant_snapshot`, `addons_snapshot`, `unit_price_minor`, `line_total_minor`). |
| Orders | `order_status_history` | Append-only transition audit with `from_status`, `to_status`, `actor_id`, `reason`. |
| Orders | `order_idempotency` | Unique `idempotency_key` + `request_hash` + `user_id` preventing duplicate orders or key hijacking. |
| Payments | `payments` | Tracks provider order/payment IDs, status (`created`, `authorized`, `captured`, `failed`, `refunded`), amount, failure reason. |
| Payments | `refunds` | Tracks cash & provider refunds with reason and actor. |
| Payments | `payment_webhook_events` | Unique `provider_event_id` for idempotent webhook processing + `payload_hash`. |
| Inventory | `inventory_items` | Non-negative stock balance + reorder threshold + unit. |
| Inventory | `suppliers` | Supplier contact directory. |
| Inventory | `purchase_entries` / `purchase_entry_items` | Atomic stock-in receipts with unit costs. |
| Inventory | `recipes` | Composite PK `(menu_item_id, inventory_item_id)` storing exact measured deduction quantities. |
| Inventory | `stock_movements` | Append-only ledger (`adjustment`, `purchase`, `waste`, `order_deduction`). |
| Inventory | `order_stock_applied` | Prevents double deduction on an order. |
| Engagement | `coupons` / `coupon_redemptions` | Discount rules (`fixed`/`percent`, min order, category scope, first-order-only, usage/per-user limits) + redemption tracking. |
| Engagement | `loyalty_accounts` / `loyalty_transactions` / `loyalty_rewards` | Points balance, lifetime points, tier, unique per-order earn/redeem ledger, and redeemable reward catalogue. |
| Engagement | `customer_feedback` | Unique per `order_id` (`CHECK(rating BETWEEN 1 AND 5)`), starts `pending` until moderated. |
| Audit | `audit_logs` | Append-only security and operational audit trail. |

## Critical Transaction Guarantees

1. **Order Creation (`BEGIN IMMEDIATE`):** Re-checks idempotency key, recomputes menu availability & prices, validates/decrements coupon limits & loyalty points, and writes order + line items + audit log atomically.
2. **Reservation Allocation (`BEGIN IMMEDIATE`):** Validates hours, checks table capacity & active conflicts, and enforces uniqueness at the database index level (`reservations_active_slot_idx`).
3. **Order Completion (`BEGIN IMMEDIATE`):** Verifies `payment_status = 'paid'`, atomically deducts configured recipe inventory (`quantity_milliunits >= required`), awards loyalty points once, and updates order status.
4. **Payment Webhooks (`BEGIN IMMEDIATE`):** Verifies raw HMAC signature first, deduplicates via `payment_webhook_events(provider_event_id)`, and transitions payment/order states idempotently.
