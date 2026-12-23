import { beforeEach, expect, test, vi } from 'vitest';

const native = vi.hoisted(() => ({
  platform: { OS: 'ios' },
  signInAsync: vi.fn(),
  invoke: vi.fn(),
  setItem: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: native.platform }));
vi.mock('expo-apple-authentication', () => ({
  signInAsync: native.signInAsync,
}));
vi.mock('../../src/auth/variant', () => ({ isDevelopmentApp: false }));
vi.mock('../../src/store', () => ({ getDatabase: vi.fn() }));
vi.mock('../../src/auth/storage', () => ({
  authStorage: { setItem: native.setItem },
}));
vi.mock('../../src/auth/supabase', () => ({
  supabase: { functions: { invoke: native.invoke } },
}));

const {
  AppleAccountMismatchError,
  confirmAppleForDeletion,
  requestAccountDeletion,
} = await import('../../src/auth/deleteAccount');

const session = { access_token: 'jwt', user: { id: 'user-1' } };

beforeEach(() => {
  native.platform.OS = 'ios';
  native.signInAsync.mockReset();
  native.invoke.mockReset().mockResolvedValue({ data: null, error: null });
  native.setItem.mockReset().mockResolvedValue(undefined);
});

test('Apple users on iOS confirm with the same Apple ID and get a code', async () => {
  native.signInAsync.mockResolvedValue({
    user: 'apple-sub',
    authorizationCode: 'code-1',
  });

  await expect(confirmAppleForDeletion('apple-sub')).resolves.toEqual({
    appleAuthorizationCode: 'code-1',
  });
  expect(native.signInAsync).toHaveBeenCalledWith({ requestedScopes: [] });
});

test('canceling the Apple confirmation resolves null', async () => {
  native.signInAsync.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });

  await expect(confirmAppleForDeletion('apple-sub')).resolves.toBeNull();
});

test('another Apple ID or a missing code stops before deleting', async () => {
  native.signInAsync.mockResolvedValue({
    user: 'someone-else',
    authorizationCode: 'code-1',
  });
  await expect(confirmAppleForDeletion('apple-sub')).rejects.toBeInstanceOf(
    AppleAccountMismatchError,
  );

  native.signInAsync.mockResolvedValue({
    user: 'apple-sub',
    authorizationCode: null,
  });
  await expect(confirmAppleForDeletion('apple-sub')).rejects.toThrow(
    'Missing Apple authorization code',
  );

  native.signInAsync.mockRejectedValue(new Error('ERR_REQUEST_FAILED'));
  await expect(confirmAppleForDeletion('apple-sub')).rejects.toThrow(
    'ERR_REQUEST_FAILED',
  );
});

test('Google users and Android skip the Apple confirmation', async () => {
  await expect(confirmAppleForDeletion(undefined)).resolves.toEqual({});

  native.platform.OS = 'android';
  await expect(confirmAppleForDeletion('apple-sub')).resolves.toEqual({});
  expect(native.signInAsync).not.toHaveBeenCalled();
});

test('sends the code only when there is one', async () => {
  await requestAccountDeletion(session, 'code-1');
  expect(native.invoke).toHaveBeenLastCalledWith('delete-account', {
    headers: { Authorization: 'Bearer jwt' },
    body: { appleAuthorizationCode: 'code-1' },
  });

  await requestAccountDeletion(session);
  expect(native.invoke).toHaveBeenLastCalledWith('delete-account', {
    headers: { Authorization: 'Bearer jwt' },
    body: undefined,
  });
  expect(native.setItem).toHaveBeenCalledWith(
    'deleted-account-cleanup',
    'user-1',
  );
});

test('a 403 from the server means another Apple ID', async () => {
  native.invoke.mockResolvedValue({
    data: null,
    error: { name: 'FunctionsHttpError', context: { status: 403 } },
  });
  await expect(
    requestAccountDeletion(session, 'code-1'),
  ).rejects.toBeInstanceOf(AppleAccountMismatchError);

  native.invoke.mockResolvedValue({
    data: null,
    error: { name: 'FunctionsHttpError', context: { status: 503 } },
  });
  await expect(
    requestAccountDeletion(session, 'code-1'),
  ).rejects.not.toBeInstanceOf(AppleAccountMismatchError);
  expect(native.setItem).not.toHaveBeenCalled();
});
