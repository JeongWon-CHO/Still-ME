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

/**
 * Exchanges a fresh authorization code and revokes the resulting token so the
 * app disappears from the user's Apple ID. Returns 'revoked', 'rejected' when
 * the code is invalid or belongs to another Apple ID, or 'unavailable'.
 */
export async function revokeAppleAuthorization({
  code,
  subject,
  config,
  fetch = globalThis.fetch,
}) {
  if (!config.teamId || !config.keyId || !config.privateKey) {
    return 'unavailable';
  }
  let clientSecret;
  try {
    clientSecret = await createAppleClientSecret(config);
  } catch {
    return 'unavailable';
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

  try {
    const exchanged = await post('/auth/token', {
      grant_type: 'authorization_code',
      code,
    });
    if (!exchanged.ok) {
      return exchanged.status === 400 ? 'rejected' : 'unavailable';
    }
    const tokens = await exchanged.json();
    if (decodeJwtPayload(tokens.id_token ?? '')?.sub !== subject) {
      return 'rejected';
    }
    const token = tokens.refresh_token ?? tokens.access_token;
    if (!token) return 'unavailable';

    const revoked = await post('/auth/revoke', {
      token,
      token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
    });
    return revoked.ok ? 'revoked' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
