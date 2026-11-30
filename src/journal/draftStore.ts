import { getDatabase } from '../store';
import type { EntryPhoto } from './entryPhotos';

export type JournalDraft = {
  body: string;
  photos: EntryPhoto[];
  originalVersion: string | null;
};

export async function loadDraft(
  owner: string,
  date: string,
): Promise<JournalDraft | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    body: string;
    photos_json: string;
    original_version: string | null;
  }>(
    'SELECT body, photos_json, original_version FROM journal_drafts WHERE owner = ? AND date = ?',
    owner,
    date,
  );
  return (
    row && {
      body: row.body,
      photos: JSON.parse(row.photos_json) as EntryPhoto[],
      originalVersion: row.original_version,
    }
  );
}

export async function listDraftDates(owner: string) {
  const db = await getDatabase();
  return db.getAllAsync<{ date: string }>(
    'SELECT date FROM journal_drafts WHERE owner = ? ORDER BY updated_at DESC',
    owner,
  );
}

export async function saveDraft(
  owner: string,
  date: string,
  draft: JournalDraft,
) {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO journal_drafts (owner, date, body, photos_json, original_version, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (owner, date) DO UPDATE SET body = excluded.body,
       photos_json = excluded.photos_json, original_version = excluded.original_version,
       updated_at = excluded.updated_at`,
    owner,
    date,
    draft.body,
    JSON.stringify(draft.photos),
    draft.originalVersion,
    new Date().toISOString(),
  );
}

export async function deleteDraft(
  owner: string,
  date: string,
  saved?: JournalDraft,
) {
  const db = await getDatabase();
  if (saved) {
    await db.runAsync(
      'DELETE FROM journal_drafts WHERE owner = ? AND date = ? AND body = ? AND photos_json = ? AND original_version IS ?',
      owner,
      date,
      saved.body,
      JSON.stringify(saved.photos),
      saved.originalVersion,
    );
    return;
  }
  await db.runAsync(
    'DELETE FROM journal_drafts WHERE owner = ? AND date = ?',
    owner,
    date,
  );
}
