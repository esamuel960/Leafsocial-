'use strict';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.MONETIZE_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, status, data) {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });

  const body = req.method === 'POST' ? await readBody(req) : {};
  const reference = String(req.query?.reference || req.query?.ref || body.reference || body.tx_ref || '').trim();
  const provider = String(req.query?.provider || body.provider || (reference.includes('FLUTTERWAVE') ? 'flutterwave' : (reference.includes('STRIPE') ? 'stripe' : 'paystack'))).toLowerCase();

  if (!reference || reference.length < 4) {
    return sendJson(res, 400, { ok: false, error: 'Transaction reference is required.' });
  }
  if (!['paystack', 'flutterwave', 'stripe'].includes(provider)) {
    return sendJson(res, 400, { ok: false, error: 'Unsupported provider.' });
  }

  const keyEnv = provider === 'paystack' ? 'PAYSTACK_SECRET_KEY'
    : (provider === 'flutterwave' ? 'FLUTTERWAVE_SECRET_KEY' : 'STRIPE_SECRET_KEY');
  const secretKey = process.env[keyEnv];

  if (!secretKey) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'sandbox',
      live: false,
      verified: reference.startsWith('LS-'),
      status: reference.startsWith('LS-') ? 'sandbox_verified' : 'unknown',
      provider,
      reference,
      missingEnv: [keyEnv],
      message: `Sandbox verification complete. Add ${keyEnv} in Vercel to verify live ${provider} transactions.`
    });
  }

  try {
    if (provider === 'paystack') {
      const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secretKey}` }
      });
      const data = await r.json().catch(() => ({}));
      const tx = data?.data || {};
      const ok = Boolean(r.ok && data.status && tx.status === 'success');
      return sendJson(res, ok ? 200 : 402, {
        ok,
        mode: 'live',
        live: true,
        verified: ok,
        provider,
        reference,
        status: tx.status || 'failed',
        currency: tx.currency || 'NGN',
        amount: tx.amount ? tx.amount / 100 : 0,
        paidAt: tx.paid_at || null,
        customerEmail: tx.customer?.email || null,
        metadata: tx.metadata || null
      });
    }

    if (provider === 'flutterwave') {
      const r = await fetch(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secretKey}` }
      });
      const data = await r.json().catch(() => ({}));
      const tx = data?.data || {};
      const ok = Boolean(r.ok && data.status === 'success' && tx.status === 'successful');
      return sendJson(res, ok ? 200 : 402, {
        ok,
        mode: 'live',
        live: true,
        verified: ok,
        provider,
        reference,
        status: tx.status || 'failed',
        currency: tx.currency || 'NGN',
        amount: Number(tx.amount) || 0,
        paidAt: tx.created_at || null,
        customerEmail: tx.customer?.email || null,
        metadata: tx.meta || null
      });
    }

    // Stripe checkout session lookup (reference passed as session id cs_...)
    const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secretKey}` }
    });
    const tx = await r.json().catch(() => ({}));
    const ok = Boolean(r.ok && tx.payment_status === 'paid');
    return sendJson(res, ok ? 200 : 402, {
      ok,
      mode: 'live',
      live: true,
      verified: ok,
      provider,
      reference,
      status: tx.payment_status || 'unpaid',
      currency: String(tx.currency || 'usd').toUpperCase(),
      amount: tx.amount_total ? tx.amount_total / 100 : 0,
      customerEmail: tx.customer_email || tx.customer_details?.email || null,
      metadata: tx.metadata || null
    });
  } catch (err) {
    return sendJson(res, 502, { ok: false, error: err?.message || 'Verification request failed.' });
  }
};
