import type { EntryWithPhotos } from '../store';
import type { JournalEdit } from './journalEditor';
import type { useJournalEntry } from './useJournalEntry';

type Journal = ReturnType<typeof useJournalEntry>;
type SaveInput = {
  date: string;
  content: JournalEdit;
  saveEntry: Journal['saveEntry'];
  // Only supplied after the user confirms replacing a changed entry.
  loadLatest?: Journal['loadEntry'];
};

export type SaveResult =
  | { status: 'success'; entry: EntryWithPhotos }
  | { status: 'empty' }
  | { status: 'conflict' }
  | { status: 'error'; error: unknown };

export async function saveJournalEdit({
  date,
  content,
  saveEntry,
  loadLatest,
}: SaveInput): Promise<SaveResult> {
  const body = content.body.trim();
  if (!body) return { status: 'empty' };
  try {
    const version = loadLatest
      ? ((await loadLatest(date))?.updatedAt ?? null)
      : content.originalVersion;
    const updatedAt = await saveEntry(date, body, {
      photos: content.photos,
      onlyIfMissing: version === null,
      originalVersion: version ?? undefined,
    });
    if (!updatedAt) return { status: 'conflict' };

    return {
      status: 'success',
      entry: { date, body, photos: content.photos, updatedAt },
    };
  } catch (error) {
    return { status: 'error', error };
  }
}
