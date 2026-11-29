const configuredBase = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
const defaultBase = location.protocol === 'file:' ? 'http://127.0.0.1:8787/api' : '/api';

class ApiError extends Error {
  constructor(message, status, code = null, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class CafeApi {
  constructor() {
    this.base = configuredBase || defaultBase;
    this.token = localStorage.getItem('cafe-platform-token') || '';
    this.venueSession = this.#loadOrCreateVenueSession();
  }

  #loadOrCreateVenueSession() {
    try {
      const existing = localStorage.getItem('cafe-venue-session');
      if (existing) return existing;
      const generated = `vs-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem('cafe-venue-session', generated);
      return generated;
    } catch {
      return `vs-${Date.now().toString(36)}`;
    }
  }

  setToken(token) {
    this.token = token || '';
    if (this.token) localStorage.setItem('cafe-platform-token', this.token);
    else localStorage.removeItem('cafe-platform-token');
  }

  async request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (this.token) headers.set('Authorization', `Bearer ${this.token}`);
    const response = await fetch(`${this.base}${path}`, { ...options, headers });
    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('application/json') ? await response.json() : null;
    if (!response.ok) {
      throw new ApiError(
        body?.error?.message || body?.message || `Request failed (${response.status})`,
        response.status,
        body?.error?.code || null,
        body?.error?.fields || body,
      );
    }
    return body;
  }

  async downloadFile(path, filename) {
    const headers = new Headers();
    if (this.token) headers.set('Authorization', `Bearer ${this.token}`);
    const response = await fetch(`${this.base}${path}`, { headers });
    if (!response.ok) throw new ApiError(`Export failed (${response.status})`, response.status);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  #subscribeSseStream(path, headers, onEvent, onError) {
    const controller = new AbortController();
    let closed = false;

    (async () => {
      try {
        const res = await fetch(`${this.base}${path}`, {
          headers: { Accept: 'text/event-stream', ...headers },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`Stream error (${res.status})`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataRaw = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
            }
            if (dataRaw) {
              try { onEvent(eventName, JSON.parse(dataRaw)); } catch { /* ignore malformed heartbeat */ }
            }
          }
        }
      } catch (err) {
        if (!closed && err.name !== 'AbortError') onError?.(err);
      }
    })();

    return () => {
      closed = true;
      controller.abort();
    };
  }

  // Authenticated SSE stream using fetch ReadableStream so bearer token stays out of URLs.
  subscribeAdminEvents(onEvent, onError) {
    if (!this.token) return () => {};
    return this.#subscribeSseStream('/admin/events', { Authorization: `Bearer ${this.token}` }, onEvent, onError);
  }

  subscribeVenueEvents(onEvent, onError) {
    return this.#subscribeSseStream('/venue/events', {}, onEvent, onError);
  }

  // Public
  health() { return this.request('/health'); }
  settings() { return this.request('/settings'); }
  categories() { return this.request('/menu/categories'); }
  menuItems(query = '') { return this.request(`/menu/items${query ? `?${query}` : ''}`); }
  menuItem(id) { return this.request(`/menu/items/${encodeURIComponent(id)}`); }
  publicCoupons() { return this.request('/coupons/public'); }
  publicFeedback() { return this.request('/feedback'); }
  loyaltyRewards() { return this.request('/loyalty/rewards'); }
  quote(payload) { return this.request('/pricing/quote', { method: 'POST', body: JSON.stringify(payload) }); }
  venueAvailability({ date, time, guests }) {
    const q = new URLSearchParams({ date, time, guests: String(guests) });
    return this.request(`/venue/availability?${q.toString()}`, {
      headers: { 'X-Venue-Session': this.venueSession },
    });
  }
  holdSeat(payload) {
    return this.request('/reservations/hold', {
      method: 'POST',
      headers: { 'X-Venue-Session': this.venueSession },
      body: JSON.stringify({ ...payload, sessionToken: this.venueSession }),
    });
  }
  releaseHold(holdId) {
    if (!holdId) return Promise.resolve({ data: { released: false } });
    return this.request(`/reservations/hold/${encodeURIComponent(holdId)}`, {
      method: 'DELETE',
      headers: { 'X-Venue-Session': this.venueSession },
    });
  }
  reservationAvailability(payload) {
    return this.request('/reservations/availability', {
      method: 'POST',
      headers: { 'X-Venue-Session': this.venueSession },
      body: JSON.stringify(payload),
    });
  }
  createReservation(payload) {
    return this.request('/reservations', {
      method: 'POST',
      headers: { 'X-Venue-Session': this.venueSession },
      body: JSON.stringify({ ...payload, holdSessionToken: this.venueSession }),
    });
  }
  lookupReservation(reference, phone = '') {
    return this.request(`/reservations/${encodeURIComponent(reference)}${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`);
  }
  cancelReservation(reference, payload) {
    return this.request(`/reservations/${encodeURIComponent(reference)}/cancel`, { method: 'POST', body: JSON.stringify(payload) });
  }
  qrMenu(token) { return this.request(`/qr/menu?token=${encodeURIComponent(token)}`); }

  // Auth & Account
  register(payload) { return this.request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }); }
  login(payload) { return this.request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }); }
  logout() { return this.request('/auth/logout', { method: 'POST', body: '{}' }); }
  logoutAll() { return this.request('/auth/logout-all', { method: 'POST', body: '{}' }); }
  me() { return this.request('/auth/me'); }
  resendVerification() { return this.request('/auth/resend-verification', { method: 'POST', body: '{}' }); }
  verifyEmail(token) { return this.request('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }); }
  forgotPassword(email) { return this.request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }); }
  resetPassword(token, password) { return this.request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }); }
  accountSummary() { return this.request('/account/summary'); }
  updateProfile(payload) { return this.request('/account/profile', { method: 'PATCH', body: JSON.stringify(payload) }); }
  addAddress(payload) { return this.request('/account/addresses', { method: 'POST', body: JSON.stringify(payload) }); }
  deleteAddress(id) { return this.request(`/account/addresses/${encodeURIComponent(id)}`, { method: 'DELETE', body: '{}' }); }
  requestAccountDeletion(password) { return this.request('/account/delete-request', { method: 'POST', body: JSON.stringify({ password }) }); }
  redeemLoyaltyReward(rewardId) { return this.request('/loyalty/redeem', { method: 'POST', body: JSON.stringify({ rewardId }) }); }
  submitFeedback(payload) { return this.request('/feedback', { method: 'POST', body: JSON.stringify(payload) }); }

  // Orders & Payments
  createOrder(payload, idempotencyKey) {
    return this.request('/orders', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify(payload),
    });
  }
  order(id) { return this.request(`/orders/${encodeURIComponent(id)}`); }
  cancelCustomerOrder(id, reason = '') { return this.request(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }); }
  createPaymentIntent(orderId) { return this.request(`/orders/${encodeURIComponent(orderId)}/payment-intent`, { method: 'POST', body: '{}' }); }
  verifyPayment(orderId, payload) { return this.request(`/orders/${encodeURIComponent(orderId)}/payment-verify`, { method: 'POST', body: JSON.stringify(payload) }); }

  // Admin & Operations
  adminDashboard(params = '') { return this.request(`/admin/dashboard${params ? `?${params}` : ''}`); }
  adminOrders(params = '') { return this.request(`/admin/orders${params ? `?${params}` : ''}`); }
  updateOrderStatus(id, status, reason = '', expectedStatus = null) {
    return this.request(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason, ...(expectedStatus ? { expectedStatus } : {}) }),
    });
  }
  confirmCashPayment(id) { return this.request(`/admin/orders/${encodeURIComponent(id)}/payment`, { method: 'POST', body: JSON.stringify({ status: 'paid' }) }); }
  refundOrder(id, amountMinor, reason) { return this.request(`/admin/orders/${encodeURIComponent(id)}/refund`, { method: 'POST', body: JSON.stringify({ amountMinor, reason }) }); }
  adminReservations(params = '') { return this.request(`/admin/reservations${params ? `?${params}` : ''}`); }
  updateReservationStatus(id, status, reason = '') {
    return this.request(`/admin/reservations/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status, reason }) });
  }
  assignReservationTable(id, tableId) {
    return this.request(`/admin/reservations/${encodeURIComponent(id)}/assign-table`, { method: 'POST', body: JSON.stringify({ tableId }) });
  }
  adminTables() { return this.request('/admin/tables'); }
  upsertTable(payload) { return this.request('/admin/tables', { method: 'POST', body: JSON.stringify(payload) }); }
  createQrToken(id, ttlSeconds = 2_592_000) { return this.request(`/admin/tables/${encodeURIComponent(id)}/qr-token`, { method: 'POST', body: JSON.stringify({ ttlSeconds }) }); }
  revokeQrTokens(id) { return this.request(`/admin/tables/${encodeURIComponent(id)}/qr-revoke`, { method: 'POST', body: '{}' }); }
  adminMenu() { return this.request('/admin/menu'); }
  upsertCategory(payload) { return this.request('/admin/menu/categories', { method: 'POST', body: JSON.stringify(payload) }); }
  deleteCategory(id) { return this.request(`/admin/menu/categories/${encodeURIComponent(id)}`, { method: 'DELETE', body: '{}' }); }
  upsertMenuItem(payload) { return this.request('/admin/menu/items', { method: 'POST', body: JSON.stringify(payload) }); }
  archiveMenuItem(id) { return this.request(`/admin/menu/items/${encodeURIComponent(id)}`, { method: 'DELETE', body: '{}' }); }
  updateRecipe(itemId, ingredients) { return this.request(`/admin/menu/items/${encodeURIComponent(itemId)}/recipe`, { method: 'PUT', body: JSON.stringify({ ingredients }) }); }
  uploadImage(dataBase64) { return this.request('/admin/uploads', { method: 'POST', body: JSON.stringify({ dataBase64 }) }); }
  adminInventory() { return this.request('/admin/inventory'); }
  upsertInventoryItem(payload) { return this.request('/admin/inventory', { method: 'POST', body: JSON.stringify(payload) }); }
  adjustInventory(id, deltaMilliunits, reason) { return this.request(`/admin/inventory/${encodeURIComponent(id)}/adjust`, { method: 'POST', body: JSON.stringify({ deltaMilliunits, reason }) }); }
  wasteInventory(id, quantityMilliunits, reason) { return this.request(`/admin/inventory/${encodeURIComponent(id)}/waste`, { method: 'POST', body: JSON.stringify({ quantityMilliunits, reason }) }); }
  inventoryMovements() { return this.request('/admin/inventory/movements'); }
  adminSuppliers() { return this.request('/admin/suppliers'); }
  upsertSupplier(payload) { return this.request('/admin/suppliers', { method: 'POST', body: JSON.stringify(payload) }); }
  adminPurchases() { return this.request('/admin/purchases'); }
  createPurchase(payload) { return this.request('/admin/purchases', { method: 'POST', body: JSON.stringify(payload) }); }
  adminCoupons() { return this.request('/admin/coupons'); }
  upsertCoupon(payload) { return this.request('/admin/coupons', { method: 'POST', body: JSON.stringify(payload) }); }
  adminRewards() { return this.request('/admin/loyalty/rewards'); }
  upsertReward(payload) { return this.request('/admin/loyalty/rewards', { method: 'POST', body: JSON.stringify(payload) }); }
  adminFeedback() { return this.request('/admin/feedback'); }
  moderateFeedback(id, status) { return this.request(`/admin/feedback/${encodeURIComponent(id)}/moderate`, { method: 'POST', body: JSON.stringify({ status }) }); }
  adminStaff() { return this.request('/admin/staff'); }
  createStaff(payload) { return this.request('/admin/staff', { method: 'POST', body: JSON.stringify(payload) }); }
  updateStaff(id, payload) { return this.request(`/admin/staff/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); }
  adminSettings() { return this.request('/admin/settings'); }
  updateSettings(payload) { return this.request('/admin/settings', { method: 'PATCH', body: JSON.stringify(payload) }); }
  adminReports(params = '') { return this.request(`/admin/reports${params ? `?${params}` : ''}`); }
  adminAuditLogs() { return this.request('/admin/audit-logs'); }
}

export { ApiError, CafeApi };
export const api = new CafeApi();
