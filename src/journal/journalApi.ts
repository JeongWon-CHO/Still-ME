import type { Cycle } from '../dates';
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
) {
  const query = journalTable()
    .select('date:entry_date,body,updatedAt:updated_at,photos')
    .eq('user_id', userId)
    .lt('entry_date', end)
    .order('entry_date', { ascending: false })
    .limit(100)
    .abortSignal(signal);
  if (start) query.gte('entry_date', start);
  const { data, error } = await query.returns<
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

// Keep the reference date fixed when advancing through matching entries.
// A refresh may cover several already visible pages, beyond the RPC cap.
export async function fetchPastJournalEntries(
  date: string,
  cycle: Cycle,
  limit: number,
  signal: AbortSignal,
  before?: string,
) {
  if (!supabase) throw new Error('Supabase is not configured');
  const entries = [];
  while (entries.length < limit) {
    if (signal.aborted) throw signal.reason ?? new Error('Aborted');
    const size = Math.min(100, limit - entries.length);
    const { data, error } = await supabase
      .rpc('past_journal_entries', {
        p_date: date,
        p_cycle: cycle,
        p_before: before ?? null,
        p_limit: size,
      })
      .select('date:entry_date,body,updatedAt:updated_at,photos')
      .order('entry_date', { ascending: false })
      .abortSignal(signal)
      .returns<(JournalRow & { date: string })[]>();
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Invalid past journal response');
    for (const { photos, ...row } of data) {
      entries.push({ ...row, ...photoSummary(photos) });
    }
    if (data.length < size) break;
    before = data[data.length - 1].date;
  }
  return entries;
}
