'use strict';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.MONETIZE_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
  }

  const feePct = Math.max(0, Math.min(30, Number(process.env.MONETIZE_PLATFORM_FEE_PCT ?? 10)));
  const adsenseId = process.env.ADSENSE_PUBLISHER_ID || '';

  const payload = {
    ok: true,
    checkedAt: new Date().toISOString(),
    platformFeePct: feePct,
    gateways: {
      paystack: {
        label: 'Paystack (Nigeria / Africa)',
        currencies: ['NGN', 'USD', 'GHS', 'ZAR', 'KES'],
        configured: Boolean(process.env.PAYSTACK_SECRET_KEY),
        missingEnv: process.env.PAYSTACK_SECRET_KEY ? [] : ['PAYSTACK_SECRET_KEY']
      },
      flutterwave: {
        label: 'Flutterwave (Pan-Africa & Global)',
        currencies: ['NGN', 'USD', 'GBP', 'EUR', 'KES', 'GHS'],
        configured: Boolean(process.env.FLUTTERWAVE_SECRET_KEY),
        missingEnv: process.env.FLUTTERWAVE_SECRET_KEY ? [] : ['FLUTTERWAVE_SECRET_KEY']
      },
      stripe: {
        label: 'Stripe (Global Cards & Wallets)',
        currencies: ['USD', 'EUR', 'GBP', 'BDT'],
        configured: Boolean(process.env.STRIPE_SECRET_KEY),
        missingEnv: process.env.STRIPE_SECRET_KEY ? [] : ['STRIPE_SECRET_KEY']
      },
      adsense: {
        label: 'Google AdSense (Web Display Ads)',
        configured: /^ca-pub-\d{10,20}$/.test(adsenseId),
        publisherId: /^ca-pub-\d{10,20}$/.test(adsenseId) ? adsenseId : null,
        missingEnv: /^ca-pub-\d{10,20}$/.test(adsenseId) ? [] : ['ADSENSE_PUBLISHER_ID']
      }
    }
  };

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(payload));
};
