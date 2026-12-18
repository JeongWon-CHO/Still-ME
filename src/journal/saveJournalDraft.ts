import type { EntryWithPhotos } from '../store';
import type { JournalDraft } from './draftStore';
import type { useJournalDraft } from './useJournalDraft';
import type { useJournalEntry } from './useJournalEntry';

type Journal = ReturnType<typeof useJournalEntry>;
type SaveInput = {
  date: string;
  draft: JournalDraft;
  drafts: Pick<ReturnType<typeof useJournalDraft>, 'flush' | 'complete'>;
  saveEntry: Journal['saveEntry'];
  // Only supplied after the user confirms replacing a changed entry.
  loadLatest?: Journal['loadEntry'];
};

export type SaveResult =
  | { status: 'success'; entry: EntryWithPhotos; cleanup: Promise<boolean> }
  | { status: 'empty' }
  | { status: 'conflict' }
  | { status: 'error'; stage: 'draft' | 'save'; error: unknown };

export async function saveJournalDraft({
  date,
  draft,
  drafts,
  saveEntry,
  loadLatest,
}: SaveInput): Promise<SaveResult> {
  const body = draft.body.trim();
  if (!body) return { status: 'empty' };
  try {
    await drafts.flush(date);
  } catch (error) {
    return { status: 'error', stage: 'draft', error };
  }

  try {
    const version = loadLatest
      ? ((await loadLatest(date))?.updatedAt ?? null)
      : draft.originalVersion;
    const updatedAt = await saveEntry(date, body, {
      photos: draft.photos,
      onlyIfMissing: version === null,
      originalVersion: version ?? undefined,
    });
    if (!updatedAt) return { status: 'conflict' };

    // Conditional deletion needs the untrimmed text and original edit version.
    const cleanup = drafts.complete(date, draft).then(
      () => true,
      () => false,
    );
    return {
      status: 'success',
      entry: { date, body, photos: draft.photos, updatedAt },
      cleanup,
    };
  } catch (error) {
    return { status: 'error', stage: 'save', error };
  }
}
