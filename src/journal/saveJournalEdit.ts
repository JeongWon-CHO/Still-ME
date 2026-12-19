import type { EntryWithPhotos } from '../store';
import {
  isCurrentEdit,
  type EditorState,
  type JournalEdit,
} from './journalEditor';
import type { useJournalEntry } from './useJournalEntry';

type Journal = ReturnType<typeof useJournalEntry>;
type SaveInput = {
  date: string;
  content: JournalEdit;
  saveEntry: Journal['saveEntry'];
  conflict?: {
    confirmNewEntryConflict?: boolean;
    loadVersion: Journal['loadVersion'];
    confirm: (version: string | null) => Promise<boolean>;
    read: () => EditorState;
  };
};

export type SaveResult =
  | { status: 'success'; entry: EntryWithPhotos }
  | { status: 'empty' }
  | { status: 'cancelled' }
  | { status: 'conflict' }
  | { status: 'error'; error: unknown };

export async function saveJournalEdit({
  date,
  content,
  saveEntry,
  conflict,
}: SaveInput): Promise<SaveResult> {
  const body = content.body.trim();
  if (!body) return { status: 'empty' };
  try {
    let version = content.originalVersion;
    const target = { date, content };
    while (true) {
      const updatedAt = await saveEntry(date, body, {
        photos: content.photos,
        onlyIfMissing: version === null,
        originalVersion: version ?? undefined,
      });
      if (updatedAt)
        return {
          status: 'success',
          entry: { date, body, photos: content.photos, updatedAt },
        };
      if (
        !conflict ||
        (content.originalVersion === null && !conflict.confirmNewEntryConflict)
      )
        return { status: 'conflict' };

      // Only retry against the version seen before confirmation. A later
      // modification or deletion must prompt again.
      version = await conflict.loadVersion(date);
      if (
        !isCurrentEdit(conflict.read(), target) ||
        !(await conflict.confirm(version)) ||
        !isCurrentEdit(conflict.read(), target)
      )
        return { status: 'cancelled' };
    }
  } catch (error) {
    return { status: 'error', error };
  }
}
