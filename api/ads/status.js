'use strict';

const { setCors, sendJson, getEnvStatus } = require('./_shared');

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const status = getEnvStatus();
  return sendJson(res, 200, {
    ok: true,
    checkedAt: new Date().toISOString(),
    platforms: status
  });
};
