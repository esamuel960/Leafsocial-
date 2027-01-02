'use strict';

const crypto = require('crypto');

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || !ba.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => resolve(raw));
    req.on('error', () => resolve(''));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
  }

  const raw = await readRawBody(req);
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch (_) {}

  const paystackSig = req.headers['x-paystack-signature'];
  const flwHash = req.headers['verif-hash'];

  if (paystackSig) {
    const secret = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secret) {
      res.statusCode = 200;
      return res.end(JSON.stringify({ ok: true, mode: 'sandbox', verified: false, provider: 'paystack', note: 'PAYSTACK_SECRET_KEY not set in Vercel.' }));
    }
    const expected = crypto.createHmac('sha512', secret).update(raw).digest('hex');
    if (!safeEqual(paystackSig, expected)) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ ok: false, error: 'Invalid Paystack signature' }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      verified: true,
      provider: 'paystack',
      event: payload.event || 'unknown',
      reference: payload.data?.reference || null,
      status: payload.data?.status || null
    }));
  }

  if (flwHash) {
    const secretHash = process.env.FLUTTERWAVE_WEBHOOK_HASH || '';
    if (!secretHash) {
      res.statusCode = 200;
      return res.end(JSON.stringify({ ok: true, mode: 'sandbox', verified: false, provider: 'flutterwave', note: 'FLUTTERWAVE_WEBHOOK_HASH not set in Vercel.' }));
    }
    if (!safeEqual(flwHash, secretHash)) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ ok: false, error: 'Invalid Flutterwave webhook hash' }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      verified: true,
      provider: 'flutterwave',
      event: payload.event || 'unknown',
      reference: payload.data?.tx_ref || null,
      status: payload.data?.status || null
    }));
  }

  res.statusCode = 400;
  return res.end(JSON.stringify({ ok: false, error: 'Missing webhook signature header.' }));
};
