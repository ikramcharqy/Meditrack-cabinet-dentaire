const env = require('../config/env');

const TEST_FROM = '+15005550006';

function isConfigured() {
  const { accountSid, authToken } = env.twilioTest;
  return /^AC[0-9a-f]{32}$/i.test(accountSid) && Boolean(authToken);
}

function normalizePhone(number) {
  const compact = String(number ?? '').replace(/[\s().-]/g, '');
  if (/^0[67]\d{8}$/.test(compact)) return `+212${compact.slice(1)}`;
  const international = compact.replace(/^00/, '+');
  return /^\+[1-9]\d{7,14}$/.test(international) ? international : null;
}

async function sendSms(to, body) {
  const { accountSid, authToken } = env.twilioTest;
  const credentials = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}` },
    body: new URLSearchParams({ From: TEST_FROM, To: to, Body: body }),
    signal: AbortSignal.timeout(10000),
    redirect: 'error'
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Twilio HTTP ${response.status}`);
}

module.exports = { isConfigured, normalizePhone, sendSms };
