'use strict';

const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://leafsocial-lilac.vercel.app';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://hgqcflcebwulalpatdxk.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhncWNmbGNlYnd1bGFscGF0ZHhrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1Mzk5NjgsImV4cCI6MjExMTExNTk2OH0.irlsfi5a7FwWUTlqYg4zfdODsR1EJ997Wftwi8aJdM8';

const CRAWLER_RE = /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|bingbot|googlebot|duckduckbot|applebot|embedly|vkshare|skypeuripreview/i;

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
  return `${SITE_ORIGIN}/og-invite-v2.jpg`;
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
  const type = String(req.query?.type || 'post').toLowerCase() === 'profile' ? 'profile' : 'post';
  const rawId = String(req.query?.id || '').trim().slice(0, 120);
  const safeId = rawId.replace(/[^a-zA-Z0-9._\-]/g, '');
  const ua = String(req.headers['user-agent'] || '');
  const isCrawler = CRAWLER_RE.test(ua);

  let title = 'LeafSocial — Connect, Marketplace & Create';
  let description = 'Join LeafSocial for communities, 24h stories, local marketplace, live messaging, and creator tools.';
  let image = `${SITE_ORIGIN}/og-invite-v2.jpg`;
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
  <meta property="og:site_name" content="LeafSocial" />
  <meta property="og:type" content="${type === 'profile' ? 'profile' : 'article'}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${esc(image)}" />
  <meta property="og:url" content="${esc(shareUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(image)}" />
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
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  return res.end(html);
};
