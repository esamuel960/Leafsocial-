'use strict';

const ALLOWED_SURFACES = new Set([
  'feed', 'profile', 'groups', 'stories', 'music', 'video', 'articles', 'invite', 'store', 'tip', 'subscription', 'traffic', 'ads'
]);
const ALLOWED_CURRENCIES = new Set(['USD', 'NGN', 'BDT', 'GBP', 'EUR', 'GHS', 'KES']);
const ALLOWED_PROVIDERS = new Set(['paystack', 'flutterwave', 'stripe']);
const SITE_ORIGIN = process.env.MONETIZE_SITE_ORIGIN || 'https://leafsocial-lilac.vercel.app';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.MONETIZE_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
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

function safeReturnUrl(candidate) {
  const fallback = `${SITE_ORIGIN}/monetize.html?tab=ledger&paid=1`;
  if (!candidate) return fallback;
  try {
    const u = new URL(String(candidate));
    const allowedOrigin = new URL(SITE_ORIGIN).origin;
    if (u.origin === allowedOrigin) return u.toString();
  } catch (_) {}
  return fallback;
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });

  const body = await readBody(req);
  const surface = String(body.surface || 'feed').toLowerCase();
  const provider = String(body.provider || 'paystack').toLowerCase();
  const currency = String(body.currency || 'USD').toUpperCase();
  const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
  const email = String(body.email || '').trim();
  const title = String(body.title || `LeafSocial ${surface} payment`).trim().slice(0, 120);
  const itemType = String(body.type || 'tip').toLowerCase().slice(0, 24);
  const creator = String(body.creator || 'LeafSocial Creator').trim().slice(0, 80);
  const returnUrl = safeReturnUrl(body.returnUrl);

  const errors = [];
  if (!ALLOWED_SURFACES.has(surface)) errors.push(`Unsupported surface: ${surface}`);
  if (!ALLOWED_PROVIDERS.has(provider)) errors.push(`Unsupported provider: ${provider} (use paystack, flutterwave, or stripe).`);
  if (!ALLOWED_CURRENCIES.has(currency)) errors.push(`Unsupported currency: ${currency}`);
  if (!(amount > 0 && amount <= 10000000)) errors.push('Amount must be greater than 0.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid buyer email address.');
  if (errors.length) return sendJson(res, 400, { ok: false, errors });

  const feePct = Math.max(0, Math.min(30, Number(process.env.MONETIZE_PLATFORM_FEE_PCT ?? 10)));
  const platformFee = Math.round(amount * (feePct / 100) * 100) / 100;
  const creatorNet = Math.round((amount - platformFee) * 100) / 100;
  const reference = `LS-${provider.toUpperCase()}-${Date.now()}-${Math.floor(Math.random() * 9999)}`;

  const keyEnv = provider === 'paystack' ? 'PAYSTACK_SECRET_KEY'
    : (provider === 'flutterwave' ? 'FLUTTERWAVE_SECRET_KEY' : 'STRIPE_SECRET_KEY');
  const secretKey = process.env[keyEnv];

  if (!secretKey) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'sandbox',
      live: false,
      provider,
      reference,
      surface,
      itemType,
      title,
      creator,
      currency,
      gross: amount,
      platformFeePct: feePct,
      platformFee,
      creatorNet,
      missingEnv: [keyEnv],
      message: `Sandbox checkout recorded! Add ${keyEnv} in Vercel Environment Variables to enable real ${provider} payments.`
    });
  }

  if (!email) {
    return sendJson(res, 400, { ok: false, errors: ['Buyer email is required for live payment checkout.'] });
  }

  try {
    if (provider === 'paystack') {
      const r = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          amount: Math.round(amount * 100),
          currency,
          reference,
          callback_url: returnUrl,
          metadata: { surface, itemType, title, creator, platformFeePct: feePct, creatorNet }
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.status) {
        return sendJson(res, r.status || 502, { ok: false, error: data.message || 'Paystack initialization failed.' });
      }
      return sendJson(res, 200, {
        ok: true, mode: 'live', live: true, provider, reference,
        checkoutUrl: data.data?.authorization_url || null,
        gross: amount, platformFeePct: feePct, platformFee, creatorNet, currency
      });
    }

    if (provider === 'flutterwave') {
      const r = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tx_ref: reference,
          amount,
          currency,
          redirect_url: returnUrl,
          customer: { email, name: body.buyerName || email.split('@')[0] },
          customizations: { title: 'LeafSocial Monetization', description: title },
          meta: { surface, itemType, creator, platformFeePct: feePct, creatorNet }
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.status !== 'success') {
        return sendJson(res, r.status || 502, { ok: false, error: data.message || 'Flutterwave initialization failed.' });
      }
      return sendJson(res, 200, {
        ok: true, mode: 'live', live: true, provider, reference,
        checkoutUrl: data.data?.link || null,
        gross: amount, platformFeePct: feePct, platformFee, creatorNet, currency
      });
    }

    // Stripe Checkout Sessions (form-encoded, zero dependencies)
    const params = new URLSearchParams();
    params.append('mode', 'payment');
    params.append('customer_email', email);
    params.append('success_url', `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}ref=${encodeURIComponent(reference)}`);
    params.append('cancel_url', `${SITE_ORIGIN}/monetize.html?tab=store&cancelled=1`);
    params.append('line_items[0][quantity]', '1');
    params.append('line_items[0][price_data][currency]', currency.toLowerCase());
    params.append('line_items[0][price_data][unit_amount]', String(Math.round(amount * 100)));
    params.append('line_items[0][price_data][product_data][name]', title);
    params.append('metadata[surface]', surface);
    params.append('metadata[reference]', reference);
    params.append('metadata[creator]', creator);

    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.url) {
      return sendJson(res, r.status || 502, { ok: false, error: data.error?.message || 'Stripe checkout session failed.' });
    }
    return sendJson(res, 200, {
      ok: true, mode: 'live', live: true, provider, reference,
      checkoutUrl: data.url,
      gross: amount, platformFeePct: feePct, platformFee, creatorNet, currency
    });
  } catch (err) {
    return sendJson(res, 502, { ok: false, error: err?.message || 'Payment gateway request failed.' });
  }
};
