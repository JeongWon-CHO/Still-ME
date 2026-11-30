import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { fromKey } from '../dates';
import * as device from '../store';
import {
  deleteAccountJournal,
  saveAccountJournal,
} from './accountJournalWrites';
import { downloadJournalPhoto } from './journalPhotoStorage';
import { fetchJournalEntry, fetchJournalRange } from './journalApi';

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
    mutationFn: saveAccountJournal,
    networkMode: 'always',
  });
  const { mutateAsync: remove } = useMutation({
    mutationFn: deleteAccountJournal,
    networkMode: 'always',
  });

  return useMemo((): typeof deviceJournal => {
    if (!userId) return deviceJournal;
    const key = ['journal-entry', userId];
    const queryOptions = { networkMode: 'always', retry: false } as const;
    const loadEntry = (date: string) => {
      return client.fetchQuery({
        ...queryOptions,
        queryKey: [...key, date],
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
    };
    return {
      loadEntry,
      async loadEntryPhotos(date) {
        return (await loadEntry(date))?.photos ?? [];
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
        { onlyIfMissing = false, originalVersion, photos } = {},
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
      async deleteEntry(date) {
        await remove({ userId, date });
      },
    };
  }, [client, remove, save, userId]);
}
