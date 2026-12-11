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
    const path = `$."${userId}"`;
    await transaction.runAsync(
      'UPDATE reviews SET goal_assessments = json_remove(goal_assessments, ?) WHERE json_type(goal_assessments, ?) IS NOT NULL',
      path,
      path,
    );
  });
  await authStorage.removeItem(cleanupKey);
}

export async function requestAccountDeletion(session: Session) {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.functions.invoke('delete-account', {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;

  await authStorage.setItem(cleanupKey, session.user.id);
}
