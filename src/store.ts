import * as Crypto from 'expo-crypto';
import { Cycle, fromKey } from './dates';
import { openEncryptedDatabase } from './encryptedDatabase';
import {
  emptyPhotos,
  previewRatio,
  MAX_ENTRY_PHOTOS,
  MAX_PHOTO_BASE64_LENGTH,
  type EntryPhoto,
} from './journal/entryPhotos';

export type Entry = {
  date: string;
  body: string;
  updatedAt: string;
  photoCount?: number;
  photoRatio?: number;
};
export type EntryWithPhotos = Entry & { photos: EntryPhoto[] };
export type Review = {
  cycle: Cycle;
  period: string;
  answers: string;
  done: number;
  draft_step: string | null;
};

export async function loadCompletedReviews(owner: string) {
  const db = await getDatabase();
  return db.getAllAsync<Pick<Review, 'cycle' | 'period' | 'answers'>>(
    'SELECT cycle, period, answers FROM reviews WHERE owner = ? AND done = 1',
    owner,
  );
}

async function openDiary() {
  const db = await openEncryptedDatabase('still-me.db', 'diary-db-key');
  try {
    const { user_version } = (await db.getFirstAsync<{ user_version: number }>(
      'PRAGMA user_version',
    ))!;
    if (user_version < 5) {
      await db.withTransactionAsync(async () => {
        if (user_version === 0) {
          await db.execAsync(`
            CREATE TABLE entries (id TEXT PRIMARY KEY, date TEXT NOT NULL UNIQUE, body TEXT NOT NULL, updated_at TEXT NOT NULL);
            CREATE TABLE reviews (cycle TEXT NOT NULL, period TEXT NOT NULL, answers TEXT NOT NULL, done INTEGER NOT NULL, PRIMARY KEY (cycle, period));
            CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          `);
        }
        if (user_version < 2)
          await db.execAsync(`
          ALTER TABLE entries ADD COLUMN photos_json TEXT NOT NULL DEFAULT '[]';
          ALTER TABLE entries ADD COLUMN photo_count INTEGER NOT NULL DEFAULT 0;
        `);
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS journal_drafts (
            owner TEXT NOT NULL,
            date TEXT NOT NULL,
            body TEXT NOT NULL,
            photos_json TEXT NOT NULL,
            original_version TEXT,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (owner, date)
          );
        `);
        if (user_version === 3) {
          const columns = await db.getAllAsync<{ name: string }>(
            'PRAGMA table_info(journal_drafts)',
          );
          if (columns.some(({ name }) => name === 'original_body')) {
            await db.execAsync(
              'ALTER TABLE journal_drafts RENAME COLUMN original_body TO original_version',
            );
          }
        }
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS journal_photo_cleanup (
            owner TEXT NOT NULL,
            date TEXT NOT NULL,
            photo_id TEXT NOT NULL,
            due_at INTEGER NOT NULL,
            PRIMARY KEY (owner, date, photo_id)
          );
          PRAGMA user_version = 5;
        `);
      });
    }
    if (user_version < 7) {
      await db.withTransactionAsync(async () => {
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS yearly_goals (
            owner TEXT NOT NULL,
            year INTEGER NOT NULL,
            data TEXT NOT NULL,
            PRIMARY KEY (owner, year)
          );
        `);
        const columns = await db.getAllAsync<{ name: string }>(
          'PRAGMA table_info(reviews)',
        );
        if (!columns.some(({ name }) => name === 'goal_assessments')) {
          await db.execAsync(
            "ALTER TABLE reviews ADD COLUMN goal_assessments TEXT NOT NULL DEFAULT '{}'",
          );
        }
        await db.execAsync('PRAGMA user_version = 7;');
      });
    }
    if (user_version < 8) {
      await db.withTransactionAsync(async () => {
        await db.execAsync(`
          ALTER TABLE reviews ADD COLUMN draft_step TEXT;
          PRAGMA user_version = 8;
        `);
      });
    }
    if (user_version < 9) {
      await db.withTransactionAsync(async () => {
        // Legacy reviews have no owner and cannot be assigned to an account.
        await db.execAsync(`
          DROP TABLE reviews;
          CREATE TABLE reviews (
            owner TEXT NOT NULL,
            cycle TEXT NOT NULL,
            period TEXT NOT NULL,
            answers TEXT NOT NULL,
            done INTEGER NOT NULL,
            goal_assessments TEXT NOT NULL DEFAULT '[]',
            draft_step TEXT,
            PRIMARY KEY (owner, cycle, period)
          );
          PRAGMA user_version = 9;
        `);
      });
    }
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

let database: ReturnType<typeof openDiary> | undefined;
export function getDatabase() {
  database ??= openDiary().catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}

export async function saveEntry(
  date: string,
  body: string,
  {
    onlyIfMissing = false,
    photos,
    originalVersion,
  }: {
    onlyIfMissing?: boolean;
    photos?: EntryPhoto[];
    originalVersion?: string;
  } = {},
) {
  if (
    photos &&
    (photos.length > MAX_ENTRY_PHOTOS ||
      photos.some((photo) => photo.base64.length > MAX_PHOTO_BASE64_LENGTH))
  ) {
    throw new Error('Entry photos exceed the storage limit');
  }
  const db = await getDatabase();
  const updatePhotos =
    photos === undefined
      ? ''
      : ', photos_json = excluded.photos_json, photo_count = excluded.photo_count';
  const conflict = onlyIfMissing
    ? 'DO NOTHING'
    : 'DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at' +
      updatePhotos;
  if (originalVersion !== undefined) {
    const updatedAt = new Date().toISOString();
    const result = await db.runAsync(
      `UPDATE entries SET body = ?, updated_at = ?${photos === undefined ? '' : ', photos_json = ?, photo_count = ?'} WHERE date = ? AND updated_at = ?`,
      body.trim(),
      updatedAt,
      ...(photos === undefined ? [] : [JSON.stringify(photos), photos.length]),
      date,
      originalVersion,
    );
    return result.changes > 0 ? updatedAt : null;
  }
  const updatedAt = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO entries (id, date, body, updated_at, photos_json, photo_count)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(date) ${conflict}`,
    Crypto.randomUUID(),
    date,
    body.trim(),
    updatedAt,
    JSON.stringify(photos ?? emptyPhotos),
    photos?.length ?? 0,
  );
  return result.changes > 0 ? updatedAt : null;
}

export async function loadEntry(date: string): Promise<EntryWithPhotos | null> {
  const db = await getDatabase();
  const entry = await db.getFirstAsync<Entry & { photos_json: string }>(
    'SELECT date, body, updated_at AS updatedAt, photos_json FROM entries WHERE date = ?',
    date,
  );
  return entry
    ? {
        date: entry.date,
        body: entry.body,
        updatedAt: entry.updatedAt,
        photos: JSON.parse(entry.photos_json),
      }
    : null;
}

export async function loadEntryPhotos(date: string): Promise<EntryPhoto[]> {
  const db = await getDatabase();
  const entry = await db.getFirstAsync<{ photos_json: string }>(
    'SELECT photos_json FROM entries WHERE date = ? AND photo_count > 0',
    date,
  );
  return entry ? JSON.parse(entry.photos_json) : emptyPhotos;
}

export async function deleteEntry(date: string) {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM entries WHERE date = ?', date);
}

export async function setSetting(key: string, value: string) {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO settings VALUES (?, ?)',
    key,
    value,
  );
}

// Extract all dimensions in one JSON call without returning base64 data.
const dimensionPaths = Array.from(
  { length: MAX_ENTRY_PHOTOS },
  (_, i) => `'$[${i}].width', '$[${i}].height'`,
).join(', ');
const entrySummary = `date, body, updated_at AS updatedAt, photo_count AS photoCount,
  CASE WHEN photo_count > 0 THEN json_extract(photos_json, ${dimensionPaths}) END AS dimensions`;

type SummaryRow = Entry & { photoCount: number; dimensions: string | null };
function toEntry({ dimensions, ...entry }: SummaryRow): Entry {
  if (!dimensions) return entry;
  const values = JSON.parse(dimensions) as number[];
  const photos = Array.from({ length: entry.photoCount }, (_, i) => ({
    width: values[i * 2],
    height: values[i * 2 + 1],
  }));
  return { ...entry, photoRatio: previewRatio(photos) };
}

export async function loadEntriesInRange(start: string, end: string) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT ${entrySummary} FROM entries WHERE date >= ? AND date < ? ORDER BY date DESC`,
    start,
    end,
  );
  return rows.map(toEntry);
}

export async function loadPastEntries(
  date: string,
  cycle: Cycle,
  limit: number,
) {
  const rule = {
    week: ["strftime('%w', date)", String(fromKey(date).getDay())],
    month: ['substr(date, 9, 2)', date.slice(8)],
    year: ['substr(date, 6, 5)', date.slice(5)],
  }[cycle];
  const db = await getDatabase();
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT ${entrySummary} FROM entries WHERE date < ? AND ${rule[0]} = ? ORDER BY date DESC LIMIT ?`,
    date,
    rule[1],
    limit,
  );
  return rows.map(toEntry);
}
