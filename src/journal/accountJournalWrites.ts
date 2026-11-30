import { MAX_ENTRY_PHOTOS, type EntryPhoto } from './entryPhotos';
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

    if (
      current?.body === body &&
      attachments.length === previous.length &&
      attachments.every(
        (photo, index) =>
          photo.id === previous[index].id &&
          photo.width === previous[index].width &&
          photo.height === previous[index].height,
      )
    ) {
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
    const removed = previous
      .filter(({ id }) => !ids.has(id))
      .map(({ id }) => id);
    const candidates = [...added.map(({ id }) => id), ...removed];
    await queueJournalPhotoCleanup(userId, date, candidates);
    for (const photo of added) await uploadJournalPhoto(userId, date, photo);

    const version = await saveJournalEntry(
      userId,
      date,
      body,
      !current,
      current?.updatedAt,
      attachments,
    );
    // A compare-and-swap conflict is definitive. Network errors leave the queue delayed.
    await finishPhotoCleanup(userId, date, candidates);
    return version;
  });
}

export function deleteAccountJournal({
  userId,
  date,
}: {
  userId: string;
  date: string;
}) {
  return withJournalPhotoLock(userId, date, async () => {
    const current = await fetchJournalEntry(userId, date);
    if (!current) {
      await finishPhotoCleanup(userId, date, []);
      return;
    }

    const ids = current.photos.map(({ id }) => id);
    await queueJournalPhotoCleanup(userId, date, ids);
    const deleted = await deleteJournalEntry(userId, date, current.updatedAt);
    await finishPhotoCleanup(userId, date, ids);
    if (!deleted) throw new Error('Journal changed while deleting');
  });
}
