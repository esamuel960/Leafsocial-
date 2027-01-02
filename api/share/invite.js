'use strict';

const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://leafsocial-lilac.vercel.app';
const BANNER_URL = `${SITE_ORIGIN}/og-invite-v2.jpg`;
const CRAWLER_RE = /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|bingbot|googlebot|duckduckbot|applebot|embedly|vkshare|skypeuripreview|instagram|tiktok|bytespider|snapchat|iframely|opengraph|curl|wget/i;

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSrc(raw) {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9_\-]/g, '').slice(0, 24);
  return s || 'invite';
}

function cleanRef(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9 ._\-]/g, '').trim().slice(0, 40);
}

module.exports = async function handler(req, res) {
  const src = cleanSrc(req.query?.src || req.query?.source || req.query?.utm_source);
  const ref = cleanRef(req.query?.ref || '');
  const ua = String(req.headers['user-agent'] || '');
  const isCrawler = CRAWLER_RE.test(ua);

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
    'Real-time chats, 24h stories, local Marketplace, music & video Studio, and a fast 98 KB Android & iOS app. Join free in seconds!';

  // Edge-cache generously so crawlers always receive an instant 200 OK with immutable banner metadata
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
  res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large');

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

  const redirectTags = isCrawler
    ? ''
    : `<meta http-equiv="refresh" content="0;url=${esc(destUrl)}" />\n  <script>location.replace(${JSON.stringify(destUrl)});</script>`;

  const html = `<!DOCTYPE html>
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
  ${redirectTags}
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

  res.status(200).send(html);
};
