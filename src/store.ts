import type { Cycle } from './dates';
import { openEncryptedDatabase } from './encryptedDatabase';
import type { EntryPhoto } from './journal/entryPhotos';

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
            CREATE TABLE reviews (cycle TEXT NOT NULL, period TEXT NOT NULL, answers TEXT NOT NULL, done INTEGER NOT NULL, PRIMARY KEY (cycle, period));
            CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          `);
        }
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

export async function setSetting(key: string, value: string) {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO settings VALUES (?, ?)',
    key,
    value,
  );
}
