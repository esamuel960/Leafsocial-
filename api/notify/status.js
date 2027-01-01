'use strict';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.NOTIFY_ALLOWED_ORIGIN || '*');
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

  const resendReady = Boolean(process.env.RESEND_API_KEY);
  const sendgridReady = Boolean(process.env.SENDGRID_API_KEY);
  const brevoReady = Boolean(process.env.BREVO_API_KEY);
  const termiiReady = Boolean(process.env.TERMII_API_KEY);
  const twilioReady = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);

  const emailProvider = resendReady ? 'resend' : (sendgridReady ? 'sendgrid' : (brevoReady ? 'brevo' : null));
  const smsProvider = termiiReady ? 'termii' : (twilioReady ? 'twilio' : null);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify({
    ok: true,
    checkedAt: new Date().toISOString(),
    email: {
      configured: Boolean(emailProvider),
      provider: emailProvider,
      supportedProviders: ['resend', 'sendgrid', 'brevo'],
      envHint: emailProvider ? [] : ['RESEND_API_KEY', 'SENDGRID_API_KEY', 'BREVO_API_KEY']
    },
    sms: {
      configured: Boolean(smsProvider),
      provider: smsProvider,
      supportedProviders: ['termii', 'twilio'],
      envHint: smsProvider ? [] : ['TERMII_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']
    }
  }));
};
