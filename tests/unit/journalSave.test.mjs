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

test.each(['latest', null])(
  'explicit retry uses current version %s and can conflict again',
  async (version) => {
    const input = setup();
    input.loadLatest = vi.fn(async () =>
      version ? { updatedAt: version } : null,
    );
    input.saveEntry.mockResolvedValue(null);
    expect((await saveJournalEdit(input)).status).toBe('conflict');
    expect(input.loadLatest).toHaveBeenCalledWith(date);
    expect(input.saveEntry.mock.calls[0][2]).toMatchObject({
      onlyIfMissing: version === null,
      originalVersion: version ?? undefined,
    });
  },
);
