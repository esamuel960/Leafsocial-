(function () {
  if (window.__lsMonetizeBarLoaded) return;
  window.__lsMonetizeBarLoaded = true;

  const CFG_KEY = "leafsocial-monetize-config-v1";
  const SLOTS_KEY = "leafsocial-monetize-slots-v1";
  const scriptEl = document.currentScript;
  const surface = (scriptEl?.getAttribute("data-surface") || "feed").toLowerCase();

  function loadJson(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v ?? fallback;
    } catch (_) {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  const SURFACE_META = {
    feed:    { label: "Support Feed Creators", cta: "Tip / Boost", icon: "💎" },
    profile: { label: "Subscribe or Tip Creator", cta: "Support", icon: "⭐" },
    groups:  { label: "Group Membership & Sponsors", cta: "Monetize", icon: "👥" },
    stories: { label: "Story Sponsors & Shoutouts", cta: "Sponsor", icon: "✨" },
    music:   { label: "Sell Beats, SATB & MIDI Packs", cta: "Sell / Tip", icon: "🎶" },
    studio:  { label: "Monetize Music, Video & Skits", cta: "Monetize", icon: "💰" },
    video:   { label: "Video Ad-Share & Sponsorships", cta: "Monetize", icon: "🎬" },
    articles:{ label: "Article Paywall & Author Tips", cta: "Unlock / Tip", icon: "📰" },
    invite:  { label: "Earn Referral Rewards per Invite", cta: "Rewards", icon: "🎁" },
    traffic: { label: "Track & Monetize Traffic Sources", cta: "Monetize", icon: "📈" },
    ads:     { label: "Manage Ad Revenue & Sponsors", cta: "Monetize", icon: "💎" }
  };

  const cfg = loadJson(CFG_KEY, {
    enabled: true,
    surfaces: { feed: true, profile: true, groups: true, stories: true, music: true, video: true, articles: true, invite: true, studio: true, traffic: true, ads: true },
    adsenseId: ""
  });

  if (cfg.enabled === false) return;
  if (cfg.surfaces && cfg.surfaces[surface] === false) return;

  // Optional Google AdSense auto-load ONLY when user configures a valid publisher ID
  if (cfg.adsenseId && /^ca-pub-\d{10,20}$/.test(cfg.adsenseId)) {
    const s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.adsenseId)}`;
    document.head.appendChild(s);
  }

  // Check if user dismissed bar this session on this surface
  const dismissKey = `ls_mon_dismiss_${surface}`;
  if (sessionStorage.getItem(dismissKey) === "1") return;

  // Active sponsor slot for this surface
  const slots = loadJson(SLOTS_KEY, []);
  const matchingSlot = Array.isArray(slots)
    ? slots.find((x) => x && x.status === "ACTIVE" && (x.page === "all" || x.page === surface || (surface === "studio" && (x.page === "music" || x.page === "video"))))
    : null;

  if (matchingSlot) {
    matchingSlot.impressions = (Number(matchingSlot.impressions) || 0) + 1;
    saveJson(SLOTS_KEY, slots);
  }

  const meta = SURFACE_META[surface] || SURFACE_META.feed;
  const targetUrl = `./monetize.html?surface=${encodeURIComponent(surface)}${surface === "invite" ? "&tab=pages" : "&pay=1"}`;

  // Inject scoped minimal CSS (positioned safely above mobile bottom navs & never overlapping FABs)
  const style = document.createElement("style");
  style.textContent = `
    .ls-mon-chip {
      position: fixed; left: 12px; bottom: 72px; z-index: 95;
      display: inline-flex; align-items: center; gap: 7px;
      background: linear-gradient(135deg, #0b4626, #157343); color: #fff;
      border: 1px solid rgba(255,255,255,0.22); border-radius: 999px;
      padding: 6px 10px 6px 11px; font: 700 12px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      box-shadow: 0 8px 22px rgba(8,43,24,0.28); max-width: calc(100vw - 88px);
    }
    .ls-mon-chip a {
      color: #dcfce7; text-decoration: none; font-weight: 800;
      background: rgba(255,255,255,0.16); padding: 4px 8px; border-radius: 999px; white-space: nowrap;
    }
    .ls-mon-chip a:hover { background: rgba(255,255,255,0.26); color: #fff; }
    .ls-mon-chip .ls-mon-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ls-mon-chip .ls-mon-x {
      background: transparent; border: none; color: rgba(255,255,255,0.78);
      font-size: 15px; line-height: 1; padding: 0 2px; cursor: pointer;
    }
    @media (min-width: 900px) {
      .ls-mon-chip { bottom: 16px; left: 16px; }
    }
    @media (max-width: 600px) {
      .ls-mon-chip .ls-mon-txt { max-width: 120px; }
    }
  `;
  document.head.appendChild(style);

  const bar = document.createElement("div");
  bar.className = "ls-mon-chip";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "LeafSocial Monetization");

  const labelText = matchingSlot ? `Sponsored: ${matchingSlot.title}` : meta.label;
  const ctaText = matchingSlot ? (matchingSlot.cta || "View") : meta.cta;
  const href = matchingSlot && matchingSlot.url && /^https?:\/\//i.test(matchingSlot.url) ? matchingSlot.url : targetUrl;

  const ico = document.createElement("span");
  ico.textContent = matchingSlot ? "📣" : meta.icon;

  const txt = document.createElement("span");
  txt.className = "ls-mon-txt";
  txt.textContent = labelText;

  const link = document.createElement("a");
  link.href = href;
  link.textContent = ctaText;
  if (matchingSlot) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", () => {
      const cur = loadJson(SLOTS_KEY, []);
      const found = cur.find((x) => x && x.id === matchingSlot.id);
      if (found) { found.clicks = (Number(found.clicks) || 0) + 1; saveJson(SLOTS_KEY, cur); }
    });
  }

  const close = document.createElement("button");
  close.type = "button";
  close.className = "ls-mon-x";
  close.setAttribute("aria-label", "Dismiss monetization bar");
  close.textContent = "×";
  close.addEventListener("click", () => {
    sessionStorage.setItem(dismissKey, "1");
    bar.remove();
  });

  bar.append(ico, txt, link, close);
  const mount = () => document.body.appendChild(bar);
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
})();
