import './platform.css';
import { ApiError, api } from './platform-api.js';
import { initEditorialMotion, runOpeningReveal } from './motion.js';
import {
  cartSignature,
  downloadCalendarIcs,
  escapeHTML,
  generateQrSvg,
  list,
  loadRazorpayScript,
  money,
  uniqueKey,
  value,
} from './platform-helpers.js';
import { renderHomeEditorial } from './views/home-view.js';
import {
  renderAccount,
  renderCart,
  renderCheckout,
  renderMenu,
  renderOrderConfirmation,
  renderProduct,
  renderReservationLookup,
  renderReserve,
  renderResetPassword,
  renderVerifyEmail,
} from './views/customer-views.js';

let adminViews = null;
async function ensureAdminViews() {
  if (!adminViews) adminViews = await import('./views/admin-views.js');
  return adminViews;
}

const platform = document.createElement('div');
platform.id = 'cafe-platform';
platform.setAttribute('aria-live', 'polite');
document.body.append(platform);

let threeAppRef = null;

const state = {
  settings: null,
  categories: [],
  items: [],
  bestSellers: [],
  publicCoupons: [],
  publicTables: [],
  feedback: { items: [], meta: { count: 0, average: null } },
  cart: readCart(),
  quote: null,
  couponCode: sessionStorage.getItem('cafe-coupon-code') || '',
  redeemPoints: 0,
  checkoutFulfilment: null,
  user: null,
  accountSummary: null,
  selectedProduct: null,
  menuLoading: false,
  message: null,
  tableContext: null,
  qrToken: sessionStorage.getItem('cafe-qr-token') || null,
  qrOrderingEnabled: false,
  reservationAvailability: null,
  reservationDraft: null,
  lastReservation: null,
  lookupReservationResult: null,
  lastOrder: null,
  showForgotPassword: false,
  devTokenNotice: null,
  feedbackOrder: null,

  adminTab: 'overview',
  adminDateFrom: '',
  adminDateTo: '',
  adminOrderSearch: '',
  adminOrderStatus: 'all',
  selectedAdminOrderId: null,
  adminResDate: '',
  kitchenFilter: 'all',
  sseConnected: false,
  dashboard: null,
  adminOrders: [],
  adminReservations: [],
  adminTables: [],
  adminMenu: null,
  editingMenuItem: null,
  editingRecipeItem: null,
  adminInventory: [],
  adminSuppliers: [],
  adminPurchases: [],
  adminMovements: [],
  adminCoupons: [],
  adminRewards: [],
  adminFeedback: [],
  adminStaff: [],
  adminSettings: null,
  adminReports: null,
  adminAuditLogs: [],
  qrPreview: null,
};

let catalogRequest = null;
let quoteRequest = null;
let sseCleanup = null;
let pollTimer = null;

function readCart() {
  try {
    const stored = JSON.parse(localStorage.getItem('cafe-platform-cart') || '[]');
    return Array.isArray(stored) ? stored.filter((line) => line?.productId && Number(line.quantity) > 0) : [];
  } catch {
    return [];
  }
}

function persistCart() {
  localStorage.setItem('cafe-platform-cart', JSON.stringify(state.cart));
  const count = state.cart.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
  document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = String(count); });
}

function setCart(nextCart) {
  state.cart = nextCart.filter((line) => Number(line.quantity) > 0);
  state.quote = null;
  persistCart();
}

function parseRoute() {
  const hash = location.hash.replace(/^#/, '') || 'home';
  const [name, query = ''] = hash.split('?');
  return { name: name || 'home', params: new URLSearchParams(query) };
}

function go(name, params = {}) {
  closeMobileDrawer();
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
  const next = `${name}${query.size ? `?${query}` : ''}`;
  if (location.hash.replace(/^#/, '') === next) render();
  else location.hash = next;
}

function setMessage(text, tone = 'neutral') {
  state.message = text ? { text, tone } : null;
  const liveRegion = document.querySelector('#platform-live');
  if (liveRegion) liveRegion.innerHTML = state.message ? `<div class="platform-toast ${tone}">${escapeHTML(text)}</div>` : '';
  const globalToast = document.querySelector('#toast');
  if (!document.body.classList.contains('platform-open') && globalToast && text) {
    globalToast.textContent = text;
    globalToast.classList.remove('hidden');
    globalToast.setAttribute('aria-hidden', 'false');
    clearTimeout(setMessage.timer);
    setMessage.timer = setTimeout(() => {
      globalToast.classList.add('hidden');
      globalToast.setAttribute('aria-hidden', 'true');
    }, 3800);
  }
}

function apiProblem(error, fallback = 'Something went wrong. Please try again.') {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return 'The café API server is unreachable. Start the server with npm run dev.';
  return fallback;
}

function syncHeaderState() {
  const header = document.querySelector('#lux-header');
  if (!header) return;
  const isOverlayOpen = document.body.classList.contains('platform-open');
  const scrolled = window.scrollY > 48;
  header.classList.toggle('is-solid', isOverlayOpen || scrolled);

  const route = parseRoute().name;
  header.querySelectorAll('.lux-nav-link[data-platform-route]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.platformRoute === route);
  });
}

function openMobileDrawer() {
  const drawer = document.querySelector('#mobile-drawer');
  const btn = document.querySelector('.lux-mobile-toggle');
  if (!drawer) return;
  drawer.classList.remove('hidden');
  drawer.setAttribute('aria-hidden', 'false');
  btn?.setAttribute('aria-expanded', 'true');
}

function closeMobileDrawer() {
  const drawer = document.querySelector('#mobile-drawer');
  const btn = document.querySelector('.lux-mobile-toggle');
  if (!drawer) return;
  drawer.classList.add('hidden');
  drawer.setAttribute('aria-hidden', 'true');
  btn?.setAttribute('aria-expanded', 'false');
}

function syncBrandMetadata() {
  const s = state.settings;
  const wordmark = document.querySelector('#brand-wordmark');
  const curtainBrand = document.querySelector('#curtain-brand');
  const topAccount = document.querySelector('#topbar-account-btn');
  const drawerAccount = document.querySelector('#drawer-account-btn');
  const topOps = document.querySelector('#topbar-ops-btn');
  const drawerOps = document.querySelector('#drawer-ops-btn');
  const heroHeadline = document.querySelector('#hero-headline');
  const heroCopy = document.querySelector('#hero-copy');
  const drawerNote = document.querySelector('#drawer-brand-note');

  const isStaff = state.user && ['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'].includes(state.user.role);
  if (topAccount) topAccount.textContent = state.user ? (state.user.displayName || 'Account') : 'Account';
  if (drawerAccount) drawerAccount.textContent = state.user ? `Account (${state.user.displayName || state.user.role})` : 'Account & Loyalty';
  topOps?.classList.toggle('hidden', !isStaff);
  drawerOps?.classList.toggle('hidden', !isStaff);

  if (!s) return;
  if (s.businessName) {
    document.title = s.tagline ? `${s.businessName} — ${s.tagline}` : s.businessName;
    if (wordmark) wordmark.textContent = s.businessName;
    if (curtainBrand) curtainBrand.textContent = s.businessName;
    if (drawerNote) drawerNote.textContent = s.address || s.businessName;
    if (heroHeadline && s.tagline) heroHeadline.innerHTML = `${escapeHTML(s.tagline)}`;
    if (heroCopy && s.brandStory) heroCopy.textContent = s.brandStory.slice(0, 140);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CafeOrCoffeeShop',
      name: s.businessName,
      ...(s.address ? { address: s.address } : {}),
      ...(s.contactPhone ? { telephone: s.contactPhone } : {}),
      ...(s.contactEmail ? { email: s.contactEmail } : {}),
      ...(s.reservationHours ? { openingHours: `${s.reservationHours.opensAt}-${s.reservationHours.closesAt}` } : {}),
      ...(state.feedback?.meta?.count > 0 && state.feedback?.meta?.average ? {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: state.feedback.meta.average,
          reviewCount: state.feedback.meta.count,
        },
      } : {}),
    };
    const script = document.querySelector('#cafe-jsonld');
    if (script) script.textContent = JSON.stringify(jsonLd);
  } else {
    document.title = 'ORÉNZA — An Immersive Hospitality Experience';
    if (wordmark) wordmark.textContent = 'ORÉNZA';
  }
}

async function loadCatalog({ force = false } = {}) {
  if (catalogRequest && !force) return catalogRequest;
  state.menuLoading = true;
  catalogRequest = Promise.all([
    api.settings(),
    api.categories(),
    api.menuItems('includeUnavailable=true'),
    api.menuItems('bestSellers=true').catch(() => ({ data: [] })),
    api.publicCoupons().catch(() => ({ data: [] })),
    api.publicFeedback().catch(() => ({ data: [], meta: { count: 0, average: null } })),
  ]).then(([settingsPayload, catPayload, itemsPayload, bestPayload, couponsPayload, feedbackPayload]) => {
    state.settings = value(settingsPayload, 'data', 'settings') || settingsPayload;
    state.categories = list(catPayload, 'data', 'categories');
    state.items = list(itemsPayload, 'data', 'items');
    state.bestSellers = list(bestPayload, 'data', 'items');
    state.publicCoupons = list(couponsPayload, 'data');
    state.feedback = { items: list(feedbackPayload, 'data'), meta: feedbackPayload?.meta || { count: 0, average: null } };
    state.menuLoading = false;
    catalogRequest = null;
    syncBrandMetadata();
    renderEditorialHome();
    return state.items;
  }).catch((error) => {
    state.menuLoading = false;
    catalogRequest = null;
    throw error;
  });
  return catalogRequest;
}

async function hydrateUser() {
  if (!api.token) { syncBrandMetadata(); return null; }
  try {
    const payload = await api.me();
    state.user = value(payload, 'data', 'user') || payload;
    syncBrandMetadata();
    return state.user;
  } catch {
    api.setToken('');
    state.user = null;
    syncBrandMetadata();
    return null;
  }
}

async function loadAccountSummary() {
  if (!state.user) return;
  try {
    const response = await api.accountSummary();
    state.accountSummary = value(response, 'data', 'summary') || response;
    if (['account', 'cart', 'checkout'].includes(parseRoute().name)) render();
  } catch (error) {
    setMessage(apiProblem(error), 'error');
  }
}

function cartPayload() {
  return state.cart.map((line) => ({
    menuItemId: line.productId,
    quantity: Number(line.quantity),
    variantId: line.variantId || undefined,
    addonIds: line.addonIds || [],
    specialInstruction: line.instructions || undefined,
  }));
}

async function updateQuote({ renderAfter = true } = {}) {
  if (!state.cart.length) {
    state.quote = null;
    return null;
  }
  const modes = state.settings?.fulfilmentMethods || [];
  const fulfilmentMethod = state.checkoutFulfilment || (state.tableContext && modes.includes('dine_in') ? 'dine_in' : modes[0]);
  const request = api.quote({
    items: cartPayload(),
    couponCode: state.couponCode || undefined,
    redeemPoints: state.redeemPoints || undefined,
    fulfilmentMethod,
  }).then((payload) => {
    if (request !== quoteRequest) return null;
    state.quote = value(payload, 'data', 'quote') || payload;
    quoteRequest = null;
    if (renderAfter) render();
    return state.quote;
  }).catch((error) => {
    if (request === quoteRequest) {
      state.quote = { error: apiProblem(error) };
      quoteRequest = null;
      if (renderAfter) render();
    }
    return null;
  });
  quoteRequest = request;
  return request;
}

function renderEditorialHome() {
  const host = document.querySelector('#home-editorial');
  if (!host) return;
  host.innerHTML = renderHomeEditorial({
    settings: state.settings,
    items: state.items,
    bestSellers: state.bestSellers,
    publicCoupons: state.publicCoupons,
    feedback: state.feedback,
  });
  initEditorialMotion();
}

function shell(content, { wide = false } = {}) {
  return `
    <section class="platform-shell ${wide ? 'is-wide' : ''}">
      <main class="platform-main" id="main-content">${content}</main>
      <div id="platform-live" aria-live="polite">${state.message ? `<div class="platform-toast ${state.message.tone}">${escapeHTML(state.message.text)}</div>` : ''}</div>
    </section>
  `;
}

function serviceUnavailable(error) {
  return `<section class="platform-notice platform-empty"><span class="section-index">SERVICE</span><h1 class="ed-display">Unable to reach the café API.</h1><p>${escapeHTML(apiProblem(error))}</p><button class="lux-btn-dark" data-action="retry-catalog">Retry <span>→</span></button></section>`;
}

function render() {
  persistCart();
  const route = parseRoute();
  const page = route.name;

  if (page === 'home') {
    stopAdminRealtime();
    document.body.classList.remove('platform-open');
    document.querySelector('#experience-shell')?.removeAttribute('inert');
    threeAppRef?.setPlatformActive?.(false);
    platform.innerHTML = '';
    syncHeaderState();
    return;
  }

  document.body.classList.add('platform-open');
  document.querySelector('#experience-shell')?.setAttribute('inert', '');
  threeAppRef?.setPlatformActive?.(true);
  syncHeaderState();

  if (page === 'story') {
    platform.innerHTML = shell(renderHomeEditorial({
      settings: state.settings,
      items: state.items,
      bestSellers: state.bestSellers,
      publicCoupons: state.publicCoupons,
      feedback: state.feedback,
    }), { wide: true });
    initEditorialMotion(platform.querySelector('.editorial-home'));
    return;
  }

  if (!state.settings && !state.menuLoading && !['admin', 'kitchen', 'qr'].includes(page)) {
    platform.innerHTML = shell('<div class="platform-loading"><i></i><p>Connecting…</p></div>');
    loadCatalog().then(() => { render(); updateQuote({ renderAfter: false }); }).catch((err) => {
      platform.innerHTML = shell(serviceUnavailable(err));
    });
    return;
  }

  try {
    if (page === 'menu') platform.innerHTML = shell(renderMenu(state, route), { wide: true });
    else if (page === 'product') platform.innerHTML = shell(renderProduct(state, route));
    else if (page === 'cart') platform.innerHTML = shell(renderCart(state));
    else if (page === 'checkout') platform.innerHTML = shell(renderCheckout(state));
    else if (page === 'order-confirmation') platform.innerHTML = shell(renderOrderConfirmation(state, route));
    else if (page === 'reserve') platform.innerHTML = shell(renderReserve(state, route));
    else if (page === 'reservation-lookup') platform.innerHTML = shell(renderReservationLookup(state));
    else if (page === 'account') platform.innerHTML = shell(renderAccount(state), { wide: true });
    else if (page === 'verify-email') platform.innerHTML = shell(renderVerifyEmail(route));
    else if (page === 'reset-password') platform.innerHTML = shell(renderResetPassword(route));
    else if (page === 'admin') {
      if (!adminViews) {
        platform.innerHTML = shell('<div class="platform-loading"><i></i><p>Loading operations console…</p></div>', { wide: true });
        ensureAdminViews().then(render);
        return;
      }
      platform.innerHTML = shell(adminViews.renderAdmin(state, route), { wide: true });
    } else if (page === 'kitchen') {
      if (!adminViews) {
        platform.innerHTML = shell('<div class="platform-loading"><i></i><p>Loading kitchen display…</p></div>', { wide: true });
        ensureAdminViews().then(render);
        return;
      }
      platform.innerHTML = shell(adminViews.renderKitchen(state), { wide: true });
    } else if (page === 'qr') {
      platform.innerHTML = shell('<div class="platform-loading"><i></i><p>Verifying table QR…</p></div>');
    } else {
      platform.innerHTML = shell('<section class="platform-empty"><h1 class="ed-display">Page not found.</h1><button class="lux-btn-dark" data-platform-route="menu">Browse Catalogue <span>→</span></button></section>');
    }
  } catch (err) {
    platform.innerHTML = shell(serviceUnavailable(err));
  }
}

async function handleQrRoute(token) {
  if (!token) {
    setMessage('A valid table QR token is required.', 'error');
    go('menu');
    return;
  }
  try {
    const payload = await api.qrMenu(token);
    const data = value(payload, 'data') || payload;
    state.tableContext = data.table || null;
    state.qrToken = token;
    state.qrOrderingEnabled = Boolean(data.orderingEnabled);
    sessionStorage.setItem('cafe-qr-token', token);
    if (Array.isArray(data.menu)) state.items = data.menu;
    if (!state.settings) await loadCatalog().catch(() => { });
    setMessage(`Loaded menu for ${data.table?.label || 'your table'}.`, 'success');
    go('menu');
  } catch (err) {
    state.tableContext = null;
    state.qrToken = null;
    sessionStorage.removeItem('cafe-qr-token');
    setMessage(apiProblem(err, 'QR token is invalid or expired.'), 'error');
    go('menu');
  }
}

async function openProduct(id) {
  state.selectedProduct = state.items.find((i) => i.id === id) || null;
  go('product', { id });
  try {
    const payload = await api.menuItem(id);
    state.selectedProduct = value(payload, 'data') || payload;
    render();
  } catch (err) {
    setMessage(apiProblem(err), 'error');
  }
}

function recomputeProductPreview(form) {
  const base = Number(form.dataset.basePrice || 0);
  const selectedVariant = form.querySelector('input[name="variantId"]:checked');
  const variantDelta = Number(selectedVariant?.dataset.delta || 0);
  const addonDelta = [...form.querySelectorAll('input[name="addonIds"]:checked')].reduce((sum, el) => sum + Number(el.dataset.delta || 0), 0);
  const qty = Math.max(1, Number(form.querySelector('input[name="quantity"]')?.value || 1));
  const priceEl = document.querySelector('#live-product-price');
  if (priceEl) priceEl.textContent = `${money((base + variantDelta + addonDelta) * qty, state.settings?.currency)} (${qty}×)`;
}

function addLine(line) {
  const sig = cartSignature(line);
  const existing = state.cart.find((entry) => cartSignature(entry) === sig);
  if (existing) existing.quantity += line.quantity;
  else state.cart.push({ ...line, key: uniqueKey() });
  setCart(state.cart);
  updateQuote({ renderAfter: false });
  const item = state.items.find((i) => i.id === line.productId);
  setMessage(`${item?.name || 'Item'} added to bag.`, 'success');
  render();
}

async function launchRazorpayCheckout(order) {
  const intentRes = await api.createPaymentIntent(order.id);
  const intent = intentRes.data;
  await loadRazorpayScript();
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: intent.keyId,
      amount: intent.amountMinor,
      currency: intent.currency,
      name: state.settings?.businessName || 'Café Order',
      description: `Order ${intent.reference}`,
      order_id: intent.providerOrderId,
      prefill: { name: order.customer_name, email: order.customer_email || '', contact: order.customer_phone || '' },
      handler: async (response) => {
        try {
          const verified = await api.verifyPayment(order.id, response);
          resolve(verified.data);
        } catch (err) { reject(err); }
      },
      modal: { ondismiss: () => reject(new Error('Payment closed before completion. Retry from your order folio.')) },
    });
    rzp.open();
  });
}

async function submitCheckout(form) {
  if (!state.quote || state.quote.error) return;
  const fd = new FormData(form);
  const fulfilmentMethod = fd.get('fulfilmentMethod');
  const paymentMethod = fd.get('paymentMethod');

  const payload = {
    customerName: fd.get('customerName'),
    customerPhone: fd.get('phone'),
    customerEmail: fd.get('email') || undefined,
    fulfilmentMethod,
    requestedTime: fd.get('requestedTime') || undefined,
    specialInstruction: fd.get('note') || undefined,
    paymentMethod,
    couponCode: state.couponCode || undefined,
    redeemPoints: state.redeemPoints || undefined,
    items: cartPayload(),
  };

  if (fulfilmentMethod === 'dine_in') {
    if (state.qrToken && state.tableContext) payload.tableToken = state.qrToken;
    else payload.tableId = fd.get('tableId') || undefined;
  }
  if (fulfilmentMethod === 'delivery') {
    const savedAddressId = fd.get('savedAddressId');
    if (savedAddressId) payload.savedAddressId = savedAddressId;
    else {
      payload.deliveryAddress = {
        line1: fd.get('deliveryLine1'),
        line2: fd.get('deliveryLine2') || undefined,
        city: fd.get('deliveryCity'),
        postalCode: fd.get('deliveryPostalCode'),
        instructions: fd.get('deliveryInstructions') || undefined,
      };
    }
  }

  try {
    const response = await api.createOrder(payload, uniqueKey());
    let order = value(response, 'data', 'order') || response;
    setCart([]);
    state.quote = null;
    state.couponCode = '';
    state.redeemPoints = 0;
    sessionStorage.removeItem('cafe-coupon-code');

    if (paymentMethod === 'online') {
      try {
        order = await launchRazorpayCheckout(order);
        setMessage('Payment verified and order confirmed.', 'success');
      } catch (payErr) {
        setMessage(apiProblem(payErr, payErr.message), 'error');
      }
    } else {
      setMessage(`Order ${order.reference} recorded. Staff confirms counter payment.`, 'success');
    }

    state.lastOrder = order;
    if (state.user) loadAccountSummary();
    go('order-confirmation', { id: order.id });
  } catch (err) {
    setMessage(apiProblem(err), 'error');
    render();
  }
}

async function checkAvailability(form) {
  const fd = new FormData(form);
  try {
    const draft = { date: fd.get('date'), time: fd.get('time'), guests: fd.get('guests') };
    const availability = await api.reservationAvailability({ date: draft.date, time: draft.time, guests: Number(draft.guests) });
    state.reservationAvailability = list(availability, 'data', 'availability');
    state.reservationDraft = draft;
    render();
  } catch (err) {
    setMessage(apiProblem(err), 'error');
  }
}

async function createReservation() {
  const form = platform.querySelector('[data-form="check-availability"]');
  if (!form) return;
  const fd = new FormData(form);
  const tableId = fd.get('tableId');
  if (!tableId) { setMessage('Select an available table first.', 'error'); return; }
  try {
    const response = await api.createReservation({
      date: fd.get('date'),
      time: fd.get('time'),
      guests: Number(fd.get('guests')),
      tableId,
      customerName: fd.get('customerName'),
      customerPhone: fd.get('customerPhone'),
      customerEmail: fd.get('customerEmail') || undefined,
      specialRequest: fd.get('specialRequest') || undefined,
    });
    const reservation = value(response, 'data', 'reservation') || response;
    state.lastReservation = reservation;
    state.reservationAvailability = null;
    setMessage(response?.meta?.message || 'Reservation saved.', 'success');
    if (state.user) loadAccountSummary();
    render();
  } catch (err) {
    setMessage(apiProblem(err), 'error');
  }
}

async function authenticate(form, kind) {
  const fd = new FormData(form);
  try {
    const response = kind === 'login'
      ? await api.login({ email: fd.get('email'), password: fd.get('password') })
      : await api.register({ displayName: fd.get('name'), email: fd.get('email'), phone: fd.get('phone') || undefined, password: fd.get('password') });
    const session = value(response, 'data') || response;
    if (!session.token) throw new Error('Missing session token.');
    api.setToken(session.token);
    state.user = session.user || await hydrateUser();
    const devTok = response?.meta?.devVerificationToken;
    setMessage(devTok ? `Registered. Dev verification token: ${devTok}` : (kind === 'login' ? 'Signed in.' : 'Account created.'), 'success');
    if (['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'].includes(state.user?.role)) {
      go('admin');
      loadAdmin();
    } else {
      go('account');
      loadAccountSummary();
    }
  } catch (err) {
    setMessage(apiProblem(err, 'Authentication failed.'), 'error');
  }
}

const hasPerm = (perm) => Array.isArray(state.user?.permissions) && state.user.permissions.includes(perm);

async function loadAdmin() {
  if (!state.user) return;
  const rangeParams = new URLSearchParams();
  if (state.adminDateFrom) rangeParams.set('from', state.adminDateFrom);
  if (state.adminDateTo) rangeParams.set('to', state.adminDateTo);
  const rangeStr = rangeParams.toString();

  const orderParams = new URLSearchParams();
  if (state.adminOrderStatus && state.adminOrderStatus !== 'all') orderParams.set('status', state.adminOrderStatus);
  if (state.adminOrderSearch) orderParams.set('q', state.adminOrderSearch);

  const resParams = new URLSearchParams();
  if (state.adminResDate) resParams.set('date', state.adminResDate);

  const tasks = [];
  if (hasPerm('dashboard.read')) {
    tasks.push(api.adminDashboard(rangeStr).then((r) => { state.dashboard = r.data; }));
    tasks.push(api.adminAuditLogs().then((r) => { state.adminAuditLogs = r.data; }));
  }
  if (hasPerm('orders.read')) tasks.push(api.adminOrders(orderParams.toString()).then((r) => { state.adminOrders = r.data; }));
  if (hasPerm('reservations.read')) tasks.push(api.adminReservations(resParams.toString()).then((r) => { state.adminReservations = r.data; }));
  if (hasPerm('tables.read')) tasks.push(api.adminTables().then((r) => { state.adminTables = r.data; }));
  if (hasPerm('menu.read')) tasks.push(api.adminMenu().then((r) => { state.adminMenu = r.data; }));
  if (hasPerm('inventory.read')) {
    tasks.push(api.adminInventory().then((r) => { state.adminInventory = r.data; }));
    tasks.push(api.adminSuppliers().then((r) => { state.adminSuppliers = r.data; }));
    tasks.push(api.adminPurchases().then((r) => { state.adminPurchases = r.data; }));
    tasks.push(api.inventoryMovements().then((r) => { state.adminMovements = r.data; }));
  }
  if (hasPerm('coupons.manage')) tasks.push(api.adminCoupons().then((r) => { state.adminCoupons = r.data; }));
  if (hasPerm('loyalty.manage')) tasks.push(api.adminRewards().then((r) => { state.adminRewards = r.data; }));
  if (hasPerm('feedback.moderate')) tasks.push(api.adminFeedback().then((r) => { state.adminFeedback = r.data; }));
  if (hasPerm('staff.read')) tasks.push(api.adminStaff().then((r) => { state.adminStaff = r.data; }));
  if (hasPerm('settings.manage')) tasks.push(api.adminSettings().then((r) => { state.adminSettings = r.data; }));
  if (hasPerm('reports.read')) tasks.push(api.adminReports(rangeStr).then((r) => { state.adminReports = r.data; }));

  try {
    await Promise.all(tasks);
    render();
  } catch (err) {
    setMessage(apiProblem(err), 'error');
    render();
  }
}

function startAdminRealtime() {
  if (sseCleanup || !state.user) return;
  if (!hasPerm('orders.read') && !hasPerm('reservations.read')) return;

  sseCleanup = api.subscribeAdminEvents(
    (eventName) => {
      if (eventName === 'connected') { state.sseConnected = true; render(); return; }
      if (['order.created', 'order.updated', 'reservation.updated'].includes(eventName)) loadAdmin();
    },
    () => { state.sseConnected = false; render(); },
  );
  pollTimer = setInterval(() => {
    const page = parseRoute().name;
    if (['kitchen', 'admin'].includes(page)) loadAdmin();
  }, 12_000);
}

function stopAdminRealtime() {
  if (sseCleanup) { sseCleanup(); sseCleanup = null; }
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  state.sseConnected = false;
}

async function ensureCheckoutTables() {
  if (!state.settings?.features?.reservations) return;
  try {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const hrs = state.settings.reservationHours;
    if (!hrs) return;
    const res = await api.reservationAvailability({ date: tomorrow, time: hrs.opensAt, guests: 1 });
    state.publicTables = res.data || [];
    if (parseRoute().name === 'checkout') render();
  } catch { /* non-fatal */ }
}

async function handleAction(action, target) {
  if (action === 'toggle-mobile-nav') {
    const drawer = document.querySelector('#mobile-drawer');
    if (drawer?.classList.contains('hidden')) openMobileDrawer(); else closeMobileDrawer();
    return;
  }
  if (action === 'close-mobile-nav') { closeMobileDrawer(); return; }
  if (action === 'enter-3d-walk') { closeMobileDrawer(); go('home'); window.app?.skip?.(); return; }
  if (action === 'retry-catalog') { state.settings = null; await loadCatalog({ force: true }).then(render).catch((e) => { setMessage(apiProblem(e), 'error'); render(); }); return; }
  if (action === 'open-product') return openProduct(target.dataset.productId);
  if (action === 'quick-add') return addLine({ productId: target.dataset.productId, quantity: 1, addonIds: [] });
  if (action === 'apply-offer') {
    state.couponCode = target.dataset.couponCode;
    sessionStorage.setItem('cafe-coupon-code', state.couponCode);
    setMessage(`Privilege ${state.couponCode} applied.`, 'success');
    go('cart');
    updateQuote();
    return;
  }
  if (action === 'clear-qr-table') {
    state.tableContext = null; state.qrToken = null; sessionStorage.removeItem('cafe-qr-token');
    setMessage('Exited table QR mode.'); render(); return;
  }
  if (action === 'filter-category') {
    const r = parseRoute();
    return go('menu', { category: target.dataset.category, q: r.params.get('q'), dietary: r.params.get('dietary'), sort: r.params.get('sort'), showUnavailable: r.params.get('showUnavailable') });
  }
  if (action === 'cart-increase' || action === 'cart-decrease' || action === 'cart-remove') {
    const line = state.cart.find((l) => l.key === target.dataset.lineKey);
    if (!line) return;
    if (action === 'cart-increase') line.quantity += 1;
    if (action === 'cart-decrease') line.quantity -= 1;
    if (action === 'cart-remove') line.quantity = 0;
    setCart(state.cart);
    updateQuote();
    render();
    return;
  }
  if (action === 'clear-coupon') { state.couponCode = ''; sessionStorage.removeItem('cafe-coupon-code'); updateQuote(); return; }
  if (action === 'refresh-order') {
    try { const r = await api.order(target.dataset.orderId); state.lastOrder = r.data; render(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'view-order') {
    try { const r = await api.order(target.dataset.orderId); state.lastOrder = r.data; go('order-confirmation', { id: r.data.id }); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'retry-online-payment') {
    try {
      const r = await api.order(target.dataset.orderId);
      state.lastOrder = await launchRazorpayCheckout(r.data);
      setMessage('Payment verified.', 'success');
      render();
    } catch (e) { setMessage(apiProblem(e, e.message), 'error'); }
    return;
  }
  if (action === 'cancel-customer-order') {
    try {
      const r = await api.cancelCustomerOrder(target.dataset.orderId, 'Cancelled by customer');
      state.lastOrder = r.data;
      setMessage('Order cancelled.', 'success');
      loadAccountSummary();
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'choose-table') {
    const form = platform.querySelector('[data-form="check-availability"]');
    form.elements.tableId.value = target.dataset.tableId;
    platform.querySelectorAll('.slot-button').forEach((b) => b.classList.toggle('is-selected', b === target));
    return;
  }
  if (action === 'create-reservation') return createReservation();
  if (action === 'new-reservation') { state.lastReservation = null; render(); return; }
  if (action === 'download-reservation-ics') {
    if (state.lastReservation) {
      downloadCalendarIcs({
        reference: state.lastReservation.reference,
        tableLabel: state.lastReservation.tableId,
        date: state.lastReservation.serviceDate,
        time: state.lastReservation.serviceTime,
        businessName: state.settings?.businessName,
      });
    }
    return;
  }
  if (action === 'cancel-lookup-reservation' || action === 'cancel-account-reservation') {
    const ref = target.dataset.ref;
    const phone = action === 'cancel-lookup-reservation' ? platform.querySelector('[data-form="lookup-reservation"] input[name="phone"]')?.value : '';
    try {
      await api.cancelReservation(ref, { customerPhone: phone || state.user?.phone || '' });
      setMessage('Reservation cancelled.', 'success');
      if (action === 'cancel-lookup-reservation') state.lookupReservationResult = { ...state.lookupReservationResult, status: 'cancelled' };
      else await loadAccountSummary();
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'toggle-forgot-password') { state.showForgotPassword = !state.showForgotPassword; render(); return; }
  if (action === 'resend-verification') {
    try {
      const r = await api.resendVerification();
      const tok = r.meta?.devVerificationToken;
      setMessage(tok ? `Dev verification token: ${tok}` : r.meta?.message, 'success');
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'redeem-reward') {
    try {
      const r = await api.redeemLoyaltyReward(target.dataset.rewardId);
      state.couponCode = r.data.voucherCode;
      sessionStorage.setItem('cafe-coupon-code', state.couponCode);
      setMessage(`Voucher ${r.data.voucherCode} saved to your bag.`, 'success');
      await loadAccountSummary();
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'open-feedback-form') { state.feedbackOrder = { id: target.dataset.orderId, ref: target.dataset.ref }; render(); return; }
  if (action === 'close-feedback-form') { state.feedbackOrder = null; render(); return; }
  if (action === 'delete-address') {
    try { await api.deleteAddress(target.dataset.addressId); setMessage('Address removed.'); await loadAccountSummary(); render(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'logout') {
    try { await api.logout(); } catch { /* ignore */ }
    api.setToken(''); state.user = null; state.accountSummary = null; state.dashboard = null;
    stopAdminRealtime(); syncBrandMetadata(); setMessage('Signed out.'); go('home'); return;
  }
  if (action === 'admin-tab') { state.adminTab = target.dataset.tab; go('admin', { tab: state.adminTab }); return; }
  if (action === 'refresh-admin') return loadAdmin();
  if (action === 'kitchen-filter') { state.kitchenFilter = target.dataset.status; render(); return; }
  if (action === 'select-admin-order') { state.selectedAdminOrderId = target.dataset.orderId; render(); return; }
  if (action === 'confirm-cash') {
    try { await api.confirmCashPayment(target.dataset.orderId); setMessage('Cash payment confirmed.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'advance-order') {
    try {
      await api.updateOrderStatus(target.dataset.orderId, target.dataset.next, '', target.dataset.expected);
      setMessage(`Order moved to ${target.dataset.next}.`, 'success');
      await loadAdmin();
    } catch (e) { setMessage(apiProblem(e), 'error'); await loadAdmin(); }
    return;
  }
  if (action === 'reject-order') {
    const reason = window.prompt('Reason for rejecting / cancelling this order:');
    if (!reason) return;
    try { await api.updateOrderStatus(target.dataset.orderId, 'cancelled', reason); setMessage('Order cancelled.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'new-menu-item') { state.editingMenuItem = { available: true, featured: false, variants: [], addons: [] }; render(); return; }
  if (action === 'edit-menu-item') { state.editingMenuItem = state.adminMenu?.items.find((i) => i.id === target.dataset.itemId) || null; render(); return; }
  if (action === 'close-menu-editor') { state.editingMenuItem = null; render(); return; }
  if (action === 'edit-recipe') { state.editingRecipeItem = state.adminMenu?.items.find((i) => i.id === target.dataset.itemId) || null; render(); return; }
  if (action === 'close-recipe-editor') { state.editingRecipeItem = null; render(); return; }
  if (action === 'deactivate-category') {
    try { await api.deleteCategory(target.dataset.categoryId); setMessage('Category disabled.'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'archive-menu-item') {
    try { await api.archiveMenuItem(target.dataset.itemId); state.editingMenuItem = null; setMessage('Item archived.'); await loadAdmin(); await loadCatalog({ force: true }); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'toggle-item-availability') {
    const item = state.adminMenu?.items.find((i) => i.id === target.dataset.itemId);
    if (!item) return;
    try {
      await api.upsertMenuItem({ ...item, available: target.dataset.available === '1' });
      setMessage('Availability updated.', 'success');
      await loadAdmin(); await loadCatalog({ force: true });
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'inventory-adjust' || action === 'inventory-waste') {
    const amount = window.prompt(action === 'inventory-waste' ? 'Enter wasted quantity (milliunits):' : 'Enter stock adjustment (+/- milliunits):');
    if (amount == null) return;
    const reason = window.prompt('Reason:') || (action === 'inventory-waste' ? 'Waste / spoilage' : 'Manual adjustment');
    try {
      if (action === 'inventory-waste') await api.wasteInventory(target.dataset.inventoryId, Number(amount), reason);
      else await api.adjustInventory(target.dataset.inventoryId, Number(amount), reason);
      setMessage('Stock movement recorded.', 'success');
      await loadAdmin();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'clear-res-date') { state.adminResDate = ''; await loadAdmin(); return; }
  if (action === 'generate-qr') {
    try {
      const res = await api.createQrToken(target.dataset.tableId);
      const data = res.data;
      const url = `${location.origin}${location.pathname}#qr?token=${encodeURIComponent(data.token)}`;
      const svg = await generateQrSvg(url);
      state.qrPreview = { table: data.table, url, svg };
      setMessage('Signed QR code generated.', 'success');
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'revoke-qr') {
    try { await api.revokeQrTokens(target.dataset.tableId); state.qrPreview = null; setMessage('Previous QR codes revoked.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'copy-qr-url') { navigator.clipboard?.writeText(target.dataset.url); setMessage('QR link copied.', 'success'); return; }
  if (action === 'print-qr-card') { window.print(); return; }
  if (action === 'moderate-feedback') {
    try { await api.moderateFeedback(target.dataset.feedbackId, target.dataset.status); setMessage(`Review marked ${target.dataset.status}.`, 'success'); await loadAdmin(); await loadCatalog({ force: true }); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'toggle-staff-disable') {
    try { await api.updateStaff(target.dataset.userId, { disabled: target.dataset.disabled === '1' }); setMessage('Staff status updated.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
    return;
  }
  if (action === 'export-reports') {
    const fmt = target.dataset.format || 'csv';
    const qp = new URLSearchParams({ format: fmt });
    if (state.adminDateFrom) qp.set('from', state.adminDateFrom);
    if (state.adminDateTo) qp.set('to', state.adminDateTo);
    try { await api.downloadFile(`/admin/reports/export?${qp}`, `cafe-reports.${fmt}`); setMessage(`Exported ${fmt.toUpperCase()}.`, 'success'); } catch (e) { setMessage(apiProblem(e), 'error'); }
  }
}

document.addEventListener('click', (event) => {
  const routeBtn = event.target.closest('[data-platform-route]');
  if (routeBtn) {
    event.preventDefault();
    const route = routeBtn.dataset.platformRoute;
    const params = Object.fromEntries([...routeBtn.attributes].filter((a) => a.name.startsWith('data-param-')).map((a) => [a.name.slice(11), a.value]));
    go(route, params);
    return;
  }
  const actionEl = event.target.closest('[data-action]');
  if (actionEl && (platform.contains(actionEl) || actionEl.closest('#home-editorial') || actionEl.closest('#lux-header') || actionEl.closest('#mobile-drawer'))) {
    if (actionEl.tagName === 'SELECT' || actionEl.tagName === 'INPUT') return;
    event.preventDefault();
    handleAction(actionEl.dataset.action, actionEl);
  }
});

document.addEventListener('change', async (event) => {
  const target = event.target;
  if (!platform.contains(target)) return;

  const productForm = target.closest('[data-form="add-product"]');
  if (productForm) recomputeProductPreview(productForm);

  if (target.dataset.action === 'filter-dietary' || target.dataset.action === 'sort-menu' || target.dataset.action === 'toggle-unavailable') {
    const r = parseRoute();
    go('menu', {
      category: r.params.get('category') || undefined,
      q: r.params.get('q') || undefined,
      dietary: target.dataset.action === 'filter-dietary' ? (target.value || undefined) : (r.params.get('dietary') || undefined),
      sort: target.dataset.action === 'sort-menu' ? (target.value || undefined) : (r.params.get('sort') || undefined),
      showUnavailable: target.dataset.action === 'toggle-unavailable' ? (target.checked ? '1' : '0') : (r.params.get('showUnavailable') || undefined),
    });
  }
  if (target.dataset.action === 'cart-variant') {
    const line = state.cart.find((l) => l.key === target.dataset.lineKey);
    if (line) { line.variantId = target.value; setCart(state.cart); updateQuote(); render(); }
  }
  if (target.dataset.action === 'checkout-fulfilment') {
    state.checkoutFulfilment = target.value;
    updateQuote();
    render();
  }
  if (target.dataset.action === 'toggle-saved-address') {
    const fields = document.querySelector('#new-delivery-fields');
    if (fields) fields.style.display = target.value ? 'none' : '';
  }
  if (target.dataset.action === 'order-status') {
    try { await api.updateOrderStatus(target.dataset.orderId, target.value); setMessage('Order status updated.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); await loadAdmin(); }
  }
  if (target.dataset.action === 'reservation-status') {
    try { await api.updateReservationStatus(target.dataset.reservationId, target.value); setMessage('Reservation status updated.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); await loadAdmin(); }
  }
  if (target.dataset.action === 'assign-res-table') {
    try { await api.assignReservationTable(target.dataset.reservationId, target.value); setMessage('Table reassigned.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); await loadAdmin(); }
  }
  if (target.dataset.action === 'staff-role') {
    try { await api.updateStaff(target.dataset.userId, { role: target.value }); setMessage('Staff role updated.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); await loadAdmin(); }
  }
  if (target.dataset.action === 'upload-menu-image') {
    const file = target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadImage(reader.result);
        const urlInput = document.querySelector('#menu-image-url-input');
        if (urlInput) urlInput.value = res.data.url;
        setMessage('Image uploaded securely.', 'success');
      } catch (e) { setMessage(apiProblem(e), 'error'); }
    };
    reader.readAsDataURL(file);
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!platform.contains(form)) return;
  event.preventDefault();
  const kind = form.dataset.form;
  const fd = new FormData(form);

  if (kind === 'menu-search') {
    const r = parseRoute();
    go('menu', { category: r.params.get('category') || undefined, q: fd.get('q') || undefined, dietary: r.params.get('dietary') || undefined, sort: r.params.get('sort') || undefined });
  } else if (kind === 'add-product') {
    addLine({
      productId: fd.get('productId'),
      quantity: Math.max(1, Number(fd.get('quantity') || 1)),
      variantId: fd.get('variantId') || undefined,
      addonIds: fd.getAll('addonIds'),
      instructions: fd.get('instructions')?.trim() || undefined,
    });
  } else if (kind === 'apply-coupon') {
    state.couponCode = String(fd.get('couponCode') || '').trim().toUpperCase();
    sessionStorage.setItem('cafe-coupon-code', state.couponCode);
    await updateQuote();
  } else if (kind === 'apply-loyalty') {
    state.redeemPoints = Math.max(0, Number(fd.get('redeemPoints') || 0));
    await updateQuote();
  } else if (kind === 'checkout') {
    await submitCheckout(form);
  } else if (kind === 'check-availability') {
    await checkAvailability(form);
  } else if (kind === 'lookup-reservation') {
    try {
      const res = await api.lookupReservation(fd.get('reference'), fd.get('phone'));
      state.lookupReservationResult = res.data;
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'login' || kind === 'register') {
    await authenticate(form, kind);
  } else if (kind === 'forgot-password') {
    try {
      const r = await api.forgotPassword(fd.get('email'));
      state.devTokenNotice = r.meta?.devResetToken ? `Dev reset token: ${r.meta.devResetToken}` : r.meta?.message;
      setMessage(r.meta?.message || 'Reset requested.', 'success');
      render();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'verify-email') {
    try { await api.verifyEmail(fd.get('token')); await hydrateUser(); setMessage('Email verified!', 'success'); go('account'); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'reset-password') {
    try { await api.resetPassword(fd.get('token'), fd.get('password')); setMessage('Password updated. Please sign in.', 'success'); go('account'); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'update-profile') {
    try { const r = await api.updateProfile({ displayName: fd.get('displayName'), phone: fd.get('phone') }); state.user = r.data; setMessage('Profile updated.', 'success'); render(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'add-address') {
    try { await api.addAddress(Object.fromEntries(fd)); setMessage('Address saved.', 'success'); await loadAccountSummary(); render(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'delete-account') {
    try { await api.requestAccountDeletion(fd.get('password')); api.setToken(''); state.user = null; setMessage('Deletion request recorded.'); go('home'); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'submit-feedback') {
    try { await api.submitFeedback({ orderId: fd.get('orderId'), rating: Number(fd.get('rating')), comment: fd.get('comment') }); state.feedbackOrder = null; setMessage('Thank you! Review submitted for moderation.', 'success'); await loadAccountSummary(); render(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'dashboard-range' || kind === 'reports-range') {
    state.adminDateFrom = fd.get('from'); state.adminDateTo = fd.get('to'); await loadAdmin();
  } else if (kind === 'admin-order-filter') {
    state.adminOrderSearch = fd.get('q'); state.adminOrderStatus = fd.get('status'); await loadAdmin();
  } else if (kind === 'refund-order') {
    try { await api.refundOrder(fd.get('orderId'), Number(fd.get('amountMinor')), fd.get('reason')); setMessage('Refund processed.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'upsert-category') {
    try { await api.upsertCategory({ name: fd.get('name'), sortOrder: Number(fd.get('sortOrder') || 0) }); setMessage('Category saved.', 'success'); await loadAdmin(); await loadCatalog({ force: true }); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'save-menu-item') {
    try {
      const variants = JSON.parse(fd.get('variantsJson') || '[]');
      const addons = JSON.parse(fd.get('addonsJson') || '[]');
      await api.upsertMenuItem({
        id: fd.get('id') || undefined,
        name: fd.get('name'),
        categoryId: fd.get('categoryId'),
        priceMinor: Number(fd.get('priceMinor')),
        dietary: fd.get('dietary') || null,
        description: fd.get('description'),
        ingredients: fd.get('ingredients'),
        allergens: fd.get('allergens'),
        imageUrl: fd.get('imageUrl') || null,
        variants,
        addons,
        featured: form.querySelector('input[name="featured"]').checked,
        available: form.querySelector('input[name="available"]').checked,
      });
      state.editingMenuItem = null;
      setMessage('Menu item saved.', 'success');
      await loadAdmin(); await loadCatalog({ force: true });
    } catch (e) { setMessage(apiProblem(e, 'Invalid JSON or input error.'), 'error'); }
  } else if (kind === 'save-recipe') {
    try {
      const ingredients = JSON.parse(fd.get('recipeJson') || '[]');
      await api.updateRecipe(fd.get('menuItemId'), ingredients);
      state.editingRecipeItem = null;
      setMessage('Recipe saved.', 'success');
      await loadAdmin();
    } catch (e) { setMessage(apiProblem(e, 'Recipe JSON is invalid.'), 'error'); }
  } else if (kind === 'create-ingredient') {
    try { await api.upsertInventoryItem({ name: fd.get('name'), unit: fd.get('unit'), quantityMilliunits: Number(fd.get('quantityMilliunits')), reorderLevelMilliunits: Number(fd.get('reorderLevelMilliunits')) }); setMessage('Ingredient saved.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'create-supplier') {
    try { await api.upsertSupplier(Object.fromEntries(fd)); setMessage('Supplier saved.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'create-purchase') {
    try {
      await api.createPurchase({
        supplierId: fd.get('supplierId') || null,
        reference: fd.get('reference'),
        items: [{ inventoryItemId: fd.get('inventoryItemId'), quantityMilliunits: Number(fd.get('quantityMilliunits')), unitCostMinor: Number(fd.get('unitCostMinor')) }],
      });
      setMessage('Purchase recorded and stock increased.', 'success');
      await loadAdmin();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'admin-res-filter') {
    state.adminResDate = fd.get('date'); await loadAdmin();
  } else if (kind === 'upsert-table') {
    try {
      await api.upsertTable({
        label: fd.get('label'),
        zone: fd.get('zone'),
        seats: Number(fd.get('seats')),
        description: fd.get('description') || '',
        minimumSpendMinor: Number(fd.get('minimumSpendMinor') || 0),
        tableType: fd.get('tableType') || 'square4',
        sceneX: Number(fd.get('sceneX') || 0),
        sceneZ: Number(fd.get('sceneZ') || 0),
      });
      setMessage('Table saved and synced to 3D floor.', 'success');
      threeAppRef?.refreshAvailability?.({ silent: true });
      await loadAdmin();
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'upsert-coupon') {
    try {
      await api.upsertCoupon({
        code: fd.get('code'),
        kind: fd.get('kind'),
        amount: Number(fd.get('amount')),
        minimumSubtotalMinor: Number(fd.get('minimumSubtotalMinor') || 0),
        categoryId: fd.get('categoryId') || null,
        usageLimit: fd.get('usageLimit') ? Number(fd.get('usageLimit')) : null,
        description: fd.get('description'),
        firstOrderOnly: form.querySelector('input[name="firstOrderOnly"]').checked,
        featuredPublic: form.querySelector('input[name="featuredPublic"]').checked,
      });
      setMessage('Offer saved.', 'success');
      await loadAdmin(); await loadCatalog({ force: true });
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'upsert-reward') {
    try { await api.upsertReward({ title: fd.get('title'), pointsCost: Number(fd.get('pointsCost')), discountMinor: Number(fd.get('discountMinor')), description: fd.get('description') }); setMessage('Reward saved.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'create-staff') {
    try { await api.createStaff(Object.fromEntries(fd)); setMessage('Staff account created.', 'success'); await loadAdmin(); } catch (e) { setMessage(apiProblem(e), 'error'); }
  } else if (kind === 'save-settings') {
    try {
      const opensAt = fd.get('opensAt');
      const closesAt = fd.get('closesAt');
      await api.updateSettings({
        businessName: fd.get('businessName'),
        tagline: fd.get('tagline'),
        brandStory: fd.get('brandStory'),
        address: fd.get('address'),
        contactPhone: fd.get('contactPhone'),
        contactEmail: fd.get('contactEmail'),
        currency: fd.get('currency'),
        taxBasisPoints: Number(fd.get('taxBasisPoints')),
        pickupFeeMinor: Number(fd.get('pickupFeeMinor')),
        deliveryFeeMinor: Number(fd.get('deliveryFeeMinor')),
        loyaltyMinorUnitsPerPoint: Number(fd.get('loyaltyMinorUnitsPerPoint')),
        loyaltyPointValueMinor: Number(fd.get('loyaltyPointValueMinor')),
        fulfilmentMethods: fd.getAll('fulfilmentMethods'),
        customerRegistrationEnabled: form.querySelector('input[name="customerRegistrationEnabled"]').checked,
        guestCheckoutEnabled: form.querySelector('input[name="guestCheckoutEnabled"]').checked,
        cashPaymentsEnabled: form.querySelector('input[name="cashPaymentsEnabled"]').checked,
        qrOrderingEnabled: form.querySelector('input[name="qrOrderingEnabled"]').checked,
        reservationAutoConfirm: form.querySelector('input[name="reservationAutoConfirm"]').checked,
        reservationHours: opensAt && closesAt ? { opensAt, closesAt } : null,
      });
      setMessage('Store settings saved.', 'success');
      await loadAdmin(); await loadCatalog({ force: true });
    } catch (e) { setMessage(apiProblem(e), 'error'); }
  }
});

async function onRouteChange() {
  state.message = null;
  const route = parseRoute();
  render();

  if (route.name === 'qr') {
    await handleQrRoute(route.params.get('token'));
    return;
  }
  if (['admin', 'kitchen'].includes(route.name) && state.user) {
    startAdminRealtime();
    await loadAdmin();
  } else {
    stopAdminRealtime();
  }
  if (route.name === 'account' && state.user) await loadAccountSummary();
  if (route.name === 'checkout') {
    if (state.user && !state.accountSummary) await loadAccountSummary();
    await ensureCheckoutTables();
    await updateQuote();
  }
  if (route.name === 'cart') {
    if (state.user && !state.accountSummary) await loadAccountSummary();
    await updateQuote();
  }
  if (route.name === 'order-confirmation' && route.params.get('id') && (!state.lastOrder || state.lastOrder.id !== route.params.get('id'))) {
    if (state.user) api.order(route.params.get('id')).then((r) => { state.lastOrder = r.data; render(); }).catch(() => { });
  }
}

export function initCafePlatform({ threeApp = null } = {}) {
  threeAppRef = threeApp;
  window.cafePlatform = { go, refreshCatalog: () => loadCatalog({ force: true }).then(render) };
  persistCart();
  runOpeningReveal();
  Promise.all([hydrateUser(), loadCatalog().catch(() => null)]).then(async () => {
    if (state.qrToken && !state.tableContext) {
      api.qrMenu(state.qrToken).then((p) => { state.tableContext = p.data.table; state.qrOrderingEnabled = p.data.orderingEnabled; render(); }).catch(() => { });
    }
    syncHeaderState();
    await onRouteChange();
  });
}

window.addEventListener('scroll', syncHeaderState, { passive: true });
window.addEventListener('hashchange', onRouteChange);
