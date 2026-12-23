import { isDevelopmentApp } from './variant';
import type { Session } from '@supabase/supabase-js';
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

export async function requestAccountDeletion(
  session: Session,
  appleAuthorizationCode?: string,
) {
  if (isDevelopmentApp)
    throw new Error('Shared accounts cannot be deleted from dev');
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.functions.invoke('delete-account', {
    headers: { Authorization: `Bearer ${session.access_token}` },
    // The server revokes Apple tokens with this single-use code.
    body: { appleAuthorizationCode: appleAuthorizationCode ?? null },
  });
  if (error) throw error;

  await authStorage.setItem(cleanupKey, session.user.id);
}
