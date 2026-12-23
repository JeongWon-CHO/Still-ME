const appleOrigin = 'https://appleid.apple.com';

function base64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeJwtPayload(token) {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function importPrivateKey(pem) {
  const body = pem
    .replace(/\\n/g, '\n')
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '')
    .replace(/\s/g, '');
  const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  return crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/** Builds the ES256 client secret Apple requires for /auth/token and /auth/revoke. */
export async function createAppleClientSecret(
  { teamId, keyId, clientId, privateKey },
  now = Date.now(),
) {
  const encode = (value) =>
    base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const issuedAt = Math.floor(now / 1000);
  const unsigned = `${encode({ alg: 'ES256', kid: keyId })}.${encode({
    iss: teamId,
    iat: issuedAt,
    exp: issuedAt + 300,
    aud: appleOrigin,
    sub: clientId,
  })}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    await importPrivateKey(privateKey),
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`;
}

// Apple returns {"error":"invalid_client"} style bodies; keep only that value.
async function appleError(response) {
  try {
    const { error } = await response.json();
    return typeof error === 'string' ? error.slice(0, 64) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Exchanges a fresh authorization code and revokes the resulting token so the
 * app disappears from the user's Apple ID. Pass subject null when the account
 * no longer exists and only the caller's own authorization can be revoked.
 *
 * Outcomes: 'revoked'; 'rejected' when the code is invalid or expired;
 * 'mismatch' when it belongs to another Apple ID; 'unavailable' for
 * configuration or Apple errors. Failures carry the step, HTTP status and
 * Apple's error code for logs, never the code or tokens.
 */
export async function revokeAppleAuthorization({
  code,
  subject,
  config,
  fetch = globalThis.fetch,
}) {
  if (!config.teamId || !config.keyId || !config.privateKey) {
    return { outcome: 'unavailable', step: 'config' };
  }
  let clientSecret;
  try {
    clientSecret = await createAppleClientSecret(config);
  } catch {
    return { outcome: 'unavailable', step: 'client_secret' };
  }
  const post = (path, fields) =>
    fetch(`${appleOrigin}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: clientSecret,
        ...fields,
      }),
    });

  let step = 'token';
  try {
    const exchanged = await post('/auth/token', {
      grant_type: 'authorization_code',
      code,
    });
    if (!exchanged.ok) {
      const error = await appleError(exchanged);
      return {
        // Only invalid_grant means the code itself was bad; anything else,
        // such as invalid_client, points at our key, team or client ID.
        outcome: error === 'invalid_grant' ? 'rejected' : 'unavailable',
        step,
        status: exchanged.status,
        error,
      };
    }
    const tokens = await exchanged.json();
    if (
      subject !== null &&
      decodeJwtPayload(tokens.id_token ?? '')?.sub !== subject
    ) {
      return { outcome: 'mismatch', step };
    }
    const token = tokens.refresh_token ?? tokens.access_token;
    if (!token) return { outcome: 'unavailable', step, error: 'no_token' };

    step = 'revoke';
    const revoked = await post('/auth/revoke', {
      token,
      token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
    });
    if (revoked.ok) return { outcome: 'revoked' };
    return {
      outcome: 'unavailable',
      step,
      status: revoked.status,
      error: await appleError(revoked),
    };
  } catch {
    return { outcome: 'unavailable', step, error: 'network' };
  }
}
