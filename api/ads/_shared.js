'use strict';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://hgqcflcebwulalpatdxk.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const EU_UK_CODES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'UK'
]);

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ADS_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-ads-admin-key');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, status, payload) {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

async function verifyWriteAccess(req) {
  const adminKey = process.env.ADS_ADMIN_KEY;
  const providedKey = req.headers['x-ads-admin-key'];
  if (adminKey && providedKey && providedKey === adminKey) {
    return { ok: true, mode: 'admin_key' };
  }
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ') && SUPABASE_ANON_KEY) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
        });
        if (r.ok) {
          const user = await r.json();
          if (user && user.id) return { ok: true, mode: 'supabase_user', userId: user.id };
        }
      } catch (_) {}
    }
  }
  // If ADS_ADMIN_KEY is configured, fail closed on live mutations
  if (adminKey) {
    return { ok: false, error: 'Unauthorized: provide valid x-ads-admin-key or signed-in LeafSocial Bearer token.' };
  }
  // If no admin key is set and caller wants sandbox validation, allow; live mutations require ADS_ADMIN_KEY or JWT
  return { ok: false, requireAuthHint: true, error: 'Live ad spend mutations require ADS_ADMIN_KEY or a verified Supabase Bearer JWT in Vercel env vars.' };
}

function getEnvStatus() {
  const metaVersion = process.env.META_GRAPH_VERSION || 'v27.0';
  const metaMissing = ['META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID'].filter((k) => !process.env[k]);
  const tiktokMissing = ['TIKTOK_ACCESS_TOKEN', 'TIKTOK_ADVERTISER_ID'].filter((k) => !process.env[k]);
  const xAuthMode = (process.env.X_ADS_AUTH_MODE || 'oauth2').toLowerCase() === 'oauth1a' ? 'oauth1a' : 'oauth2';
  const xRequired = xAuthMode === 'oauth1a'
    ? ['X_ADS_ACCOUNT_ID', 'X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_TOKEN_SECRET']
    : ['X_ADS_ACCOUNT_ID', 'X_ADS_OAUTH2_TOKEN'];
  const xMissing = xRequired.filter((k) => !process.env[k]);

  return {
    meta: {
      label: 'Meta Marketing API (Facebook, Instagram & WhatsApp)',
      version: metaVersion,
      baseUrl: `https://graph.facebook.com/${metaVersion}`,
      configured: metaMissing.length === 0,
      missingEnv: metaMissing,
      optionalEnv: ['META_INSTAGRAM_ACTOR_ID', 'META_WHATSAPP_PHONE_NUMBER', 'META_PIXEL_ID'],
      surfaces: ['facebook_feed', 'facebook_reels', 'instagram_feed', 'instagram_stories', 'instagram_reels', 'click_to_whatsapp', 'whatsapp_status']
    },
    tiktok: {
      label: 'TikTok Marketing API (API for Business)',
      version: 'v1.3',
      baseUrl: 'https://business-api.tiktok.com/open_api/v1.3',
      configured: tiktokMissing.length === 0,
      missingEnv: tiktokMissing,
      optionalEnv: ['TIKTOK_IDENTITY_ID', 'TIKTOK_PIXEL_ID'],
      rules: ['vertical_video_first_9_16', 'no_static_image_standard_feed']
    },
    x: {
      label: 'X (Twitter) Ads API',
      version: '12',
      baseUrl: 'https://ads-api.x.com/12',
      authMode: xAuthMode,
      configured: xMissing.length === 0,
      missingEnv: xMissing,
      optionalEnv: ['X_ADS_FUNDING_INSTRUMENT_ID', 'X_ADS_OAUTH2_CLIENT_ID', 'X_ADS_OAUTH2_CLIENT_SECRET', 'X_ADS_AUTH_MODE'],
      note: 'Approval-gated Ads API, separate from pay-per-use general X API; no extra per-call fee for approved developers.'
    },
    security: {
      adminKeyConfigured: Boolean(process.env.ADS_ADMIN_KEY),
      supabaseJwtVerificationEnabled: Boolean(SUPABASE_ANON_KEY)
    }
  };
}

function normalizeCountries(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(',');
  return [...new Set(list.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
}

function validateMetaPayload(body) {
  const errors = [];
  const warnings = [];
  const placements = body.placements || {};
  const fbFeed = Boolean(placements.facebook_feed);
  const fbReels = Boolean(placements.facebook_reels);
  const igFeed = Boolean(placements.instagram_feed);
  const igStories = Boolean(placements.instagram_stories);
  const igReels = Boolean(placements.instagram_reels);
  const ctwa = Boolean(placements.click_to_whatsapp);
  const waStatus = Boolean(placements.whatsapp_status);

  if (!body.name || !String(body.name).trim()) errors.push('Campaign name is required.');
  if (!fbFeed && !fbReels && !igFeed && !igStories && !igReels && !ctwa && !waStatus) {
    errors.push('Select at least one Meta placement (Facebook, Instagram, or WhatsApp).');
  }

  // HARD RULE: WhatsApp Status placement requires Instagram Stories enabled
  if (waStatus && !igStories) {
    errors.push('WhatsApp Status placement requires enabling Instagram Stories as well (Meta does not allow Status-only campaigns).');
  }
  if (waStatus) {
    warnings.push('WhatsApp Status ads run strictly in the Updates tab (never personal chats) and share budget delivery with Instagram Stories.');
    warnings.push('Attribution note: WhatsApp Status replies may omit ctwa_clid click IDs; track with breakdowns=publisher_platform,platform_position.');
  }

  const countries = normalizeCountries(body.countries || ['NG']);
  if (!countries.length) errors.push('Provide at least one 2-letter target country code (e.g., NG, GH, US).');
  const blockedEu = countries.filter((c) => EU_UK_CODES.has(c));
  if (waStatus && blockedEu.length) {
    warnings.push(`WhatsApp Status ads do not deliver in the EU or UK (${blockedEu.join(', ')} will receive Instagram Stories only).`);
  }

  const budgetDaily = Number(body.dailyBudget || 0);
  if (!(budgetDaily > 0)) errors.push('Daily budget must be greater than 0.');

  const publisher_platforms = [];
  const facebook_positions = [];
  const instagram_positions = [];
  const whatsapp_positions = [];
  if (fbFeed || fbReels || (ctwa && !igFeed && !igStories && !igReels)) {
    publisher_platforms.push('facebook');
    if (fbFeed) facebook_positions.push('feed');
    if (fbReels) facebook_positions.push('facebook_reels');
    if (!facebook_positions.length) facebook_positions.push('feed');
  }
  if (igFeed || igStories || igReels) {
    publisher_platforms.push('instagram');
    if (igFeed) instagram_positions.push('stream');
    if (igStories) instagram_positions.push('story');
    if (igReels) instagram_positions.push('reels');
  }
  if (waStatus) {
    publisher_platforms.push('whatsapp');
    whatsapp_positions.push('status');
  }

  const waPhone = String(body.whatsappPhone || process.env.META_WHATSAPP_PHONE_NUMBER || '').trim();
  if (ctwa && !waPhone) {
    warnings.push('Click-to-WhatsApp selected without a WhatsApp Business phone number; configure whatsappPhone or META_WHATSAPP_PHONE_NUMBER before live launch.');
  }

  const objective = body.objective || (ctwa ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_TRAFFIC');
  const targeting = {
    geo_locations: { countries },
    age_min: Math.max(18, Math.min(65, Number(body.ageMin) || 18)),
    age_max: Math.max(18, Math.min(65, Number(body.ageMax) || 55)),
    publisher_platforms,
    ...(facebook_positions.length ? { facebook_positions } : {}),
    ...(instagram_positions.length ? { instagram_positions } : {}),
    ...(whatsapp_positions.length ? { whatsapp_positions } : {})
  };

  const apiRequest = {
    campaign: {
      name: String(body.name || '').trim(),
      objective,
      status: 'PAUSED',
      special_ad_categories: []
    },
    adset: {
      name: `${String(body.name || 'LeafSocial').trim()} — Ad Set`,
      daily_budget: Math.round(budgetDaily * 100),
      billing_event: 'IMPRESSIONS',
      optimization_goal: ctwa ? 'CONVERSATIONS' : 'LINK_CLICKS',
      ...(ctwa ? { destination_type: 'WHATSAPP' } : {}),
      targeting,
      ...(ctwa || waStatus ? { promoted_object: { page_id: process.env.META_PAGE_ID || '<META_PAGE_ID>', ...(waPhone ? { whatsapp_phone_number: waPhone } : {}) } } : {}),
      status: 'PAUSED'
    },
    creative: {
      name: `${String(body.name || 'LeafSocial').trim()} — Creative`,
      object_story_spec: {
        page_id: process.env.META_PAGE_ID || '<META_PAGE_ID>',
        link_data: {
          link: String(body.destinationUrl || 'https://leafsocial-lilac.vercel.app/invite.html?src=facebook'),
          message: String(body.body || 'Join LeafSocial — connect, create music/videos & build community!'),
          name: String(body.headline || 'LeafSocial — Connect & Create'),
          call_to_action: { type: ctwa ? 'WHATSAPP_MESSAGE' : (body.cta || 'LEARN_MORE') }
        }
      }
    }
  };

  return { ok: errors.length === 0, errors, warnings, apiRequest };
}

function validateTikTokPayload(body) {
  const errors = [];
  const warnings = [];
  const format = String(body.creativeFormat || 'vertical_video').toLowerCase();
  const aspect = String(body.aspectRatio || '9:16').trim();

  if (!body.name || !String(body.name).trim()) errors.push('Campaign name is required.');
  if (!(Number(body.dailyBudget) > 0)) errors.push('Daily budget must be greater than 0.');

  // HARD RULE: TikTok standard feeds must be vertical video-first
  if (format === 'static_image' || format === 'image') {
    errors.push('Static image ads are unsupported or perform poorly in standard TikTok feeds. Upload or shoot a 9:16 vertical video instead (use LeafSocial Studio → Video 9:16).');
  } else if (aspect !== '9:16' && aspect !== '4:5') {
    warnings.push(`Aspect ratio ${aspect} detected. TikTok performs best with 9:16 vertical video (e.g., 1080×1920 or 720×1280).`);
  }

  const countries = normalizeCountries(body.countries || ['NG']);
  if (!countries.length) errors.push('Provide at least one target country code.');

  const apiRequest = {
    campaign_create: {
      advertiser_id: process.env.TIKTOK_ADVERTISER_ID || '<TIKTOK_ADVERTISER_ID>',
      campaign_name: String(body.name || '').trim(),
      objective_type: body.objective || 'TRAFFIC',
      budget_mode: 'BUDGET_MODE_DAY',
      budget: Number(body.dailyBudget) || 20,
      operation_status: 'DISABLE'
    },
    adgroup_create: {
      advertiser_id: process.env.TIKTOK_ADVERTISER_ID || '<TIKTOK_ADVERTISER_ID>',
      adgroup_name: `${String(body.name || 'LeafSocial').trim()} — Vertical Feed`,
      placement_type: 'PLACEMENT_TYPE_NORMAL',
      placements: ['PLACEMENT_TIKTOK'],
      location_ids: countries,
      age_groups: body.ageGroups || ['AGE_18_24', 'AGE_25_34', 'AGE_35_44'],
      budget_mode: 'BUDGET_MODE_DAY',
      budget: Number(body.dailyBudget) || 20,
      billing_event: 'CPC',
      optimization_goal: body.objective === 'VIDEO_VIEWS' ? 'VIDEO_VIEW' : 'CLICK',
      operation_status: 'DISABLE'
    },
    video_upload: {
      advertiser_id: process.env.TIKTOK_ADVERTISER_ID || '<TIKTOK_ADVERTISER_ID>',
      upload_type: body.videoUrl ? 'UPLOAD_BY_URL' : 'UPLOAD_BY_FILE',
      video_url: body.videoUrl || null,
      file_name: body.videoName || 'leafsocial-vertical-9x16.mp4',
      aspect_ratio: aspect
    },
    ad_create: {
      advertiser_id: process.env.TIKTOK_ADVERTISER_ID || '<TIKTOK_ADVERTISER_ID>',
      ad_name: `${String(body.name || 'LeafSocial').trim()} — Ad`,
      ad_format: 'SINGLE_VIDEO',
      ad_text: String(body.body || 'Create 4-part music, duets & comedy skits on LeafSocial!').slice(0, 100),
      landing_page_url: String(body.destinationUrl || 'https://leafsocial-lilac.vercel.app/invite.html?src=tiktok'),
      call_to_action: body.cta || 'LEARN_MORE',
      operation_status: 'DISABLE'
    }
  };

  return { ok: errors.length === 0, errors, warnings, apiRequest };
}

function validateXPayload(body) {
  const errors = [];
  const warnings = [];
  const text = String(body.body || '').trim();
  const authMode = (body.authMode || process.env.X_ADS_AUTH_MODE || 'oauth2').toLowerCase() === 'oauth1a' ? 'oauth1a' : 'oauth2';

  if (!body.name || !String(body.name).trim()) errors.push('Campaign name is required.');
  if (!(Number(body.dailyBudget) > 0)) errors.push('Daily budget must be greater than 0.');
  if (!text) errors.push('Promoted post text is required.');
  if (text.length > 280) errors.push(`Post text is ${text.length} chars (max 280 for standard X post).`);

  if (authMode === 'oauth1a') {
    warnings.push('OAuth 1.0a selected. X recommends OAuth 2.0 user-context PKCE tokens for new Ads API integrations.');
  }
  warnings.push('X Ads API is approval-gated and separate from the pay-per-use general X API (no extra per-call fee for approved Ads developers).');

  const fundingId = body.fundingInstrumentId || process.env.X_ADS_FUNDING_INSTRUMENT_ID || '<X_FUNDING_INSTRUMENT_ID>';
  const dailyMicro = Math.round((Number(body.dailyBudget) || 20) * 1_000_000);
  const countries = normalizeCountries(body.countries || ['NG']);

  const apiRequest = {
    auth_mode: authMode,
    campaign: {
      account_id: process.env.X_ADS_ACCOUNT_ID || '<X_ADS_ACCOUNT_ID>',
      name: String(body.name || '').trim(),
      funding_instrument_id: fundingId,
      daily_budget_amount_local_micro: dailyMicro,
      entity_status: 'PAUSED'
    },
    line_item: {
      name: `${String(body.name || 'LeafSocial').trim()} — Line Item`,
      objective: body.objective || 'WEBSITE_CLICKS',
      placements: ['ALL_ON_TWITTER'],
      product_type: 'PROMOTED_TWEETS',
      bid_type: 'AUTO',
      entity_status: 'PAUSED',
      locations: countries
    },
    promoted_post: {
      text,
      card_title: String(body.headline || 'Join LeafSocial').slice(0, 70),
      website_url: String(body.destinationUrl || 'https://leafsocial-lilac.vercel.app/invite.html?src=x'),
      media_url: body.mediaUrl || null
    }
  };

  return { ok: errors.length === 0, errors, warnings, apiRequest };
}

module.exports = {
  setCors,
  sendJson,
  readBody,
  verifyWriteAccess,
  getEnvStatus,
  validateMetaPayload,
  validateTikTokPayload,
  validateXPayload
};
