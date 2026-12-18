import { expect, test, vi } from 'vitest';
import {
  createJournalEditor,
  initialEdit,
  hasActiveEdit,
  hasJournalChanges,
  isCurrentEdit,
  withEditingEntry,
  keepLocalEdit,
} from '../../src/journal/journalEditor';
const entry = {
  date: '2026-12-18',
  body: 'original',
  updatedAt: 'v1',
  photos: [{ id: 'a' }],
};
const content = initialEdit(entry);
const date = entry.date;
function setup() {
  const change = vi.fn();
  const editor = createJournalEditor({ date, content }, change);
  return { editor, change };
}
test('new and existing edits start with the correct version', () => {
  expect(initialEdit()).toEqual({
    body: '',
    photos: [],
    originalVersion: null,
  });
  expect(content).toEqual({
    body: 'original',
    photos: entry.photos,
    originalVersion: 'v1',
  });
});
test.each([
  ['body', 'photos'],
  ['photos', 'body'],
])('rapid %s then %s changes preserve both fields', (first, second) => {
  const { editor, change } = setup();
  const values = { body: 'latest', photos: [] };
  for (const key of [first, second])
    editor.change(date, { [key]: values[key] });
  expect(editor.read().content).toEqual({ ...values, originalVersion: 'v1' });
  expect(change).toHaveBeenLastCalledWith(editor.read());
});
test('completion only ends the saved edit', () => {
  const { editor } = setup();
  const complete = editor.trackSave(content);
  editor.change(date, { body: 'new' });
  expect(complete('v2')).toBe('continued');
  const latest = editor.read().content;
  expect(latest.body).toBe('new');
  expect(latest.originalVersion).toBe('v2');
  expect(editor.trackSave(latest)('v3')).toBe('unchanged');
  editor.finish();
  expect(editor.read().content).toBeUndefined();
});
test('cancel rejects stale events from a previous date', () => {
  const { editor, change } = setup();
  editor.finish();
  editor.change(date, { body: 'late' });
  editor.set({ date: 'tomorrow', content: initialEdit() });
  editor.change(date, { photos: [] });
  expect(change).toHaveBeenCalledTimes(2);
  expect(editor.read().content).toEqual(initialEdit());
});
test('today keeps edits and photo-only edits across midnight', () => {
  expect(hasActiveEdit({ entry, content: { ...content, body: '' } })).toBe(
    true,
  );
  expect(hasActiveEdit({ entry: null, content: initialEdit() })).toBe(false);
  expect(
    hasActiveEdit({
      entry: null,
      content: { ...initialEdit(), photos: entry.photos },
    }),
  ).toBe(true);
});

test('server refresh and input preserve the original edit version', () => {
  const { editor } = setup();
  editor.set((current) => ({
    ...current,
    entry: { ...entry, updatedAt: 'v2' },
  }));
  editor.change(date, { body: 'after refresh' });
  expect(editor.read().content.originalVersion).toBe('v1');
});

test('clearing all text while a refresh is pending keeps the empty edit', () => {
  const before = { date, entry: null, content };
  const current = { ...before, content: initialEdit() };
  expect(hasActiveEdit(current)).toBe(false);
  expect(keepLocalEdit(before, current)).toBe(true);
  expect(keepLocalEdit(current, current)).toBe(false);
});
test.each([date, '2026-12-19'])(
  'old save cannot advance a reopened edit for %s',
  (nextDate) => {
    const { editor, change } = setup();
    const complete = editor.trackSave(content);
    editor.finish();
    editor.set({
      date: nextDate,
      content: { ...content, body: 'different edit' },
    });
    expect(complete('v2')).toBe('stale');
    expect(editor.read().content.originalVersion).toBe('v1');
    expect(change).toHaveBeenCalledTimes(2);
  },
);

test('new edits confirm only when there is content or a missing original', () => {
  expect(hasJournalChanges(initialEdit(), null)).toBe(false);
  for (const patch of [
    { body: 'new' },
    { photos: entry.photos },
    { originalVersion: 'v1' },
  ]) {
    expect(hasJournalChanges({ ...initialEdit(), ...patch }, null)).toBe(true);
  }
});
test('undoing changes skips confirmation, but stale versions and reordered photos do not', () => {
  const original = { ...entry, photos: [...entry.photos, { id: 'b' }] };
  const restored = initialEdit(original);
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

test('cancel confirmation only applies to the original input', () => {
  const { editor } = setup();
  const target = editor.read();
  expect(isCurrentEdit(editor.read(), target)).toBe(true);
  editor.change(date, { body: 'newer' });
  expect(isCurrentEdit(editor.read(), target)).toBe(false);
  editor.finish();
  expect(editor.read().content).toBeUndefined();
  expect(entry.body).toBe('original');
});
test('a newly mounted editor has no input from an earlier session', () => {
  const first = createJournalEditor({ date });
  first.change(date, { body: 'unsaved' }, initialEdit());
  const second = createJournalEditor({ date });
  expect(second.read().content).toBeUndefined();
  expect(first.read().content.body).toBe('unsaved');
});

test('a refresh cannot hide the active editor if another device deleted the row', () => {
  const rows = [{ date: '2026-12-19' }, { date: '2026-12-17' }];
  expect(withEditingEntry(rows, entry)).toEqual([rows[0], entry, rows[1]]);
  expect(withEditingEntry(rows, null)).toBe(rows);
  const latest = [{ ...entry, updatedAt: 'v2' }];
  expect(withEditingEntry(latest, entry)).toBe(latest);
});
