import { beforeAll, expect, test, vi } from 'vitest';
import {
  createAppleClientSecret,
  revokeAppleAuthorization,
} from '../../supabase/functions/delete-account/apple.js';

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

function appleServer({ token = 200, revoke = 200, sub = 'apple-user' } = {}) {
  return vi.fn(async (url, init) => {
    const form = Object.fromEntries(init.body);
    if (url.endsWith('/auth/token')) {
      return new Response(
        JSON.stringify({
          refresh_token: 'refresh',
          access_token: 'access',
          id_token: idToken(sub),
          form,
        }),
        { status: token },
      );
    }
    return new Response(null, { status: revoke });
  });
}

test('client secret is an ES256 JWT Apple can verify', async () => {
  const secret = await createAppleClientSecret(config, 1_700_000_000_000);
  const [header, payload, signature] = secret.split('.');

  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(header)))).toEqual({
    alg: 'ES256',
    kid: 'KEY1234567',
  });
  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(payload)))).toEqual({
    iss: 'TEAM123456',
    iat: 1_700_000_000,
    exp: 1_700_000_300,
    aud: 'https://appleid.apple.com',
    sub: 'com.ahinarium.stillme',
  });
  await expect(
    crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      keys.publicKey,
      fromBase64Url(signature),
      new TextEncoder().encode(`${header}.${payload}`),
    ),
  ).resolves.toBe(true);
});

test('exchanges the code and revokes the refresh token', async () => {
  const fetch = appleServer();

  await expect(
    revokeAppleAuthorization({
      code: 'c',
      subject: 'apple-user',
      config,
      fetch,
    }),
  ).resolves.toBe('revoked');

  const [exchange, revoke] = fetch.mock.calls.map(([url, init]) => [
    url,
    Object.fromEntries(init.body),
  ]);
  expect(exchange[0]).toBe('https://appleid.apple.com/auth/token');
  expect(exchange[1]).toMatchObject({
    grant_type: 'authorization_code',
    code: 'c',
    client_id: 'com.ahinarium.stillme',
  });
  expect(revoke[0]).toBe('https://appleid.apple.com/auth/revoke');
  expect(revoke[1]).toMatchObject({
    token: 'refresh',
    token_type_hint: 'refresh_token',
    client_id: 'com.ahinarium.stillme',
  });
});

test('rejects codes from another Apple ID without revoking', async () => {
  const fetch = appleServer({ sub: 'someone-else' });

  await expect(
    revokeAppleAuthorization({
      code: 'c',
      subject: 'apple-user',
      config,
      fetch,
    }),
  ).resolves.toBe('rejected');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('reports invalid codes, Apple outages and missing secrets', async () => {
  const run = (fetch, overrides = {}) =>
    revokeAppleAuthorization({
      code: 'c',
      subject: 'apple-user',
      config: { ...config, ...overrides },
      fetch,
    });

  await expect(run(appleServer({ token: 400 }))).resolves.toBe('rejected');
  await expect(run(appleServer({ token: 500 }))).resolves.toBe('unavailable');
  await expect(run(appleServer({ revoke: 500 }))).resolves.toBe('unavailable');
  await expect(
    run(
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    ),
  ).resolves.toBe('unavailable');

  const fetch = appleServer();
  await expect(run(fetch, { privateKey: undefined })).resolves.toBe(
    'unavailable',
  );
  await expect(run(fetch, { privateKey: 'not a key' })).resolves.toBe(
    'unavailable',
  );
  expect(fetch).not.toHaveBeenCalled();
});
