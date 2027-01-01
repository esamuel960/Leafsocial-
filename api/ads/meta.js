'use strict';

const { setCors, sendJson, readBody, verifyWriteAccess, getEnvStatus, validateMetaPayload } = require('./_shared');

async function metaFetch(path, options = {}) {
  const version = process.env.META_GRAPH_VERSION || 'v27.0';
  const token = process.env.META_ACCESS_TOKEN;
  const sep = path.includes('?') ? '&' : '?';
  const url = `https://graph.facebook.com/${version}${path}${sep}access_token=${encodeURIComponent(token)}`;
  const r = await fetch(url, options);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) {
    const errMsg = data?.error?.message || `Meta API HTTP ${r.status}`;
    const err = new Error(errMsg);
    err.status = r.status;
    err.details = data?.error || data;
    throw err;
  }
  return data;
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const env = getEnvStatus().meta;

  if (req.method === 'GET') {
    if (!env.configured) {
      return sendJson(res, 200, {
        ok: true, mode: 'sandbox', live: false,
        message: 'Meta Marketing API credentials not set in Vercel env vars yet.',
        missingEnv: env.missingEnv,
        campaigns: [],
        insightsBreakdown: ['publisher_platform', 'platform_position']
      });
    }
    try {
      const acct = process.env.META_AD_ACCOUNT_ID.startsWith('act_')
        ? process.env.META_AD_ACCOUNT_ID
        : `act_${process.env.META_AD_ACCOUNT_ID}`;
      const [campRes, insRes] = await Promise.all([
        metaFetch(`/${acct}/campaigns?fields=id,name,objective,status,effective_status,daily_budget,created_time&limit=25`),
        metaFetch(`/${acct}/insights?fields=campaign_id,campaign_name,impressions,reach,clicks,spend,actions&breakdowns=publisher_platform,platform_position&date_preset=last_30d`)
      ]);
      return sendJson(res, 200, {
        ok: true, mode: 'live', live: true, version: env.version,
        campaigns: campRes.data || [],
        insights: insRes.data || []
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
      const nextStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
      const out = await metaFetch(`/${encodeURIComponent(body.campaignId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      return sendJson(res, 200, { ok: true, mode: 'live', live: true, result: out, status: nextStatus });
    } catch (err) {
      return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
    }
  }

  const check = validateMetaPayload(body);
  if (!check.ok) {
    return sendJson(res, 400, { ok: false, errors: check.errors, warnings: check.warnings, payload: check.apiRequest });
  }
  if (action === 'validate' || !env.configured) {
    return sendJson(res, 200, {
      ok: true,
      mode: env.configured ? 'validated_live_ready' : 'sandbox',
      live: false,
      missingEnv: env.missingEnv,
      warnings: check.warnings,
      payload: check.apiRequest,
      message: env.configured
        ? 'Validated and ready to launch via Meta Marketing API (defaults to PAUSED).'
        : 'Validated in Sandbox mode. Add META_ACCESS_TOKEN, META_AD_ACCOUNT_ID, and META_PAGE_ID in Vercel env vars for live launch.'
    });
  }

  const auth = await verifyWriteAccess(req);
  if (!auth.ok) return sendJson(res, 401, { ok: false, error: auth.error });

  try {
    const acct = process.env.META_AD_ACCOUNT_ID.startsWith('act_')
      ? process.env.META_AD_ACCOUNT_ID
      : `act_${process.env.META_AD_ACCOUNT_ID}`;
    const camp = await metaFetch(`/${acct}/campaigns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(check.apiRequest.campaign)
    });
    const adset = await metaFetch(`/${acct}/adsets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...check.apiRequest.adset, campaign_id: camp.id })
    });
    // Check effective_whatsapp_positions when Status ads are requested
    let effectiveWhatsappPositions = null;
    if (body.placements?.whatsapp_status && adset.id) {
      try {
        const eff = await metaFetch(`/${adset.id}?fields=effective_whatsapp_positions`);
        effectiveWhatsappPositions = eff.effective_whatsapp_positions || null;
      } catch (_) {}
    }
    const creative = await metaFetch(`/${acct}/adcreatives`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(check.apiRequest.creative)
    });
    const ad = await metaFetch(`/${acct}/ads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `${check.apiRequest.campaign.name} — Ad`,
        adset_id: adset.id,
        creative: { creative_id: creative.id },
        status: 'PAUSED'
      })
    });
    return sendJson(res, 200, {
      ok: true, mode: 'live', live: true,
      campaignId: camp.id, adsetId: adset.id, creativeId: creative.id, adId: ad.id,
      status: 'PAUSED',
      effective_whatsapp_positions: effectiveWhatsappPositions,
      warnings: check.warnings
    });
  } catch (err) {
    return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
  }
};
