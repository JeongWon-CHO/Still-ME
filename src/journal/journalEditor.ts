import type { Entry, EntryWithPhotos } from '../store';
import { emptyPhotos, type EntryPhoto } from './entryPhotos';

export type JournalEdit = {
  body: string;
  photos: EntryPhoto[];
  originalVersion: string | null;
};

export function initialEdit(entry?: EntryWithPhotos): JournalEdit {
  return {
    body: entry?.body ?? '',
    photos: entry?.photos ?? emptyPhotos,
    originalVersion: entry?.updatedAt ?? null,
  };
}

export function hasActiveEdit({
  entry,
  content,
}: {
  entry: Entry | null;
  content?: JournalEdit;
}) {
  return (
    !!content &&
    (entry !== null || !!content.body.trim() || content.photos.length > 0)
  );
}

// Keep even an empty edit if input changed during the server request.
export function keepLocalEdit(
  before: EditorState,
  current: EditorState & { entry: Entry | null },
) {
  return current.content !== before.content || hasActiveEdit(current);
}

export type EditorState = { date: string; content?: JournalEdit };

// Event handlers can run before React renders the preceding input.
export function createJournalEditor<T extends EditorState>(
  initial: T,
  publish?: (state: T) => void,
) {
  let current = initial;
  let session = 0;

  function publishState(next: T) {
    current = next;
    publish?.(next);
  }

  function set(update: T | ((previous: T) => T)) {
    const next = typeof update === 'function' ? update(current) : update;
    if (next === current) return;
    if (next.date !== current.date || next.content !== current.content)
      session++;
    publishState(next);
  }
  return {
    read: () => current,
    set,
    change(
      date: string,
      patch: Pick<JournalEdit, 'body'> | Pick<JournalEdit, 'photos'>,
      fallback?: JournalEdit,
    ) {
      const previous = current.content ?? fallback;
      if (current.date !== date || !previous) return;
      const content = { ...previous, ...patch };
      publishState({ ...current, content });
    },
    // Capture the edit before awaiting the server. A new editing session can have
    // the same date and version but must not inherit this save.
    trackSave(saved: JournalEdit | undefined) {
      const started = session;
      const active = current.content === saved;
      return (updatedAt: string) => {
        if (!active || session !== started) return 'stale' as const;
        if (current.content === saved) {
          return 'unchanged' as const;
        }
        if (!current.content) return 'stale' as const;
        const content = { ...current.content, originalVersion: updatedAt };
        session++;
        publishState({ ...current, content });
        return 'continued' as const;
      };
    },
    finish() {
      set({ ...current, content: undefined });
    },
  };
}

export function hasJournalChanges(
  content: JournalEdit,
  original: EntryWithPhotos | null,
) {
  if (!original)
    return (
      content.originalVersion !== null ||
      content.body.length > 0 ||
      content.photos.length > 0
    );
  const photos = original.photos;

  return (
    content.originalVersion !== original.updatedAt ||
    content.body !== original.body ||
    content.photos.length !== photos.length ||
    content.photos.some((photo, index) => photo.id !== photos[index].id)
  );
}

export function isCurrentEdit(current: EditorState, target: EditorState) {
  return current.date === target.date && current.content === target.content;
}

// A refresh can remove the server row while its only unsaved copy is open.
export function withEditingEntry(rows: Entry[], original: Entry | null) {
  if (!original || rows.some((row) => row.date === original.date)) return rows;
  const index = rows.findIndex((row) => row.date < original.date);
  const next = rows.slice();
  next.splice(index < 0 ? next.length : index, 0, original);
  return next;
}
