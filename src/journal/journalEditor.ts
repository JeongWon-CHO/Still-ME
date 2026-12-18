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
  persist: (date: string, draft: JournalDraft, immediate?: boolean) => void,
  publish?: (state: T) => void,
) {
  let current = initial;
  let restoreId = 0;
  let session = 0;

  function publishState(next: T) {
    current = next;
    publish?.(next);
  }

  function set(update: T | ((previous: T) => T)) {
    const next = typeof update === 'function' ? update(current) : update;
    if (next === current) return;
    if (next.date !== current.date || next.draft !== current.draft) session++;
    publishState(next);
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
      publishState({ ...current, draft });
    },
    // Capture the edit before awaiting the server. A reopened draft can have
    // the same date and version but must not inherit this save.
    trackSave(saved: JournalDraft | undefined) {
      const started = session;
      const active = current.draft === saved;
      return (updatedAt: string) => {
        if (!active || session !== started) return 'stale' as const;
        if (current.draft === saved) {
          return 'unchanged' as const;
        }
        if (!current.draft) return 'stale' as const;
        const draft = { ...current.draft, originalVersion: updatedAt };
        session++;
        persist(current.date, draft, true);
        publishState({ ...current, draft });
        return 'continued' as const;
      };
    },
    finish() {
      set({ ...current, draft: undefined });
    },
  };
}

export type JournalOriginal = Entry & { photos?: EntryPhoto[] };
export function hasJournalChanges(
  draft: JournalDraft,
  original: JournalOriginal | null,
) {
  if (!original)
    return (
      draft.originalVersion !== null ||
      draft.body.length > 0 ||
      draft.photos.length > 0
    );
  const photos = original.photos;
  if (!photos && (original.photoCount || draft.photos.length)) return true;
  return (
    draft.originalVersion !== original.updatedAt ||
    draft.body !== original.body ||
    draft.photos.length !== (photos?.length ?? 0) ||
    draft.photos.some((photo, index) => photo.id !== photos?.[index].id)
  );
}

export async function discardJournalDraft(
  read: () => EditorState,
  target: EditorState,
  complete: (date: string, draft: JournalDraft) => Promise<void>,
) {
  const matches = () =>
    read().date === target.date && read().draft === target.draft;
  if (!target.draft || !matches()) return false;
  await complete(target.date, target.draft);
  return matches();
}
