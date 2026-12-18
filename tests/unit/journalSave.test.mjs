import { expect, test, vi } from 'vitest';
import { saveJournalDraft } from '../../src/journal/saveJournalDraft';

const date = '2026-12-18';
function setup() {
  return {
    date,
    draft: { body: '  일기  ', photos: [{ id: 'a' }], originalVersion: 'v1' },
    drafts: { flush: vi.fn(async () => {}), complete: vi.fn(async () => {}) },
    saveEntry: vi.fn(async () => 'v2'),
  };
}

test.each(['', '   '])('empty body %j skips storage', async (body) => {
  const input = setup();
  input.draft.body = body;
  expect((await saveJournalDraft(input)).status).toBe('empty');
  expect(input.drafts.flush).not.toHaveBeenCalled();
  expect(input.saveEntry).not.toHaveBeenCalled();
});

test('waits for flush and saves trimmed text but completes the exact original draft', async () => {
  const input = setup();
  const pending = Promise.withResolvers();
  input.drafts.flush.mockReturnValue(pending.promise);
  const saving = saveJournalDraft(input);
  await Promise.resolve();
  expect(input.saveEntry).not.toHaveBeenCalled();
  pending.resolve();
  const result = await saving;
  expect(input.saveEntry).toHaveBeenCalledWith(date, '일기', {
    photos: input.draft.photos,
    onlyIfMissing: false,
    originalVersion: 'v1',
  });
  expect(result.entry).toEqual({
    date,
    body: '일기',
    photos: input.draft.photos,
    updatedAt: 'v2',
  });
  expect(input.drafts.complete).toHaveBeenCalledWith(date, {
    body: '  일기  ',
    photos: [{ id: 'a' }],
    originalVersion: 'v1',
  });
  expect(await result.cleanup).toBe(true);
});

test('new draft only inserts', async () => {
  const input = setup();
  input.draft.originalVersion = null;
  await saveJournalDraft(input);
  expect(input.saveEntry.mock.calls[0][2]).toMatchObject({
    onlyIfMissing: true,
    originalVersion: undefined,
  });
});

test.each(['draft', 'save'])('preserves draft on %s failure', async (stage) => {
  const input = setup();
  const error = new Error(stage);
  (stage === 'draft' ? input.drafts.flush : input.saveEntry).mockRejectedValue(
    error,
  );
  expect(await saveJournalDraft(input)).toEqual({
    status: 'error',
    stage,
    error,
  });
  if (stage === 'draft') expect(input.saveEntry).not.toHaveBeenCalled();
  expect(input.drafts.complete).not.toHaveBeenCalled();
});

test('conflict never retries automatically', async () => {
  const input = setup();
  input.saveEntry.mockResolvedValue(null);
  expect(await saveJournalDraft(input)).toEqual({ status: 'conflict' });
  expect(input.saveEntry).toHaveBeenCalledTimes(1);
  expect(input.drafts.complete).not.toHaveBeenCalled();
});

test.each(['latest', null])(
  'explicit retry uses current version %s and can conflict again',
  async (version) => {
    const input = setup();
    input.loadLatest = vi.fn(async () =>
      version ? { updatedAt: version } : null,
    );
    input.saveEntry.mockResolvedValue(null);
    expect((await saveJournalDraft(input)).status).toBe('conflict');
    expect(input.loadLatest).toHaveBeenCalledWith(date);
    expect(input.saveEntry.mock.calls[0][2]).toMatchObject({
      onlyIfMissing: version === null,
      originalVersion: version ?? undefined,
    });
    expect(input.drafts.complete).not.toHaveBeenCalled();
  },
);

test('cleanup failure does not invalidate a successful retry', async () => {
  const input = setup();
  input.loadLatest = async () => ({ updatedAt: 'latest' });
  input.drafts.complete.mockRejectedValue(new Error('sqlite'));
  const result = await saveJournalDraft(input);
  expect(result.status).toBe('success');
  expect(await result.cleanup).toBe(false);
  expect(input.drafts.complete).toHaveBeenCalledWith(
    date,
    expect.objectContaining({ originalVersion: 'v1' }),
  );
});
