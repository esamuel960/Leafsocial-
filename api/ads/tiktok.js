'use strict';

const { setCors, sendJson, readBody, verifyWriteAccess, getEnvStatus, validateTikTokPayload } = require('./_shared');

async function ttFetch(path, method = 'GET', body = null) {
  const url = `https://business-api.tiktok.com/open_api/v1.3${path}`;
  const opts = {
    method,
    headers: {
      'Access-Token': process.env.TIKTOK_ACCESS_TOKEN,
      'Content-Type': 'application/json'
    }
  };
  if (body && method !== 'GET') opts.body = JSON.stringify(body);
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || (data.code !== undefined && data.code !== 0)) {
    const err = new Error(data.message || `TikTok API HTTP ${r.status}`);
    err.status = r.status >= 400 ? r.status : 400;
    err.details = data;
    throw err;
  }
  return data.data || data;
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const env = getEnvStatus().tiktok;

  if (req.method === 'GET') {
    if (!env.configured) {
      return sendJson(res, 200, {
        ok: true, mode: 'sandbox', live: false,
        message: 'TikTok Marketing API credentials not set in Vercel env vars yet.',
        missingEnv: env.missingEnv,
        campaigns: []
      });
    }
    try {
      const adv = encodeURIComponent(process.env.TIKTOK_ADVERTISER_ID);
      const data = await ttFetch(`/campaign/get/?advertiser_id=${adv}&page_size=25`);
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      const report = await ttFetch(
        `/report/integrated/get/?advertiser_id=${adv}&report_type=BASIC&data_level=AUCTION_CAMPAIGN&dimensions=["campaign_id"]&metrics=["spend","impressions","clicks","reach"]&start_date=${start}&end_date=${end}`
      ).catch(() => ({ list: [] }));
      return sendJson(res, 200, {
        ok: true, mode: 'live', live: true,
        campaigns: data.list || [],
        insights: report.list || []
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
      return sendJson(res, 200, { ok: true, mode: 'sandbox', live: false, action, campaignId: body.campaignId, status: action === 'pause' ? 'DISABLE' : 'ENABLE' });
    }
    const auth = await verifyWriteAccess(req);
    if (!auth.ok) return sendJson(res, 401, { ok: false, error: auth.error });
    try {
      const op = action === 'pause' ? 'DISABLE' : 'ENABLE';
      const out = await ttFetch('/campaign/status/update/', 'POST', {
        advertiser_id: process.env.TIKTOK_ADVERTISER_ID,
        campaign_ids: [String(body.campaignId)],
        operation_status: op
      });
      return sendJson(res, 200, { ok: true, mode: 'live', live: true, result: out, status: op });
    } catch (err) {
      return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
    }
  }

  const check = validateTikTokPayload(body);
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
        ? 'Validated and ready for TikTok v1.3 vertical video launch (defaults to DISABLE/PAUSED).'
        : 'Validated in Sandbox mode. Add TIKTOK_ACCESS_TOKEN and TIKTOK_ADVERTISER_ID in Vercel env vars for live launch.'
    });
  }

  const auth = await verifyWriteAccess(req);
  if (!auth.ok) return sendJson(res, 401, { ok: false, error: auth.error });

  try {
    const camp = await ttFetch('/campaign/create/', 'POST', check.apiRequest.campaign_create);
    let videoId = body.videoId || null;
    if (!videoId && check.apiRequest.video_upload.video_url) {
      const up = await ttFetch('/file/video/ad/upload/', 'POST', {
        advertiser_id: process.env.TIKTOK_ADVERTISER_ID,
        upload_type: 'UPLOAD_BY_URL',
        video_url: check.apiRequest.video_upload.video_url,
        file_name: check.apiRequest.video_upload.file_name
      });
      videoId = up.video_id || (Array.isArray(up) ? up[0]?.video_id : null);
    }
    const adgroup = await ttFetch('/adgroup/create/', 'POST', {
      ...check.apiRequest.adgroup_create,
      campaign_id: camp.campaign_id
    });
    let ad = null;
    if (videoId) {
      ad = await ttFetch('/ad/create/', 'POST', {
        advertiser_id: process.env.TIKTOK_ADVERTISER_ID,
        adgroup_id: adgroup.adgroup_id,
        creatives: [{
          ad_name: check.apiRequest.ad_create.ad_name,
          ad_format: 'SINGLE_VIDEO',
          video_id: videoId,
          ad_text: check.apiRequest.ad_create.ad_text,
          landing_page_url: check.apiRequest.ad_create.landing_page_url,
          call_to_action: check.apiRequest.ad_create.call_to_action,
          ...(process.env.TIKTOK_IDENTITY_ID ? { identity_id: process.env.TIKTOK_IDENTITY_ID, identity_type: 'CUSTOMIZED_USER' } : {})
        }]
      });
    }
    return sendJson(res, 200, {
      ok: true, mode: 'live', live: true,
      campaignId: camp.campaign_id, adgroupId: adgroup.adgroup_id, videoId, ad,
      status: 'DISABLE',
      warnings: check.warnings
    });
  } catch (err) {
    return sendJson(res, err.status || 502, { ok: false, error: err.message, details: err.details || null });
  }
};
