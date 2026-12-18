import {
  MAX_ENTRY_PHOTOS,
  isValidPhotoData,
  type StoredEntryPhoto,
  type EntryPhoto,
} from './entryPhotos';
import {
  deleteJournalEntry,
  fetchJournalEntry,
  saveJournalEntry,
} from './journalApi';
import {
  queueJournalPhotoCleanup,
  sweepJournalPhotoDate,
  withJournalPhotoLock,
} from './journalPhotoCleanup';
import { uploadJournalPhoto } from './journalPhotoStorage';

type SaveInput = {
  userId: string;
  date: string;
  body: string;
  onlyIfMissing: boolean;
  originalVersion?: string;
  photos?: EntryPhoto[];
};

function matchesEntry(
  entry: Awaited<ReturnType<typeof fetchJournalEntry>>,
  body: string,
  photos: StoredEntryPhoto[],
) {
  return (
    entry?.body === body &&
    entry.photos.length === photos.length &&
    photos.every(({ id, width, height }, index) => {
      const saved = entry.photos[index];
      return (
        saved.id === id && saved.width === width && saved.height === height
      );
    })
  );
}

async function finishPhotoCleanup(
  userId: string,
  date: string,
  candidates: string[],
) {
  try {
    await queueJournalPhotoCleanup(userId, date, candidates, 0);
    await sweepJournalPhotoDate(userId, date);
  } catch {
    // The pre-write cleanup record can be retried on the next app foreground.
  }
}

export function saveAccountJournal({
  userId,
  date,
  body,
  onlyIfMissing,
  originalVersion,
  photos,
}: SaveInput) {
  return withJournalPhotoLock(userId, date, async () => {
    const current = await fetchJournalEntry(userId, date);
    const previous = current?.photos ?? [];
    const attachments =
      photos?.map(({ id, width, height }) => ({ id, width, height })) ??
      previous;
    const ids = new Set(attachments.map(({ id }) => id));
    if (
      attachments.length > MAX_ENTRY_PHOTOS ||
      ids.size !== attachments.length
    ) {
      throw new Error('Invalid journal attachments');
    }

    if (current && matchesEntry(current, body, attachments)) {
      await finishPhotoCleanup(userId, date, []);
      return current.updatedAt;
    }
    if (
      (onlyIfMissing && current) ||
      (originalVersion !== undefined && originalVersion !== current?.updatedAt)
    ) {
      return null;
    }

    const existing = new Set(previous.map(({ id }) => id));
    const added = photos?.filter(({ id }) => !existing.has(id)) ?? [];
    if (added.some(({ base64 }) => !isValidPhotoData(base64))) {
      throw new Error('Invalid journal photo data');
    }
    const removed = previous
      .filter(({ id }) => !ids.has(id))
      .map(({ id }) => id);
    const candidates = [...added.map(({ id }) => id), ...removed];
    await queueJournalPhotoCleanup(userId, date, candidates);
    for (const photo of added) await uploadJournalPhoto(userId, date, photo);

    let version: string | null;
    try {
      version = await saveJournalEntry(
        userId,
        date,
        body,
        !current,
        current?.updatedAt,
        attachments,
      );
    } catch (error) {
      // A response can be lost after commit. Only accept an exact server copy.
      const confirmed = await fetchJournalEntry(userId, date).catch(() => null);
      if (!confirmed || !matchesEntry(confirmed, body, attachments))
        throw error;
      version = confirmed.updatedAt;
    }
    await finishPhotoCleanup(userId, date, candidates);
    return version;
  });
}

export function deleteAccountJournal({
  userId,
  date,
  originalVersion,
}: {
  userId: string;
  date: string;
  originalVersion: string;
}): Promise<'deleted' | 'conflict'> {
  return withJournalPhotoLock(userId, date, async () => {
    const current = await fetchJournalEntry(userId, date);
    if (!current) {
      await finishPhotoCleanup(userId, date, []);
      return 'deleted';
    }
    if (current.updatedAt !== originalVersion) return 'conflict';

    const ids = current.photos.map(({ id }) => id);
    await queueJournalPhotoCleanup(userId, date, ids);
    const deleted = await deleteJournalEntry(userId, date, originalVersion);
    await finishPhotoCleanup(userId, date, ids);
    return deleted ? 'deleted' : 'conflict';
  });
}
