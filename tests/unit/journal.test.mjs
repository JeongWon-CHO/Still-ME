import { createJournalEditor } from '../../src/journal/journalEditor';
import { saveJournalDraft } from '../../src/journal/saveJournalDraft';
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
import {
  saveDraft,
  loadDraft,
  deleteDraft,
} from '../../src/journal/draftStore';

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('../../src/auth/AccountScope', () => ({}));
import { createDraftQueue } from '../../src/journal/useJournalDraft';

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
    CREATE TABLE journal_drafts(owner TEXT,date TEXT,body TEXT,photos_json TEXT,original_version TEXT,updated_at TEXT,PRIMARY KEY(owner,date));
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

test('completion preserves a draft when only the photos changed', async () => {
  const draft = {
    body: 'same',
    photos: [photo('first')],
    originalVersion: 'v1',
  };
  const newer = { ...draft, photos: [photo('second')] };
  await saveDraft(userId, date, newer);
  await deleteDraft(userId, date, draft);
  expect(await loadDraft(userId, date)).toEqual(newer);
});

test('a newer local draft survives completion of an earlier save', async () => {
  const draft = { body: 'first', photos: [], originalVersion: null };
  const newer = { ...draft, body: 'second' };
  await saveDraft(userId, date, newer);
  await deleteDraft(userId, date, draft);
  expect(await loadDraft(userId, date)).toEqual(newer);
  await deleteDraft(userId, date, newer);
  expect(await loadDraft(userId, date)).toBeNull();
});

test('a lost save response preserves the draft and referenced photos during retry', async () => {
  vi.useFakeTimers();
  const draft = {
    body: input.body,
    photos: [photo('kept')],
    originalVersion: null,
  };
  await saveDraft(userId, date, draft);
  saveJournalEntry.mockRejectedValueOnce(new Error('offline'));
  await expect(
    saveAccountJournal({ ...input, photos: draft.photos }),
  ).rejects.toThrow('offline');
  expect(await loadDraft(userId, date)).toEqual(draft);
  fetchJournalEntry.mockResolvedValue({ ...entry, photos: draft.photos });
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

test('typing batches writes and loading immediately flushes the latest input', async () => {
  vi.useFakeTimers();
  const queue = createDraftQueue(userId);
  const first = { body: 'first', photos: [], originalVersion: null };
  const last = { ...first, body: 'last' };
  queue.change(date, first);
  await vi.advanceTimersByTimeAsync(150);
  queue.change(date, last);
  await vi.advanceTimersByTimeAsync(199);
  expect(await loadDraft(userId, date)).toBeNull();
  await vi.advanceTimersByTimeAsync(1);
  expect(await loadDraft(userId, date)).toEqual(last);
  queue.change(date, first);
  expect(await queue.load(date)).toEqual(first);
});
test('background flush only writes the current account and clearing cancels a timer', async () => {
  vi.useFakeTimers();
  const mine = createDraftQueue(userId),
    other = createDraftQueue('other');
  const draft = { body: 'draft', photos: [], originalVersion: null };
  mine.change(date, draft);
  mine.change('2026-12-17', draft);
  other.change(date, draft);
  mine.flushAll();
  await vi.advanceTimersByTimeAsync(0);
  expect(await loadDraft(userId, date)).toEqual(draft);
  expect(await loadDraft(userId, '2026-12-17')).toEqual(draft);
  expect(await loadDraft('other', date)).toBeNull();
  await other.clear(date);
  await vi.advanceTimersByTimeAsync(201);
  expect(await loadDraft('other', date)).toBeNull();
});
test('a failed write can retry and completion protects later edits', async () => {
  vi.useFakeTimers();
  const queue = createDraftQueue(userId);
  const draft = { body: 'draft', photos: [], originalVersion: null };
  queue.change(date, draft);
  db.exec('ALTER TABLE journal_drafts RENAME TO offline');
  await expect(queue.flush(date)).rejects.toThrow();
  db.exec('ALTER TABLE offline RENAME TO journal_drafts');
  await queue.flush(date);
  expect(await loadDraft(userId, date)).toEqual(draft);
  const newer = { ...draft, body: 'changed' };
  queue.change(date, newer);
  await queue.complete(date, draft);
  expect(await queue.load(date)).toEqual(newer);
  await queue.complete(date, newer);
  expect(await queue.load(date)).toBeNull();
});

test.each([null, 'v1'])(
  'late edits after saving %s persist and resave against the committed version',
  async (originalVersion) => {
    const drafts = createDraftQueue(userId);
    const draft = { originalVersion, body: 'first', photos: [] };
    const editor = createJournalEditor({ date, draft }, drafts.change);
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    const saveEntry = vi.fn(async (_date, _body, options) => {
      started.resolve();
      expect(options.onlyIfMissing).toBe(originalVersion === null);
      return pending.promise;
    });
    const complete = editor.trackSave(draft);
    const saving = saveJournalDraft({ date, drafts, draft, saveEntry });
    await started.promise;
    editor.change(date, { body: 'second' });
    editor.change(date, { photos: [photo('late')] });
    pending.resolve('v2');
    const result = await saving;
    expect(result.status).toBe('success');
    expect(complete(result.entry.updatedAt)).toBe('continued');
    await result.cleanup;
    await drafts.flush(date);
    const restored = await loadDraft(userId, date);
    expect(restored).toEqual({
      originalVersion: 'v2',
      body: 'second',
      photos: [photo('late')],
    });
    expect(restored).toEqual(editor.read().draft);
    const retry = vi.fn(async () => 'v3');
    const saved = await saveJournalDraft({
      date,
      drafts,
      draft: restored,
      saveEntry: retry,
    });
    expect(retry).toHaveBeenCalledWith(date, 'second', {
      onlyIfMissing: false,
      originalVersion: 'v2',
      photos: restored.photos,
    });
    expect(saved.status).toBe('success');
    await saved.cleanup;
    expect(await loadDraft(userId, date)).toBeNull();
  },
);

test('a different device can still conflict after a local save advances the draft', async () => {
  const drafts = createDraftQueue(userId);
  const draft = { originalVersion: 'v1', body: 'first', photos: [] };
  const editor = createJournalEditor({ date, draft }, drafts.change);
  const complete = editor.trackSave(draft);
  editor.change(date, { body: 'late' });
  complete('v2');
  fetchJournalEntry.mockResolvedValue({ ...entry, updatedAt: 'v3' });
  const result = await saveJournalDraft({
    date,
    drafts,
    draft: editor.read().draft,
    saveEntry: (date, body, options) =>
      saveAccountJournal({ date, userId, body, ...options }),
  });
  expect(result.status).toBe('conflict');
  expect(saveJournalEntry).not.toHaveBeenCalled();
  expect(await loadDraft(userId, date)).toEqual(editor.read().draft);
});

test('discarding a pending edit removes only that owner and date, even after the timer', async () => {
  vi.useFakeTimers();
  const drafts = createDraftQueue(userId);
  const saved = { body: 'restored', photos: [], originalVersion: 'v1' };
  const changed = { ...saved, body: 'edited' };
  await saveDraft(userId, date, saved);
  await saveDraft('other', date, saved);
  await saveDraft(userId, '2026-12-17', saved);
  drafts.change(date, changed);
  await drafts.complete(date, changed);
  await vi.advanceTimersByTimeAsync(250);
  expect(await drafts.load(date)).toBeNull();
  expect(await loadDraft('other', date)).toEqual(saved);
  expect(await loadDraft(userId, '2026-12-17')).toEqual(saved);
});
test('discard does not delete a newer edit from another screen', async () => {
  const first = createDraftQueue(userId),
    second = createDraftQueue(userId);
  const original = { body: 'restored', photos: [], originalVersion: 'v1' };
  const latest = { ...original, photos: [photo('new')] };
  await saveDraft(userId, date, original);
  second.change(date, latest);
  await first.complete(date, original);
  expect(await first.load(date)).toEqual(latest);
});
