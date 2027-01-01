'use strict';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.NOTIFY_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (_) { reject(new Error('Invalid JSON payload')); }
    });
    req.on('error', reject);
  });
}

function isValidEmail(v) {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

function normalizePhone(raw) {
  const s = String(raw || '').trim().replace(/[\s\-().]/g, '');
  if (!s) return '';
  if (/^0[789][01]\d{8}$/.test(s)) return '+234' + s.slice(1);
  if (/^234\d{10}$/.test(s)) return '+' + s;
  if (/^\+[1-9]\d{7,14}$/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 15) return '+' + digits;
  return '';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendEmail({ to, recipientName, senderName, preview, appUrl }) {
  const subject = `New LeafSocial message from ${senderName}`;
  const textBody = `Hi ${recipientName},\n\n${senderName} sent you a message on LeafSocial:\n\n"${preview}"\n\nOpen LeafSocial to reply: ${appUrl}\n`;
  const htmlBody = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f3f6f4;border-radius:14px;">
    <div style="background:#ffffff;border:1px solid #dfe7e2;border-radius:12px;padding:22px;">
      <div style="font-size:13px;font-weight:800;color:#0c4124;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:10px;">LeafSocial Message Alert</div>
      <h2 style="margin:0 0 8px;color:#102016;font-size:19px;">${escapeHtml(senderName)} sent you a message</h2>
      <p style="margin:0 0 14px;color:#3b4f43;font-size:14px;">Hi ${escapeHtml(recipientName)},</p>
      <blockquote style="margin:0 0 18px;padding:12px 14px;background:#eaf5ee;border-left:3px solid #166534;border-radius:8px;color:#102016;font-size:14px;line-height:1.5;">${escapeHtml(preview)}</blockquote>
      <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#0c4124;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:9px;">Open &amp; Reply on LeafSocial</a>
    </div>
  </div>`;

  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'LeafSocial <notifications@leafsocial.app>',
        to: [to],
        subject,
        text: textBody,
        html: htmlBody
      })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'error', provider: 'resend', error: out.message || out.error || `HTTP ${r.status}` };
    return { status: 'sent', provider: 'resend', id: out.id || null };
  }

  if (process.env.SENDGRID_API_KEY) {
    const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to, name: recipientName }] }],
        from: { email: process.env.SENDGRID_FROM_EMAIL || 'notifications@leafsocial.app', name: 'LeafSocial' },
        subject,
        content: [
          { type: 'text/plain', value: textBody },
          { type: 'text/html', value: htmlBody }
        ]
      })
    });
    if (!r.ok) return { status: 'error', provider: 'sendgrid', error: `HTTP ${r.status}` };
    return { status: 'sent', provider: 'sendgrid', id: r.headers.get('x-message-id') || null };
  }

  if (process.env.BREVO_API_KEY) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'LeafSocial', email: process.env.BREVO_FROM_EMAIL || 'notifications@leafsocial.app' },
        to: [{ email: to, name: recipientName }],
        subject,
        textContent: textBody,
        htmlContent: htmlBody
      })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'error', provider: 'brevo', error: out.message || `HTTP ${r.status}` };
    return { status: 'sent', provider: 'brevo', id: out.messageId || null };
  }

  return {
    status: 'sandbox',
    provider: null,
    note: 'Set RESEND_API_KEY, SENDGRID_API_KEY, or BREVO_API_KEY in Vercel to send live emails.'
  };
}

async function sendSms({ to, senderName, preview, appUrl }) {
  const smsBody = `LeafSocial: ${senderName} sent you a message: "${preview.slice(0, 90)}${preview.length > 90 ? '...' : ''}" Reply: ${appUrl}`;

  if (process.env.TERMII_API_KEY) {
    const r = await fetch('https://v3.api.termii.com/api/sms/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: to.replace(/^\+/, ''),
        from: process.env.TERMII_SENDER_ID || 'LeafSocial',
        sms: smsBody,
        type: 'plain',
        channel: process.env.TERMII_CHANNEL || 'generic',
        api_key: process.env.TERMII_API_KEY
      })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'error', provider: 'termii', error: out.message || `HTTP ${r.status}` };
    return { status: 'sent', provider: 'termii', id: out.message_id || null };
  }

  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    const params = new URLSearchParams({
      To: to,
      From: process.env.TWILIO_FROM_NUMBER,
      Body: smsBody
    });
    const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(process.env.TWILIO_ACCOUNT_SID)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'error', provider: 'twilio', error: out.message || `HTTP ${r.status}` };
    return { status: 'sent', provider: 'twilio', id: out.sid || null };
  }

  return {
    status: 'sandbox',
    provider: null,
    note: 'Set TERMII_API_KEY (recommended for Nigeria) or TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER in Vercel to send live SMS.'
  };
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });

  let body;
  try { body = await readJsonBody(req); }
  catch (err) { return sendJson(res, 400, { ok: false, error: err.message }); }

  const channel = ['email', 'sms', 'both', 'in_app'].includes(body.channel) ? body.channel : 'in_app';
  const senderName = String(body.senderName || 'A LeafSocial member').trim().slice(0, 80);
  const recipientName = String(body.recipientName || 'Member').trim().slice(0, 80);
  const messagePreview = String(body.messagePreview || 'Sent you a message or attachment.').trim().slice(0, 320);
  const rawUrl = String(body.appUrl || 'https://leafsocial-lilac.vercel.app/').trim();
  const appUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://leafsocial-lilac.vercel.app/';

  const wantEmail = channel === 'email' || channel === 'both';
  const wantSms = channel === 'sms' || channel === 'both';
  const emailTo = isValidEmail(body.recipientEmail) ? body.recipientEmail.trim() : '';
  const phoneTo = normalizePhone(body.recipientPhone);

  if (channel === 'in_app') {
    return sendJson(res, 200, { ok: true, mode: 'in_app', channel, delivered: { email: { status: 'skipped' }, sms: { status: 'skipped' } } });
  }
  if ((wantEmail && !emailTo) && (wantSms && !phoneTo)) {
    return sendJson(res, 400, { ok: false, error: 'Recipient has no valid email address or phone number configured.' });
  }

  const delivered = {
    email: { status: 'skipped' },
    sms: { status: 'skipped' }
  };

  if (wantEmail) {
    delivered.email = emailTo
      ? await sendEmail({ to: emailTo, recipientName, senderName, preview: messagePreview, appUrl })
      : { status: 'missing_contact', note: 'No email on file for this user.' };
  }
  if (wantSms) {
    delivered.sms = phoneTo
      ? await sendSms({ to: phoneTo, senderName, preview: messagePreview, appUrl })
      : { status: 'missing_contact', note: 'No phone number on file for this user.' };
  }

  const statuses = [delivered.email.status, delivered.sms.status];
  const mode = statuses.includes('sent') ? 'live' : (statuses.includes('sandbox') ? 'sandbox' : 'partial');

  return sendJson(res, 200, {
    ok: true,
    mode,
    channel,
    delivered,
    checkedAt: new Date().toISOString()
  });
};
