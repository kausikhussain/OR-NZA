import {
  escapeHTML,
  formatDate,
  formatDateTime,
  money,
  relativeAgeMinutes,
  todayInput,
} from '../platform-helpers.js';

function hasPerm(user, perm) {
  return Array.isArray(user?.permissions) && user.permissions.includes(perm);
}

function metricCard(label, value, tone = '') {
  return `<div class="metric ${tone}"><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(value ?? '—'))}</strong></div>`;
}

function salesTrendSvg(series, currency) {
  if (!series?.length) return '<p class="empty-table">No recorded sales trend in this period yet.</p>';
  const maxRev = Math.max(1, ...series.map((d) => Number(d.revenueMinor || 0)));
  const width = 620;
  const height = 170;
  const padBottom = 26;
  const chartH = height - padBottom - 16;
  const barW = Math.max(12, Math.floor((width - 20) / Math.max(series.length, 1)) - 6);
  const bars = series.map((pt, i) => {
    const rev = Number(pt.revenueMinor || 0);
    const h = Math.max(3, Math.round((rev / maxRev) * chartH));
    const x = 14 + i * ((width - 24) / series.length);
    const y = 12 + (chartH - h);
    return `
      <g>
        <title>${escapeHTML(pt.date)}: ${money(rev, currency)} (${pt.orders} orders)</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h}" rx="2" fill="#a74d35" opacity="0.88" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#806f64">${escapeHTML(pt.date.slice(5))}</text>
      </g>
    `;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" class="trend-chart" role="img" aria-label="Daily completed revenue chart">${bars}</svg>`;
}

export function renderKitchen(state) {
  if (!hasPerm(state.user, 'orders.read')) {
    return `<section class="platform-empty"><p class="platform-kicker">Kitchen Operations</p><h1>Staff access required.</h1><button class="platform-primary" data-platform-route="account">Sign in <span>→</span></button></section>`;
  }
  const active = (state.adminOrders || []).filter((o) => !['completed', 'cancelled'].includes(o.status));
  const filter = state.kitchenFilter || 'all';
  const filtered = filter === 'all' ? active : active.filter((o) => o.status === filter);
  const canAccept = hasPerm(state.user, 'orders.accept');
  const canPrep = hasPerm(state.user, 'orders.prepare');
  const canComplete = hasPerm(state.user, 'orders.complete');
  const canCash = hasPerm(state.user, 'orders.payment_cash');

  return `
    <section class="kitchen-header">
      <div>
        <p class="platform-kicker">Kitchen Display System · <span class="live-badge ${state.sseConnected ? 'is-live' : ''}">${state.sseConnected ? 'Live Stream' : 'Auto Polling'}</span></p>
        <h1>Active Service Queue (${active.length})</h1>
      </div>
      <div class="kitchen-controls">
        <div class="chip-tabs" role="tablist">
          ${['all', 'pending', 'accepted', 'preparing', 'ready'].map((st) => `
            <button class="category-chip ${filter === st ? 'is-active' : ''}" data-action="kitchen-filter" data-status="${st}">${st === 'all' ? `All (${active.length})` : `${st} (${active.filter((o) => o.status === st).length})`}</button>
          `).join('')}
        </div>
        <button class="platform-secondary" data-action="refresh-admin">Refresh</button>
      </div>
    </section>

    <section class="kitchen-board">
      ${filtered.length ? filtered.map((order) => {
        const ageMins = relativeAgeMinutes(order.created_at);
        const urgent = ageMins >= 15;
        let nextAction = null;
        if (order.status === 'pending' && canAccept) nextAction = { status: 'accepted', label: 'Accept Ticket' };
        else if (order.status === 'accepted' && canPrep) nextAction = { status: 'preparing', label: 'Start Preparing' };
        else if (order.status === 'preparing' && canPrep) nextAction = { status: 'ready', label: 'Mark Ready' };
        else if (order.status === 'ready' && canComplete && order.payment_status === 'paid') nextAction = { status: 'completed', label: 'Mark Completed' };

        return `
          <article class="kitchen-ticket status-${escapeHTML(order.status)} ${urgent ? 'is-urgent' : ''}">
            <header>
              <div>
                <strong>${escapeHTML(order.reference)}</strong>
                <small>${escapeHTML(order.fulfilment_method.replace('_', ' '))}${order.table ? ` · ${escapeHTML(order.table.label)}` : ''}</small>
              </div>
              <div class="ticket-meta-right">
                <span class="status-pill">${escapeHTML(order.status)}</span>
                <span class="age-pill ${urgent ? 'is-urgent' : ''}">${ageMins}m</span>
              </div>
            </header>
            <p class="ticket-guest">${escapeHTML(order.customer_name)} · Payment: <strong>${escapeHTML(order.payment_status)}</strong></p>
            ${order.special_instruction ? `<p class="ticket-note">Order note: ${escapeHTML(order.special_instruction)}</p>` : ''}
            <ul>
              ${(order.items || []).map((line) => `
                <li>
                  <div><b>${line.quantity}×</b> ${escapeHTML(line.name)}</div>
                  ${line.variant ? `<small>Size: ${escapeHTML(line.variant)}</small>` : ''}
                  ${line.addons?.length ? `<small>+ ${escapeHTML(line.addons.join(', '))}</small>` : ''}
                  ${line.specialInstruction ? `<small class="line-note">Note: ${escapeHTML(line.specialInstruction)}</small>` : ''}
                </li>
              `).join('')}
            </ul>
            <div class="ticket-actions">
              ${order.payment_method === 'cash' && order.payment_status !== 'paid' && canCash ? `
                <button class="platform-secondary" data-action="confirm-cash" data-order-id="${escapeHTML(order.id)}">Confirm Cash Paid</button>
              ` : ''}
              ${nextAction ? `
                <button class="platform-primary" data-action="advance-order" data-order-id="${escapeHTML(order.id)}" data-expected="${escapeHTML(order.status)}" data-next="${nextAction.status}">
                  ${nextAction.label} <span>→</span>
                </button>
              ` : (order.status === 'ready' && order.payment_status !== 'paid' ? '<p class="configuration-copy">Awaiting payment confirmation to complete.</p>' : '')}
            </div>
          </article>
        `;
      }).join('') : '<div class="platform-empty"><h2>No active kitchen tickets</h2><p>Incoming orders appear here automatically.</p></div>'}
    </section>
  `;
}

export function renderAdmin(state, route) {
  const user = state.user;
  const isStaff = user && ['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'].includes(user.role);
  if (!isStaff) {
    return `<section class="platform-empty"><p class="platform-kicker">Private Operations</p><h1>Staff access required.</h1><p>Operations are strictly enforced by server-side RBAC permissions.</p><button class="platform-primary" data-platform-route="account">Staff Sign in <span>→</span></button></section>`;
  }

  const tabs = [
    hasPerm(user, 'dashboard.read') && { id: 'overview', label: 'Overview' },
    hasPerm(user, 'orders.read') && { id: 'orders', label: 'Orders' },
    hasPerm(user, 'menu.read') && { id: 'menu', label: 'Menu & Recipes' },
    hasPerm(user, 'inventory.read') && { id: 'inventory', label: 'Inventory' },
    (hasPerm(user, 'reservations.read') || hasPerm(user, 'tables.read')) && { id: 'reservations', label: 'Reservations & QR' },
    (hasPerm(user, 'coupons.manage') || hasPerm(user, 'loyalty.manage') || hasPerm(user, 'feedback.moderate')) && { id: 'engagement', label: 'Offers & Reviews' },
    hasPerm(user, 'reports.read') && { id: 'reports', label: 'Reports' },
    (hasPerm(user, 'staff.read') || hasPerm(user, 'settings.manage')) && { id: 'settings', label: 'Staff & Settings' },
  ].filter(Boolean);

  const requestedTab = route.params.get('tab') || state.adminTab;
  const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab : (tabs[0]?.id || 'orders');

  return `
    <section class="admin-head">
      <div>
        <p class="platform-kicker">Operations Console · ${escapeHTML(user.role.toUpperCase())}</p>
        <h1>Café Control Center</h1>
      </div>
      <div class="admin-actions">
        ${hasPerm(user, 'orders.read') ? '<button class="platform-secondary" data-platform-route="kitchen">Kitchen Display <span>→</span></button>' : ''}
        <button class="platform-text-button" data-action="refresh-admin">Refresh All</button>
      </div>
    </section>

    <nav class="admin-tabs" aria-label="Operations sections">
      ${tabs.map((tab) => `
        <button class="admin-tab ${tab.id === activeTab ? 'is-active' : ''}" data-action="admin-tab" data-tab="${tab.id}">
          ${escapeHTML(tab.label)}
        </button>
      `).join('')}
    </nav>

    <div class="admin-tab-body">
      ${activeTab === 'overview' ? renderOverviewTab(state) : ''}
      ${activeTab === 'orders' ? renderOrdersTab(state) : ''}
      ${activeTab === 'menu' ? renderMenuTab(state) : ''}
      ${activeTab === 'inventory' ? renderInventoryTab(state) : ''}
      ${activeTab === 'reservations' ? renderReservationsTab(state) : ''}
      ${activeTab === 'engagement' ? renderEngagementTab(state) : ''}
      ${activeTab === 'reports' ? renderReportsTab(state) : ''}
      ${activeTab === 'settings' ? renderStaffSettingsTab(state) : ''}
    </div>
  `;
}

function renderOverviewTab(state) {
  const dash = state.dashboard || {};
  const m = dash.metrics || {};
  const currency = state.settings?.currency || 'INR';
  return `
    <div class="filter-bar-row">
      <form data-form="dashboard-range" class="inline-range-form">
        <label>From <input type="date" name="from" value="${escapeHTML(state.adminDateFrom || '')}" /></label>
        <label>To <input type="date" name="to" value="${escapeHTML(state.adminDateTo || '')}" /></label>
        <button type="submit" class="platform-secondary">Apply Dates</button>
      </form>
    </div>

    <section class="metric-grid">
      ${metricCard("Today's Sales", money(m.todayRevenue ?? 0, currency))}
      ${metricCard('Completed Revenue', money(m.completedRevenue ?? 0, currency))}
      ${metricCard('Avg Order Value', money(Math.round(m.averageOrderValue ?? 0), currency))}
      ${metricCard('Total Orders', m.totalOrders ?? 0)}
      ${metricCard('Pending / Active', `${m.pendingOrders ?? 0} / ${m.activeOrders ?? 0}`)}
      ${metricCard('Completed / Cancelled', `${m.completedOrders ?? 0} / ${m.cancelledOrders ?? 0}`)}
      ${metricCard('Active Reservations', dash.activeReservations ?? 0)}
      ${metricCard('Low Stock / Pending Reviews', `${(dash.lowStock || []).length} / ${dash.pendingFeedback ?? 0}`)}
    </section>

    <section class="operations-grid two-col">
      <article class="operations-card">
        <header><h2>Revenue Trend (Completed Orders)</h2></header>
        ${salesTrendSvg(dash.salesTrend, currency)}
      </article>
      <article class="operations-card">
        <header><h2>Popular Menu Items</h2></header>
        ${(dash.popularItems || []).length ? `
          <div class="data-list">
            ${dash.popularItems.map((p) => `<div class="data-row"><div><strong>${escapeHTML(p.name)}</strong><span>${p.quantity} sold</span></div><span>${money(p.revenueMinor, currency)}</span></div>`).join('')}
          </div>
        ` : '<p class="empty-table">No completed orders recorded yet.</p>'}
      </article>
      <article class="operations-card">
        <header><h2>Low Stock Alerts</h2></header>
        ${(dash.lowStock || []).length ? `
          <div class="data-list">
            ${dash.lowStock.map((i) => `<div class="data-row"><div><strong>${escapeHTML(i.name)}</strong><span>Reorder ≤ ${i.reorderLevelMilliunits} ${escapeHTML(i.unit)}</span></div><span class="alert-text">${i.quantityMilliunits} ${escapeHTML(i.unit)}</span></div>`).join('')}
          </div>
        ` : '<p class="empty-table">All configured ingredients are above reorder levels.</p>'}
      </article>
      <article class="operations-card">
        <header><h2>Recent Audit Log</h2></header>
        ${(state.adminAuditLogs || []).length ? `
          <div class="data-list">
            ${state.adminAuditLogs.slice(0, 8).map((log) => `<div class="data-row"><div><strong>${escapeHTML(log.action)}</strong><span>${escapeHTML(log.entityType)} · ${formatDateTime(log.createdAt)}</span></div></div>`).join('')}
          </div>
        ` : '<p class="empty-table">No audit events yet.</p>'}
      </article>
    </section>
  `;
}

function renderOrdersTab(state) {
  const currency = state.settings?.currency || 'INR';
  const orders = state.adminOrders || [];
  const selected = orders.find((o) => o.id === state.selectedAdminOrderId) || orders[0] || null;
  const canCash = hasPerm(state.user, 'orders.payment_cash');
  const canRefund = hasPerm(state.user, 'orders.refund');

  return `
    <div class="filter-bar-row">
      <form data-form="admin-order-filter" class="inline-range-form">
        <input name="q" value="${escapeHTML(state.adminOrderSearch || '')}" placeholder="Search reference, guest, phone…" />
        <select name="status">
          ${['all', 'pending', 'accepted', 'preparing', 'ready', 'completed', 'cancelled'].map((st) => `<option value="${st}" ${(state.adminOrderStatus || 'all') === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
        <button type="submit" class="platform-secondary">Filter</button>
      </form>
    </div>

    <div class="split-ops-grid">
      <article class="operations-card">
        <header><h2>Orders (${orders.length})</h2></header>
        ${orders.length ? `
          <div class="data-list">
            ${orders.map((o) => `
              <div class="data-row clickable-row ${selected?.id === o.id ? 'is-selected' : ''}" data-action="select-admin-order" data-order-id="${escapeHTML(o.id)}">
                <div>
                  <strong>${escapeHTML(o.reference)} · ${escapeHTML(o.customer_name)}</strong>
                  <span>${escapeHTML(o.fulfilment_method.replace('_', ' '))} · ${escapeHTML(o.status)} · ${escapeHTML(o.payment_status)}</span>
                </div>
                <span>${money(o.total_minor, o.currency || currency)}</span>
              </div>
            `).join('')}
          </div>
        ` : '<p class="empty-table">No orders match your filter.</p>'}
      </article>

      <article class="operations-card">
        ${selected ? `
          <header>
            <h2>${escapeHTML(selected.reference)}</h2>
            <span class="status-pill">${escapeHTML(selected.status)} / ${escapeHTML(selected.payment_status)}</span>
          </header>
          <div class="order-detail-panel">
            <p><strong>Customer:</strong> ${escapeHTML(selected.customer_name)} · ${escapeHTML(selected.customer_phone || '')} ${selected.customer_email ? `· ${escapeHTML(selected.customer_email)}` : ''}</p>
            <p><strong>Fulfilment:</strong> ${escapeHTML(selected.fulfilment_method)} ${selected.table ? `(${escapeHTML(selected.table.label)})` : ''}</p>
            ${selected.deliveryAddress ? `<p><strong>Delivery:</strong> ${escapeHTML(selected.deliveryAddress.line1)}, ${escapeHTML(selected.deliveryAddress.city)} ${escapeHTML(selected.deliveryAddress.postalCode)}</p>` : ''}
            ${selected.special_instruction ? `<p><strong>Order Note:</strong> ${escapeHTML(selected.special_instruction)}</p>` : ''}

            <ul class="compact-list">
              ${(selected.items || []).map((it) => `<li><strong>${it.quantity}× ${escapeHTML(it.name)}</strong><span>${it.variant ? `${escapeHTML(it.variant)} · ` : ''}${it.addons?.length ? `+ ${escapeHTML(it.addons.join(', '))} · ` : ''}${money(it.lineTotalMinor, selected.currency || currency)}</span></li>`).join('')}
            </ul>

            <div class="order-ops-actions">
              ${selected.payment_method === 'cash' && selected.payment_status !== 'paid' && canCash ? `
                <button class="platform-secondary" data-action="confirm-cash" data-order-id="${escapeHTML(selected.id)}">Confirm Cash Paid</button>
              ` : ''}
              <select data-action="order-status" data-order-id="${escapeHTML(selected.id)}">
                ${['pending', 'accepted', 'preparing', 'ready', 'completed'].map((st) => `<option value="${st}" ${selected.status === st ? 'selected' : ''}>Move to: ${st}</option>`).join('')}
              </select>
              ${!['completed', 'cancelled'].includes(selected.status) ? `
                <button class="small-action danger-btn" data-action="reject-order" data-order-id="${escapeHTML(selected.id)}">Reject / Cancel</button>
              ` : ''}
            </div>

            ${selected.payment_status === 'paid' && canRefund ? `
              <form data-form="refund-order" class="mini-subform">
                <input type="hidden" name="orderId" value="${escapeHTML(selected.id)}" />
                <h4>Issue Refund</h4>
                <div class="inline-form-grid">
                  <label>Amount (minor units, max ${selected.total_minor})<input type="number" name="amountMinor" min="1" max="${selected.total_minor}" value="${selected.total_minor}" required /></label>
                  <label>Reason<input name="reason" placeholder="Customer request / item unavailable" required /></label>
                </div>
                <button type="submit" class="platform-secondary">Process Refund</button>
              </form>
            ` : ''}
          </div>
        ` : '<p class="empty-table">Select an order to inspect details.</p>'}
      </article>
    </div>
  `;
}

function renderMenuTab(state) {
  const menu = state.adminMenu || { categories: [], items: [] };
  const currency = state.settings?.currency || 'INR';
  const editing = state.editingMenuItem || null;
  const recipeItem = state.editingRecipeItem || null;
  const canWrite = hasPerm(state.user, 'menu.write');

  return `
    <div class="split-ops-grid">
      <article class="operations-card">
        <header><h2>Categories (${menu.categories.length})</h2></header>
        <div class="data-list">
          ${menu.categories.map((c) => `
            <div class="data-row">
              <div><strong>${escapeHTML(c.name)}</strong><span>Sort ${c.sortOrder} · ${c.active ? 'Active' : 'Inactive'}</span></div>
              ${canWrite && c.active ? `<button class="small-action" data-action="deactivate-category" data-category-id="${escapeHTML(c.id)}">Disable</button>` : ''}
            </div>
          `).join('')}
        </div>
        ${canWrite ? `
          <form data-form="upsert-category" class="mini-subform">
            <h4>Add / Update Category</h4>
            <div class="inline-form-grid">
              <label>Name<input name="name" required /></label>
              <label>Sort order<input type="number" name="sortOrder" value="0" /></label>
            </div>
            <button type="submit" class="platform-secondary">Save Category</button>
          </form>
        ` : ''}
      </article>

      <article class="operations-card">
        <header>
          <h2>Menu Items (${menu.items.length})</h2>
          ${canWrite ? '<button class="platform-text-button" data-action="new-menu-item">+ New Item</button>' : ''}
        </header>
        <div class="data-list">
          ${menu.items.map((item) => `
            <div class="data-row">
              <div>
                <strong>${escapeHTML(item.name)} ${item.featured ? '★' : ''}</strong>
                <span>${escapeHTML(item.category)} · ${money(item.priceMinor, currency)} · ${item.available ? 'Available' : 'Out of stock'}</span>
              </div>
              <div class="row-btns">
                ${canWrite ? `<button class="small-action" data-action="edit-menu-item" data-item-id="${escapeHTML(item.id)}">Edit</button>` : ''}
                ${canWrite ? `<button class="small-action" data-action="edit-recipe" data-item-id="${escapeHTML(item.id)}">Recipe</button>` : ''}
                ${canWrite ? `<button class="small-action" data-action="toggle-item-availability" data-item-id="${escapeHTML(item.id)}" data-available="${item.available ? '0' : '1'}">${item.available ? 'Mark OOS' : 'Restock'}</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </article>
    </div>

    ${editing && canWrite ? `
      <article class="operations-card" style="margin-top:20px">
        <header>
          <h2>${editing.id ? `Edit: ${escapeHTML(editing.name)}` : 'Create Menu Item'}</h2>
          <button class="platform-text-button" data-action="close-menu-editor">Close</button>
        </header>
        <form data-form="save-menu-item" class="inline-form-grid">
          <input type="hidden" name="id" value="${escapeHTML(editing.id || '')}" />
          <label>Name<input name="name" value="${escapeHTML(editing.name || '')}" required /></label>
          <label>Category
            <select name="categoryId" required>
              ${menu.categories.filter((c) => c.active).map((c) => `<option value="${escapeHTML(c.id)}" ${editing.categoryId === c.id ? 'selected' : ''}>${escapeHTML(c.name)}</option>`).join('')}
            </select>
          </label>
          <label>Price (minor units, e.g. 25000 = ₹250)<input type="number" name="priceMinor" min="0" value="${editing.priceMinor ?? 0}" required /></label>
          <label>Dietary label
            <select name="dietary">
              <option value="">None specified</option>
              ${['vegetarian', 'vegan', 'gluten_free', 'dairy_free'].map((d) => `<option value="${d}" ${editing.dietary === d ? 'selected' : ''}>${d.replace('_', ' ')}</option>`).join('')}
            </select>
          </label>
          <label class="full-field">Description<textarea name="description" rows="2">${escapeHTML(editing.description || '')}</textarea></label>
          <label>Ingredients<input name="ingredients" value="${escapeHTML(editing.ingredients || '')}" /></label>
          <label>Allergens<input name="allergens" value="${escapeHTML(editing.allergens || '')}" /></label>
          <label class="full-field">Image URL or Upload Image
            <input name="imageUrl" id="menu-image-url-input" value="${escapeHTML(editing.imageUrl || '')}" placeholder="/uploads/..." />
            <input type="file" accept="image/png,image/jpeg,image/webp" data-action="upload-menu-image" style="margin-top:6px" />
          </label>
          <label class="full-field">Variants JSON <span>(e.g. [{"name":"Regular","priceDeltaMinor":0}])</span>
            <textarea name="variantsJson" rows="2">${escapeHTML(JSON.stringify(editing.variants || []))}</textarea>
          </label>
          <label class="full-field">Add-ons JSON <span>(e.g. [{"name":"Extra shot","priceDeltaMinor":5000}])</span>
            <textarea name="addonsJson" rows="2">${escapeHTML(JSON.stringify(editing.addons || []))}</textarea>
          </label>
          <label class="filter-toggle"><input type="checkbox" name="featured" ${editing.featured ? 'checked' : ''} /> Featured item</label>
          <label class="filter-toggle"><input type="checkbox" name="available" ${editing.available !== false ? 'checked' : ''} /> Available for ordering</label>
          <div class="inline-actions full-field">
            <button type="submit" class="platform-primary">Save Menu Item</button>
            ${editing.id ? `<button type="button" class="platform-secondary" data-action="archive-menu-item" data-item-id="${escapeHTML(editing.id)}">Archive Item</button>` : ''}
          </div>
        </form>
      </article>
    ` : ''}

    ${recipeItem && canWrite ? `
      <article class="operations-card" style="margin-top:20px">
        <header>
          <h2>Recipe Deduction: ${escapeHTML(recipeItem.name)}</h2>
          <button class="platform-text-button" data-action="close-recipe-editor">Close</button>
        </header>
        <p class="configuration-copy">Only configured recipe lines are deducted when orders complete. Leave empty to disable automatic deduction for this item.</p>
        <form data-form="save-recipe" class="mini-subform">
          <input type="hidden" name="menuItemId" value="${escapeHTML(recipeItem.id)}" />
          <label>Recipe JSON <span>([{"inventoryItemId":"...","quantityMilliunits":18000}])</span>
            <textarea name="recipeJson" rows="3">${escapeHTML(JSON.stringify((recipeItem.recipe || []).map((r) => ({ inventoryItemId: r.inventoryItemId, quantityMilliunits: r.quantityMilliunits }))))}</textarea>
          </label>
          <p class="configuration-copy">Available ingredient IDs: ${(state.adminInventory || []).map((i) => `${i.id} (${i.name}, ${i.unit})`).join(' · ') || 'Create ingredients in Inventory first.'}</p>
          <button type="submit" class="platform-primary">Save Measured Recipe</button>
        </form>
      </article>
    ` : ''}
  `;
}

function renderInventoryTab(state) {
  const items = state.adminInventory || [];
  const suppliers = state.adminSuppliers || [];
  const purchases = state.adminPurchases || [];
  const movements = state.adminMovements || [];
  const canWrite = hasPerm(state.user, 'inventory.write');

  return `
    <section class="operations-grid two-col">
      <article class="operations-card">
        <header><h2>Ingredients & Stock (${items.length})</h2></header>
        <div class="data-list">
          ${items.map((item) => {
            const low = item.quantityMilliunits <= item.reorderLevelMilliunits;
            return `
              <div class="data-row">
                <div>
                  <strong>${escapeHTML(item.name)} ${low ? '<span class="alert-badge">LOW</span>' : ''}</strong>
                  <span>${item.quantityMilliunits} ${escapeHTML(item.unit)} (reorder ≤ ${item.reorderLevelMilliunits})</span>
                </div>
                ${canWrite ? `
                  <div class="row-btns">
                    <button class="small-action" data-action="inventory-adjust" data-inventory-id="${escapeHTML(item.id)}">Adjust</button>
                    <button class="small-action" data-action="inventory-waste" data-inventory-id="${escapeHTML(item.id)}">Waste</button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
        ${canWrite ? `
          <form data-form="create-ingredient" class="mini-subform">
            <h4>Add / Update Ingredient</h4>
            <div class="inline-form-grid">
              <label>Name<input name="name" required /></label>
              <label>Unit (g, ml, pcs)<input name="unit" required /></label>
              <label>Initial qty (milliunits)<input type="number" name="quantityMilliunits" min="0" value="0" required /></label>
              <label>Reorder threshold<input type="number" name="reorderLevelMilliunits" min="0" value="1000" required /></label>
            </div>
            <button type="submit" class="platform-secondary">Save Ingredient</button>
          </form>
        ` : ''}
      </article>

      <article class="operations-card">
        <header><h2>Suppliers & Purchase Entry</h2></header>
        ${canWrite ? `
          <form data-form="create-purchase" class="mini-subform">
            <h4>Record Stock Purchase</h4>
            <div class="inline-form-grid">
              <label>Supplier
                <select name="supplierId">
                  <option value="">Direct / Unspecified</option>
                  ${suppliers.map((s) => `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`).join('')}
                </select>
              </label>
              <label>Invoice / Reference<input name="reference" /></label>
              <label>Ingredient
                <select name="inventoryItemId" required>
                  ${items.map((i) => `<option value="${escapeHTML(i.id)}">${escapeHTML(i.name)} (${escapeHTML(i.unit)})</option>`).join('')}
                </select>
              </label>
              <label>Quantity (milliunits)<input type="number" name="quantityMilliunits" min="1" required /></label>
              <label>Cost (minor units)<input type="number" name="unitCostMinor" min="0" value="0" required /></label>
            </div>
            <button type="submit" class="platform-primary">Record Purchase Receipt</button>
          </form>
          <form data-form="create-supplier" class="mini-subform">
            <h4>Add Supplier</h4>
            <div class="inline-form-grid">
              <label>Supplier name<input name="name" required /></label>
              <label>Contact person<input name="contactName" /></label>
              <label>Phone<input name="phone" /></label>
              <label>Email<input type="email" name="email" /></label>
            </div>
            <button type="submit" class="platform-secondary">Save Supplier</button>
          </form>
        ` : '<p class="empty-table">Read-only inventory access.</p>'}
        ${purchases.length ? `
          <h4 style="margin-top:16px">Recent Purchases</h4>
          <ul class="compact-list">
            ${purchases.slice(0, 6).map((p) => `<li><strong>${escapeHTML(p.reference || 'Receipt')} · ${escapeHTML(p.supplierName || 'Direct')}</strong><span>${money(p.totalCostMinor, state.settings?.currency)} · ${formatDateTime(p.receivedAt)}</span></li>`).join('')}
          </ul>
        ` : ''}
      </article>
    </section>

    <article class="operations-card" style="margin-top:18px">
      <header><h2>Stock Movement Ledger</h2></header>
      ${movements.length ? `
        <div class="data-list">
          ${movements.slice(0, 20).map((m) => `
            <div class="data-row">
              <div><strong>${escapeHTML(m.ingredientName)} (${escapeHTML(m.kind)})</strong><span>${escapeHTML(m.reason)} · ${formatDateTime(m.createdAt)}</span></div>
              <span class="${m.deltaMilliunits < 0 ? 'alert-text' : ''}">${m.deltaMilliunits > 0 ? `+${m.deltaMilliunits}` : m.deltaMilliunits} ${escapeHTML(m.unit)}</span>
            </div>
          `).join('')}
        </div>
      ` : '<p class="empty-table">No stock movements recorded yet.</p>'}
    </article>
  `;
}

function renderReservationsTab(state) {
  const reservations = state.adminReservations || [];
  const tables = state.adminTables || [];
  const canResWrite = hasPerm(state.user, 'reservations.write');
  const canTablesWrite = hasPerm(state.user, 'tables.write');
  const canQr = hasPerm(state.user, 'qr.manage');
  const filterDate = state.adminResDate || todayInput();

  return `
    <div class="split-ops-grid">
      <article class="operations-card">
        <header>
          <h2>Reservations (${reservations.length})</h2>
          <form data-form="admin-res-filter" class="inline-range-form">
            <input type="date" name="date" value="${escapeHTML(state.adminResDate || '')}" />
            <button type="submit" class="small-action">Filter Date</button>
            <button type="button" class="small-action" data-action="clear-res-date">All</button>
          </form>
        </header>
        ${reservations.length ? `
          <div class="data-list">
            ${reservations.map((r) => `
              <div class="data-row reservation-ops-row">
                <div>
                  <strong>${escapeHTML(r.customer_name)} (${r.guests}g) · ${escapeHTML(r.reference || '')}</strong>
                  <span>${escapeHTML(formatDate(r.service_date))} at ${escapeHTML(r.service_time)} · ${escapeHTML(r.table_label)} · ${escapeHTML(r.customer_phone)}</span>
                  ${r.special_request ? `<small class="line-note">Note: ${escapeHTML(r.special_request)}</small>` : ''}
                </div>
                ${canResWrite ? `
                  <div class="row-btns">
                    <select data-action="assign-res-table" data-reservation-id="${escapeHTML(r.id)}" aria-label="Assign table">
                      ${tables.filter((t) => t.active && t.seats >= r.guests).map((t) => `<option value="${escapeHTML(t.id)}" ${t.id === r.table_id ? 'selected' : ''}>${escapeHTML(t.label)} (${t.seats}s)</option>`).join('')}
                    </select>
                    <select data-action="reservation-status" data-reservation-id="${escapeHTML(r.id)}" aria-label="Status">
                      ${['pending', 'confirmed', 'cancelled', 'no_show'].map((st) => `<option value="${st}" ${r.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </div>
                ` : `<span>${escapeHTML(r.status)}</span>`}
              </div>
            `).join('')}
          </div>
        ` : '<p class="empty-table">No reservations found.</p>'}
      </article>

      <article class="operations-card">
        <header><h2>Tables & Signed QR Menus (${tables.length})</h2></header>
        <p class="configuration-copy">QR mode: <strong>${state.settings?.features?.qrOrdering ? 'Table Ordering Enabled' : 'Menu Browse Only'}</strong>. Revoking rotates the table key version and invalidates printed codes.</p>
        <div class="data-list">
          ${tables.map((t) => `
            <div class="data-row">
              <div><strong>${escapeHTML(t.label)}</strong><span>${escapeHTML(t.zone)} · ${t.seats} seats · QR v${t.qrKeyVersion}</span></div>
              ${canQr ? `
                <div class="row-btns">
                  <button class="small-action" data-action="generate-qr" data-table-id="${escapeHTML(t.id)}">QR Code</button>
                  <button class="small-action" data-action="revoke-qr" data-table-id="${escapeHTML(t.id)}">Revoke</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>

        ${state.qrPreview ? `
          <div class="qr-card-preview" id="printable-qr-card">
            <div class="qr-svg-wrap">${state.qrPreview.svg}</div>
            <div>
              <strong>${escapeHTML(state.qrPreview.table.label)}</strong>
              <p class="configuration-copy">${state.settings?.features?.qrOrdering ? 'Scan to view menu & order to table' : 'Scan to browse live digital menu'}</p>
              <p class="qr-token-output">${escapeHTML(state.qrPreview.url)}</p>
              <div class="row-btns" style="margin-top:8px">
                <button class="small-action" data-action="copy-qr-url" data-url="${escapeHTML(state.qrPreview.url)}">Copy Link</button>
                <button class="small-action" data-action="print-qr-card">Print Card</button>
              </div>
            </div>
          </div>
        ` : ''}

        ${canTablesWrite ? `
          <form data-form="upsert-table" class="mini-subform">
            <h4>Add / Configure 3D Table</h4>
            <div class="inline-form-grid">
              <label>Label<input name="label" required /></label>
              <label>Zone<select name="zone"><option value="Dining room">Dining room</option><option value="Bar">Bar</option><option value="Lounge">Lounge</option><option value="Poolside terrace">Poolside terrace</option><option value="Sunset deck">Sunset deck</option></select></label>
              <label>Seats<input type="number" name="seats" min="1" max="40" value="4" required /></label>
              <label>Min spend (minor)<input type="number" name="minimumSpendMinor" min="0" value="0" /></label>
              <label>3D X<input type="number" step="0.2" name="sceneX" value="0" /></label>
              <label>3D Z<input type="number" step="0.2" name="sceneZ" value="-2" /></label>
              <label>Style<select name="tableType"><option value="square4">Square 4</option><option value="round2">Round 2</option><option value="bar2">Bar 2</option><option value="lounge4">Lounge 4</option><option value="terrace4">Terrace 4</option><option value="deck6">Deck 6</option></select></label>
              <label>Note<input name="description" placeholder="Seating view note" /></label>
            </div>
            <button type="submit" class="platform-secondary">Save Table to 3D Venue</button>
          </form>
        ` : ''}
      </article>
    </section>

    <article class="operations-card" style="margin-top:18px">
      <header><h2>Schedule Matrix (${escapeHTML(filterDate)})</h2></header>
      <div class="calendar-matrix">
        ${tables.filter((t) => t.active).map((t) => {
          const tableBookings = reservations.filter((r) => r.table_id === t.id && r.service_date === filterDate && ['pending', 'confirmed'].includes(r.status));
          return `
            <div class="matrix-row">
              <strong>${escapeHTML(t.label)} (${t.seats}s)</strong>
              <div class="matrix-slots">
                ${tableBookings.length ? tableBookings.map((b) => `<span class="slot-pill status-${b.status}">${escapeHTML(b.service_time)} · ${escapeHTML(b.customer_name)} (${b.guests}g)</span>`).join('') : '<span class="slot-free">Open all configured slots</span>'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </article>
  `;
}

function renderEngagementTab(state) {
  const coupons = state.adminCoupons || [];
  const rewards = state.adminRewards || [];
  const feedback = state.adminFeedback || [];
  const canCoupons = hasPerm(state.user, 'coupons.manage');
  const canLoyalty = hasPerm(state.user, 'loyalty.manage');
  const canFeedback = hasPerm(state.user, 'feedback.moderate');

  return `
    <section class="operations-grid two-col">
      ${canCoupons ? `
        <article class="operations-card">
          <header><h2>Offers & Coupons (${coupons.length})</h2></header>
          <div class="data-list">
            ${coupons.map((c) => `<div class="data-row"><div><strong>${escapeHTML(c.code)} (${c.kind === 'percent' ? `${c.amount}%` : money(c.amount, state.settings?.currency)})</strong><span>Used: ${c.usedCount}${c.usageLimit ? `/${c.usageLimit}` : ''} · ${c.firstOrderOnly ? '1st order' : 'All orders'}</span></div></div>`).join('')}
          </div>
          <form data-form="upsert-coupon" class="mini-subform">
            <h4>Create / Update Coupon</h4>
            <div class="inline-form-grid">
              <label>Code<input name="code" placeholder="MORNING15" required /></label>
              <label>Type<select name="kind"><option value="percent">Percent (%)</option><option value="fixed">Fixed (minor units)</option></select></label>
              <label>Value<input type="number" name="amount" min="1" required /></label>
              <label>Min. subtotal (minor)<input type="number" name="minimumSubtotalMinor" min="0" value="0" /></label>
              <label>Category ID (optional)<input name="categoryId" /></label>
              <label>Usage limit (optional)<input type="number" name="usageLimit" min="1" /></label>
              <label class="full-field">Description<input name="description" /></label>
              <label class="filter-toggle"><input type="checkbox" name="firstOrderOnly" /> First-order only</label>
              <label class="filter-toggle"><input type="checkbox" name="featuredPublic" /> Feature on homepage</label>
            </div>
            <button type="submit" class="platform-secondary">Save Offer</button>
          </form>
        </article>
      ` : ''}

      ${canLoyalty ? `
        <article class="operations-card">
          <header><h2>Loyalty Reward Catalogue (${rewards.length})</h2></header>
          <div class="data-list">
            ${rewards.map((r) => `<div class="data-row"><div><strong>${escapeHTML(r.title)}</strong><span>${r.pointsCost} pts → ${money(r.discountMinor, state.settings?.currency)} voucher</span></div></div>`).join('')}
          </div>
          <form data-form="upsert-reward" class="mini-subform">
            <h4>Add Loyalty Reward</h4>
            <div class="inline-form-grid">
              <label>Title<input name="title" placeholder="Complimentary Espresso Voucher" required /></label>
              <label>Points cost<input type="number" name="pointsCost" min="1" required /></label>
              <label>Discount value (minor)<input type="number" name="discountMinor" min="1" required /></label>
              <label>Description<input name="description" /></label>
            </div>
            <button type="submit" class="platform-secondary">Save Reward</button>
          </form>
        </article>
      ` : ''}
    </section>

    ${canFeedback ? `
      <article class="operations-card" style="margin-top:18px">
        <header><h2>Verified Customer Feedback Moderation (${feedback.length})</h2></header>
        ${feedback.length ? `
          <div class="data-list">
            ${feedback.map((f) => `
              <div class="data-row">
                <div>
                  <strong>${'★'.repeat(f.rating)} · ${escapeHTML(f.authorName)} (${escapeHTML(f.orderReference)})</strong>
                  <span>${escapeHTML(f.comment || '(No written comment)')} · Status: <b>${escapeHTML(f.moderationStatus)}</b></span>
                </div>
                <div class="row-btns">
                  <button class="small-action" data-action="moderate-feedback" data-feedback-id="${escapeHTML(f.id)}" data-status="approved">Approve</button>
                  <button class="small-action" data-action="moderate-feedback" data-feedback-id="${escapeHTML(f.id)}" data-status="rejected">Reject</button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : '<p class="empty-table">No customer feedback submitted yet.</p>'}
      </article>
    ` : ''}
  `;
}

function renderReportsTab(state) {
  const rep = state.adminReports || {};
  const currency = state.settings?.currency || 'INR';
  const canExport = hasPerm(state.user, 'reports.export');
  return `
    <div class="filter-bar-row">
      <form data-form="reports-range" class="inline-range-form">
        <label>From <input type="date" name="from" value="${escapeHTML(state.adminDateFrom || '')}" /></label>
        <label>To <input type="date" name="to" value="${escapeHTML(state.adminDateTo || '')}" /></label>
        <button type="submit" class="platform-secondary">Run Report</button>
      </form>
      ${canExport ? `
        <div class="row-btns">
          <button class="platform-secondary" data-action="export-reports" data-format="csv">Export CSV ↓</button>
          <button class="platform-secondary" data-action="export-reports" data-format="json">Export JSON ↓</button>
        </div>
      ` : ''}
    </div>

    <section class="metric-grid">
      ${metricCard('Completed Orders', rep.completionTiming?.completedCount ?? 0)}
      ${metricCard('Avg Completion Time', rep.completionTiming?.averageCompletionMinutes != null ? `${rep.completionTiming.averageCompletionMinutes} min` : '—')}
      ${metricCard('Sales Days Tracked', (rep.dailySales || []).length)}
      ${metricCard('Active Categories Sold', (rep.categoryPerformance || []).length)}
    </section>

    <section class="operations-grid two-col">
      <article class="operations-card">
        <header><h2>Product Performance</h2></header>
        ${(rep.productPerformance || []).length ? `<div class="data-list">${rep.productPerformance.map((p) => `<div class="data-row"><div><strong>${escapeHTML(p.name)}</strong><span>${p.unitsSold} units</span></div><span>${money(p.revenueMinor, currency)}</span></div>`).join('')}</div>` : '<p class="empty-table">No product sales recorded yet.</p>'}
      </article>
      <article class="operations-card">
        <header><h2>Category & Payment Breakdown</h2></header>
        ${(rep.categoryPerformance || []).map((c) => `<div class="data-row"><div><strong>${escapeHTML(c.categoryName)}</strong><span>${c.unitsSold} units</span></div><span>${money(c.revenueMinor, currency)}</span></div>`).join('')}
        ${(rep.paymentMethods || []).map((p) => `<div class="data-row"><div><strong>${escapeHTML(p.paymentMethod)} (${escapeHTML(p.paymentStatus)})</strong><span>${p.count} orders</span></div><span>${money(p.totalMinor, currency)}</span></div>`).join('')}
      </article>
    </section>
  `;
}

function renderStaffSettingsTab(state) {
  const staff = state.adminStaff || [];
  const canStaff = hasPerm(state.user, 'staff.manage');
  const canSettings = hasPerm(state.user, 'settings.manage');
  const s = state.adminSettings || state.settings || {};
  const methods = s.fulfilmentMethods || [];

  return `
    <section class="operations-grid two-col">
      ${canSettings ? `
        <article class="operations-card">
          <header><h2>Store Business Settings</h2></header>
          <p class="configuration-copy">Configure verified business identity, opening hours, taxes, fulfilment modes, and loyalty policy. Unset fields remain unbranded rather than invented.</p>
          <form data-form="save-settings" class="inline-form-grid">
            <label>Café Brand Name<input name="businessName" value="${escapeHTML(s.businessName || '')}" /></label>
            <label>Tagline<input name="tagline" value="${escapeHTML(s.tagline || '')}" /></label>
            <label class="full-field">Brand Story<textarea name="brandStory" rows="2">${escapeHTML(s.brandStory || '')}</textarea></label>
            <label class="full-field">Street Address<input name="address" value="${escapeHTML(s.address || '')}" /></label>
            <label>Contact Phone<input name="contactPhone" value="${escapeHTML(s.contactPhone || '')}" /></label>
            <label>Contact Email<input type="email" name="contactEmail" value="${escapeHTML(s.contactEmail || '')}" /></label>
            <label>Currency (ISO 3)<input name="currency" maxlength="3" value="${escapeHTML(s.currency || 'INR')}" /></label>
            <label>Tax (basis points, 500 = 5%)<input type="number" name="taxBasisPoints" min="0" max="5000" value="${s.taxBasisPoints ?? 0}" /></label>
            <label>Pickup fee (minor)<input type="number" name="pickupFeeMinor" min="0" value="${s.pickupFeeMinor ?? 0}" /></label>
            <label>Delivery fee (minor)<input type="number" name="deliveryFeeMinor" min="0" value="${s.deliveryFeeMinor ?? 0}" /></label>
            <label>Opening time<input type="time" name="opensAt" value="${escapeHTML(s.reservationHours?.opensAt || '')}" /></label>
            <label>Closing time<input type="time" name="closesAt" value="${escapeHTML(s.reservationHours?.closesAt || '')}" /></label>
            <label>Loyalty earn (minor units/pt)<input type="number" name="loyaltyMinorUnitsPerPoint" min="0" value="${s.loyaltyMinorUnitsPerPoint ?? 0}" /></label>
            <label>Loyalty redeem value (minor/pt)<input type="number" name="loyaltyPointValueMinor" min="0" value="${s.loyaltyPointValueMinor ?? 0}" /></label>
            <fieldset class="full-field choice-set">
              <legend>Enabled Fulfilment Methods</legend>
              ${['dine_in', 'takeaway', 'pickup', 'delivery'].map((m) => `<label><input type="checkbox" name="fulfilmentMethods" value="${m}" ${methods.includes(m) ? 'checked' : ''} /><span>${m.replace('_', ' ')}</span></label>`).join('')}
            </fieldset>
            <label class="filter-toggle"><input type="checkbox" name="customerRegistrationEnabled" ${s.customerRegistrationEnabled ? 'checked' : ''} /> Customer Registration</label>
            <label class="filter-toggle"><input type="checkbox" name="guestCheckoutEnabled" ${s.guestCheckoutEnabled ? 'checked' : ''} /> Guest Checkout</label>
            <label class="filter-toggle"><input type="checkbox" name="cashPaymentsEnabled" ${s.cashPaymentsEnabled ? 'checked' : ''} /> Cash / Counter Payment</label>
            <label class="filter-toggle"><input type="checkbox" name="qrOrderingEnabled" ${s.qrOrderingEnabled ? 'checked' : ''} /> QR Table Ordering</label>
            <label class="filter-toggle"><input type="checkbox" name="reservationAutoConfirm" ${s.reservationAutoConfirm ? 'checked' : ''} /> Auto-confirm Reservations</label>
            <div class="full-field"><button type="submit" class="platform-primary">Save Business Configuration</button></div>
          </form>
        </article>
      ` : ''}

      <article class="operations-card">
        <header><h2>Staff & Permissions (${staff.length})</h2></header>
        <div class="data-list">
          ${staff.map((st) => `
            <div class="data-row">
              <div><strong>${escapeHTML(st.displayName || st.email)} (${escapeHTML(st.role)})</strong><span>${escapeHTML(st.email)} · ${st.disabled ? 'Disabled' : 'Active'}</span></div>
              ${canStaff && st.id !== state.user.id ? `
                <div class="row-btns">
                  <select data-action="staff-role" data-user-id="${escapeHTML(st.id)}">
                    ${['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'].map((r) => `<option value="${r}" ${st.role === r ? 'selected' : ''}>${r}</option>`).join('')}
                  </select>
                  <button class="small-action" data-action="toggle-staff-disable" data-user-id="${escapeHTML(st.id)}" data-disabled="${st.disabled ? '0' : '1'}">${st.disabled ? 'Enable' : 'Disable'}</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
        ${canStaff ? `
          <form data-form="create-staff" class="mini-subform">
            <h4>Provision Staff Account</h4>
            <div class="inline-form-grid">
              <label>Name<input name="displayName" required /></label>
              <label>Email<input type="email" name="email" required /></label>
              <label>Role
                <select name="role">
                  ${['manager', 'cashier', 'kitchen', 'inventory', 'admin', ...(state.user.role === 'owner' ? ['owner'] : [])].map((r) => `<option value="${r}">${r}</option>`).join('')}
                </select>
              </label>
              <label>Password (12+ chars)<input type="password" name="password" minlength="12" required /></label>
            </div>
            <button type="submit" class="platform-secondary">Create Staff Login</button>
          </form>
        ` : ''}
      </article>
    </section>
  `;
}
