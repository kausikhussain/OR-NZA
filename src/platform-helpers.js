const moneyFormatters = new Map();

export function escapeHTML(input = '') {
  return String(input).replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[ch]);
}

export function value(data, ...keys) {
  for (const key of keys) {
    if (data?.[key] != null) return data[key];
  }
  return undefined;
}

export function list(data, ...keys) {
  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return Array.isArray(data) ? data : [];
}

export function money(amount, currencyCode = 'INR') {
  if (amount == null || Number.isNaN(Number(amount))) return 'Configured at checkout';
  const code = currencyCode || 'INR';
  if (!moneyFormatters.has(code)) {
    moneyFormatters.set(code, new Intl.NumberFormat(undefined, { style: 'currency', currency: code, maximumFractionDigits: 2 }));
  }
  return moneyFormatters.get(code).format(Number(amount) / 100);
}

export function formatDate(dateValue) {
  if (!dateValue) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${dateValue}T12:00:00`));
  } catch {
    return String(dateValue);
  }
}

export function formatDateTime(isoValue) {
  if (!isoValue) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(isoValue));
  } catch {
    return String(isoValue);
  }
}

export function relativeAgeMinutes(isoValue) {
  if (!isoValue) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(isoValue).getTime()) / 60_000));
}

export function uniqueKey() {
  return crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function tomorrowInput() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

export function cartSignature(line) {
  const addons = [...(line.addonIds || [])].sort().join(',');
  return `${line.productId}|${line.variantId || ''}|${addons}|${line.instructions || ''}`;
}

export async function generateQrSvg(url) {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    width: 220,
    color: { dark: '#2c1d17', light: '#fffbf5' },
  });
}

export function downloadCalendarIcs({ reference, tableLabel, zone, date, time, businessName }) {
  if (!date || !time) return;
  const cleanDate = date.replaceAll('-', '');
  const cleanTime = time.replace(':', '');
  const start = `${cleanDate}T${cleanTime}00`;
  const endDate = new Date(`${date}T${time}:00`);
  endDate.setHours(endDate.getHours() + 2);
  const end = `${endDate.getFullYear()}${String(endDate.getMonth() + 1).padStart(2, '0')}${String(endDate.getDate()).padStart(2, '0')}T${String(endDate.getHours()).padStart(2, '0')}${String(endDate.getMinutes()).padStart(2, '0')}00`;
  const label = businessName || 'Café Reservation';
  const contents = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CafePlatform//Reservation//EN',
    'BEGIN:VEVENT',
    `UID:${reference || uniqueKey()}@cafe-platform`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${label} — ${tableLabel || 'Table'}`,
    `DESCRIPTION:Reservation ${reference || ''}${zone ? ` · ${zone}` : ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  const href = URL.createObjectURL(new Blob([contents], { type: 'text/calendar;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `reservation-${(reference || 'table').toLowerCase()}.ics`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
}

export function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => reject(new Error('Could not load Razorpay Checkout script.'));
    document.head.append(script);
  });
}
