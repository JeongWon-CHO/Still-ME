import { expect, test, vi } from 'vitest';
import { saveJournalEdit } from '../../src/journal/saveJournalEdit';

const date = '2026-12-18';
function setup() {
  return {
    date,
    content: { body: '  일기  ', photos: [{ id: 'a' }], originalVersion: 'v1' },

    saveEntry: vi.fn(async () => 'v2'),
  };
}

test.each(['', '   '])('empty body %j skips storage', async (body) => {
  const input = setup();
  input.content.body = body;
  expect((await saveJournalEdit(input)).status).toBe('empty');
  expect(input.saveEntry).not.toHaveBeenCalled();
});

test('trims server text without changing the editor input', async () => {
  const input = setup();
  const result = await saveJournalEdit(input);
  expect(input.content.body).toBe('  일기  ');
  expect(input.saveEntry).toHaveBeenCalledWith(date, '일기', {
    photos: input.content.photos,
    onlyIfMissing: false,
    originalVersion: 'v1',
  });
  expect(result.entry).toEqual({
    date,
    body: '일기',
    photos: input.content.photos,
    updatedAt: 'v2',
  });
});
test('new content only inserts', async () => {
  const input = setup();
  input.content.originalVersion = null;
  await saveJournalEdit(input);
  expect(input.saveEntry.mock.calls[0][2]).toMatchObject({
    onlyIfMissing: true,
    originalVersion: undefined,
  });
});

test('a failed save leaves text and photos ready for retry', async () => {
  const input = setup();
  const before = structuredClone(input.content);
  const error = Error('offline');
  input.saveEntry.mockRejectedValueOnce(error);
  expect(await saveJournalEdit(input)).toEqual({ status: 'error', error });
  expect(input.content).toEqual(before);
  expect((await saveJournalEdit(input)).status).toBe('success');
});
test('conflict never retries automatically', async () => {
  const input = setup();
  input.saveEntry.mockResolvedValue(null);
  expect(await saveJournalEdit(input)).toEqual({ status: 'conflict' });
  expect(input.saveEntry).toHaveBeenCalledTimes(1);
});

function conflicting(version = 'v2') {
  const input = setup();
  input.saveEntry.mockResolvedValueOnce(null).mockResolvedValue('v3');
  input.conflict = {
    loadVersion: vi.fn(async () => version),
    confirm: vi.fn(async () => true),
    read: () => ({ date, content: input.content }),
  };
  return input;
}

test.each(['v2', null])(
  'explicit confirmation retries only against %s',
  async (version) => {
    const input = conflicting(version);
    const result = await saveJournalEdit(input);
    expect(result.status).toBe('success');
    expect(input.conflict.loadVersion).toHaveBeenCalledWith(date);
    expect(input.conflict.confirm).toHaveBeenCalledWith(version);
    expect(input.saveEntry).toHaveBeenLastCalledWith(date, '일기', {
      onlyIfMissing: version === null,
      originalVersion: version ?? undefined,
      photos: input.content.photos,
    });
  },
);
test.each(['v2', null])(
  'continuing to write preserves input after conflict with %s',
  async (version) => {
    const input = conflicting(version);
    const before = structuredClone(input.content);
    input.conflict.confirm.mockResolvedValue(false);
    expect(await saveJournalEdit(input)).toEqual({ status: 'cancelled' });
    expect(input.saveEntry).toHaveBeenCalledTimes(1);
    expect(input.content).toEqual(before);
  },
);
test('a concurrent deletion requires fresh consent after overwrite confirmation', async () => {
  const input = conflicting();
  input.saveEntry.mockResolvedValueOnce(null);
  input.conflict.loadVersion
    .mockResolvedValueOnce('v2')
    .mockResolvedValueOnce(null);
  input.conflict.confirm
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  expect((await saveJournalEdit(input)).status).toBe('cancelled');
  expect(input.conflict.confirm.mock.calls).toEqual([['v2'], [null]]);
  expect(input.saveEntry).toHaveBeenCalledTimes(2);
});
test('a new entry never prompts to replace an existing one', async () => {
  const input = conflicting();
  input.content.originalVersion = null;
  expect((await saveJournalEdit(input)).status).toBe('conflict');
  expect(input.conflict.confirm).not.toHaveBeenCalled();
  expect(input.saveEntry).toHaveBeenCalledTimes(1);
});
test('late input invalidates consent for an older edit', async () => {
  const input = conflicting();
  input.conflict.confirm.mockImplementation(async () => {
    input.content = { ...input.content, body: 'new' };
    return true;
  });
  expect((await saveJournalEdit(input)).status).toBe('cancelled');
  expect(input.saveEntry).toHaveBeenCalledTimes(1);
});
test('a read failure is not permission to recreate an entry', async () => {
  const input = conflicting();
  input.conflict.loadVersion.mockRejectedValue(Error('offline'));
  expect((await saveJournalEdit(input)).status).toBe('error');
  expect(input.conflict.confirm).not.toHaveBeenCalled();
  expect(input.saveEntry).toHaveBeenCalledTimes(1);
});
