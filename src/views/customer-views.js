import {
  escapeHTML,
  formatDate,
  formatDateTime,
  list,
  money,
  tomorrowInput,
  value,
} from '../platform-helpers.js';

function itemMedia(product, variant = 'catalogue') {
  const image = value(product, 'imageUrl', 'image_url', 'image');
  if (image) return `<img src="${escapeHTML(image)}" alt="${escapeHTML(product.name)}" loading="lazy" />`;
  return `
    <div class="editorial-monograph ${variant === 'detail' ? 'is-tall' : ''}" aria-hidden="true">
      <div class="monograph-top">
        <span>HOUSE EDITION</span>
        <span>${escapeHTML(product.category || product.categoryId || 'Menu')}</span>
      </div>
      <div class="monograph-center">
        <em>Preparation</em>
        <strong>${escapeHTML(product.name)}</strong>
      </div>
      <div class="monograph-foot">
        <span>${product.dietary ? escapeHTML(product.dietary.replace('_', ' ')) : 'Made to order'}</span>
        <span>${product.ingredients ? 'Ingredients verified' : 'House recipe'}</span>
      </div>
    </div>
  `;
}

function menuFeaturedRow(product, currency, qrReadOnly) {
  const available = Boolean(product.available);
  return `
    <article class="cat-feature-item ${available ? '' : 'is-unavailable'}">
      <button class="cat-feature-media" data-action="open-product" data-product-id="${escapeHTML(product.id)}" aria-label="View ${escapeHTML(product.name)}">
        ${itemMedia(product)}
        ${!available ? '<span class="oos-pill">Unavailable</span>' : ''}
      </button>
      <div class="cat-feature-body">
        <div class="cat-feature-meta">
          <span>${escapeHTML(product.category || '')}</span>
          ${product.dietary ? `<span class="dietary-tag">${escapeHTML(product.dietary.replace('_', ' '))}</span>` : ''}
        </div>
        <div class="cat-feature-title-row">
          <h3><button data-action="open-product" data-product-id="${escapeHTML(product.id)}">${escapeHTML(product.name)}</button></h3>
          <strong>${money(product.priceMinor, currency)}</strong>
        </div>
        <p>${escapeHTML(product.description || 'Prepared to order.')}</p>
        <div class="cat-feature-actions">
          <button class="lux-inline-link" data-action="open-product" data-product-id="${escapeHTML(product.id)}">Customize</button>
          ${!qrReadOnly ? `
            <button class="lux-pill-btn" data-action="quick-add" data-product-id="${escapeHTML(product.id)}" ${available ? '' : 'disabled'}>
              ${available ? 'Add to bag +' : 'Out of stock'}
            </button>
          ` : '<span class="table-browse-tag">Table view only</span>'}
        </div>
      </div>
    </article>
  `;
}

function menuLedgerRow(product, index, currency, qrReadOnly) {
  const available = Boolean(product.available);
  return `
    <article class="menu-ledger-item ${available ? '' : 'is-unavailable'}">
      <div class="ledger-item-top">
        <span class="ledger-num">${String(index + 1).padStart(2, '0')}</span>
        <div class="ledger-item-title">
          <h3><button data-action="open-product" data-product-id="${escapeHTML(product.id)}">${escapeHTML(product.name)}</button></h3>
          <div class="ledger-tags">
            <span>${escapeHTML(product.category || '')}</span>
            ${product.dietary ? `<span>· ${escapeHTML(product.dietary.replace('_', ' '))}</span>` : ''}
            ${!available ? '<span class="oos-text">· Out of stock</span>' : ''}
          </div>
        </div>
        <strong class="ledger-price">${money(product.priceMinor, currency)}</strong>
      </div>
      <p class="ledger-item-desc">${escapeHTML(product.description || 'Prepared fresh.')}${product.ingredients ? ` <em>— ${escapeHTML(product.ingredients)}</em>` : ''}</p>
      <div class="ledger-item-foot">
        <button class="lux-inline-link" data-action="open-product" data-product-id="${escapeHTML(product.id)}">Options &amp; Ingredients</button>
        ${!qrReadOnly ? `
          <button class="lux-pill-btn" data-action="quick-add" data-product-id="${escapeHTML(product.id)}" ${available ? '' : 'disabled'}>
            ${available ? 'Add +' : 'Unavailable'}
          </button>
        ` : '<span class="table-browse-tag">View only</span>'}
      </div>
    </article>
  `;
}

export function renderMenu(state, route) {
  const currency = state.settings?.currency || 'INR';
  const selectedCategory = route.params.get('category') || 'all';
  const term = route.params.get('q') || '';
  const dietaryFilter = route.params.get('dietary') || '';
  const sort = route.params.get('sort') || 'featured';
  const showUnavailable = route.params.get('showUnavailable') !== '0';
  const qrReadOnly = Boolean(state.tableContext && !state.qrOrderingEnabled);

  let products = [...state.items];
  if (!showUnavailable) products = products.filter((item) => item.available);
  if (selectedCategory !== 'all') products = products.filter((item) => String(item.categoryId) === selectedCategory);
  if (term) {
    const q = term.toLowerCase();
    products = products.filter((item) => `${item.name} ${item.description || ''} ${item.ingredients || ''}`.toLowerCase().includes(q));
  }
  if (dietaryFilter === 'vegetarian') {
    products = products.filter((item) => ['vegetarian', 'vegan'].includes(String(item.dietary || '').toLowerCase()));
  } else if (dietaryFilter) {
    products = products.filter((item) => String(item.dietary || '').toLowerCase() === dietaryFilter);
  }

  if (sort === 'price_asc') products.sort((a, b) => a.priceMinor - b.priceMinor);
  else if (sort === 'price_desc') products.sort((a, b) => b.priceMinor - a.priceMinor);
  else if (sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name));

  const dietaryChoices = [...new Set(state.items.map((item) => String(item.dietary || '').toLowerCase()).filter(Boolean))];
  // Only render large visual feature blocks for items that actually have uploaded product photography
  const featuredSubset = selectedCategory === 'all' && !term && !dietaryFilter
    ? products.filter((p) => p.featured && value(p, 'imageUrl', 'image_url', 'image')).slice(0, 2)
    : [];
  const featuredIds = new Set(featuredSubset.map((p) => p.id));
  const ledgerSubset = products.filter((p) => !featuredIds.has(p.id));

  return `
    ${state.tableContext ? `
      <div class="qr-table-banner" role="status">
        <div>
          <span class="section-index">QR TABLE SESSION</span>
          <strong>${escapeHTML(state.tableContext.label)} · ${escapeHTML(state.tableContext.zone || 'Dining Room')}</strong>
          <span>${qrReadOnly ? 'Browse-only digital catalogue enabled.' : 'Direct ordering to your table is active.'}</span>
        </div>
        <button class="lux-inline-link" data-action="clear-qr-table">Exit Table Mode</button>
      </div>
    ` : ''}

    <header class="catalogue-hero">
      <div>
        <span class="section-index">HOUSE CATALOGUE</span>
        <h1 class="ed-display">Seasonal craft, <em>poured to order.</em></h1>
      </div>
      <p class="catalogue-intro-note">Live availability, verified ingredients, and server-validated pricing across espresso, filter coffee, teas, and house baking.</p>
    </header>

    <div class="catalogue-controls-bar" aria-label="Menu controls">
      <div class="category-rail" role="navigation" aria-label="Categories">
        <button class="rail-tab ${selectedCategory === 'all' ? 'is-active' : ''}" data-action="filter-category" data-category="all">All</button>
        ${state.categories.map((c) => `
          <button class="rail-tab ${selectedCategory === c.id ? 'is-active' : ''}" data-action="filter-category" data-category="${escapeHTML(c.id)}">${escapeHTML(c.name)}</button>
        `).join('')}
      </div>

      <div class="catalogue-filters">
        <form data-form="menu-search" class="lux-search-form">
          <label class="sr-only" for="menu-search-field">Search menu</label>
          <input id="menu-search-field" name="q" value="${escapeHTML(term)}" placeholder="Search menu…" />
          <button type="submit">Search</button>
        </form>
        <select data-action="filter-dietary" aria-label="Dietary preference" class="lux-select">
          <option value="">All dietary</option>
          ${dietaryChoices.includes('vegetarian') || dietaryChoices.includes('vegan') ? `<option value="vegetarian" ${dietaryFilter === 'vegetarian' ? 'selected' : ''}>Vegetarian &amp; Vegan</option>` : ''}
          ${dietaryChoices.map((d) => `<option value="${escapeHTML(d)}" ${dietaryFilter === d ? 'selected' : ''}>${escapeHTML(d.replace('_', ' '))}</option>`).join('')}
        </select>
        <select data-action="sort-menu" aria-label="Sort items" class="lux-select">
          <option value="featured" ${sort === 'featured' ? 'selected' : ''}>Curated Order</option>
          <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Price: Low → High</option>
          <option value="price_desc" ${sort === 'price_desc' ? 'selected' : ''}>Price: High → Low</option>
          <option value="name" ${sort === 'name' ? 'selected' : ''}>Alphabetical</option>
        </select>
        <label class="lux-check-inline">
          <input type="checkbox" data-action="toggle-unavailable" ${showUnavailable ? 'checked' : ''} />
          <span>Show unavailable</span>
        </label>
      </div>
    </div>

    ${featuredSubset.length ? `
      <section class="cat-featured-band" aria-label="Featured selections">
        <span class="section-index">FEATURED SELECTIONS</span>
        <div class="cat-feature-grid">
          ${featuredSubset.map((item) => menuFeaturedRow(item, currency, qrReadOnly)).join('')}
        </div>
      </section>
    ` : ''}

    <section class="cat-ledger-band" aria-label="Menu items">
      <div class="ledger-band-head">
        <span class="section-index">${products.length} ${products.length === 1 ? 'SELECTION' : 'SELECTIONS'}</span>
        ${term || dietaryFilter || selectedCategory !== 'all' ? '<button class="lux-inline-link" data-platform-route="menu">Clear Filters</button>' : ''}
      </div>
      ${ledgerSubset.length ? `
        <div class="menu-ledger-grid">
          ${ledgerSubset.map((item, idx) => menuLedgerRow(item, idx, currency, qrReadOnly)).join('')}
        </div>
      ` : (!featuredSubset.length ? `
        <div class="platform-empty">
          <h2>No matching items</h2>
          <p>Try adjusting your search or dietary selection.</p>
          <button class="lux-btn-dark" data-platform-route="menu">View Full Catalogue</button>
        </div>
      ` : '')}
    </section>
  `;
}

export function renderProduct(state, route) {
  const id = route.params.get('id');
  const product = state.selectedProduct || state.items.find((item) => String(item.id) === String(id));
  if (!product) return '<div class="platform-loading"><i></i><p>Loading preparation details…</p></div>';
  const currency = state.settings?.currency || 'INR';
  const variants = list(product, 'variants');
  const addons = list(product, 'addons');
  const available = Boolean(product.available);
  const qrReadOnly = Boolean(state.tableContext && !state.qrOrderingEnabled);
  const defaultVariant = variants[0];
  const initialUnit = product.priceMinor + (defaultVariant?.priceDeltaMinor || 0);

  return `
    <button class="back-link" data-platform-route="menu">← Return to Catalogue</button>
    <section class="product-atelier">
      <div class="product-atelier-visual">
        ${itemMedia(product, 'detail')}
      </div>

      <form class="product-atelier-copy" data-form="add-product" data-base-price="${product.priceMinor}">
        <input type="hidden" name="productId" value="${escapeHTML(product.id)}" />
        <div class="detail-badges">
          <span class="section-index">${escapeHTML(product.category || product.categoryId || 'Catalogue')}</span>
          ${product.dietary ? `<span class="dietary-tag">${escapeHTML(product.dietary.replace('_', ' '))}</span>` : ''}
          ${!available ? '<span class="oos-pill-inline">Unavailable</span>' : ''}
        </div>
        <h1 class="ed-display">${escapeHTML(product.name)}</h1>
        <p class="product-detail-price" id="live-product-price">${money(initialUnit, currency)}</p>
        <p class="product-description">${escapeHTML(product.description || 'Crafted fresh to order.')}</p>

        ${product.ingredients ? `<div class="spec-hairline"><span>Ingredients</span><p>${escapeHTML(product.ingredients)}</p></div>` : ''}
        ${product.allergens ? `<div class="spec-hairline"><span>Allergens</span><p>${escapeHTML(product.allergens)}</p></div>` : ''}

        ${variants.length ? `
          <fieldset class="choice-set">
            <legend>Size &amp; Serving</legend>
            ${variants.map((variant, index) => `
              <label>
                <input type="radio" name="variantId" value="${escapeHTML(variant.id)}" data-delta="${variant.priceDeltaMinor}" ${index === 0 ? 'checked' : ''} />
                <span>${escapeHTML(variant.name)}</span>
                <b>${variant.priceDeltaMinor ? `+${money(variant.priceDeltaMinor, currency)}` : 'Base'}</b>
              </label>
            `).join('')}
          </fieldset>
        ` : ''}

        ${addons.length ? `
          <fieldset class="choice-set">
            <legend>Customizations</legend>
            ${addons.map((addon) => `
              <label>
                <input type="checkbox" name="addonIds" value="${escapeHTML(addon.id)}" data-delta="${addon.priceDeltaMinor}" />
                <span>${escapeHTML(addon.name)}</span>
                <b>${addon.priceDeltaMinor ? `+${money(addon.priceDeltaMinor, currency)}` : 'Complimentary'}</b>
              </label>
            `).join('')}
          </fieldset>
        ` : ''}

        <label class="special-instructions">
          Kitchen &amp; Barista Note <span>(optional)</span>
          <textarea name="instructions" rows="2" maxlength="240" placeholder="Temperature, milk preference, or dietary instruction"></textarea>
        </label>

        <div class="quantity-row">
          <label>
            Quantity
            <input name="quantity" type="number" min="1" max="12" value="1" inputmode="numeric" />
          </label>
          ${qrReadOnly ? `
            <span class="configuration-copy">QR table mode is browse-only.</span>
          ` : `
            <button type="submit" class="lux-btn-dark" ${available ? '' : 'disabled'}>
              ${available ? 'Add to Bag' : 'Out of Stock'} <span>→</span>
            </button>
          `}
        </div>
        <p class="platform-fine-print">Live preview; authoritative totals and availability are recalculated by the server.</p>
      </form>
    </section>
  `;
}

export function renderQuoteBreakdown(quote, currency) {
  if (quote?.error) return `<div class="quote-error" role="alert">${escapeHTML(quote.error)}</div>`;
  if (!quote) return '<p class="quote-pending">Calculating server quote…</p>';
  return `
    <dl class="quote-summary">
      <div><dt>Subtotal</dt><dd>${money(quote.subtotalMinor, currency)}</dd></div>
      ${quote.discountMinor > 0 ? `<div><dt>Offer (${escapeHTML(quote.coupon?.code || 'Coupon')})</dt><dd>−${money(quote.discountMinor, currency)}</dd></div>` : ''}
      ${quote.loyaltyDiscountMinor > 0 ? `<div><dt>Loyalty (${quote.loyaltyPointsUsed} pts)</dt><dd>−${money(quote.loyaltyDiscountMinor, currency)}</dd></div>` : ''}
      ${quote.taxMinor != null ? `<div><dt>Tax</dt><dd>${money(quote.taxMinor, currency)}</dd></div>` : ''}
      ${quote.feeMinor > 0 ? `<div><dt>Service / Delivery</dt><dd>${money(quote.feeMinor, currency)}</dd></div>` : ''}
      <div class="quote-total"><dt>Total Due</dt><dd>${money(quote.totalMinor, currency)}</dd></div>
    </dl>
  `;
}

export function renderCart(state) {
  const currency = state.settings?.currency || 'INR';
  if (!state.cart.length) {
    return `
      <section class="platform-empty">
        <span class="section-index">SHOPPING BAG</span>
        <h1 class="ed-display">Your bag is empty.</h1>
        <p>Select seasonal coffee, tea, or pastries from the catalogue.</p>
        <button class="lux-btn-dark" data-platform-route="menu">Explore Catalogue <span>→</span></button>
      </section>
    `;
  }

  const quotedItems = state.quote?.items || [];
  const loyaltyPoints = state.accountSummary?.loyalty?.points ?? 0;
  const canRedeemLoyalty = Boolean(state.user && state.settings?.features?.loyaltyRedemption && loyaltyPoints > 0);

  return `
    <section class="cart-layout">
      <div>
        <span class="section-index">YOUR SELECTION</span>
        <h1 class="ed-display">Review your <em>bag.</em></h1>
        <ul class="cart-lines">
          ${state.cart.map((line, idx) => {
            const product = state.items.find((item) => String(item.id) === String(line.productId));
            const name = product ? product.name : 'Item unavailable';
            const quoted = quotedItems[idx];
            const variantLabel = quoted?.variant?.name || product?.variants?.find((v) => v.id === line.variantId)?.name;
            const addonNames = quoted?.addons?.map((a) => a.name) || (line.addonIds || []).map((aid) => product?.addons?.find((a) => a.id === aid)?.name).filter(Boolean);
            const lineTotal = quoted?.lineTotalMinor;
            const variants = product?.variants || [];
            return `
              <li class="cart-line">
                <div class="cart-line-marker">${escapeHTML(name.slice(0, 1).toUpperCase())}</div>
                <div class="cart-line-info">
                  <h3>${escapeHTML(name)}</h3>
                  ${variantLabel ? `<p class="cart-meta">Serving: ${escapeHTML(variantLabel)}</p>` : ''}
                  ${addonNames.length ? `<p class="cart-meta">Additions: ${escapeHTML(addonNames.join(', '))}</p>` : ''}
                  ${line.instructions ? `<p class="cart-meta">Note: “${escapeHTML(line.instructions)}”</p>` : ''}
                  <div class="cart-line-controls">
                    <div class="quantity-control">
                      <button data-action="cart-decrease" data-line-key="${escapeHTML(line.key)}" aria-label="Decrease quantity">−</button>
                      <span>${line.quantity}</span>
                      <button data-action="cart-increase" data-line-key="${escapeHTML(line.key)}" aria-label="Increase quantity">+</button>
                    </div>
                    ${variants.length > 1 ? `
                      <select class="inline-variant-select" data-action="cart-variant" data-line-key="${escapeHTML(line.key)}" aria-label="Change size">
                        ${variants.map((v) => `<option value="${escapeHTML(v.id)}" ${v.id === line.variantId ? 'selected' : ''}>${escapeHTML(v.name)}</option>`).join('')}
                      </select>
                    ` : ''}
                  </div>
                </div>
                <div class="cart-line-total">
                  <strong>${lineTotal != null ? money(lineTotal, currency) : '—'}</strong>
                  <button data-action="cart-remove" data-line-key="${escapeHTML(line.key)}">Remove</button>
                </div>
              </li>
            `;
          }).join('')}
        </ul>
      </div>

      <aside class="folio-summary">
        <span class="section-index">ORDER FOLIO</span>

        <form data-form="apply-coupon" class="coupon-box">
          <label for="coupon-input">Privilege or Voucher Code</label>
          <div class="coupon-row">
            <input id="coupon-input" name="couponCode" value="${escapeHTML(state.couponCode || '')}" placeholder="Enter code" maxlength="32" />
            <button type="submit" class="lux-pill-btn">Apply</button>
            ${state.couponCode ? '<button type="button" class="lux-inline-link" data-action="clear-coupon">Clear</button>' : ''}
          </div>
        </form>

        ${canRedeemLoyalty ? `
          <form data-form="apply-loyalty" class="loyalty-redeem-box">
            <label for="redeem-points-input">Redeem Loyalty (${loyaltyPoints} pts · ${money(state.settings.loyaltyPointValueMinor, currency)}/pt)</label>
            <div class="coupon-row">
              <input id="redeem-points-input" name="redeemPoints" type="number" min="0" max="${loyaltyPoints}" value="${state.redeemPoints || 0}" />
              <button type="submit" class="lux-pill-btn">Apply</button>
            </div>
          </form>
        ` : ''}

        ${renderQuoteBreakdown(state.quote, currency)}

        <button class="lux-btn-dark" style="width:100%" data-platform-route="checkout" ${state.quote?.error || !state.quote ? 'disabled' : ''}>
          Proceed to Checkout <span>→</span>
        </button>
        <p class="platform-fine-print">Prices, tax, and eligibility are verified server-side on submission.</p>
      </aside>
    </section>
  `;
}

export function renderCheckout(state) {
  if (!state.cart.length) {
    return `<section class="platform-empty"><h1 class="ed-display">Your bag is empty.</h1><button class="lux-btn-dark" data-platform-route="menu">Browse Catalogue <span>→</span></button></section>`;
  }
  const currency = state.settings?.currency || 'INR';
  const modes = state.settings?.fulfilmentMethods || [];
  const features = state.settings?.features || {};
  const cashAllowed = Boolean(features.cashPayments);
  const onlineAllowed = Boolean(features.onlinePayments && state.settings?.razorpayKeyId);
  const canOrder = cashAllowed || onlineAllowed;
  const activeMode = modes.includes(state.checkoutFulfilment) ? state.checkoutFulfilment : (state.tableContext && modes.includes('dine_in') ? 'dine_in' : modes[0]);
  const savedAddresses = state.accountSummary?.addresses || [];
  const guestAllowed = Boolean(features.guestCheckout);

  if (!state.user && !guestAllowed) {
    return `
      <section class="platform-empty">
        <span class="section-index">CHECKOUT</span>
        <h1 class="ed-display">Sign in to complete your order.</h1>
        <p>Guest checkout is not enabled. Sign in or create an account to proceed.</p>
        <button class="lux-btn-dark" data-platform-route="account">Sign in / Register <span>→</span></button>
      </section>
    `;
  }

  return `
    <button class="back-link" data-platform-route="cart">← Return to Bag</button>
    <section class="checkout-layout">
      <form data-form="checkout" class="checkout-form">
        <span class="section-index">CHECKOUT</span>
        <h1 class="ed-display">Guest details &amp; <em>fulfilment.</em></h1>

        <div class="field-grid">
          <label>Full name<input name="customerName" autocomplete="name" value="${escapeHTML(state.user?.displayName || '')}" required /></label>
          <label>Telephone<input name="phone" type="tel" autocomplete="tel" value="${escapeHTML(state.user?.phone || '')}" required /></label>
          <label class="full-field">Email <span>(confirmation)</span><input name="email" type="email" autocomplete="email" value="${escapeHTML(state.user?.email || '')}" /></label>
        </div>

        <fieldset class="choice-set">
          <legend>Service Preference</legend>
          ${modes.length ? modes.map((mode) => `
            <label>
              <input type="radio" name="fulfilmentMethod" value="${escapeHTML(mode)}" data-action="checkout-fulfilment" ${mode === activeMode ? 'checked' : ''} />
              <span>${escapeHTML(mode.replaceAll('_', ' '))}</span>
              <b>${mode === 'pickup' && state.settings.pickupFeeMinor ? `+${money(state.settings.pickupFeeMinor, currency)}` : mode === 'delivery' && state.settings.deliveryFeeMinor ? `+${money(state.settings.deliveryFeeMinor, currency)}` : ''}</b>
            </label>
          `).join('') : '<p class="configuration-copy">No fulfilment modes are configured yet.</p>'}
        </fieldset>

        ${activeMode === 'dine_in' ? (
          state.tableContext ? `
            <div class="qr-checkout-lock">
              <strong>Verified Table:</strong> ${escapeHTML(state.tableContext.label)} (${escapeHTML(state.tableContext.zone || '')})
            </div>
          ` : `
            <label>
              Table
              <select name="tableId" required>
                <option value="">Choose your table…</option>
                ${(state.publicTables || []).map((t) => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.label)} (${t.seats} seats · ${escapeHTML(t.zone || '')})</option>`).join('')}
              </select>
            </label>
          `
        ) : ''}

        ${activeMode === 'delivery' ? `
          <div class="delivery-address-block">
            <span class="section-index">DELIVERY ADDRESS</span>
            ${savedAddresses.length ? `
              <label>
                Saved address
                <select name="savedAddressId" data-action="toggle-saved-address">
                  <option value="">Enter a new address below</option>
                  ${savedAddresses.map((addr) => `<option value="${escapeHTML(addr.id)}">${escapeHTML(addr.label)} — ${escapeHTML(addr.line1)}, ${escapeHTML(addr.city)}</option>`).join('')}
                </select>
              </label>
            ` : ''}
            <div class="field-grid" id="new-delivery-fields">
              <label class="full-field">Street address<input name="deliveryLine1" placeholder="Building, street, landmark" /></label>
              <label>Apartment / Floor <span>(optional)</span><input name="deliveryLine2" /></label>
              <label>City<input name="deliveryCity" /></label>
              <label>Postal code<input name="deliveryPostalCode" /></label>
              <label class="full-field">Delivery note <span>(optional)</span><input name="deliveryInstructions" /></label>
            </div>
          </div>
        ` : ''}

        ${['pickup', 'takeaway'].includes(activeMode) ? `
          <label>Preferred collection time <span>(optional)</span><input name="requestedTime" type="datetime-local" /></label>
        ` : ''}

        <label class="special-instructions">
          Kitchen &amp; Barista Note <span>(optional)</span>
          <textarea name="note" rows="2" maxlength="250"></textarea>
        </label>

        <fieldset class="choice-set">
          <legend>Payment</legend>
          ${onlineAllowed ? `
            <label>
              <input type="radio" name="paymentMethod" value="online" checked />
              <span>Pay Online (Razorpay — UPI, Cards, Netbanking)</span>
              <b>Gateway verified</b>
            </label>
          ` : ''}
          ${cashAllowed ? `
            <label>
              <input type="radio" name="paymentMethod" value="cash" ${!onlineAllowed ? 'checked' : ''} />
              <span>Pay at Counter / Cash</span>
              <b>Staff confirmed</b>
            </label>
          ` : ''}
          ${!canOrder ? '<p class="configuration-copy">Online payment is disabled until merchant credentials are configured.</p>' : ''}
        </fieldset>

        <button type="submit" class="lux-btn-dark" ${state.quote?.error || !state.quote || !modes.length || !canOrder ? 'disabled' : ''}>
          ${onlineAllowed ? 'Confirm &amp; Pay' : 'Place Order Request'} <span>→</span>
        </button>
      </form>

      <aside class="folio-summary">
        <span class="section-index">SUMMARY</span>
        <ul class="mini-order-items">
          ${state.cart.map((line) => {
            const p = state.items.find((i) => i.id === line.productId);
            return `<li><span>${line.quantity}× ${escapeHTML(p?.name || 'Item')}</span></li>`;
          }).join('')}
        </ul>
        ${renderQuoteBreakdown(state.quote, currency)}
        <p class="platform-fine-print">Payment states are finalized strictly on server verification and signed webhooks.</p>
      </aside>
    </section>
  `;
}

export function renderOrderConfirmation(state) {
  const order = state.lastOrder;
  const currency = order?.currency || state.settings?.currency || 'INR';
  if (!order) {
    return `<section class="platform-empty"><span class="section-index">ORDER FOLIO</span><h1 class="ed-display">Inspect an order.</h1><p>Sign in to follow live preparation updates.</p><button class="lux-btn-dark" data-platform-route="account">Go to Account <span>→</span></button></section>`;
  }
  const steps = ['pending', 'accepted', 'preparing', 'ready', 'completed'];
  const currentIdx = steps.indexOf(order.status);

  return `
    <section class="confirmation-page">
      <div class="confirmation-banner">
        <span class="section-index">FOLIO ${escapeHTML(order.reference)}</span>
        <h1 class="ed-display">${order.status === 'cancelled' ? 'Order Cancelled.' : order.status === 'completed' ? 'Order Completed.' : 'Received by the <em>house bar.</em>'}</h1>
        <p>Fulfilment: <strong>${escapeHTML(order.fulfilment_method.replaceAll('_', ' '))}</strong> · Payment: <strong>${escapeHTML(order.payment_method)} (${escapeHTML(order.payment_status)})</strong></p>
        <div class="confirmation-toolbar">
          <button class="lux-btn-dark" data-action="refresh-order" data-order-id="${escapeHTML(order.id)}">Refresh Live Status</button>
          ${order.payment_method === 'online' && order.payment_status !== 'paid' && order.status !== 'cancelled' ? `
            <button class="lux-pill-btn" data-action="retry-online-payment" data-order-id="${escapeHTML(order.id)}">Complete Online Payment →</button>
          ` : ''}
          ${order.status === 'pending' && state.user ? `
            <button class="lux-inline-link" data-action="cancel-customer-order" data-order-id="${escapeHTML(order.id)}">Cancel Pending Order</button>
          ` : ''}
        </div>
      </div>

      ${order.status !== 'cancelled' ? `
        <ol class="status-stepper" aria-label="Order lifecycle">
          ${steps.map((step, i) => `
            <li class="${i < currentIdx ? 'is-done' : i === currentIdx ? 'is-current' : ''}">
              <span>${i + 1}</span>
              <strong>${escapeHTML(step)}</strong>
            </li>
          `).join('')}
        </ol>
      ` : ''}

      <div class="order-receipt-grid">
        <article class="receipt-card">
          <h2>Items Ordered</h2>
          <ul class="receipt-items">
            ${(order.items || []).map((item) => `
              <li>
                <div>
                  <strong>${item.quantity}× ${escapeHTML(item.name)}</strong>
                  ${item.variant ? `<small>${escapeHTML(item.variant)}</small>` : ''}
                  ${item.addons?.length ? `<small>+ ${escapeHTML(item.addons.join(', '))}</small>` : ''}
                </div>
                <span>${money(item.lineTotalMinor, currency)}</span>
              </li>
            `).join('')}
          </ul>
          <dl class="quote-summary">
            <div><dt>Subtotal</dt><dd>${money(order.subtotal_minor, currency)}</dd></div>
            ${order.discount_minor > 0 ? `<div><dt>Offer Discount</dt><dd>−${money(order.discount_minor, currency)}</dd></div>` : ''}
            ${order.loyalty_discount_minor > 0 ? `<div><dt>Loyalty Discount</dt><dd>−${money(order.loyalty_discount_minor, currency)}</dd></div>` : ''}
            <div><dt>Tax</dt><dd>${money(order.tax_minor, currency)}</dd></div>
            ${order.fee_minor > 0 ? `<div><dt>Service Fees</dt><dd>${money(order.fee_minor, currency)}</dd></div>` : ''}
            <div class="quote-total"><dt>Total</dt><dd>${money(order.total_minor, currency)}</dd></div>
          </dl>
        </article>

        <article class="receipt-card">
          <h2>Details &amp; Audit</h2>
          <p><strong>Guest:</strong> ${escapeHTML(order.customer_name)} (${escapeHTML(order.customer_phone || '')})</p>
          ${order.table ? `<p><strong>Table:</strong> ${escapeHTML(order.table.label)} (${escapeHTML(order.table.zone || '')})</p>` : ''}
          ${order.deliveryAddress ? `<p><strong>Delivery:</strong> ${escapeHTML(order.deliveryAddress.line1)}, ${escapeHTML(order.deliveryAddress.city)} ${escapeHTML(order.deliveryAddress.postalCode)}</p>` : ''}
          <ul class="timeline-list">
            ${(order.history || []).map((h) => `<li><strong>${escapeHTML(h.toStatus)}</strong><span>${formatDateTime(h.createdAt)}${h.reason ? ` · ${escapeHTML(h.reason)}` : ''}</span></li>`).join('')}
          </ul>
        </article>
      </div>
    </section>
  `;
}

export function renderReserve(state, route) {
  const selectedTable = route.params.get('table') || '';
  const draft = state.reservationDraft || { date: tomorrowInput(), time: state.settings?.reservationHours?.opensAt || '18:00', guests: '2' };
  const hours = state.settings?.reservationHours;
  const availableTables = Array.isArray(state.reservationAvailability) ? state.reservationAvailability : [];

  if (state.lastReservation) {
    const res = state.lastReservation;
    return `
      <section class="confirmation-page">
        <div class="confirmation-banner">
          <span class="section-index">RESERVATION ${escapeHTML(res.reference || res.id)}</span>
          <h1 class="ed-display">${res.status === 'confirmed' ? 'Your table is <em>confirmed.</em>' : 'Reservation request <em>recorded.</em>'}</h1>
          <p>${escapeHTML(formatDate(res.serviceDate))} at <strong>${escapeHTML(res.serviceTime)}</strong> · ${res.guests} guests · Status: <strong>${escapeHTML(res.status)}</strong></p>
          <div class="confirmation-toolbar">
            <button class="lux-btn-dark" data-action="download-reservation-ics">Add to Calendar ↓</button>
            <button class="lux-pill-btn" data-platform-route="reservation-lookup">Manage / Cancel</button>
            <button class="lux-inline-link" data-action="new-reservation">Another Booking</button>
          </div>
        </div>
      </section>
    `;
  }

  return `
    <section class="reserve-layout">
      <div class="reserve-copy">
        <span class="section-index">TABLE RESERVATIONS</span>
        <h1 class="ed-display">A quiet place <em>set aside.</em></h1>
        <p>Availability queries live table capacity and active reservations transactionally in the database.</p>
        ${hours ? `<p class="hours-note"><strong>Configured hours:</strong> ${escapeHTML(hours.opensAt)} — ${escapeHTML(hours.closesAt)}</p>` : '<p class="configuration-copy">Opening hours are not configured yet.</p>'}
        <div class="reserve-links">
          <button class="lux-inline-link" data-platform-route="reservation-lookup">Look up or cancel booking →</button>
          <button class="lux-inline-link" data-action="enter-3d-walk">Walk the 3D Space →</button>
        </div>
        <figure class="reserve-visual">
          <img src="/assets/space-lounge.jpg" alt="European café salon dining tables in afternoon light" />
        </figure>
      </div>

      <form class="reservation-form-platform" data-form="check-availability">
        <input type="hidden" name="sceneTable" value="${escapeHTML(selectedTable)}" />
        <div class="field-grid">
          <label>Date<input name="date" type="date" min="${tomorrowInput()}" value="${escapeHTML(draft.date)}" required /></label>
          <label>Arrival time<input name="time" type="time" value="${escapeHTML(draft.time)}" required /></label>
          <label class="full-field">Party size
            <select name="guests" required>
              ${[1, 2, 3, 4, 5, 6, 8, 10].map((c) => `<option value="${c}" ${String(c) === String(draft.guests) ? 'selected' : ''}>${c} guest${c === 1 ? '' : 's'}</option>`).join('')}
            </select>
          </label>
        </div>
        <button class="lux-btn-dark" type="submit">Check Live Availability <span>→</span></button>

        ${state.reservationAvailability !== null ? `
          <div class="availability-results">
            <span class="section-index">AVAILABLE TABLES</span>
            ${availableTables.length ? `
              <div class="slot-grid">
                ${availableTables.map((table) => `
                  <button type="button" class="slot-button ${selectedTable === table.id ? 'is-selected' : ''}" data-action="choose-table" data-table-id="${escapeHTML(table.id)}">
                    <strong>${escapeHTML(table.label)}</strong>
                    <small>${escapeHTML(table.zone || '')} · ${table.seats} seats</small>
                  </button>
                `).join('')}
              </div>
              <input type="hidden" name="tableId" value="${escapeHTML(availableTables.some((t) => t.id === selectedTable) ? selectedTable : '')}" />
              <div class="field-grid">
                <label>Full name<input name="customerName" autocomplete="name" value="${escapeHTML(state.user?.displayName || '')}" required /></label>
                <label>Telephone<input name="customerPhone" type="tel" autocomplete="tel" value="${escapeHTML(state.user?.phone || '')}" required /></label>
                <label class="full-field">Email <span>(account sync)</span><input name="customerEmail" type="email" autocomplete="email" value="${escapeHTML(state.user?.email || '')}" /></label>
              </div>
              <label class="special-instructions">Notes <span>(optional)</span><textarea name="specialRequest" rows="2" maxlength="400"></textarea></label>
              <button class="lux-btn-dark" type="button" data-action="create-reservation">Request Reservation <span>→</span></button>
            ` : '<p class="configuration-copy">No matching tables are open at this time. Select an alternate time.</p>'}
          </div>
        ` : ''}
      </form>
    </section>
  `;
}

export function renderReservationLookup(state) {
  const found = state.lookupReservationResult;
  return `
    <button class="back-link" data-platform-route="reserve">← Back to Reservations</button>
    <section class="lookup-section">
      <div>
        <span class="section-index">RESERVATION FOLIO</span>
        <h1 class="ed-display">Find or modify <em>your booking.</em></h1>
        <form data-form="lookup-reservation" class="lookup-form">
          <div class="field-grid">
            <label>Reference code<input name="reference" placeholder="RES-XXXXXX" required /></label>
            <label>Booking phone<input name="phone" type="tel" placeholder="+91…" /></label>
          </div>
          <button type="submit" class="lux-btn-dark">Locate Reservation <span>→</span></button>
        </form>
      </div>
      ${found ? `
        <article class="receipt-card">
          <span class="section-index">${escapeHTML(found.reference || found.id)}</span>
          <h2>${escapeHTML(found.tableLabel)} · ${escapeHTML(found.zone || '')}</h2>
          <p>${escapeHTML(formatDate(found.serviceDate))} at ${escapeHTML(found.serviceTime)} · ${found.guests} guests</p>
          <p>Status: <strong>${escapeHTML(found.status)}</strong></p>
          ${['pending', 'confirmed'].includes(found.status) ? `
            <button class="lux-pill-btn" data-action="cancel-lookup-reservation" data-ref="${escapeHTML(found.reference || found.id)}">Cancel Reservation</button>
          ` : ''}
        </article>
      ` : ''}
    </section>
  `;
}

export function renderAccount(state) {
  const currency = state.settings?.currency || 'INR';
  if (!state.user) {
    const features = state.settings?.features || {};
    const regEnabled = Boolean(features.customerRegistration);
    return `
      <section class="account-auth">
        <div class="account-intro">
          <span class="section-index">MEMBERSHIP &amp; STAFF</span>
          <h1 class="ed-display">Your orders, tables, and <em>privileges.</em></h1>
          <p>Sign in to review past orders, manage saved addresses, redeem loyalty rewards, or enter the operations console.</p>
          <div class="auth-utility-box">
            <button class="lux-inline-link" data-action="toggle-forgot-password">Forgot password?</button>
            <button class="lux-inline-link" data-platform-route="reset-password">Reset with token</button>
          </div>
          ${state.showForgotPassword ? `
            <form data-form="forgot-password" class="mini-card-form">
              <h3>Password Recovery</h3>
              <label>Account email<input type="email" name="email" required /></label>
              <button type="submit" class="lux-pill-btn">Request Reset Token</button>
              ${state.devTokenNotice ? `<p class="dev-token-note">${escapeHTML(state.devTokenNotice)}</p>` : ''}
            </form>
          ` : ''}
        </div>

        <div class="auth-forms">
          <form data-form="login">
            <h2>Sign in</h2>
            <label>Email<input type="email" name="email" autocomplete="email" required /></label>
            <label>Password<input type="password" name="password" autocomplete="current-password" required /></label>
            <button type="submit" class="lux-btn-dark">Sign in <span>→</span></button>
          </form>

          ${regEnabled ? `
            <form data-form="register">
              <h2>Register</h2>
              <label>Full name<input name="name" autocomplete="name" required /></label>
              <label>Email<input type="email" name="email" autocomplete="email" required /></label>
              <label>Telephone <span>(optional)</span><input name="phone" type="tel" autocomplete="tel" /></label>
              <label>Password <span>(min. 12 chars)</span><input type="password" name="password" autocomplete="new-password" minlength="12" required /></label>
              <button type="submit" class="lux-pill-btn">Create Account <span>→</span></button>
            </form>
          ` : '<p class="configuration-copy">Self-registration is currently disabled by the house administrator.</p>'}
        </div>
      </section>
    `;
  }

  const summary = state.accountSummary || {};
  const orders = list(summary, 'orders');
  const reservations = list(summary, 'reservations');
  const addresses = list(summary, 'addresses');
  const loyalty = summary.loyalty || { points: 0, lifetimePoints: 0, tier: 'Member', transactions: [], rewards: [] };
  const isStaff = ['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'].includes(state.user.role);

  return `
    <section class="account-layout">
      <div>
        <span class="section-index">ACCOUNT · ${escapeHTML(state.user.role.toUpperCase())}</span>
        <h1 class="ed-display">Welcome, <em>${escapeHTML(state.user.displayName || state.user.email)}.</em></h1>
        <p>${escapeHTML(state.user.email)} ${state.user.emailVerified ? '· <span class="verified-pill">Verified</span>' : '· <span class="unverified-pill">Unverified</span>'}</p>
        ${!state.user.emailVerified ? `
          <div class="verify-inline-bar">
            <button class="lux-inline-link" data-action="resend-verification">Generate verification token</button>
            <button class="lux-inline-link" data-platform-route="verify-email">Verify token</button>
          </div>
        ` : ''}
      </div>
      <div class="account-actions">
        ${isStaff ? '<button class="lux-btn-dark" data-platform-route="admin">Operations Console <span>→</span></button>' : ''}
        ${['owner', 'admin', 'manager', 'kitchen'].includes(state.user.role) ? '<button class="lux-pill-btn" data-platform-route="kitchen">Kitchen Display</button>' : ''}
        <button class="lux-inline-link" data-action="logout">Sign out</button>
      </div>
    </section>

    <section class="account-history">
      <article>
        <span class="section-index">LOYALTY &amp; TIER</span>
        <strong class="loyalty-points">${loyalty.points ?? 0} pts</strong>
        <p>Tier: <strong>${escapeHTML(loyalty.tier || 'Member')}</strong> (${loyalty.lifetimePoints || 0} lifetime)</p>
        ${(loyalty.rewards || []).length ? `
          <div class="rewards-catalog">
            <h4>Reward Catalogue</h4>
            ${loyalty.rewards.map((r) => `
              <div class="reward-item">
                <div><strong>${escapeHTML(r.title)}</strong><small>${r.pointsCost} pts → ${money(r.discountMinor, currency)}</small></div>
                <button class="small-action" data-action="redeem-reward" data-reward-id="${escapeHTML(r.id)}" ${(loyalty.points || 0) < r.pointsCost ? 'disabled' : ''}>Redeem</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${(loyalty.transactions || []).length ? `
          <ul class="compact-list">
            ${loyalty.transactions.slice(0, 6).map((t) => `<li><strong>${t.deltaPoints > 0 ? `+${t.deltaPoints}` : t.deltaPoints} pts</strong><span>${escapeHTML(t.reason)} · ${formatDateTime(t.createdAt)}</span></li>`).join('')}
          </ul>
        ` : ''}
      </article>

      <article>
        <span class="section-index">RECENT ORDERS</span>
        ${orders.length ? `
          <ul class="compact-list">
            ${orders.slice(0, 8).map((o) => `
              <li>
                <div class="account-row-top">
                  <strong>${escapeHTML(o.reference)} · ${money(o.total_minor, o.currency || currency)}</strong>
                  <button class="lux-inline-link" data-action="view-order" data-order-id="${escapeHTML(o.id)}">Folio</button>
                </div>
                <span>${escapeHTML(o.status)} (${escapeHTML(o.payment_status)}) · ${formatDateTime(o.created_at)}</span>
                ${o.status === 'completed' && !o.reviewed ? `
                  <button class="small-action" data-action="open-feedback-form" data-order-id="${escapeHTML(o.id)}" data-ref="${escapeHTML(o.reference)}">Submit Review</button>
                ` : ''}
              </li>
            `).join('')}
          </ul>
        ` : '<p>No orders yet.</p>'}
      </article>

      <article>
        <span class="section-index">RESERVATIONS</span>
        ${reservations.length ? `
          <ul class="compact-list">
            ${reservations.slice(0, 8).map((r) => `
              <li>
                <div class="account-row-top">
                  <strong>${escapeHTML(r.tableLabel || 'Table')} (${escapeHTML(r.reference || '')})</strong>
                  ${['pending', 'confirmed'].includes(r.status) ? `<button class="lux-inline-link" data-action="cancel-account-reservation" data-ref="${escapeHTML(r.reference || r.id)}">Cancel</button>` : ''}
                </div>
                <span>${escapeHTML(formatDate(r.serviceDate))} · ${escapeHTML(r.serviceTime)} · ${escapeHTML(r.status)}</span>
              </li>
            `).join('')}
          </ul>
        ` : '<p>No reservations yet.</p>'}
      </article>
    </section>

    ${state.feedbackOrder ? `
      <section class="account-panel-card">
        <span class="section-index">VERIFIED FEEDBACK</span>
        <h2>Review Order ${escapeHTML(state.feedbackOrder.ref)}</h2>
        <form data-form="submit-feedback" class="inline-form-grid">
          <input type="hidden" name="orderId" value="${escapeHTML(state.feedbackOrder.id)}" />
          <label>Rating<select name="rating" required><option value="5">5 — Exceptional</option><option value="4">4 — Very Good</option><option value="3">3 — Good</option><option value="2">2 — Fair</option><option value="1">1 — Poor</option></select></label>
          <label class="full-field">Your note<textarea name="comment" rows="2" maxlength="600" placeholder="Share honest feedback"></textarea></label>
          <div class="inline-actions"><button type="submit" class="lux-btn-dark">Submit Review</button><button type="button" class="lux-inline-link" data-action="close-feedback-form">Cancel</button></div>
        </form>
      </section>
    ` : ''}

    <section class="account-management-grid">
      <article class="account-panel-card">
        <span class="section-index">PROFILE</span>
        <form data-form="update-profile" class="inline-form-grid">
          <label>Display name<input name="displayName" value="${escapeHTML(state.user.displayName || '')}" /></label>
          <label>Telephone<input name="phone" type="tel" value="${escapeHTML(state.user.phone || '')}" /></label>
          <button type="submit" class="lux-pill-btn">Save Profile</button>
        </form>
      </article>

      <article class="account-panel-card">
        <span class="section-index">SAVED ADDRESSES</span>
        ${addresses.length ? `
          <ul class="compact-list">
            ${addresses.map((a) => `
              <li>
                <div class="account-row-top"><strong>${escapeHTML(a.label)}</strong><button class="lux-inline-link" data-action="delete-address" data-address-id="${escapeHTML(a.id)}">Remove</button></div>
                <span>${escapeHTML(a.line1)}, ${escapeHTML(a.city)} ${escapeHTML(a.postalCode)}</span>
              </li>
            `).join('')}
          </ul>
        ` : '<p class="configuration-copy">No saved delivery addresses.</p>'}
        <form data-form="add-address" class="inline-form-grid" style="margin-top:14px">
          <label>Label<input name="label" placeholder="Home / Studio" required /></label>
          <label>Recipient<input name="recipientName" value="${escapeHTML(state.user.displayName || '')}" required /></label>
          <label>Phone<input name="phone" value="${escapeHTML(state.user.phone || '')}" required /></label>
          <label>Street<input name="line1" required /></label>
          <label>City<input name="city" required /></label>
          <label>Postal code<input name="postalCode" required /></label>
          <button type="submit" class="lux-pill-btn">Add Address</button>
        </form>
      </article>

      <article class="account-panel-card danger-panel">
        <span class="section-index">PRIVACY</span>
        <h3>Request Deletion</h3>
        <p class="configuration-copy">Disables your login immediately and queues deletion per privacy rules.</p>
        <form data-form="delete-account" class="inline-form-grid">
          <label>Confirm password<input type="password" name="password" required /></label>
          <button type="submit" class="lux-pill-btn">Request Deletion</button>
        </form>
      </article>
    </section>
  `;
}

export function renderVerifyEmail(route) {
  const token = route.params.get('token') || '';
  return `
    <section class="auth-token-page">
      <span class="section-index">ACCOUNT VERIFICATION</span>
      <h1 class="ed-display">Verify your <em>email.</em></h1>
      <form data-form="verify-email" class="mini-card-form">
        <label>Verification token<input name="token" value="${escapeHTML(token)}" required /></label>
        <button type="submit" class="lux-btn-dark">Verify Email <span>→</span></button>
      </form>
    </section>
  `;
}

export function renderResetPassword(route) {
  const token = route.params.get('token') || '';
  return `
    <section class="auth-token-page">
      <span class="section-index">ACCOUNT SECURITY</span>
      <h1 class="ed-display">Reset <em>password.</em></h1>
      <form data-form="reset-password" class="mini-card-form">
        <label>Reset token<input name="token" value="${escapeHTML(token)}" required /></label>
        <label>New password (12+ chars)<input type="password" name="password" minlength="12" required /></label>
        <button type="submit" class="lux-btn-dark">Reset Password <span>→</span></button>
      </form>
    </section>
  `;
}
