import { createJournalEditor } from '../../src/journal/journalEditor';
import { saveJournalEdit } from '../../src/journal/saveJournalEdit';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import {
  saveAccountJournal,
  deleteAccountJournal,
} from '../../src/journal/accountJournalWrites';
import {
  fetchJournalEntry,
  saveJournalEntry,
  deleteJournalEntry,
} from '../../src/journal/journalApi';
import {
  uploadJournalPhoto,
  removeJournalPhotos,
} from '../../src/journal/journalPhotoStorage';
import { retryJournalPhotoCleanup } from '../../src/journal/journalPhotoCleanup';
let db;
vi.mock('../../src/store', () => ({
  getDatabase: async () => ({
    runAsync: (sql, ...args) => db.prepare(sql).run(...args.flat()),
    getAllAsync: (sql, ...args) => db.prepare(sql).all(...args),
    getFirstAsync: (sql, ...args) => db.prepare(sql).get(...args) ?? null,
  }),
}));
vi.mock('../../src/journal/journalApi', () => ({
  fetchJournalEntry: vi.fn(),
  saveJournalEntry: vi.fn(),
  deleteJournalEntry: vi.fn(),
}));
vi.mock('../../src/journal/journalPhotoStorage', () => ({
  uploadJournalPhoto: vi.fn(),
  removeJournalPhotos: vi.fn(),
}));

const userId = 'owner',
  date = '2026-12-18';
const photo = (id) => ({ id, width: 10, height: 20, base64: 'AA==' });
const entry = { body: 'old', updatedAt: 'v1', photos: [] };
const input = { userId, date, body: 'new', onlyIfMissing: true };
const target = { userId, date, originalVersion: 'v1' };
beforeEach(() => {
  vi.resetAllMocks();
  db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE journal_photo_cleanup(owner TEXT,date TEXT,photo_id TEXT,due_at INTEGER,PRIMARY KEY(owner,date,photo_id));
  `);
  fetchJournalEntry.mockResolvedValue(null);
  saveJournalEntry.mockResolvedValue('v2');
  deleteJournalEntry.mockResolvedValue(true);
});
afterEach(() => {
  db.close();
  vi.useRealTimers();
});

test('create never overwrites another entry for the same date', async () => {
  expect(await saveAccountJournal(input)).toBe('v2');
  expect(saveJournalEntry).toHaveBeenCalledWith(
    userId,
    date,
    'new',
    true,
    undefined,
    [],
  );
  fetchJournalEntry.mockResolvedValue(entry);
  expect(await saveAccountJournal(input)).toBeNull();
  expect(saveJournalEntry).toHaveBeenCalledTimes(1);
});

test('update requires the displayed version and skips uploads on conflict', async () => {
  fetchJournalEntry.mockResolvedValue(entry);
  const edit = { ...input, onlyIfMissing: false, originalVersion: 'v1' };
  expect(await saveAccountJournal(edit)).toBe('v2');
  expect(saveJournalEntry).toHaveBeenCalledWith(
    userId,
    date,
    'new',
    false,
    'v1',
    [],
  );
  expect(
    await saveAccountJournal({
      ...edit,
      originalVersion: 'older',
      photos: [photo('x')],
    }),
  ).toBeNull();
  expect(uploadJournalPhoto).not.toHaveBeenCalled();
  expect(saveJournalEntry).toHaveBeenCalledTimes(1);
});

test('an identical retry after a lost response is idempotent', async () => {
  fetchJournalEntry.mockResolvedValue({ ...entry, body: input.body });
  expect(await saveAccountJournal(input)).toBe('v1');
  expect(saveJournalEntry).not.toHaveBeenCalled();
});

test('a lost save response preserves referenced photos during retry', async () => {
  vi.useFakeTimers();
  const photos = [photo('kept')];
  saveJournalEntry.mockRejectedValueOnce(new Error('offline'));
  await expect(saveAccountJournal({ ...input, photos })).rejects.toThrow(
    'offline',
  );

  fetchJournalEntry.mockResolvedValue({ ...entry, photos });
  vi.advanceTimersByTime(301000);
  await retryJournalPhotoCleanup(userId);
  expect(removeJournalPhotos).not.toHaveBeenCalled();
  expect(db.prepare('select * from journal_photo_cleanup').all()).toEqual([]);
});

test('a stale screen cannot delete a newer entry', async () => {
  fetchJournalEntry.mockResolvedValue({ ...entry, updatedAt: 'v2' });
  expect(await deleteAccountJournal(target)).toBe('conflict');
  expect(deleteJournalEntry).not.toHaveBeenCalled();
});

test('a concurrent change during deletion is reported as a conflict', async () => {
  fetchJournalEntry.mockResolvedValue(entry);
  deleteJournalEntry.mockResolvedValue(false);
  expect(await deleteAccountJournal(target)).toBe('conflict');
  expect(deleteJournalEntry).toHaveBeenCalledWith(userId, date, 'v1');
});

test('successful deletion cleans photos, repeated deletion is harmless', async () => {
  fetchJournalEntry.mockResolvedValueOnce({ ...entry, photos: [photo('old')] });
  expect(await deleteAccountJournal(target)).toBe('deleted');
  expect(removeJournalPhotos).toHaveBeenCalledWith(userId, date, ['old']);
  expect(await deleteAccountJournal(target)).toBe('deleted');
  expect(deleteJournalEntry).toHaveBeenCalledTimes(1);
});

test('a lost response is recovered only when server text and photos match', async () => {
  const photos = [photo('new')];
  fetchJournalEntry.mockResolvedValueOnce(null).mockResolvedValue({
    body: input.body,
    updatedAt: 'confirmed',
    photos,
  });
  saveJournalEntry.mockRejectedValueOnce(new Error('response lost'));
  expect(await saveAccountJournal({ ...input, photos })).toBe('confirmed');
  expect(saveJournalEntry).toHaveBeenCalledTimes(1);
  expect(removeJournalPhotos).not.toHaveBeenCalled();
});

test('a different photo after a lost response cannot confirm the save', async () => {
  fetchJournalEntry.mockResolvedValueOnce(null).mockResolvedValue({
    body: input.body,
    updatedAt: 'other',
    photos: [photo('other')],
  });
  saveJournalEntry.mockRejectedValueOnce(new Error('response lost'));
  await expect(
    saveAccountJournal({ ...input, photos: [photo('mine')] }),
  ).rejects.toThrow('response lost');
  expect(removeJournalPhotos).not.toHaveBeenCalled();
});

test('partial upload failure keeps original photos and retries failed cleanup', async () => {
  vi.useFakeTimers();
  fetchJournalEntry.mockResolvedValue({
    ...entry,
    photos: [photo('original')],
  });
  uploadJournalPhoto
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('upload failed'));
  await expect(
    saveAccountJournal({
      ...input,
      onlyIfMissing: false,
      originalVersion: 'v1',
      photos: [photo('a'), photo('b')],
    }),
  ).rejects.toThrow('upload failed');
  expect(saveJournalEntry).not.toHaveBeenCalled();
  await retryJournalPhotoCleanup(userId);
  expect(removeJournalPhotos).not.toHaveBeenCalled();
  vi.advanceTimersByTime(301000);
  removeJournalPhotos.mockRejectedValueOnce(new Error('offline'));
  await retryJournalPhotoCleanup(userId);
  await retryJournalPhotoCleanup(userId);
  expect(removeJournalPhotos).toHaveBeenCalledTimes(2);
  for (const [owner, day, ids] of removeJournalPhotos.mock.calls) {
    expect([owner, day, ids.sort()]).toEqual([userId, date, ['a', 'b']]);
  }
  expect(db.prepare('select * from journal_photo_cleanup').all()).toEqual([]);
});

test('invalid later photos prevent any upload or cleanup work', async () => {
  for (const base64 of [
    '',
    '!!!!',
    'A'.repeat(4 * Math.ceil((800 * 1024) / 3)),
  ]) {
    await expect(
      saveAccountJournal({
        ...input,
        photos: [photo('ok'), { ...photo('bad'), base64 }],
      }),
    ).rejects.toThrow('Invalid journal photo data');
  }
  expect(uploadJournalPhoto).not.toHaveBeenCalled();
  expect(saveJournalEntry).not.toHaveBeenCalled();
  expect(db.prepare('select * from journal_photo_cleanup').all()).toEqual([]);
});

test.each([null, 'v1'])(
  'late edits after saving %s resave against the committed version',
  async (originalVersion) => {
    const content = { originalVersion, body: 'first', photos: [] };
    const editor = createJournalEditor({ date, content });
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    const saveEntry = vi.fn(async (_date, _body, options) => {
      started.resolve();
      expect(options.onlyIfMissing).toBe(originalVersion === null);
      return pending.promise;
    });
    const complete = editor.trackSave(content);
    const saving = saveJournalEdit({ date, content, saveEntry });
    await started.promise;
    editor.change(date, { body: 'second' });
    editor.change(date, { photos: [photo('late')] });
    pending.resolve('v2');
    const result = await saving;
    expect(result.status).toBe('success');
    expect(complete(result.entry.updatedAt)).toBe('continued');

    const latest = editor.read().content;
    expect(latest).toEqual({
      originalVersion: 'v2',
      body: 'second',
      photos: [photo('late')],
    });
    const retry = vi.fn(async () => 'v3');
    const saved = await saveJournalEdit({
      date,
      content: latest,
      saveEntry: retry,
    });
    expect(retry).toHaveBeenCalledWith(date, 'second', {
      onlyIfMissing: false,
      originalVersion: 'v2',
      photos: latest.photos,
    });
    expect(saved.status).toBe('success');
  },
);

test('a different device can still conflict after a local save advances the content', async () => {
  const content = { originalVersion: 'v1', body: 'first', photos: [] };
  const editor = createJournalEditor({ date, content });
  const complete = editor.trackSave(content);
  editor.change(date, { body: 'late' });
  complete('v2');
  fetchJournalEntry.mockResolvedValue({ ...entry, updatedAt: 'v3' });
  const result = await saveJournalEdit({
    date,
    content: editor.read().content,
    saveEntry: (date, body, options) =>
      saveAccountJournal({ date, userId, body, ...options }),
  });
  expect(result.status).toBe('conflict');
  expect(saveJournalEntry).not.toHaveBeenCalled();
});
