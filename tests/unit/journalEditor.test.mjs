import { expect, test, vi } from 'vitest';
import {
  createJournalEditor,
  initialDraft,
  restoreDraft,
  hasDraft,
  hasJournalChanges,
  discardJournalDraft,
  keepLocalDraft,
} from '../../src/journal/journalEditor';
const entry = {
  date: '2026-12-18',
  body: 'original',
  updatedAt: 'v1',
  photos: [{ id: 'a' }],
};
const draft = initialDraft(entry);
const date = entry.date;
function setup() {
  const change = vi.fn();
  const editor = createJournalEditor({ date, draft }, change);
  return { editor, change };
}
test('new and existing drafts start with the correct version', () => {
  expect(initialDraft()).toEqual({
    body: '',
    photos: [],
    originalVersion: null,
  });
  expect(draft).toEqual({
    body: 'original',
    photos: entry.photos,
    originalVersion: 'v1',
  });
});
test('stored empty text and null version take priority over server data', async () => {
  const stored = initialDraft();
  const photos = vi.fn();
  expect(await restoreDraft(async () => stored, entry, photos)).toBe(stored);
  expect(photos).not.toHaveBeenCalled();
});
test('photos load only for missing drafts', async () => {
  const photos = vi.fn(async () => entry.photos);
  expect(await restoreDraft(async () => null, entry, photos)).toEqual(draft);
  expect(photos).toHaveBeenCalledWith(date);
});
test('failed draft lookup does not fall back to the server', async () => {
  const photos = vi.fn();
  await expect(
    restoreDraft(
      async () => {
        throw Error('sqlite');
      },
      entry,
      photos,
    ),
  ).rejects.toThrow('sqlite');
  expect(photos).not.toHaveBeenCalled();
});
test.each([
  ['body', 'photos'],
  ['photos', 'body'],
])('rapid %s then %s changes preserve both fields', (first, second) => {
  const { editor, change } = setup();
  const values = { body: 'latest', photos: [] };
  for (const key of [first, second])
    editor.change(date, { [key]: values[key] });
  expect(editor.read().draft).toEqual({ ...values, originalVersion: 'v1' });
  expect(change).toHaveBeenLastCalledWith(date, editor.read().draft);
});
test('completion only ends the saved edit', () => {
  const { editor } = setup();
  const complete = editor.trackSave(draft);
  editor.change(date, { body: 'new' });
  expect(complete('v2')).toBe('continued');
  const latest = editor.read().draft;
  expect(latest.body).toBe('new');
  expect(latest.originalVersion).toBe('v2');
  expect(editor.trackSave(latest)('v3')).toBe('unchanged');
  editor.finish();
  expect(editor.read().draft).toBeUndefined();
});
test('cancel does not persist or accept stale events from a previous date', () => {
  const { editor, change } = setup();
  editor.finish();
  editor.change(date, { body: 'late' });
  editor.set({ date: 'tomorrow', draft: initialDraft() });
  editor.change(date, { photos: [] });
  expect(change).not.toHaveBeenCalled();
  expect(editor.read().draft).toEqual(initialDraft());
});
test('today keeps edits and photo-only drafts across midnight', () => {
  expect(hasDraft({ entry, draft: { ...draft, body: '' } })).toBe(true);
  expect(hasDraft({ entry: null, draft: initialDraft() })).toBe(false);
  expect(
    hasDraft({
      entry: null,
      draft: { ...initialDraft(), photos: entry.photos },
    }),
  ).toBe(true);
});

test('late restoration cannot reopen a cancelled edit or replace a different date', async () => {
  const { editor } = setup();
  const pending = Promise.withResolvers();
  const restoring = editor.restore(date, () => pending.promise);
  editor.finish();
  editor.set({ date: 'tomorrow', draft: initialDraft() });
  pending.resolve(draft);
  await restoring;
  expect(editor.read()).toEqual({ date: 'tomorrow', draft: initialDraft() });
});
test('server refresh and input preserve the original edit version', () => {
  const { editor } = setup();
  editor.set((current) => ({
    ...current,
    entry: { ...entry, updatedAt: 'v2' },
  }));
  editor.change(date, { body: 'after refresh' });
  expect(editor.read().draft.originalVersion).toBe('v1');
});

test('clearing all text while a refresh is pending keeps the empty edit', () => {
  const before = { date, entry: null, draft };
  const current = { ...before, draft: initialDraft() };
  expect(hasDraft(current)).toBe(false);
  expect(keepLocalDraft(before, current)).toBe(true);
  expect(keepLocalDraft(current, current)).toBe(false);
});
test('only the latest requested restoration can open an editor', async () => {
  const { editor } = setup();
  const first = Promise.withResolvers(),
    second = Promise.withResolvers();
  const a = editor.restore('first', () => first.promise);
  const b = editor.restore('second', () => second.promise);
  first.resolve(draft);
  await a;
  expect(editor.read().date).toBe(date);
  second.resolve(initialDraft());
  await b;
  expect(editor.read().date).toBe('second');
});

test.each([date, '2026-12-19'])(
  'old save cannot advance a reopened draft for %s',
  (nextDate) => {
    const { editor, change } = setup();
    const complete = editor.trackSave(draft);
    editor.finish();
    editor.set({ date: nextDate, draft: { ...draft, body: 'different edit' } });
    expect(complete('v2')).toBe('stale');
    expect(editor.read().draft.originalVersion).toBe('v1');
    expect(change).not.toHaveBeenCalled();
  },
);

test('new drafts confirm only when there is content or a missing original', () => {
  expect(hasJournalChanges(initialDraft(), null)).toBe(false);
  for (const patch of [
    { body: 'new' },
    { photos: entry.photos },
    { originalVersion: 'v1' },
  ]) {
    expect(hasJournalChanges({ ...initialDraft(), ...patch }, null)).toBe(true);
  }
});
test('undoing changes skips confirmation, but stale versions and reordered photos do not', () => {
  const original = { ...entry, photos: [...entry.photos, { id: 'b' }] };
  const restored = initialDraft(original);
  expect(
    hasJournalChanges({ ...restored, photos: [...restored.photos] }, original),
  ).toBe(false);
  for (const patch of [
    { body: '' },
    { photos: [] },
    { photos: [...restored.photos].reverse() },
    { originalVersion: 'v0' },
    { originalVersion: null },
  ]) {
    expect(hasJournalChanges({ ...restored, ...patch }, original)).toBe(true);
  }
});

test('failed discard leaves the exact edit available for retry', async () => {
  const { editor } = setup();
  const target = editor.read();
  const remove = vi
    .fn()
    .mockRejectedValueOnce(Error('sqlite'))
    .mockResolvedValueOnce(undefined);
  await expect(
    discardJournalDraft(editor.read, target, remove),
  ).rejects.toThrow('sqlite');
  expect(editor.read()).toBe(target);
  expect(await discardJournalDraft(editor.read, target, remove)).toBe(true);
  expect(remove).toHaveBeenCalledWith(date, draft);
});
test('stale discard confirmation cannot remove or close a new edit', async () => {
  const { editor } = setup();
  const remove = vi.fn();
  const target = editor.read();
  editor.change(date, { body: 'new' });
  expect(await discardJournalDraft(editor.read, target, remove)).toBe(false);
  expect(remove).not.toHaveBeenCalled();
  const pending = Promise.withResolvers();
  const removing = discardJournalDraft(
    editor.read,
    editor.read(),
    () => pending.promise,
  );
  editor.change(date, { body: 'newer' });
  pending.resolve();
  expect(await removing).toBe(false);
  expect(editor.read().draft.body).toBe('newer');
});
test('a restored list draft confirms if the original photo IDs are unknown', () => {
  expect(
    hasJournalChanges(draft, { ...entry, photos: undefined, photoCount: 1 }),
  ).toBe(true);
});
