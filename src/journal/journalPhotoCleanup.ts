import { getDatabase } from '../store';
import { fetchJournalEntry } from './journalApi';
import { removeJournalPhotos } from './journalPhotoStorage';

const operations = new Map<string, Promise<unknown>>();
// Give an interrupted request time to finish before inspecting its references.
const recoveryDelay = 5 * 60_000;

export async function withJournalPhotoLock<T>(
  userId: string,
  date: string,
  operation: () => Promise<T>,
) {
  const key = userId + '/' + date;
  const previous = operations.get(key) ?? Promise.resolve();
  const active = previous.catch(() => {}).then(operation);
  operations.set(key, active);
  try {
    return await active;
  } finally {
    if (operations.get(key) === active) operations.delete(key);
  }
}

export async function queueJournalPhotoCleanup(
  userId: string,
  date: string,
  ids: string[],
  delay = recoveryDelay,
) {
  if (!ids.length) return;
  const db = await getDatabase();
  const due = Date.now() + delay;
  await db.runAsync(
    `INSERT INTO journal_photo_cleanup (owner, date, photo_id, due_at)
     VALUES ${ids.map(() => '(?, ?, ?, ?)').join(', ')}
     ON CONFLICT (owner, date, photo_id) DO UPDATE SET due_at = excluded.due_at`,
    ids.flatMap((id) => [userId, date, id, due]),
  );
}

export async function sweepJournalPhotoDate(userId: string, date: string) {
  const db = await getDatabase();
  const due = await db.getAllAsync<{ photo_id: string }>(
    'SELECT photo_id FROM journal_photo_cleanup WHERE owner = ? AND date = ? AND due_at <= ?',
    userId,
    date,
    Date.now(),
  );
  if (!due.length) return;
  const entry = await fetchJournalEntry(userId, date);
  const referenced = new Set(entry?.photos.map((photo) => photo.id));
  const unused = due
    .map(({ photo_id }) => photo_id)
    .filter((id) => !referenced.has(id));
  for (let offset = 0; offset < unused.length; offset += 100) {
    await removeJournalPhotos(userId, date, unused.slice(offset, offset + 100));
  }
  for (const { photo_id } of due) {
    await db.runAsync(
      'DELETE FROM journal_photo_cleanup WHERE owner = ? AND date = ? AND photo_id = ?',
      userId,
      date,
      photo_id,
    );
  }
}

export async function retryJournalPhotoCleanup(userId: string) {
  const db = await getDatabase();
  const due = await db.getAllAsync<{ date: string }>(
    'SELECT DISTINCT date FROM journal_photo_cleanup WHERE owner = ? AND due_at <= ?',
    userId,
    Date.now(),
  );
  // A failed date remains in the queue while the other dates can still finish.
  for (const { date } of due) {
    await withJournalPhotoLock(userId, date, () =>
      sweepJournalPhotoDate(userId, date),
    ).catch(() => {});
  }
}
