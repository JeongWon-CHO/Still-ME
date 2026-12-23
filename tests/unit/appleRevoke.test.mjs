import { beforeAll, expect, test, vi } from 'vitest';
import {
  createAppleClientSecret,
  revokeAppleAuthorization,
} from '../../supabase/functions/delete-account/apple.js';

const decoder = new TextDecoder();
const fromBase64Url = (value) =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
    char.charCodeAt(0),
  );
const toBase64Url = (value) =>
  btoa(JSON.stringify(value))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const idToken = (sub) =>
  `${toBase64Url({ alg: 'RS256' })}.${toBase64Url({ sub })}.sig`;

let keys;
let config;
beforeAll(async () => {
  keys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(
    await crypto.subtle.exportKey('pkcs8', keys.privateKey),
  );
  const body = btoa(String.fromCharCode(...der));
  config = {
    clientId: 'com.ahinarium.stillme',
    teamId: 'TEAM123456',
    keyId: 'KEY1234567',
    // Secrets pasted on one line keep escaped newlines.
    privateKey: `-----BEGIN PRIVATE KEY-----\\n${body}\\n-----END PRIVATE KEY-----`,
  };
});

const json = (body, status) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function appleServer({
  token = 200,
  tokenError,
  revoke = 200,
  revokeError,
  sub = 'apple-user',
  refresh = 'refresh',
} = {}) {
  return vi.fn(async (url) => {
    if (url.endsWith('/auth/token')) {
      if (token !== 200) return json({ error: tokenError }, token);
      return json(
        {
          refresh_token: refresh,
          access_token: 'access',
          id_token: idToken(sub),
        },
        200,
      );
    }
    if (revoke !== 200) return json({ error: revokeError }, revoke);
    return new Response(null, { status: 200 });
  });
}

const forms = (fetch) =>
  fetch.mock.calls.map(([url, init]) => [url, Object.fromEntries(init.body)]);

const run = (fetch, { subject = 'apple-user', ...overrides } = {}) =>
  revokeAppleAuthorization({
    code: 'single-use-code',
    subject,
    config: { ...config, ...overrides },
    fetch,
  });

async function verifySecret(secret) {
  const [header, payload, signature] = secret.split('.');
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    keys.publicKey,
    fromBase64Url(signature),
    new TextEncoder().encode(`${header}.${payload}`),
  );
}

test('client secret is an ES256 JWT Apple can verify', async () => {
  const secret = await createAppleClientSecret(config, 1_700_000_000_000);
  const [header, payload] = secret.split('.');

  expect(JSON.parse(decoder.decode(fromBase64Url(header)))).toEqual({
    alg: 'ES256',
    kid: 'KEY1234567',
  });
  expect(JSON.parse(decoder.decode(fromBase64Url(payload)))).toEqual({
    iss: 'TEAM123456',
    iat: 1_700_000_000,
    exp: 1_700_000_300,
    aud: 'https://appleid.apple.com',
    sub: 'com.ahinarium.stillme',
  });
  await expect(verifySecret(secret)).resolves.toBe(true);
});

test('exchanges the code and revokes the refresh token with a signed secret', async () => {
  const fetch = appleServer();

  await expect(run(fetch)).resolves.toEqual({ outcome: 'revoked' });

  const [[exchangeUrl, exchange], [revokeUrl, revoke]] = forms(fetch);
  expect(exchangeUrl).toBe('https://appleid.apple.com/auth/token');
  expect(exchange).toEqual({
    grant_type: 'authorization_code',
    code: 'single-use-code',
    client_id: 'com.ahinarium.stillme',
    client_secret: expect.any(String),
  });
  expect(revokeUrl).toBe('https://appleid.apple.com/auth/revoke');
  expect(revoke).toEqual({
    token: 'refresh',
    token_type_hint: 'refresh_token',
    client_id: 'com.ahinarium.stillme',
    client_secret: exchange.client_secret,
  });
  await expect(verifySecret(exchange.client_secret)).resolves.toBe(true);
});

test('falls back to the access token when Apple returns no refresh token', async () => {
  const fetch = appleServer({ refresh: null });

  await expect(run(fetch)).resolves.toEqual({ outcome: 'revoked' });
  expect(forms(fetch)[1][1]).toMatchObject({
    token: 'access',
    token_type_hint: 'access_token',
  });
});

test('codes from another Apple ID are not revoked', async () => {
  const fetch = appleServer({ sub: 'someone-else' });

  await expect(run(fetch)).resolves.toEqual({
    outcome: 'mismatch',
    step: 'token',
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a null subject skips the Apple ID check for deleted accounts', async () => {
  const fetch = appleServer({ sub: 'whoever-confirmed' });

  await expect(run(fetch, { subject: null })).resolves.toEqual({
    outcome: 'revoked',
  });
});

test('separates bad codes from configuration and Apple failures', async () => {
  await expect(
    run(appleServer({ token: 400, tokenError: 'invalid_grant' })),
  ).resolves.toEqual({
    outcome: 'rejected',
    step: 'token',
    status: 400,
    error: 'invalid_grant',
  });
  // A wrong key, team or client ID also returns 400 from Apple.
  await expect(
    run(appleServer({ token: 400, tokenError: 'invalid_client' })),
  ).resolves.toEqual({
    outcome: 'unavailable',
    step: 'token',
    status: 400,
    error: 'invalid_client',
  });
  await expect(run(appleServer({ token: 500 }))).resolves.toMatchObject({
    outcome: 'unavailable',
    step: 'token',
    status: 500,
  });
  await expect(
    run(appleServer({ revoke: 400, revokeError: 'invalid_request' })),
  ).resolves.toEqual({
    outcome: 'unavailable',
    step: 'revoke',
    status: 400,
    error: 'invalid_request',
  });
  await expect(
    run(
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    ),
  ).resolves.toEqual({
    outcome: 'unavailable',
    step: 'token',
    error: 'network',
  });
});

test('missing or broken secrets fail before calling Apple', async () => {
  const fetch = appleServer();

  await expect(run(fetch, { privateKey: undefined })).resolves.toEqual({
    outcome: 'unavailable',
    step: 'config',
  });
  await expect(run(fetch, { keyId: '' })).resolves.toEqual({
    outcome: 'unavailable',
    step: 'config',
  });
  await expect(run(fetch, { privateKey: 'not a key' })).resolves.toEqual({
    outcome: 'unavailable',
    step: 'client_secret',
  });
  expect(fetch).not.toHaveBeenCalled();
});
