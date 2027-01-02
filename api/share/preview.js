'use strict';

const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://leafsocial-lilac.vercel.app';
const BANNER_URL = `${SITE_ORIGIN}/og-invite-v3.jpg`;
const CHOIR_BANNER_URL = `${SITE_ORIGIN}/og-choir-v1.jpg`;
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://hgqcflcebwulalpatdxk.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhncWNmbGNlYnd1bGFscGF0ZHhrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1Mzk5NjgsImV4cCI6MjExMTExNTk2OH0.irlsfi5a7FwWUTlqYg4zfdODsR1EJ997Wftwi8aJdM8';

const CRAWLER_RE = /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|bingbot|googlebot|duckduckbot|applebot|embedly|vkshare|skypeuripreview|instagram|tiktok|bytespider|snapchat|iframely|opengraph|curl|wget/i;
const WA_GROUP_RE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_\-]{6,64}\/?$/;
const ALLOWED_PARTS = ['Soprano', 'Alto', 'Tenor', 'Bass', 'Instrumentalist', 'Skit & Drama Crew'];

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeImageUrl(u) {
  const s = String(u || '').trim();
  if (/^https:\/\//i.test(s)) return s;
  if (/^\/assets\//i.test(s)) return `${SITE_ORIGIN}${s}`;
  if (/^assets\//i.test(s)) return `${SITE_ORIGIN}/${s}`;
  return BANNER_URL;
}

function cleanSrc(raw) {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9_\-]/g, '').slice(0, 24);
  return s || 'invite';
}

function cleanRef(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9 ._\-]/g, '').trim().slice(0, 40);
}

function cleanChoir(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9 ._\-&']/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
}

function cleanPart(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return ALLOWED_PARTS.find(p => p.toLowerCase() === s) || '';
}

function cleanWaUrl(raw) {
  const s = String(raw || '').trim();
  return WA_GROUP_RE.test(s) ? s : '';
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

async function sbFetch(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      },
      signal: ctrl.signal
    });
    if (!r.ok) return null;
    const rows = await r.json().catch(() => null);
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  const rawType = String(req.query?.type || 'post').toLowerCase();
  const rawSrc = cleanSrc(req.query?.src || req.query?.source || req.query?.utm_source);
  const type = (rawType === 'choir' || (rawType === 'invite' && rawSrc === 'choir'))
    ? 'choir'
    : (rawType === 'invite' ? 'invite' : (rawType === 'profile' ? 'profile' : 'post'));
  const ua = String(req.headers['user-agent'] || '');
  const isCrawler = CRAWLER_RE.test(ua);

  // ---- Permanent WhatsApp Choir & Musical/Skit Studio Route (/c/:src, /i/choir) ----
  if (type === 'choir') {
    const isShortInviteAlias = rawType === 'invite' && rawSrc === 'choir';
    const src = isShortInviteAlias ? 'whatsapp' : cleanSrc(req.query?.src || req.query?.source || req.query?.utm_source || 'whatsapp');
    const choir = cleanChoir(req.query?.choir || '');
    const ref = cleanRef(req.query?.ref || '');
    const part = cleanPart(req.query?.part || '');
    const waUrl = cleanWaUrl(req.query?.wa || '');

    const shareQ = new URLSearchParams();
    if (choir) shareQ.set('choir', choir);
    if (ref) shareQ.set('ref', ref);
    if (part) shareQ.set('part', part);
    if (waUrl) shareQ.set('wa', waUrl);
    const shareQs = shareQ.toString();

    const canonical = `${SITE_ORIGIN}/choir-invite.html`;
    const sharePath = isShortInviteAlias ? '/i/choir' : `/c/${encodeURIComponent(src)}`;
    const shareUrl = `${SITE_ORIGIN}${sharePath}${shareQs ? `?${shareQs}` : ''}`;

    const destQ = new URLSearchParams({ src });
    if (choir) destQ.set('choir', choir);
    if (ref) destQ.set('ref', ref);
    if (part) destQ.set('part', part);
    if (waUrl) destQ.set('wa', waUrl);
    const destUrl = `${SITE_ORIGIN}/choir-invite.html?${destQ.toString()}`;

    let title = 'Join Our Choir Group on LeafSocial — Musical & Skit Studio';
    if (choir && ref) title = `${ref} invited you to ${choir} on LeafSocial — Musical & Skit Studio`;
    else if (choir) title = `Join ${choir} on LeafSocial — Musical & Skit Studio`;
    else if (ref) title = `${ref} invited you to Our Choir Group — Musical & Skit Studio`;

    const description = part
      ? `Join as ${part}! Rehearse Soprano, Alto, Tenor & Bass harmonies, record duets & challenges, and create skits with sound FX in our free built-in Musical & Skit Studio.`
      : 'Rehearse Soprano, Alto, Tenor & Bass harmonies, record duets & challenges, and create choir skits with sound FX in our free built-in Musical & Skit Studio. Join free!';

    const jsonLd = safeJsonForScript({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: choir ? `${choir} on LeafSocial` : 'LeafSocial Choir & Musical/Skit Studio',
      url: `${SITE_ORIGIN}/choir`,
      image: CHOIR_BANNER_URL,
      description,
      applicationCategory: 'MusicApplication',
      operatingSystem: 'Android, iOS, Web'
    });

    const choirHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#0c4124" />
  <link rel="canonical" href="${esc(canonical)}" />
  <link rel="image_src" href="${esc(CHOIR_BANNER_URL)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="LeafSocial Choir" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(shareUrl)}" />
  <meta property="og:image" content="${esc(CHOIR_BANNER_URL)}" />
  <meta property="og:image:url" content="${esc(CHOIR_BANNER_URL)}" />
  <meta property="og:image:secure_url" content="${esc(CHOIR_BANNER_URL)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Join Our Choir Group on LeafSocial — 4-Part SATB Musical Studio &amp; Skit Studio" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(CHOIR_BANNER_URL)}" />
  <meta name="twitter:image:src" content="${esc(CHOIR_BANNER_URL)}" />
  <meta name="twitter:image:alt" content="LeafSocial Choir Group Invitation — Musical &amp; Skit Studio banner" />
  <script type="application/ld+json">${jsonLd}</script>
  ${isCrawler ? '' : `<meta http-equiv="refresh" content="0;url=${esc(destUrl)}" />\n  <script>location.replace(${safeJsonForScript(destUrl)});</script>`}
</head>
<body style="margin:0;background:#0c4124;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px;">
  <main style="max-width:560px;">
    <img src="${esc(CHOIR_BANNER_URL)}" alt="LeafSocial Choir Group &amp; Musical/Skit Studio Banner" width="1200" height="630" style="width:100%;height:auto;border-radius:16px;margin-bottom:18px;box-shadow:0 18px 44px rgba(0,0,0,.4);" />
    <h1 style="font-size:24px;margin:0 0 10px;">${esc(title)}</h1>
    <p style="font-size:15px;opacity:.92;line-height:1.5;margin:0 0 18px;">${esc(description)}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
      <a href="${esc(destUrl)}" style="display:inline-block;background:#f4c44e;color:#0c4124;font-weight:800;text-decoration:none;padding:12px 24px;border-radius:12px;">Open Choir Hub &amp; Studios &rarr;</a>
      ${waUrl ? `<a href="${esc(waUrl)}" rel="noopener noreferrer" style="display:inline-block;background:#16a34a;color:#fff;font-weight:800;text-decoration:none;padding:12px 24px;border-radius:12px;">Join WhatsApp Choir Chat &rarr;</a>` : ''}
    </div>
  </main>
</body>
</html>`;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large');
    return res.end(choirHtml);
  }

  // ---- Permanent Invitation Link Route (/i/:src) ----
  if (type === 'invite') {
    const src = cleanSrc(req.query?.src || req.query?.source || req.query?.utm_source);
    const ref = cleanRef(req.query?.ref || '');
    const canonical = `${SITE_ORIGIN}/invite.html`;
    const shareUrl = ref
      ? `${SITE_ORIGIN}/i/${encodeURIComponent(src)}?ref=${encodeURIComponent(ref)}`
      : `${SITE_ORIGIN}/i/${encodeURIComponent(src)}`;
    const destParams = new URLSearchParams({ src });
    if (ref) destParams.set('ref', ref);
    const destUrl = `${SITE_ORIGIN}/invite.html?${destParams.toString()}`;

    const title = ref
      ? `${ref} invited you to LeafSocial — Join Free Today`
      : "You're Invited to LeafSocial — Connect, Share & Create";
    const description =
      'Real-time chats, 24h stories, local Marketplace, and music & video Studio. Join free in seconds!';
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'LeafSocial',
      url: SITE_ORIGIN,
      image: BANNER_URL,
      description,
      applicationCategory: 'SocialNetworkingApplication',
      operatingSystem: 'Android, iOS, Web'
    });

    const inviteHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#0c4124" />
  <link rel="canonical" href="${esc(canonical)}" />
  <link rel="image_src" href="${esc(BANNER_URL)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="LeafSocial" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(shareUrl)}" />
  <meta property="og:image" content="${esc(BANNER_URL)}" />
  <meta property="og:image:url" content="${esc(BANNER_URL)}" />
  <meta property="og:image:secure_url" content="${esc(BANNER_URL)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="You're Invited to LeafSocial — Stories, Chats, Marketplace & Creator Studio" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(BANNER_URL)}" />
  <meta name="twitter:image:src" content="${esc(BANNER_URL)}" />
  <meta name="twitter:image:alt" content="You're Invited to LeafSocial invitation banner" />
  <script type="application/ld+json">${jsonLd}</script>
  ${isCrawler ? '' : `<meta http-equiv="refresh" content="0;url=${esc(destUrl)}" />\n  <script>location.replace(${JSON.stringify(destUrl)});</script>`}
</head>
<body style="margin:0;background:#0c4124;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px;">
  <main style="max-width:540px;">
    <img src="${esc(BANNER_URL)}" alt="LeafSocial Invitation Banner" width="1200" height="630" style="width:100%;height:auto;border-radius:16px;margin-bottom:18px;box-shadow:0 18px 44px rgba(0,0,0,.4);" />
    <h1 style="font-size:24px;margin:0 0 10px;">${esc(title)}</h1>
    <p style="font-size:15px;opacity:.9;line-height:1.5;margin:0 0 18px;">${esc(description)}</p>
    <a href="${esc(destUrl)}" style="display:inline-block;background:#fff;color:#0c4124;font-weight:800;text-decoration:none;padding:12px 24px;border-radius:12px;">Open Invitation &rarr;</a>
  </main>
</body>
</html>`;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large');
    return res.end(inviteHtml);
  }

  // ---- Dynamic Post / Profile Preview Routes (/share/post/:id, /share/profile/:id) ----
  const rawId = String(req.query?.id || '').trim().slice(0, 120);
  const safeId = rawId.replace(/[^a-zA-Z0-9._\-]/g, '');

  let title = 'LeafSocial — Connect, Marketplace & Create';
  let description = 'Join LeafSocial for communities, 24h stories, local marketplace, live messaging, and creator tools.';
  let image = BANNER_URL;
  const targetUrl = safeId
    ? `${SITE_ORIGIN}/?${type}=${encodeURIComponent(safeId)}`
    : `${SITE_ORIGIN}/`;
  const shareUrl = safeId
    ? `${SITE_ORIGIN}/share/${type}/${encodeURIComponent(safeId)}`
    : `${SITE_ORIGIN}/`;

  if (safeId) {
    if (type === 'profile') {
      const prof = await sbFetch(`profiles?id=eq.${encodeURIComponent(safeId)}&select=id,full_name,role,bio,location,avatar_url,cover_url&limit=1`);
      if (prof) {
        title = `${prof.full_name || 'Member'} on LeafSocial`;
        const meta = [prof.role || 'Member', prof.location].filter(Boolean).join(' • ');
        description = (prof.bio || `${meta} — Connect, message, and follow updates on LeafSocial.`).slice(0, 180);
        image = safeImageUrl(prof.cover_url || prof.avatar_url);
      } else {
        title = 'View this profile on LeafSocial';
        description = 'Connect with friends and communities on LeafSocial. Tap to view this profile or join free.';
      }
    } else {
      const post = await sbFetch(`posts?id=eq.${encodeURIComponent(safeId)}&select=id,author_id,title,body,media_url,media_type&limit=1`);
      if (post) {
        let authorName = 'LeafSocial Member';
        if (post.author_id) {
          const ap = await sbFetch(`profiles?id=eq.${encodeURIComponent(post.author_id)}&select=full_name,avatar_url&limit=1`);
          if (ap?.full_name) authorName = ap.full_name;
        }
        title = post.title ? `${post.title} — ${authorName}` : `${authorName} on LeafSocial`;
        description = (post.body || `View ${authorName}'s post on LeafSocial — react, comment, and join free.`).replace(/\s+/g, ' ').trim().slice(0, 180);
        if (post.media_url && (!post.media_type || post.media_type === 'photo' || post.media_type === 'image' || /^image\//i.test(post.media_type))) {
          image = safeImageUrl(post.media_url);
        }
      } else {
        title = 'Shared Post on LeafSocial';
        description = 'Tap to view this shared post on LeafSocial — react, comment, and connect free.';
      }
    }
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="image_src" href="${esc(image)}" />
  <meta property="og:site_name" content="LeafSocial" />
  <meta property="og:type" content="${type === 'profile' ? 'profile' : 'article'}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${esc(image)}" />
  <meta property="og:image:url" content="${esc(image)}" />
  <meta property="og:image:secure_url" content="${esc(image)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:url" content="${esc(shareUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(image)}" />
  <meta name="twitter:image:src" content="${esc(image)}" />
  ${isCrawler ? '' : `<meta http-equiv="refresh" content="0;url=${esc(targetUrl)}" />`}
  <style>
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#f0f5f2; color:#0f1f16; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:18px; }
    .card { max-width:460px; width:100%; background:#fff; border:1px solid #d5e2da; border-radius:18px; overflow:hidden; box-shadow:0 14px 34px -10px rgba(10,42,24,0.16); }
    img { width:100%; max-height:240px; object-fit:cover; display:block; background:#0c4124; }
    .b { padding:18px; }
    h1 { font-size:19px; margin:0 0 6px; color:#0c4124; }
    p { font-size:14px; line-height:1.5; color:#344a3d; margin:0 0 14px; }
    a { display:inline-block; background:#0c4124; color:#fff; text-decoration:none; font-weight:700; padding:11px 18px; border-radius:10px; font-size:14px; }
  </style>
</head>
<body>
  <div class="card">
    <img src="${esc(image)}" alt="${esc(title)}" />
    <div class="b">
      <h1>${esc(title)}</h1>
      <p>${esc(description)}</p>
      <a href="${esc(targetUrl)}">Open on LeafSocial →</a>
    </div>
  </div>
  ${isCrawler ? '' : `<script>window.location.replace(${JSON.stringify(targetUrl)});</script>`}
</body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.end(html);
};
