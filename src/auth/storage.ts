import { openEncryptedDatabase } from '../encryptedDatabase';

async function openAuthDatabase() {
  const db = await openEncryptedDatabase('still-me-auth.db', 'auth-db-key');
  try {
    await db.execAsync(
      'CREATE TABLE IF NOT EXISTS auth_storage (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    );
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

let database: ReturnType<typeof openAuthDatabase> | undefined;

function getDatabase() {
  database ??= openAuthDatabase().catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}

export const authStorage = {
  async getItem(key: string) {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM auth_storage WHERE key = ?',
      key,
    );
    return row?.value ?? null;
  },
  async setItem(key: string, value: string) {
    const db = await getDatabase();
    await db.runAsync(
      'INSERT OR REPLACE INTO auth_storage VALUES (?, ?)',
      key,
      value,
    );
  },
  async removeItem(key: string) {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM auth_storage WHERE key = ?', key);
  },
};
