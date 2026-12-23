import { isDevelopmentApp } from './variant';
import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';
import { getDatabase } from '../store';
import { authStorage } from './storage';
import { supabase } from './supabase';

const cleanupKey = 'deleted-account-cleanup';

export async function finishDeletedAccountCleanup() {
  const userId = await authStorage.getItem(cleanupKey);
  if (!userId) return;

  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.runAsync(
      'DELETE FROM journal_drafts WHERE owner = ?',
      userId,
    );
    await transaction.runAsync(
      'DELETE FROM journal_photo_cleanup WHERE owner = ?',
      userId,
    );
    await transaction.runAsync(
      'DELETE FROM yearly_goals WHERE owner = ?',
      userId,
    );
    await transaction.runAsync('DELETE FROM reviews WHERE owner = ?', userId);
  });
  await authStorage.removeItem(cleanupKey);
}

/** The Apple ID confirmed for deletion is not the one linked to this account. */
export class AppleAccountMismatchError extends Error {
  constructor() {
    super('A different Apple ID was used');
    this.name = 'AppleAccountMismatchError';
  }
}

export function isCanceled(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ERR_REQUEST_CANCELED'
  );
}

/**
 * Apple-linked accounts on iOS confirm with Apple again so the server can
 * revoke the app's Apple link with the single-use code. Resolves null when the
 * user cancels. Other platforms cannot use Sign in with Apple, so they delete
 * without a code and the user unlinks the app manually.
 */
export async function confirmAppleForDeletion(
  appleSubject: string | undefined,
): Promise<{ appleAuthorizationCode?: string } | null> {
  if (!appleSubject || Platform.OS !== 'ios') return {};
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
  } catch (error) {
    if (isCanceled(error)) return null;
    throw error;
  }
  if (credential.user !== appleSubject) throw new AppleAccountMismatchError();
  if (!credential.authorizationCode) {
    throw new Error('Missing Apple authorization code');
  }
  return { appleAuthorizationCode: credential.authorizationCode };
}

export async function requestAccountDeletion(
  session: Session,
  appleAuthorizationCode?: string,
) {
  if (isDevelopmentApp)
    throw new Error('Shared accounts cannot be deleted from dev');
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.functions.invoke('delete-account', {
    headers: { Authorization: `Bearer ${session.access_token}` },
    // Send a body only with a code; the server treats no body as "no revocation".
    body: appleAuthorizationCode ? { appleAuthorizationCode } : undefined,
  });
  if (error) {
    const status = (error as { context?: { status?: unknown } }).context
      ?.status;
    if (status === 403) throw new AppleAccountMismatchError();
    throw error;
  }

  await authStorage.setItem(cleanupKey, session.user.id);
}
