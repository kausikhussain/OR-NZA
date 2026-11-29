import { createHmac, timingSafeEqual } from 'node:crypto';

export function razorpayConfigured(config) {
  return Boolean(config.razorpayKeyId && config.razorpayKeySecret);
}

export function verifyRazorpayCheckoutSignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signature), 'utf8');
  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signature), 'utf8');
  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}

export async function createRazorpayOrder(config, { amountMinor, currency, receipt, notes = {} }) {
  if (!razorpayConfigured(config)) {
    throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  }
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const response = await fetch(`${config.razorpayApiBase}/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountMinor,
      currency: currency.toUpperCase(),
      receipt,
      notes,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.description || 'Failed to create payment order with provider.';
    const error = new Error(message);
    error.code = 'PAYMENT_GATEWAY_ERROR';
    throw error;
  }
  return data;
}

export async function fetchRazorpayPayment(config, paymentId) {
  if (!razorpayConfigured(config)) {
    throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  }
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const response = await fetch(`${config.razorpayApiBase}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: { Authorization: `Basic ${auth}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.description || 'Unable to verify payment with provider.');
    error.code = 'PAYMENT_GATEWAY_ERROR';
    throw error;
  }
  return data;
}

export async function refundRazorpayPayment(config, paymentId, { amountMinor, notes = {} }) {
  if (!razorpayConfigured(config)) {
    throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  }
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const response = await fetch(`${config.razorpayApiBase}/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: amountMinor, notes }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.description || 'Refund failed at payment provider.');
    error.code = 'PAYMENT_GATEWAY_ERROR';
    throw error;
  }
  return data;
}
