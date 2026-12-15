import { supabase } from '../auth/supabase';
import { photoSummary, type StoredEntryPhoto } from './entryPhotos';

type JournalRow = {
  body: string;
  updatedAt: string;
  photos: StoredEntryPhoto[];
};

function journalTable() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase.from('journal_entries');
}

export async function fetchJournalEntry(
  userId: string,
  date: string,
  signal?: AbortSignal,
) {
  const query = journalTable()
    .select('body,updatedAt:updated_at,photos')
    .eq('user_id', userId)
    .eq('entry_date', date);
  if (signal) query.abortSignal(signal);
  const { data, error } = await query.maybeSingle<JournalRow>();
  if (error) throw error;
  return data;
}

export async function saveJournalEntry(
  userId: string,
  date: string,
  body: string,
  onlyIfMissing: boolean,
  originalVersion: string | undefined,
  photos: StoredEntryPhoto[],
) {
  const table = journalTable();
  const query =
    originalVersion !== undefined
      ? table
          .update({ body, photos })
          .eq('user_id', userId)
          .eq('entry_date', date)
          .eq('updated_at', originalVersion)
      : table.upsert(
          { user_id: userId, entry_date: date, body, photos },
          { onConflict: 'user_id,entry_date', ignoreDuplicates: onlyIfMissing },
        );
  const { data, error } = await query
    .select('body,updatedAt:updated_at')
    .maybeSingle<{ body: string; updatedAt: string }>();
  if (error) throw error;
  return data?.updatedAt ?? null;
}

export async function deleteJournalEntry(
  userId: string,
  date: string,
  version: string,
) {
  const { data, error } = await journalTable()
    .delete()
    .eq('user_id', userId)
    .eq('entry_date', date)
    .eq('updated_at', version)
    .select('entry_date')
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function fetchJournalRange(
  userId: string,
  end: string,
  signal: AbortSignal,
  start?: string,
  offset = 0,
  size = 100,
) {
  const query = journalTable()
    .select('date:entry_date,body,updatedAt:updated_at,photos')
    .eq('user_id', userId)
    .lt('entry_date', end)
    .order('entry_date', { ascending: false })
    .range(offset, offset + size - 1)
    .abortSignal(signal);
  if (start) query.gte('entry_date', start);
  const { data, error } =
    await query.returns<
      {
        date: string;
        body: string;
        updatedAt: string;
        photos: StoredEntryPhoto[];
      }[]
    >();
  if (error) throw error;
  return data.map(({ photos, ...entry }) => ({
    ...entry,
    ...photoSummary(photos),
  }));
}
