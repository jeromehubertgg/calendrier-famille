function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64UrlEncode(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : new Uint8Array(input);
  const b64 = bytesToBase64(bytes);
  return b64.split('+').join('-').split('/').join('_').split('=').join('');
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .split('-----BEGIN PRIVATE KEY-----').join('')
    .split('-----END PRIVATE KEY-----').join('')
    .split('\r').join('')
    .split('\n').join('')
    .split(' ').join('');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  const unsignedToken = header + '.' + claim;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedToken)
  );

  const jwt = unsignedToken + '.' + base64UrlEncode(signature);

  const bodyParams = new URLSearchParams();
  bodyParams.set('grant_type', 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  bodyParams.set('assertion', jwt);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: bodyParams
  });

  if (!res.ok) {
    throw new Error('Impossible d obtenir le jeton Google OAuth2');
  }
  const data = await res.json();
  return data.access_token;
}

async function sendEmailsViaBrevo(brevoApiKey, emailPayload) {
  if (!brevoApiKey || !emailPayload || !Array.isArray(emailPayload.recipients) || emailPayload.recipients.length === 0) {
    return { sent: 0, skipped: true };
  }

  const senderEmail = emailPayload.senderEmail || 'jerome.hubert.gg@gmail.com';
  const senderName = emailPayload.senderName || 'Calendrier Familial';
  const subject = emailPayload.subject || 'Calendrier Familial — Mise à jour';
  const textContent = emailPayload.text || '';
  const htmlContent = emailPayload.html || '';

  const results = [];
  for (let i = 0; i < emailPayload.recipients.length; i++) {
    const rec = emailPayload.recipients[i];
    if (!rec || !rec.email) continue;

    const brevoBody = {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: rec.email, name: rec.name || rec.email }],
      subject: subject,
      textContent: textContent,
      htmlContent: htmlContent || ('<p>' + textContent.split('\n').join('<br>') + '</p>')
    };

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': brevoApiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify(brevoBody)
    });

    results.push({ email: rec.email, ok: resp.ok, status: resp.status });
  }

  return { sent: results.filter((r) => r.ok).length, results: results };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== 'POST') {
      return new Response('Methode non autorisee', { status: 405, headers: CORS_HEADERS });
    }

    try {
      const payload = await request.json();
      const title = payload.title || 'Calendrier Familial';
      const body = payload.body || 'Nouvelle mise a jour dans la famille.';
      const tokens = Array.isArray(payload.tokens) ? payload.tokens : [];
      const url = payload.url || './';
      const emailPayload = payload.email || null;

      let pushResults = [];
      if (tokens.length > 0 && env.FIREBASE_SERVICE_ACCOUNT_JSON) {
        const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
        const accessToken = await getGoogleAccessToken(serviceAccount);
        const endpoint = 'https://fcm.googleapis.com/v1/projects/' + serviceAccount.project_id + '/messages:send';

        for (let i = 0; i < tokens.length; i++) {
          const token = tokens[i];
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + accessToken,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              message: {
                token: token,
                notification: { title: title, body: body },
                data: { url: url, title: title, body: body },
                webpush: { fcm_options: { link: url } }
              }
            })
          });
          pushResults.push({ token: token, ok: resp.ok, status: resp.status });
        }
      }

      let emailSummary = { sent: 0 };
      if (emailPayload && env.BREVO_API_KEY) {
        emailSummary = await sendEmailsViaBrevo(env.BREVO_API_KEY, emailPayload);
      }

      return new Response(
        JSON.stringify({ ok: true, push: pushResults, email: emailSummary }),
        { status: 200, headers: Object.assign({}, CORS_HEADERS, { 'Content-Type': 'application/json' }) }
      );
    } catch (err) {
      return new Response(
        JSON.stringify({ ok: false, error: err && err.message ? err.message : 'Erreur interne' }),
        { status: 500, headers: Object.assign({}, CORS_HEADERS, { 'Content-Type': 'application/json' }) }
      );
    }
  }
};
