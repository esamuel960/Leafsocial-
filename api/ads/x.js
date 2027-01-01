'use strict';

const crypto = require('crypto');
const { setCors, sendJson, readBody, verifyWriteAccess, getEnvStatus, validateXPayload } = require('./_shared');

function pctEncode(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildOAuth1Header(method, fullUrl) {
  const u = new URL(fullUrl);
  const baseUrl = `${u.origin}${u.pathname}`;
  const oauthParams = {
    oauth_consumer_key: process.env.X_API_KEY || '',
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: process.env.X_ACCESS_TOKEN || '',
    oauth_version: '1.0'
  };
  const all = [];
  u.searchParams.forEach((v, k) => all.push([pctEncode(k), pctEncode(v)]));
  Object.entries(oauthParams).forEach(([k, v]) => all.push([pctEncode(k), pctEncode(v)]));
  all.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const paramStr = all.map(([k, v]) => `${k}=${v}`).join('&');
  const sigBase = `${method.toUpperCase()}&${pctEncode(baseUrl)}&${pctEncode(paramStr)}`;
  const sigKey = `${pctEncode(process.env.X_API_SECRET || '')}&${pctEncode(process.env.X_ACCESS_TOKEN_SECRET || '')}`;
  oauthParams.oauth_signature = crypto.createHmac('sha1', sigKey).update(sigBase).digest('base64');
  return 'OAuth ' + Object.entries(oauthParams).sort().map(([k, v]) => `${pctEncode(k)}="${pctEncode(v)}"`).join(', ');
}

async function xAdsFetch(path, method = 'GET', body = null) {
  const url = `https://ads-api.x.com/12${path}`;
  const authMode = (process.env.X_ADS_AUTH_MODE || 'oauth2').toLowerCase() === 'oauth1a' ? 'oauth1a' : 'oauth2';
  const authHeader = authMode === 'oauth1a'
    ? buildOAuth1Header(method, url)
    : `Bearer ${process.env.X_ADS_OAUTH2_TOKEN}`;

  const opts = {
    method,
    headers: { Authorization: authHeader, 'Content-Type': 'application/json' }
  };
  if (body && method !== 'GET') opts.body = JSON.stringify(body);
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.errors) {
    const msg = Array.isArray(data.errors) ? data.errors.map((e) => e.message).join('; ') : `X Ads API HTTP ${r.status}`;
    const err = new Error(msg);
    err.status = r.status;
    err.details = data.errors || data;
    throw err;
  }
  return data;
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const env = getEnvStatus().x;

  if (req.method === 'GET') {
    if (!env.configured) {
      return sendJson(res, 200, {
        ok: true, mode: 'sandbox', live: false, authMode: env.authMode,
        message: 'X Ads API credentials not set in Vercel env vars yet. (Approval-gated, separate from pay-per-use X API.)',
        missingEnv: env.missingEnv,
        campaigns: []
      });
    }
    try {
      const acct = encodeURIComponent(process.env.X_ADS_ACCOUNT_ID);
      const [camps, funds] = await Promise.all([
        xAdsFetch(`/accounts/${acct}/campaigns?with_deleted=false&count=25`),
        xAdsFetch(`/accounts/${acct}/funding_instruments`).catch(() => ({ data: [] }))
      ]);
      return sendJson(res, 200, {
        ok: true, mode: 'live', live: true, authMode: env.authMode,
        campaigns: camps.data || [],
        fundingInstruments: funds.data || []
      });
    } catch (err) {
      return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
    }
  }

  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });

  const body = await readBody(req);
  const action = String(body.action || 'validate').toLowerCase();

  if (action === 'pause' || action === 'resume') {
    if (!env.configured) {
      return sendJson(res, 200, { ok: true, mode: 'sandbox', live: false, action, campaignId: body.campaignId, status: action === 'pause' ? 'PAUSED' : 'ACTIVE' });
    }
    const auth = await verifyWriteAccess(req);
    if (!auth.ok) return sendJson(res, 401, { ok: false, error: auth.error });
    try {
      const acct = encodeURIComponent(process.env.X_ADS_ACCOUNT_ID);
      const next = action === 'pause' ? 'PAUSED' : 'ACTIVE';
      const out = await xAdsFetch(`/accounts/${acct}/campaigns/${encodeURIComponent(body.campaignId)}?entity_status=${next}`, 'PUT');
      return sendJson(res, 200, { ok: true, mode: 'live', live: true, result: out, status: next });
    } catch (err) {
      return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
    }
  }

  const check = validateXPayload(body);
  if (!check.ok) {
    return sendJson(res, 400, { ok: false, errors: check.errors, warnings: check.warnings, payload: check.apiRequest });
  }
  if (action === 'validate' || !env.configured) {
    return sendJson(res, 200, {
      ok: true,
      mode: env.configured ? 'validated_live_ready' : 'sandbox',
      live: false,
      authMode: env.authMode,
      missingEnv: env.missingEnv,
      warnings: check.warnings,
      payload: check.apiRequest,
      message: env.configured
        ? `Validated and ready via X Ads API v12 (${env.authMode.toUpperCase()}, defaults to PAUSED).`
        : 'Validated in Sandbox mode. Add X Ads API credentials in Vercel env vars for live launch.'
    });
  }

  const auth = await verifyWriteAccess(req);
  if (!auth.ok) return sendJson(res, 401, { ok: false, error: auth.error });

  try {
    const acct = encodeURIComponent(process.env.X_ADS_ACCOUNT_ID);
    const camp = await xAdsFetch(`/accounts/${acct}/campaigns`, 'POST', {
      name: check.apiRequest.campaign.name,
      funding_instrument_id: check.apiRequest.campaign.funding_instrument_id,
      daily_budget_amount_local_micro: check.apiRequest.campaign.daily_budget_amount_local_micro,
      entity_status: 'PAUSED'
    });
    const campId = camp.data?.id;
    const li = campId ? await xAdsFetch(`/accounts/${acct}/line_items`, 'POST', {
      campaign_id: campId,
      name: check.apiRequest.line_item.name,
      objective: check.apiRequest.line_item.objective,
      placements: check.apiRequest.line_item.placements,
      product_type: check.apiRequest.line_item.product_type,
      bid_type: check.apiRequest.line_item.bid_type,
      entity_status: 'PAUSED'
    }) : null;
    return sendJson(res, 200, {
      ok: true, mode: 'live', live: true, authMode: env.authMode,
      campaignId: campId, lineItemId: li?.data?.id || null,
      status: 'PAUSED',
      warnings: check.warnings
    });
  } catch (err) {
    return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
  }
};
