import { escapeHTML, money } from '../platform-helpers.js';

function signatureMedia(item) {
  if (item.imageUrl) {
    return `<img src="${escapeHTML(item.imageUrl)}" alt="${escapeHTML(item.name)}" loading="lazy" />`;
  }
  return `
    <div class="editorial-monograph" aria-hidden="true">
      <div class="monograph-top">
        <span>HOUSE EDITION</span>
        <span>${escapeHTML(item.category || 'Selection')}</span>
      </div>
      <div class="monograph-center">
        <em>Signature</em>
        <strong>${escapeHTML(item.name)}</strong>
      </div>
      <div class="monograph-foot">
        <span>${item.dietary ? escapeHTML(item.dietary.replace('_', ' ')) : 'Prepared to order'}</span>
        <span>${item.ingredients ? 'Ingredients verified' : 'House specification'}</span>
      </div>
    </div>
  `;
}

export function renderHomeEditorial({ settings, items, bestSellers, publicCoupons, feedback }) {
  const brandName = settings?.businessName;
  const currency = settings?.currency || 'INR';
  const featured = items.filter((item) => item.featured && item.available).slice(0, 4);
  const leadItem = featured[0] || items.find((i) => i.available) || null;
  const ledgerItems = featured.length > 1 ? featured.slice(1) : items.filter((i) => i.available && i.id !== leadItem?.id).slice(0, 3);

  const storyText = settings?.brandStory || (brandName
    ? `Within ${brandName}, every surface and pour follows a quiet rhythm — natural limestone warmed by daylight, measured extractions, and unhurried hospitality.`
    : 'An architectural approach to everyday café culture — tactile limestone surfaces, unhurried hospitality, and measured culinary craft.');

  const reviews = feedback?.items || [];
  const reviewMeta = feedback?.meta || { count: 0, average: null };
  const hoursText = settings?.reservationHours
    ? `${settings.reservationHours.opensAt} — ${settings.reservationHours.closesAt}`
    : null;

  return `
    <div class="editorial-home">
      ${!brandName ? `
        <aside class="config-strip" role="note">
          <span><strong>Setup notice:</strong> Café identity, address, hours, and live pricing are configurable in Operations → Store Settings.</span>
          <button class="lux-inline-link" data-platform-route="admin">Operations Login →</button>
        </aside>
      ` : ''}

      <!-- 01 · THE PHILOSOPHY -->
      <section class="ed-section ed-philosophy" aria-labelledby="philosophy-heading">
        <div class="ed-container">
          <div class="philosophy-grid">
            <div class="philosophy-copy" data-reveal>
              <span class="section-index">01 · THE PHILOSOPHY</span>
              <h2 id="philosophy-heading" class="ed-display">
                An unhurried study in <em>warmth, stone,</em> and daily ritual.
              </h2>
              <p class="ed-lead">${escapeHTML(storyText)}</p>
              <div class="ed-meta-rule">
                <div><span>Setting</span><strong>Honed Limestone &amp; Walnut</strong></div>
                <div><span>Service</span><strong>${settings?.fulfilmentMethods?.length ? escapeHTML(settings.fulfilmentMethods.map((m) => m.replace('_', ' ')).join(' · ')) : 'Configured by Owner'}</strong></div>
              </div>
              <div class="ed-actions">
                <button class="lux-btn-dark" data-platform-route="menu">Browse Catalogue <span>→</span></button>
                <button class="lux-inline-link" data-platform-route="reserve">Book a Table</button>
              </div>
            </div>

            <figure class="philosophy-figure" data-image-reveal>
              <div class="image-frame ratio-4-3" data-parallax>
                <img src="/assets/cafe-editorial-hero.png" alt="Ceramic espresso vessel alongside olive leaves and roasted beans on travertine marble" loading="lazy" />
              </div>
              <figcaption>
                <span>I · STILL LIFE</span>
                <small>Ceramic vessels and single-origin espresso on honed travertine.</small>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <!-- 02 · THE ART OF COFFEE (Atmospheric Espresso Band) -->
      <section class="ed-section ed-dark ed-coffee-craft" aria-labelledby="craft-heading">
        <div class="ed-container">
          <div class="craft-grid">
            <figure class="craft-figure" data-image-reveal>
              <div class="image-frame ratio-3-4" data-parallax>
                <img src="/assets/coffee-craft.jpg" alt="Hand pour-over coffee extraction into matte speckled stoneware server with steam" loading="lazy" />
              </div>
              <figcaption>
                <span>II · EXTRACTION</span>
                <small>Manual filter brewing and temperature-calibrated espresso.</small>
              </figcaption>
            </figure>

            <div class="craft-copy" data-reveal>
              <span class="section-index light">02 · THE ART OF COFFEE</span>
              <h2 id="craft-heading" class="ed-display light">
                Precision, <em>tempered by patience.</em>
              </h2>
              <p class="ed-lead light">
                From dialled-in single-origin espresso to slow hand-poured filter extractions, every beverage is weighed, timed, and customized to order through our live kitchen bar.
              </p>

              <dl class="craft-specs">
                <div><dt>Method</dt><dd>Espresso Bar &amp; Hand-Poured Filter</dd></div>
                <div><dt>Vessels</dt><dd>Wheel-Thrown Matte Stoneware</dd></div>
                <div><dt>Customization</dt><dd>Real-time Sizes, Milks &amp; Additions</dd></div>
              </dl>

              <button class="lux-btn-outline-light" data-platform-route="menu">Explore Coffee &amp; Tea <span>→</span></button>
            </div>
          </div>
        </div>
      </section>

      <!-- 03 · SIGNATURE CREATIONS (Editorial Split + Ledger, Zero Box Grid) -->
      ${leadItem ? `
        <section class="ed-section ed-signatures" aria-labelledby="signatures-heading">
          <div class="ed-container">
            <div class="ed-section-header" data-reveal>
              <div>
                <span class="section-index">03 · SIGNATURE CREATIONS</span>
                <h2 id="signatures-heading" class="ed-display">Selected from the <em>live menu.</em></h2>
              </div>
              <button class="lux-inline-link" data-platform-route="menu">Complete Catalogue →</button>
            </div>

            <div class="signature-feature" data-reveal>
              <div class="signature-feature-media" data-action="open-product" data-product-id="${escapeHTML(leadItem.id)}">
                ${signatureMedia(leadItem)}
              </div>
              <div class="signature-feature-copy">
                <span class="item-kicker">${escapeHTML(leadItem.category || 'Featured')}${leadItem.dietary ? ` · ${escapeHTML(leadItem.dietary)}` : ''}</span>
                <h3>${escapeHTML(leadItem.name)}</h3>
                <p class="signature-price">${money(leadItem.priceMinor, currency)}</p>
                <p class="signature-desc">${escapeHTML(leadItem.description || 'Prepared to order from configured house ingredients.')}</p>
                ${leadItem.ingredients ? `<p class="signature-ingredients"><span>Ingredients —</span> ${escapeHTML(leadItem.ingredients)}</p>` : ''}
                <div class="ed-actions">
                  <button class="lux-btn-dark" data-action="open-product" data-product-id="${escapeHTML(leadItem.id)}">Customize &amp; Order <span>→</span></button>
                  <button class="lux-inline-link" data-action="quick-add" data-product-id="${escapeHTML(leadItem.id)}">Quick Add</button>
                </div>
              </div>
            </div>

            ${ledgerItems.length ? `
              <div class="signature-ledger" data-reveal>
                ${ledgerItems.map((item, idx) => `
                  <article class="ledger-row">
                    <span class="ledger-num">${String(idx + 2).padStart(2, '0')}</span>
                    <div class="ledger-main">
                      <button class="ledger-title-btn" data-action="open-product" data-product-id="${escapeHTML(item.id)}">
                        <h4>${escapeHTML(item.name)}</h4>
                      </button>
                      <p>${escapeHTML(item.description || '')}${item.ingredients ? ` <em>(${escapeHTML(item.ingredients)})</em>` : ''}</p>
                    </div>
                    <div class="ledger-meta">
                      <span class="ledger-cat">${escapeHTML(item.category || '')}${item.dietary ? ` · ${escapeHTML(item.dietary)}` : ''}</span>
                      <strong class="ledger-price">${money(item.priceMinor, currency)}</strong>
                    </div>
                    <div class="ledger-actions">
                      <button class="lux-inline-link" data-action="open-product" data-product-id="${escapeHTML(item.id)}">Details</button>
                      <button class="lux-pill-btn" data-action="quick-add" data-product-id="${escapeHTML(item.id)}">Add +</button>
                    </div>
                  </article>
                `).join('')}
              </div>
            ` : ''}

            ${bestSellers.length ? `
              <div class="bestseller-editorial" data-reveal>
                <span class="section-index">MOST REQUESTED BY GUESTS</span>
                <div class="bestseller-ledger">
                  ${bestSellers.slice(0, 4).map((b) => `
                    <button class="bestseller-line" data-action="open-product" data-product-id="${escapeHTML(b.id)}">
                      <span>${escapeHTML(b.name)}</span>
                      <small>${b.soldQuantity} served</small>
                      <b>${money(b.priceMinor, currency)}</b>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </section>
      ` : ''}

      <!-- 04 · THE SPACE (Full-Bleed Architectural Salon + On-Demand 3D Walkthrough) -->
      <section class="ed-section ed-sand ed-space" aria-labelledby="space-heading">
        <div class="ed-container">
          <div class="ed-section-header" data-reveal>
            <div>
              <span class="section-index">04 · THE SPACE</span>
              <h2 id="space-heading" class="ed-display">Plaster, travertine, and <em>afternoon light.</em></h2>
            </div>
            <div class="ed-actions">
              <button class="lux-btn-dark" data-action="enter-3d-walk">Enter 3D Walkthrough <span>→</span></button>
              <button class="lux-inline-link" data-action="plan">Inspect Floor Plan</button>
            </div>
          </div>

          <figure class="space-panorama" data-image-reveal>
            <div class="image-frame ratio-16-9">
              <img src="/assets/space-lounge.jpg" alt="Sunlit European café salon with arched windows, travertine tables, and walnut chairs" loading="lazy" />
            </div>
            <figcaption class="space-materials">
              <span><strong>Main Salon</strong> · Arched daylight windows</span>
              <span><strong>Materials</strong> · Lime plaster, oak &amp; travertine</span>
              <span><strong>Seating</strong> · Dining hall, bar &amp; terrace</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <!-- 05 · A MOMENT AT THE CAFÉ (Lifestyle, Offers & Verified Guest Voices) -->
      <section class="ed-section ed-moment" aria-labelledby="moment-heading">
        <div class="ed-container">
          <div class="moment-grid">
            <div class="moment-copy" data-reveal>
              <span class="section-index">05 · A MOMENT AT THE CAFÉ</span>
              <h2 id="moment-heading" class="ed-display">Quiet mornings, <em>unhurried afternoons.</em></h2>
              <p class="ed-lead">
                Order from your table via QR menu, reserve a quiet corner for two, or collect seasonal pastries prepared fresh before service.
              </p>

              ${publicCoupons.length ? `
                <div class="moment-offers">
                  <span class="section-index">HOUSE PRIVILEGES</span>
                  ${publicCoupons.map((c) => `
                    <div class="moment-offer-row">
                      <div>
                        <strong>${escapeHTML(c.code)}</strong>
                        <span>${c.kind === 'percent' ? `${c.amount}% off` : `${money(c.amount, currency)} off`} · ${escapeHTML(c.description || 'Eligible orders')}</span>
                      </div>
                      <button class="lux-inline-link" data-action="apply-offer" data-coupon-code="${escapeHTML(c.code)}">Apply →</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}

              ${reviews.length ? `
                <div class="moment-reviews">
                  <span class="section-index">VERIFIED GUEST NOTES · ${reviewMeta.average ? `${reviewMeta.average} / 5` : `${reviewMeta.count}`}</span>
                  ${reviews.slice(0, 3).map((r) => `
                    <blockquote class="moment-quote">
                      <p>“${escapeHTML(r.comment || 'Verified café order.')}”</p>
                      <footer>— ${escapeHTML(r.authorName)} · ${'★'.repeat(r.rating)}</footer>
                    </blockquote>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <figure class="moment-figure" data-image-reveal>
              <div class="image-frame ratio-3-4" data-parallax>
                <img src="/assets/moment-table.jpg" alt="Ceramic cappuccino cup and laminated pastry on natural linen and dark stone table" loading="lazy" />
              </div>
              <figcaption>
                <span>III · TABLE SERVICE</span>
                <small>Morning microfoam and baked viennoiserie at the window table.</small>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <!-- 06 · LOCATION & RESERVATIONS -->
      <section class="ed-section ed-ivory ed-visit" aria-labelledby="visit-heading">
        <div class="ed-container">
          <div class="visit-editorial-grid" data-reveal>
            <div>
              <span class="section-index">06 · VISIT &amp; RESERVATIONS</span>
              <h2 id="visit-heading" class="ed-display">${escapeHTML(brandName || 'Reserve your table.')}</h2>
              <p class="ed-lead">
                ${brandName ? 'Check live seating availability and service hours configured directly by the house.' : 'Business address, phone, email, and service hours appear automatically once saved in Store Settings.'}
              </p>
              <div class="ed-actions">
                <button class="lux-btn-dark" data-platform-route="reserve">Check Live Availability <span>→</span></button>
                <button class="lux-inline-link" data-platform-route="reservation-lookup">Manage Booking</button>
              </div>
            </div>

            <dl class="visit-ledger">
              <div><dt>Location</dt><dd>${escapeHTML(settings?.address || 'Configured in Store Settings')}</dd></div>
              <div><dt>Service Hours</dt><dd>${escapeHTML(hoursText || 'Configured in Store Settings')}</dd></div>
              <div><dt>Telephone</dt><dd>${escapeHTML(settings?.contactPhone || 'Configured in Store Settings')}</dd></div>
              <div><dt>Concierge Email</dt><dd>${escapeHTML(settings?.contactEmail || 'Configured in Store Settings')}</dd></div>
            </dl>
          </div>
        </div>
      </section>

      <!-- SOPHISTICATED ARCHITECTURAL FOOTER -->
      <footer class="lux-footer">
        <div class="ed-container">
          <div class="lux-footer-top">
            <div class="lux-footer-brand">
              <span class="wordmark-eyebrow">AN IMMERSIVE HOSPITALITY EXPERIENCE</span>
              <strong>${escapeHTML(brandName || 'ORÉNZA')}</strong>
              <p>${escapeHTML(settings?.tagline || 'Beyond Dining. Into Experience. Architecture, specialty extractions, and unhurried hospitality.')}</p>
            </div>

            <nav class="lux-footer-nav" aria-label="Footer navigation">
              <div>
                <h4>Guest Experience</h4>
                <button data-platform-route="menu">Digital Menu</button>
                <button data-platform-route="reserve">Reservations</button>
                <button data-action="enter-3d-walk">3D Café Tour</button>
                <button data-platform-route="cart">Shopping Bag</button>
              </div>
              <div>
                <h4>Membership</h4>
                <button data-platform-route="account">Account &amp; Loyalty</button>
                <button data-platform-route="reservation-lookup">Find Reservation</button>
              </div>
              <div>
                <h4>Operations</h4>
                <button data-platform-route="admin">Management Console</button>
                <button data-platform-route="kitchen">Kitchen Display</button>
              </div>
            </nav>
          </div>

          <div class="lux-footer-bottom">
            <span>${brandName ? `© ${new Date().getFullYear()} ${escapeHTML(brandName)}` : 'Configurable Hospitality Platform'}</span>
            <span>${settings?.fulfilmentMethods?.length ? `Fulfilment: ${settings.fulfilmentMethods.map((m) => m.replace('_', ' ')).join(' · ')}` : 'Service modes owner-configured'}</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
