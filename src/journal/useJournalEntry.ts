import {
  isCancelledError,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAccountId } from '../auth/AccountScope';
import { fromKey } from '../dates';
import type { Entry, EntryWithPhotos } from '../store';
import type { Cycle } from '../dates';
import type { EntryPhoto } from './entryPhotos';
import {
  deleteAccountJournal,
  saveAccountJournal,
} from './accountJournalWrites';
import { downloadJournalPhoto } from './journalPhotoStorage';
import { fetchJournalEntry, fetchJournalRange } from './journalApi';

export function useJournalEntry() {
  const userId = useAccountId();
  const client = useQueryClient();
  const { mutateAsync: save } = useMutation({
    mutationFn: saveAccountJournal,
    networkMode: 'always',
  });
  const { mutateAsync: remove } = useMutation({
    mutationFn: deleteAccountJournal,
    networkMode: 'always',
  });

  return useMemo(() => {
    const key = ['journal-entry', userId];
    const queryOptions = { networkMode: 'always', retry: false } as const;
    const loadEntry = (
      date: string,
      { fresh = false } = {},
    ): Promise<EntryWithPhotos | null> => {
      const queryKey = [...key, date];
      // A conflict proves that a read started before the write is unreliable.
      if (fresh) client.removeQueries({ queryKey, exact: true });
      const request = client.fetchQuery({
        ...queryOptions,
        queryKey,
        queryFn: async ({ signal }) => {
          const row = await fetchJournalEntry(userId, date, signal);
          if (!row) return null;
          return {
            date,
            body: row.body,
            updatedAt: row.updatedAt,
            photos: await Promise.all(
              row.photos.map((photo) =>
                downloadJournalPhoto(userId, date, photo, signal),
              ),
            ),
          };
        },
      });
      const cache = client.getQueryCache();
      const original = cache.find({ queryKey, exact: true });
      return request.catch((error: unknown) => {
        // A shared reader follows the replacement read or the committed write.
        // Never restart a query that was simply cancelled (e.g. on sign-out).
        if (!isCancelledError(error)) throw error;
        const replacement = cache.find<EntryWithPhotos | null>({
          queryKey,
          exact: true,
        });
        if (!replacement || replacement === original) throw error;
        const { fetchStatus, data, status, error: failure } = replacement.state;
        if (fetchStatus === 'fetching') return loadEntry(date);
        if (status === 'error') throw failure;
        if (data !== undefined) return data;
        throw error;
      });
    };
    return {
      loadEntry,
      publishEntry(date: string, entry: EntryWithPhotos | null) {
        const queryKey = [...key, date];
        client.removeQueries({ queryKey, exact: true });
        client.setQueryData(queryKey, entry);
      },
      loadEntriesInRange(start: string, end: string) {
        return client.fetchQuery({
          ...queryOptions,
          queryKey: [...key, 'range', start, end],
          queryFn: ({ signal }) =>
            fetchJournalRange(userId, end, signal, start),
        });
      },
      clearPastEntries() {
        // A post-save fetch must not join a read started before the write.
        client.removeQueries({ queryKey: [...key, 'past'] });
      },
      loadPastEntries(date: string, cycle: Cycle, limit: number) {
        const match = {
          week: (value: string) =>
            fromKey(value).getDay() === fromKey(date).getDay(),
          month: (value: string) => value.slice(8) === date.slice(8),
          year: (value: string) => value.slice(5) === date.slice(5),
        }[cycle];
        return client.fetchQuery({
          ...queryOptions,
          queryKey: [...key, 'past', date, cycle, limit],
          queryFn: async ({ signal }) => {
            const entries: Entry[] = [];
            for (let offset = 0; entries.length < limit; offset += 100) {
              const rows = await fetchJournalRange(
                userId,
                date,
                signal,
                undefined,
                offset,
              );
              entries.push(...rows.filter((row) => match(row.date)));
              if (rows.length < 100) break;
            }
            return entries.slice(0, limit);
          },
        });
      },
      async loadVersion(date: string) {
        const row = await fetchJournalEntry(userId, date);
        return row?.updatedAt ?? null;
      },
      async saveEntry(
        date: string,
        body: string,
        {
          onlyIfMissing = false,
          originalVersion,
          photos,
        }: {
          onlyIfMissing?: boolean;
          originalVersion?: string;
          photos?: EntryPhoto[];
        } = {},
      ) {
        return save({
          userId,
          date,
          body,
          onlyIfMissing,
          originalVersion,
          photos,
        });
      },
      deleteEntry({ date, updatedAt }: Pick<Entry, 'date' | 'updatedAt'>) {
        return remove({ userId, date, originalVersion: updatedAt });
      },
    };
  }, [client, remove, save, userId]);
}
