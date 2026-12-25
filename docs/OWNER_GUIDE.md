# Café Owner & Operations Guide

## 1. Initial Store Setup

Sign in with your bootstrapped owner account (`#account` → **Operations Dashboard**) and complete **Staff & Settings**:

1. **Business Profile:** Enter your café's real name, tagline, story, street address, phone, email, currency, and timezone. Until entered, the site cleanly marks business details as unconfigured instead of inventing facts.
2. **Service Rules:** Configure exact opening/closing hours (`RESERVATION_HOURS`), reservation slot length, whether bookings auto-confirm or require staff approval, tax rate (basis points: `500` = 5%), pickup/delivery fees, and permitted fulfilment methods (`dine_in`, `takeaway`, `pickup`, `delivery`).
3. **Checkout & Loyalty:** Toggle customer registration, guest checkout, cash/counter payment, and QR table ordering mode (`Menu Browse Only` vs `Table Ordering Enabled`). Set loyalty points earned per spend and minor-unit redemption value.

## 2. Menu, Photography & Recipes

In **Menu & Recipes**:
- Create categories (`Hot Coffee`, `Cold Coffee`, `Bakery`, etc.).
- Create or edit menu items with verified prices (in minor units, e.g. `25000` = ₹250.00), ingredients, allergens, dietary labels (`vegetarian`, `vegan`, `gluten_free`, `dairy_free`), size variants, and add-ons.
- Upload rights-cleared PNG/JPEG/WebP photos directly inside the item editor.
- Toggle items out of stock anytime (`Mark OOS`) without deleting historical order data.
- **Measured Recipes:** Attach ingredient quantities in **Recipe** only when measured; completed orders atomically deduct configured recipes and block completion if stock would go negative.

## 3. Live Orders & Kitchen Display (KDS)

- Open **Kitchen Display** (`#kitchen`) on a kitchen tablet or monitor. Tickets stream in real time via SSE with automatic polling fallback and age indicators (`Xm`).
- Lifecycle: `Pending → Accepted → Preparing → Ready → Completed` (or `Cancelled` with reason).
- **Cash Orders:** Click **Confirm Cash Paid** after collecting payment; the system requires `payment_status = paid` before an order can be marked `Completed`.
- **Online Orders & Refunds:** Paid Razorpay orders verify automatically via signature/webhook. Authorized managers/owners can issue full or partial refunds from the **Orders** tab with a required reason.

## 4. Reservations & QR Table Menus

- In **Reservations & QR**, monitor the daily calendar matrix, filter by date, confirm/cancel/no-show bookings, or reassign tables safely (overlapping conflicts are blocked).
- Create or edit tables with zones and seat counts.
- Click **QR Code** beside any table to render a scannable SVG QR card and print it. If a printed table sign is lost or copied improperly, click **Revoke** to invalidate all old tokens for that table immediately.

## 5. Inventory, Suppliers & Reports

- Track ingredient balances and low-stock alerts in **Inventory**.
- Record stock receipts through **Purchase Entry** (linked to suppliers) and record spoilage via **Waste** so every change is logged in the immutable stock movement ledger.
- Create promotions in **Offers & Reviews**, moderate verified customer reviews before they appear publicly, provision individual staff logins with least-privilege roles (`cashier`, `kitchen`, `inventory`, `manager`, `admin`), and export daily/product/category/payment reports in CSV or JSON from **Reports**.

## 6. Editorial Photography & Commercial Media Checklist

All sample editorial atmosphere photography lives under `public/assets/` (`../public/assets/`) and should be replaced with owner-owned, rights-cleared photography prior to commercial launch. Individual menu items display uploaded product photos from `/uploads/*` (managed in **Operations Console → Menu & Recipes**), falling back cleanly to a typographic editorial plate when omitted.

| Slot / Section | Current Asset | Recommended Ratio & Spec | Photography Brief |
| :--- | :--- | :--- | :--- |
| **01 · The Philosophy (`#story`)** | `public/assets/cafe-editorial-hero.png` | `4:3` horizontal (≥ `1440×1080`) | Macro table still life featuring stoneware cup, natural stone/timber surface, and minimal botanical or bean accents. |
| **02 · The Art of Coffee (`#story`)** | `public/assets/coffee-craft.jpg` | `3:4` vertical portrait (≥ `1200×1600`) | Barista extraction craft — manual pour-over or espresso crema pull in directional side light against walnut/shadow. |
| **04 · The Space (`#story`)** | `public/assets/space-lounge.jpg` | `16:9` widescreen (≥ `1920×1080`) | Architectural salon/lounge perspective showing dining tables, chairs, windows, and materiality without clutter. |
| **05 · Moment & Reservations (`#story`)** | `public/assets/moment-table.jpg` | `3:4` vertical portrait (≥ `1200×1600`) | Lifestyle table setting (coffee, pastry, linen, natural daylight) communicating calm hospitality. |
| **Menu Item Photographs** | Typographic plate until uploaded | `16:10` / `4:5`, PNG/JPEG/WebP ≤ `5 MB` | Upload real photographs per menu item via **Admin → Menu & Recipes** (`/api/admin/uploads`). |
