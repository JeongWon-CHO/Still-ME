import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { fromKey } from '../dates';
import * as device from '../store';
import { emptyPhotos } from './entryPhotos';
import {
  deleteJournalEntry,
  fetchJournalEntry,
  fetchJournalRange,
  saveJournalEntry,
} from './journalApi';

const deviceJournal = {
  loadEntry: device.loadEntry,
  loadEntryPhotos: device.loadEntryPhotos,
  loadEntriesInRange: device.loadEntriesInRange,
  loadPastEntries: device.loadPastEntries,
  saveEntry: device.saveEntry,
  deleteEntry: device.deleteEntry,
};

export function useJournalEntry() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const client = useQueryClient();
  const { mutateAsync: save } = useMutation({
    mutationFn: ({
      userId,
      date,
      body,
      onlyIfMissing,
      originalVersion,
    }: {
      userId: string;
      date: string;
      body: string;
      onlyIfMissing: boolean;
      originalVersion?: string;
    }) => saveJournalEntry(userId, date, body, onlyIfMissing, originalVersion),
    networkMode: 'always',
  });
  const { mutateAsync: remove } = useMutation({
    mutationFn: ({ userId, date }: { userId: string; date: string }) =>
      deleteJournalEntry(userId, date),
    networkMode: 'always',
  });

  return useMemo((): typeof deviceJournal => {
    if (!userId) return deviceJournal;
    const key = ['journal-entry', userId];
    const queryOptions = { networkMode: 'always', retry: false } as const;
    return {
      async loadEntry(date) {
        const row = await client.fetchQuery({
          ...queryOptions,
          queryKey: [...key, date],
          queryFn: ({ signal }) => fetchJournalEntry(userId, date, signal),
        });
        return (
          row && {
            date,
            body: row.body,
            updatedAt: row.updatedAt,
            photos: emptyPhotos,
          }
        );
      },
      async loadEntryPhotos() {
        return emptyPhotos;
      },
      loadEntriesInRange(start, end) {
        return client.fetchQuery({
          ...queryOptions,
          queryKey: [...key, 'range', start, end],
          queryFn: ({ signal }) =>
            fetchJournalRange(userId, end, signal, start),
        });
      },
      loadPastEntries(date, cycle, limit) {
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
            const entries: device.Entry[] = [];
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
      async saveEntry(
        date,
        body,
        { onlyIfMissing = false, originalVersion } = {},
      ) {
        return save({ userId, date, body, onlyIfMissing, originalVersion });
      },
      async deleteEntry(date) {
        await remove({ userId, date });
      },
    };
  }, [client, remove, save, userId]);
}
