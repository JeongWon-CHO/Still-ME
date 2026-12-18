import type { Entry, EntryWithPhotos } from '../store';
import type { JournalDraft } from './draftStore';
import { emptyPhotos, type EntryPhoto } from './entryPhotos';

export function initialDraft(entry?: EntryWithPhotos): JournalDraft {
  return {
    body: entry?.body ?? '',
    photos: entry?.photos ?? emptyPhotos,
    originalVersion: entry?.updatedAt ?? null,
  };
}

export async function restoreDraft(
  load: (date: string) => Promise<JournalDraft | null>,
  entry: Entry,
  photos: EntryPhoto[] | ((date: string) => Promise<EntryPhoto[]>),
) {
  const stored = await load(entry.date);
  if (stored) return stored;
  return initialDraft({
    ...entry,
    photos: typeof photos === 'function' ? await photos(entry.date) : photos,
  });
}

export function hasDraft({
  entry,
  draft,
}: {
  entry: Entry | null;
  draft?: JournalDraft;
}) {
  return (
    !!draft &&
    (entry !== null || !!draft.body.trim() || draft.photos.length > 0)
  );
}

// An empty string may be a newer edit than the draft returned by SQLite.
export function keepLocalDraft(
  before: EditorState,
  current: EditorState & { entry: Entry | null },
) {
  return current.draft !== before.draft || hasDraft(current);
}

export type EditorState = { date: string; draft?: JournalDraft };

// Event handlers can run before React renders the preceding input.
export function createJournalEditor<T extends EditorState>(
  initial: T,
  persist: (date: string, draft: JournalDraft) => void,
  publish?: (state: T) => void,
) {
  let current = initial;
  let restoreId = 0;

  function set(update: T | ((previous: T) => T)) {
    const next = typeof update === 'function' ? update(current) : update;
    if (next === current) return;
    current = next;
    publish?.(current);
  }
  return {
    read: () => current,
    set,
    async restore(date: string, load: () => Promise<JournalDraft>) {
      const request = ++restoreId;
      const before = current;
      const draft = await load();
      if (request === restoreId && current === before)
        set({ ...current, date, draft });
    },
    change(
      date: string,
      patch: Pick<JournalDraft, 'body'> | Pick<JournalDraft, 'photos'>,
      fallback?: JournalDraft,
    ) {
      const previous = current.draft ?? fallback;
      if (current.date !== date || !previous) return;
      const draft = { ...previous, ...patch };
      persist(date, draft);
      set({ ...current, draft });
    },
    finish(saved?: JournalDraft) {
      if (saved && current.draft !== saved) return false;
      set({ ...current, draft: undefined });
      return true;
    },
  };
}
