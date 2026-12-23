import { beforeEach, expect, test, vi } from 'vitest';
import { createDeleteAccountHandler } from '../../supabase/functions/delete-account/handler.js';

const appleUser = {
  id: 'user-1',
  identities: [
    { provider: 'apple', id: 'apple-sub', identity_data: { sub: 'apple-sub' } },
  ],
};
const googleUser = {
  id: 'user-2',
  identities: [{ provider: 'google', id: 'google-sub' }],
};

let users, server, revokeApple, log, failBegin;

beforeEach(() => {
  users = new Map([
    ['apple-token', appleUser],
    ['google-token', googleUser],
  ]);
  failBegin = false;
  const deleted = new Set();
  server = {
    auth: {
      getUser: vi.fn(async (token) => {
        const user = users.get(token);
        if (!user || deleted.has(user.id)) {
          return {
            data: { user: null },
            error: { code: 'user_not_found' },
          };
        }
        return { data: { user }, error: null };
      }),
      admin: {
        deleteUser: vi.fn(async (id) => {
          deleted.add(id);
          return { error: null };
        }),
      },
    },
    rpc: vi.fn(async (name) => {
      if (name === 'begin_account_deletion') {
        return failBegin
          ? { data: null, error: { message: 'down' } }
          : { data: true, error: null };
      }
      return { data: [], error: null };
    }),
    storage: { from: () => ({ remove: vi.fn(async () => ({ error: null })) }) },
  };
  revokeApple = vi.fn(async () => ({ outcome: 'revoked' }));
  log = vi.fn();
});

const handler = () => createDeleteAccountHandler({ server, revokeApple, log });

// Real Request objects, so body handling matches the Fetch API.
const call = (token, body) =>
  handler()(
    new Request('https://example.test/delete-account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : body,
    }),
  );
const withCode = (code) => JSON.stringify({ appleAuthorizationCode: code });
const deletionStarted = () =>
  server.rpc.mock.calls.some(([name]) => name === 'begin_account_deletion');

test('Apple users on clients before 1.1.0 delete without a body', async () => {
  const response = await call('apple-token');

  expect(response.status).toBe(204);
  expect(revokeApple).not.toHaveBeenCalled();
  expect(server.auth.admin.deleteUser).toHaveBeenCalledWith('user-1');
});

test('an empty or whitespace body counts as no body', async () => {
  expect((await call('apple-token', '')).status).toBe(204);
  expect((await call('apple-token', ' \n')).status).toBe(204);
  expect(revokeApple).not.toHaveBeenCalled();
});

test('revokes the Apple link before deleting the account', async () => {
  const order = [];
  revokeApple.mockImplementation(async () => {
    order.push('revoke');
    return { outcome: 'revoked' };
  });
  server.auth.admin.deleteUser.mockImplementation(async () => {
    order.push('delete');
    return { error: null };
  });

  const response = await call('apple-token', withCode('code-1'));

  expect(response.status).toBe(204);
  expect(revokeApple).toHaveBeenCalledWith('code-1', 'apple-sub');
  expect(order).toEqual(['revoke', 'delete']);
});

test('malformed codes from Apple users are rejected before deleting', async () => {
  for (const body of [
    withCode(null),
    withCode(''),
    withCode(42),
    'not json',
    '[]',
  ]) {
    expect((await call('apple-token', body)).status).toBe(400);
  }
  expect(revokeApple).not.toHaveBeenCalled();
  expect(deletionStarted()).toBe(false);
});

test('Google users ignore the Apple code field', async () => {
  // Builds from this branch sent { appleAuthorizationCode: null } to everyone.
  expect((await call('google-token', withCode(null))).status).toBe(204);
  expect(revokeApple).not.toHaveBeenCalled();
  expect(server.auth.admin.deleteUser).toHaveBeenCalledWith('user-2');
});

test.each([
  ['mismatch', 403],
  ['rejected', 400],
  ['unavailable', 503],
])(
  'a %s revocation stops with %i and keeps the data',
  async (outcome, status) => {
    revokeApple.mockResolvedValue({
      outcome,
      step: 'token',
      status: 400,
      error: 'invalid_client',
    });

    const response = await call('apple-token', withCode('secret-code'));

    expect(response.status).toBe(status);
    expect(deletionStarted()).toBe(false);
    expect(server.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('apple_revoke_failed', {
      outcome,
      step: 'token',
      status: 400,
      error: 'invalid_client',
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-code');
  },
);

test('a failed deletion after revoking can be retried with a new code', async () => {
  failBegin = true;
  expect((await call('apple-token', withCode('code-1'))).status).toBe(503);
  expect(server.auth.admin.deleteUser).not.toHaveBeenCalled();

  failBegin = false;
  expect((await call('apple-token', withCode('code-2'))).status).toBe(204);
  expect(revokeApple).toHaveBeenLastCalledWith('code-2', 'apple-sub');
  expect(server.auth.admin.deleteUser).toHaveBeenCalledWith('user-1');
});

test('a retry after a lost response revokes the new Apple link', async () => {
  expect((await call('apple-token', withCode('code-1'))).status).toBe(204);

  // The client never saw the 204, confirmed with Apple again and retried.
  expect((await call('apple-token', withCode('code-2'))).status).toBe(204);
  expect(revokeApple).toHaveBeenLastCalledWith('code-2', null);
  expect(server.auth.admin.deleteUser).toHaveBeenCalledTimes(1);
});

test('rejects other methods and missing tokens', async () => {
  const get = await handler()(new Request('https://example.test/'));
  expect(get.status).toBe(405);

  const anonymous = await handler()(
    new Request('https://example.test/', { method: 'POST' }),
  );
  expect(anonymous.status).toBe(401);
});
