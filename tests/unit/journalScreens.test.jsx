// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Alert } from 'react-native';
import TodayScreen from '../../app/(tabs)/index';
import Journal from '../../app/(tabs)/journal';
import { useToday } from '../../src/today/useToday';

const api = vi.hoisted(() => ({
  useJournalEntry: vi.fn(),
  fetchPast: vi.fn(),
  fetchEntry: vi.fn(),
  publishEntry: vi.fn(),
  clearPastEntries: vi.fn(),
  loadEntry: vi.fn(),
  deleteEntry: vi.fn(),
  setSetting: vi.fn(),
  readCycle: vi.fn(),
  loadVersion: vi.fn(),
  loadEntriesInRange: vi.fn(),
  saveEntry: vi.fn(),
  loadPastEntries: vi.fn(),
}));
let focused, currentDate;
vi.mock('expo-router', () => ({
  useIsFocused: () => focused,
  useFocusEffect: (callback) =>
    useEffect(() => (focused ? callback() : undefined), [callback, focused]),
}));
vi.mock('../../src/journal/useJournalEntry', () => ({
  useJournalEntry: api.useJournalEntry,
}));
vi.mock('../../src/store', () => ({
  setSetting: api.setSetting,
  getDatabase: async () => ({ getFirstAsync: api.readCycle }),
}));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => currentDate }));

// Render the real list and modal with controlled focus, server responses and native views.
vi.mock('react-native', () => ({
  Alert: { alert: vi.fn() },
  Keyboard: { dismiss: vi.fn() },
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles) => styles },
  View: React.Fragment,
  KeyboardAvoidingView: React.Fragment,
  Modal: ({ children }) => <section>{children}</section>,
  Pressable: ({ onPress }) => <button onClick={onPress}>상세</button>,
  FlatList: ({ data, renderItem }) =>
    data.map((item) => <div key={item.date}>{renderItem({ item })}</div>),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
}));
vi.mock('../../src/ui', () => ({
  Button: ({ label, disabled, onPress }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  Text: ({ children }) => <span>{children}</span>,
  Page: ({ children }) => children,
  styles: {},
  useTabContentBottomPadding: () => 0,
}));
vi.mock('../../src/today/TodayHeader', () => ({ TodayHeader: () => null }));
vi.mock('../../src/today/JournalComposer', () => ({
  JournalComposer: () => null,
}));
vi.mock('../../src/today/JournalHistory', () => ({
  JournalHistory: () => null,
}));
vi.mock('../../src/RecordCardHeader', () => ({
  RecordCardHeader: ({ onEdit, onDelete }) => (
    <>
      <button onClick={onEdit}>목록 수정</button>
      {onDelete && <button onClick={onDelete}>삭제 요청</button>}
    </>
  ),
}));
vi.mock('../../src/AppHeader', () => ({ AppHeader: () => null }));
vi.mock('../../src/Dialog', () => ({ Dialog: ({ children }) => children }));
vi.mock('../../src/journal/JournalCalendar', () => ({
  JournalCalendar: () => null,
}));
vi.mock('../../src/journal/JournalWriteSheet', () => ({
  JournalWriteSheet: () => null,
}));
vi.mock('../../src/journal/JournalPhotoPeek', () => ({
  JournalPhotoPeek: () => null,
}));
vi.mock('../../src/journal/JournalPhotoViewer', () => ({
  JournalPhotoViewer: () => null,
}));
vi.mock('../../src/journal/EntryEditor', () => ({
  EntryEditor: ({ body, onChange, onSave }) => (
    <>
      <output>{body}</output>
      <button onClick={() => onChange('local')}>입력</button>
      <button onClick={onSave}>저장</button>
    </>
  ),
}));

const date = '2026-12-18';
const first = { date, body: 'first', updatedAt: 'v1', photos: [{ id: 'a' }] };
const second = { date, body: 'second', updatedAt: 'v2', photos: [{ id: 'b' }] };
let root, container;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  focused = true;
  currentDate = date;
  container = document.createElement('div');
  root = createRoot(container);
  vi.resetAllMocks();
  api.useJournalEntry.mockReturnValue(api);
  api.loadEntriesInRange.mockResolvedValue([first]);
  api.loadEntry.mockResolvedValue(first);
  api.loadPastEntries.mockResolvedValue([]);
  api.saveEntry.mockResolvedValue('v3');
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
function button(label) {
  return [...container.querySelectorAll('button')].find(
    (node) => node.textContent === label,
  );
}
const click = (label) => act(async () => button(label).click());
async function render(Component, active = true) {
  focused = active;
  await act(async () => root.render(<Component />));
}
async function openDuringRefresh() {
  await render(Journal);
  await render(Journal, false);
  const pending = Promise.withResolvers();
  api.loadEntriesInRange.mockReturnValueOnce(pending.promise);
  await render(Journal);
  await click('상세');
  return pending;
}
test('removing the row in a late list response leaves the modal editor mounted', async () => {
  const pending = await openDuringRefresh();
  await click('수정');
  await click('입력');
  await act(async () => pending.resolve([]));
  expect(container.querySelector('section output')?.textContent).toBe('local');
});
test('late list updates cannot attach an older photo to a newer edit version', async () => {
  const pending = await openDuringRefresh();
  await act(async () => pending.resolve([second]));
  await click('수정');
  expect(container.querySelector('output').textContent).toBe(first.body);
  await click('입력');
  await click('저장');
  expect(api.saveEntry).toHaveBeenCalledWith(date, 'local', {
    originalVersion: 'v1',
    photos: first.photos,
    onlyIfMissing: false,
  });
});
test.each(['상세', '목록 수정'])(
  '%s uses the complete detail response instead of stale list fields',
  async (label) => {
    api.loadEntry.mockResolvedValue(second);
    await render(Journal);
    await click(label);
    if (label === '상세') await click('수정');
    expect(container.querySelector('output').textContent).toBe('second');
    await click('저장');
    expect(api.saveEntry).toHaveBeenCalledWith(date, 'second', {
      originalVersion: 'v2',
      photos: second.photos,
      onlyIfMissing: false,
    });
  },
);
test('a deleted detail cannot be edited', async () => {
  api.loadEntry.mockResolvedValue(null);
  await render(Journal);
  await click('상세');
  expect(button('수정').disabled).toBe(true);
});
let today;
function Today() {
  today = useToday();
  return today.discardDialog ?? null;
}
test('a failed first read requires retry before editing an existing entry', async () => {
  api.loadEntry.mockRejectedValueOnce(Error('offline'));
  await render(Today);
  expect(today.status).toBe('error');
  await act(async () => today.retryToday());
  expect(today.status).toBe('ready');
  expect(today.entry).toEqual(first);
  await act(async () => today.edit());
  await act(async () => today.changeBody('local'));
  await act(async () => today.save());
  expect(api.saveEntry).toHaveBeenCalledWith(date, 'local', {
    originalVersion: 'v1',
    photos: first.photos,
    onlyIfMissing: false,
  });
});
test('a confirmed empty day permits creation and a failed refresh preserves input', async () => {
  api.loadEntry
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(Error('offline'));
  await render(Today);
  expect(today.status).toBe('ready');
  await act(async () => today.changeBody('local'));
  await render(Today, false);
  await render(Today);
  expect(today.status).toBe('ready');
  expect(today.body).toBe('local');
  await act(async () => today.save());
  expect(api.saveEntry).toHaveBeenCalledWith(date, 'local', {
    onlyIfMissing: true,
    originalVersion: undefined,
    photos: [],
  });
});

test('an edit survives remote deletion and can recreate the entry after consent', async () => {
  const pending = await openDuringRefresh();
  await click('수정');
  await click('입력');
  await act(async () => pending.resolve([]));
  api.saveEntry.mockResolvedValueOnce(null);
  api.loadVersion.mockResolvedValueOnce(null);
  await click('저장');
  const actions = Alert.alert.mock.lastCall[2];
  expect(actions[1].text).toBe('다시 저장');
  await act(async () => actions[1].onPress());
  expect(api.saveEntry).toHaveBeenLastCalledWith(date, 'local', {
    onlyIfMissing: true,
    originalVersion: undefined,
    photos: first.photos,
  });
  await click('닫기');
  expect(container.textContent).toContain('local');
});
test('failed detail lookup blocks editing until a complete retry succeeds', async () => {
  api.loadEntry
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(second);
  await render(Journal);
  await click('상세');
  expect(button('수정').disabled).toBe(true);
  await click('일기 다시 불러오기');
  await click('수정');
  expect(container.querySelector('output').textContent).toBe(second.body);
});
test('inline edit refreshes instead of opening a missing row', async () => {
  api.loadEntriesInRange
    .mockResolvedValueOnce([first])
    .mockResolvedValueOnce([]);
  api.loadEntry.mockResolvedValueOnce(null);
  await render(Journal);
  await click('목록 수정');
  expect(container.querySelector('output')).toBeNull();
  expect(button('목록 수정')).toBeUndefined();
  expect(api.saveEntry).not.toHaveBeenCalled();
});

const tomorrow = '2026-12-19';
async function rollOver() {
  currentDate = tomorrow;
  api.loadEntry.mockResolvedValue(null);
  await render(Today);
}
async function refreshToday() {
  await render(Today, false);
  const pending = Promise.withResolvers();
  api.loadEntry.mockReturnValueOnce(pending.promise);
  await render(Today);
  return pending;
}

test('an idle day rolls over together with its history', async () => {
  await render(Today);
  await rollOver();
  expect(today.date).toBe(tomorrow);
  expect(today.entry).toBeNull();
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'week', 21);
});

test.each(['save', 'discard'])(
  'midnight waits for %s before switching dates',
  async (action) => {
    if (action === 'save') api.loadEntry.mockResolvedValue(null);
    await render(Today);
    if (today.entry) await act(async () => today.edit());
    await act(async () => {
      today.changeBody('local');
      today.changePhotos(second.photos);
    });
    await rollOver();
    expect(today.date).toBe(date);
    expect(today.body).toBe('local');
    expect(today.editPhotos).toEqual(second.photos);
    if (action === 'save') {
      await act(async () => today.save());
      expect(api.saveEntry).toHaveBeenCalledWith(
        date,
        'local',
        expect.objectContaining({ onlyIfMissing: true }),
      );
    } else {
      await act(async () => today.cancelEdit());
      await click('수정 취소');
    }
    expect(today.date).toBe(tomorrow);
    expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'week', 21);
  },
);

test('refocusing refreshes history but keeps edits tied to the original version', async () => {
  await render(Today);
  const pending = await refreshToday();
  await act(async () => today.edit());
  await act(async () => today.changeBody('local'));
  await act(async () => pending.resolve(second));
  expect(api.loadPastEntries).toHaveBeenCalledTimes(2);
  expect(today.entry).toEqual(second);
  await act(async () => today.save());
  expect(api.saveEntry).toHaveBeenCalledWith(date, 'local', {
    originalVersion: 'v1',
    photos: first.photos,
    onlyIfMissing: false,
  });
});

test.each(['save', 'delete'])(
  'a late read cannot undo a successful %s',
  async (action) => {
    await render(Today);
    const pending = await refreshToday();
    if (action === 'save') {
      await act(async () => today.edit());
      await act(async () => today.save());
    } else {
      api.deleteEntry.mockResolvedValue('deleted');
      await act(async () => {
        await today.remove(first);
      });
    }
    await act(async () => pending.resolve(second));
    expect(today.entry).toEqual(
      action === 'save' ? { ...first, updatedAt: 'v3' } : null,
    );
  },
);

test('delete uses the confirmation snapshot and reloads on conflict', async () => {
  await render(Today);
  const target = { date, updatedAt: today.entry.updatedAt };
  const pending = await refreshToday();
  await act(async () => pending.resolve(second));
  api.deleteEntry.mockResolvedValue('conflict');
  api.loadEntry.mockResolvedValue({ ...second, updatedAt: 'v4' });
  await act(async () => {
    await today.remove(target);
  });
  expect(api.deleteEntry).toHaveBeenCalledWith(target);
  expect(today.entry.updatedAt).toBe('v4');
});

test('typing during save continues with the new version', async () => {
  await render(Today);
  await act(async () => today.edit());
  const pending = Promise.withResolvers();
  api.saveEntry.mockReturnValueOnce(pending.promise);
  await act(async () => {
    void today.save();
  });
  await act(async () => today.changeBody('continued'));
  await act(async () => pending.resolve('v3'));
  expect(today.body).toBe('continued');
  await act(async () => today.save());
  expect(api.saveEntry).toHaveBeenLastCalledWith(
    date,
    'continued',
    expect.objectContaining({ originalVersion: 'v3' }),
  );
});

const weeks = Array.from({ length: 43 }, (_, i) => ({
  ...first,
  date: new Date(Date.UTC(2026, 11, 18 - 7 * (i + 1)))
    .toISOString()
    .slice(0, 10),
}));

test('history retries independently and ignores late pages after changing cycle', async () => {
  api.loadPastEntries.mockRejectedValueOnce(Error('offline'));
  await render(Today);
  expect(today.status).toBe('ready');
  expect(today.pastStatus).toBe('error');
  api.loadPastEntries.mockResolvedValueOnce(weeks.slice(0, 21));
  await act(async () => today.retryPast());
  expect(today.pastStatus).toBe('ready');
  const pending = Promise.withResolvers();
  api.loadPastEntries.mockReturnValueOnce(pending.promise);
  await act(async () => today.loadMore());
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(
    date,
    'week',
    21,
    weeks[19].date,
  );
  await act(async () => today.selectCycle('month'));
  await act(async () => pending.resolve([first]));
  expect(api.setSetting).toHaveBeenCalledWith('cycle', 'month');
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(date, 'month', 21);
  expect(today.past).toEqual([]);
  expect(api.loadEntry).toHaveBeenCalledTimes(1);
});

test('a modal save updates history immediately and then reconciles it', async () => {
  const past = { ...first, date: '2026-12-11' };
  api.loadPastEntries.mockResolvedValue([past]);
  await render(Today);
  const pending = Promise.withResolvers();
  api.loadPastEntries.mockReturnValueOnce(pending.promise);
  const saved = { ...past, body: 'edited' };
  await act(async () => today.applySavedPastEntry(saved));
  expect(today.past).toEqual([saved]);
  await act(async () => pending.resolve([]));
  expect(today.past).toEqual([]);
});

test('history starts with the saved cycle and restores it on refocus', async () => {
  api.readCycle.mockResolvedValueOnce({ value: 'year' });
  await render(Today);
  expect(api.loadPastEntries).toHaveBeenCalledTimes(1);
  expect(api.loadPastEntries).toHaveBeenCalledWith(date, 'year', 21);
  api.readCycle.mockResolvedValueOnce({ value: 'month' });
  const pending = await refreshToday();
  await act(async () => pending.resolve(second));
  expect(today.cycle).toBe('month');
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(date, 'month', 21);
});

test.each(['success', 'failure'])(
  'yesterday deletion cannot mask tomorrow read %s',
  async (outcome) => {
    await render(Today);
    const deletion = Promise.withResolvers();
    const next = Promise.withResolvers();
    api.deleteEntry.mockReturnValueOnce(deletion.promise);
    await act(async () => {
      void today.remove(first);
    });
    api.loadEntry.mockReturnValueOnce(next.promise);
    await rollOver();
    await act(async () => deletion.resolve('deleted'));
    if (outcome === 'failure') {
      await act(async () => next.reject(Error('offline')));
      expect(today.status).toBe('error');
      await act(async () => today.retryToday());
    } else {
      await act(async () => next.resolve(null));
    }
    expect(today.date).toBe(tomorrow);
    expect(today.status).toBe('ready');
    expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'week', 21);
  },
);

test('new input requires consent before replacing a row created elsewhere', async () => {
  api.loadEntry.mockResolvedValueOnce(null);
  await render(Today);
  await act(async () => today.changeBody('local'));
  const pending = await refreshToday();
  await act(async () => pending.resolve(second));
  api.saveEntry.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  api.loadVersion.mockResolvedValue('v2');
  await act(async () => {
    void today.save();
  });
  expect(api.saveEntry).toHaveBeenCalledTimes(1);
  expect(api.saveEntry.mock.lastCall[2].onlyIfMissing).toBe(true);
  await act(async () => Alert.alert.mock.lastCall[2][0].onPress());
  expect(today.body).toBe('local');
  await act(async () => {
    void today.save();
  });
  expect(api.saveEntry.mock.lastCall[2].onlyIfMissing).toBe(true);
  await act(async () => Alert.alert.mock.lastCall[2][1].onPress());
  expect(api.saveEntry).toHaveBeenLastCalledWith(date, 'local', {
    onlyIfMissing: false,
    originalVersion: 'v2',
    photos: [],
  });
  expect(today.entry.updatedAt).toBe('v3');
});

test('a cycle selection during refocus wins over the pending preference', async () => {
  await render(Today);
  api.readCycle.mockResolvedValueOnce({ value: 'week' });
  const pending = await refreshToday();
  await act(async () => today.selectCycle('year'));
  await act(async () => pending.resolve(second));
  expect(today.cycle).toBe('year');
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(date, 'year', 21);
});

vi.mock('../../src/auth/AccountScope', () => ({ useAccountId: () => 'user' }));
vi.mock('../../src/journal/accountJournalWrites', () => ({
  saveAccountJournal: api.saveEntry,
  deleteAccountJournal: api.deleteEntry,
}));
vi.mock('../../src/journal/journalPhotoStorage', () => ({
  downloadJournalPhoto: vi.fn(),
}));
vi.mock('../../src/journal/journalApi', () => ({
  fetchPastJournalEntries: api.fetchPast,
  fetchJournalRange: api.loadEntriesInRange,
  fetchJournalEntry: api.fetchEntry,
}));

async function connectedToday(OtherScreen = () => null) {
  const real = await vi.importActual('../../src/journal/useJournalEntry');
  api.useJournalEntry.mockImplementation(real.useJournalEntry);
  const client = new QueryClient();
  api.fetchPast.mockResolvedValue([]);
  api.fetchEntry.mockResolvedValue(null);
  function Connected() {
    return (
      <QueryClientProvider client={client}>
        <Today />
        <OtherScreen />
      </QueryClientProvider>
    );
  }
  return { client, Connected };
}

test('a modal save cannot reuse an in-flight QueryClient history read', async () => {
  const { client, Connected } = await connectedToday();
  const old = { ...first, date: '2026-12-11' };
  const saved = { ...old, body: 'edited' };
  const pending = Promise.withResolvers();
  api.fetchPast
    .mockResolvedValueOnce([old])
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue([saved]);
  await render(Connected);
  expect(today.past).toEqual([old]);
  await act(async () => today.retryPast());
  await act(async () => today.applySavedPastEntry(saved));
  await act(async () => pending.resolve([old]));
  expect(today.past).toEqual([saved]);
  expect(api.fetchPast).toHaveBeenCalledTimes(3);
  client.clear();
});

test.each(['save', 'delete'])(
  'refocus after %s cannot join a pre-write detail request',
  async (action) => {
    let other;
    function OtherScreen() {
      other = api.useJournalEntry();
      return null;
    }
    const { client, Connected } = await connectedToday(OtherScreen);
    const old = { ...first, photos: [] };
    const latest =
      action === 'save' ? { ...old, updatedAt: 'v3', body: 'saved' } : null;
    const pending = Promise.withResolvers();
    api.fetchEntry
      .mockResolvedValueOnce(old)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(latest);
    await render(Connected);
    const past = { ...old, date: '2026-12-11' };
    api.fetchPast.mockResolvedValue([past]);
    await render(Connected, false);
    await render(Connected);
    const shared = other.loadEntry(date).catch((error) => error);
    expect(api.fetchEntry).toHaveBeenCalledTimes(2);
    if (action === 'save') {
      await act(async () => today.edit());
      await act(async () => today.changeBody('saved'));
      await act(async () => today.save());
    } else {
      api.deleteEntry.mockResolvedValue('deleted');
      await act(async () => {
        await today.remove(old);
      });
    }
    expect(today.status).toBe('ready');
    expect(today.entry).toEqual(latest);
    expect(today.past).toEqual([past]);
    await render(Connected, false);
    await render(Connected);
    await act(async () => pending.resolve(old));
    expect(today.entry).toEqual(latest);
    expect(await shared).toEqual(latest);
    expect(api.fetchEntry).toHaveBeenCalledTimes(3);
    client.clear();
  },
);

test('a late deletion conflict from yesterday leaves the loaded day alone', async () => {
  await render(Today);
  const deletion = Promise.withResolvers();
  api.deleteEntry.mockReturnValueOnce(deletion.promise);
  let result;
  await act(async () => {
    result = today.remove(first);
  });
  await rollOver();
  expect(today.date).toBe(tomorrow);
  api.loadEntry.mockRejectedValueOnce(Error('offline'));
  await act(async () => deletion.resolve('conflict'));
  expect(await result).toBe('stale');
  expect(today.status).toBe('ready');
  expect(api.loadEntry).toHaveBeenCalledTimes(2);
});

test('history refreshes before the refocused detail resolves', async () => {
  await render(Today);
  const past = { ...second, date: '2026-12-11' };
  api.loadPastEntries.mockResolvedValue([past]);
  const pending = await refreshToday();
  expect(today.past).toEqual([past]);
  await act(async () => pending.reject(Error('offline')));
  expect(today.past).toEqual([past]);
});

test('the today screen does not alert about a previous day deletion conflict', async () => {
  const deletion = Promise.withResolvers();
  api.deleteEntry.mockReturnValueOnce(deletion.promise);
  await render(TodayScreen);
  await click('삭제 요청');
  await click('삭제');
  expect(api.deleteEntry).toHaveBeenCalledTimes(1);
  currentDate = tomorrow;
  api.loadEntry.mockResolvedValue(null);
  await render(TodayScreen);
  await act(async () => deletion.resolve('conflict'));
  expect(Alert.alert).not.toHaveBeenCalled();
});

test('midnight hides old history through delayed settings, late rows and retry', async () => {
  const old = { ...first, date: '2026-12-11' };
  const next = { ...second, date: '2026-12-12' };
  api.loadPastEntries.mockResolvedValueOnce([old]);
  await render(Today);
  expect(today.past).toEqual([old]);
  const settings = Promise.withResolvers();
  const rows = Promise.withResolvers();
  api.readCycle.mockReturnValueOnce(settings.promise);
  api.loadPastEntries.mockReturnValueOnce(rows.promise);
  await rollOver();
  expect(today.date).toBe(tomorrow);
  expect(today.pastStatus).toBe('loading');
  expect(today.past).toEqual([]);
  await act(async () => settings.resolve(null));
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'week', 21);
  expect(today.past).toEqual([]);
  await act(async () => rows.reject(Error('offline')));
  expect(today.pastStatus).toBe('error');
  expect(today.past).toEqual([]);
  api.loadPastEntries.mockResolvedValueOnce([next]);
  await act(async () => today.retryPast());
  expect(today.past).toEqual([next]);
});

test.each(['updated', 'deleted', 'offline'])(
  'delete conflict replaces the shared pre-conflict read (%s)',
  async (outcome) => {
    let other;
    function OtherScreen() {
      other = api.useJournalEntry();
      return null;
    }
    const { client, Connected } = await connectedToday(OtherScreen);
    const old = { ...first, photos: [] };
    const latest = outcome === 'deleted' ? null : { ...second, photos: [] };
    const stale = Promise.withResolvers();
    const fresh = Promise.withResolvers();
    api.fetchEntry
      .mockResolvedValueOnce(old)
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(fresh.promise)
      .mockResolvedValue(latest);
    api.deleteEntry.mockResolvedValueOnce('conflict');
    await render(Connected);
    await render(Connected, false);
    await render(Connected);
    const shared = other.loadEntry(date).catch((error) => error);
    expect(api.fetchEntry).toHaveBeenCalledTimes(2);
    await act(async () => {
      await today.remove(old);
    });
    expect(api.fetchEntry).toHaveBeenCalledTimes(3);
    expect(today.status).toBe('loading');
    if (outcome === 'offline') {
      await act(async () => fresh.reject(Error('offline')));
      expect(today.status).toBe('error');
      expect(await shared).toMatchObject({ message: 'offline' });
      await act(async () => today.retryToday());
    } else {
      await act(async () => fresh.resolve(latest));
      expect(await shared).toEqual(latest);
    }
    await act(async () => stale.resolve(old));
    expect(today.status).toBe('ready');
    expect(today.entry).toEqual(latest);
    client.clear();
  },
);

test('late rows for yesterday cannot leak while settings for today are pending', async () => {
  const previous = Promise.withResolvers();
  const settings = Promise.withResolvers();
  api.loadPastEntries.mockReturnValueOnce(previous.promise);
  await render(Today);
  api.readCycle.mockReturnValueOnce(settings.promise);
  await rollOver();
  await act(async () => previous.resolve([{ ...first, date: '2026-12-11' }]));
  expect(today.pastStatus).toBe('loading');
  expect(today.past).toEqual([]);
  await act(async () => today.selectCycle('month'));
  expect(api.loadPastEntries).toHaveBeenCalledTimes(1);
  await act(async () => settings.resolve({ value: 'week' }));
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'month', 21);
  expect(today.pastStatus).toBe('ready');
});

test('clearing the query client does not restart an abandoned detail read', async () => {
  const { client, Connected } = await connectedToday();
  const pending = Promise.withResolvers();
  api.fetchEntry.mockReturnValueOnce(pending.promise);
  await render(Connected);
  await render(Connected, false);
  await act(async () => client.clear());
  await act(async () => pending.resolve(null));
  expect(api.fetchEntry).toHaveBeenCalledTimes(1);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

test('more uses the last visible date, retries the same cursor and keeps the lookahead exactly once', async () => {
  api.loadPastEntries
    .mockResolvedValueOnce(weeks.slice(0, 21))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(weeks.slice(20, 41))
    .mockResolvedValueOnce(weeks.slice(40));
  await render(Today);
  await act(async () => today.loadMore());
  expect(today.pastStatus).toBe('error');
  await act(async () => today.retryPast());
  expect(today.past).toEqual(weeks.slice(0, 41));
  await act(async () => today.loadMore());
  expect(today.past).toEqual(weeks);
  expect(api.loadPastEntries.mock.calls).toEqual([
    [date, 'week', 21],
    [date, 'week', 21, weeks[19].date],
    [date, 'week', 21, weeks[19].date],
    [date, 'week', 21, weeks[39].date],
  ]);
  await act(async () => today.loadMore());
  expect(api.loadPastEntries).toHaveBeenCalledTimes(4);
});

test('refocus refreshes all visible pages and midnight drops the previous cursor', async () => {
  const changed = [{ ...weeks[0], body: 'updated' }, ...weeks.slice(1, 41)];
  api.loadPastEntries
    .mockResolvedValueOnce(weeks.slice(0, 21))
    .mockResolvedValueOnce(weeks.slice(20, 41))
    .mockResolvedValueOnce(changed);
  await render(Today);
  await act(async () => today.loadMore());
  await render(Today, false);
  await render(Today);
  expect(today.past).toEqual(changed);
  await rollOver();
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(tomorrow, 'week', 21);
  expect(today.past).toEqual([]);
});

test('a modal refresh owns the cursor until deleted rows have been removed', async () => {
  const saved = { ...weeks[0], body: 'saved' };
  const updated = [saved, ...weeks.slice(2, 22)];
  const refresh = Promise.withResolvers();
  api.loadPastEntries
    .mockResolvedValueOnce(weeks.slice(0, 21))
    .mockReturnValueOnce(refresh.promise)
    .mockResolvedValueOnce(weeks.slice(21));
  await render(Today);
  const previousMore = today.loadMore;
  await act(async () => today.applySavedPastEntry(saved));
  expect(today.past[0]).toEqual(saved);
  expect(today.past.length).toBeLessThanOrEqual(today.limit);
  await act(async () => {
    previousMore();
    today.loadMore();
  });
  expect(api.loadPastEntries).toHaveBeenCalledTimes(2);
  await act(async () => refresh.resolve(updated));
  expect(today.past).toEqual(updated);
  await act(async () => today.loadMore());
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(
    date,
    'week',
    21,
    weeks[20].date,
  );
  expect(today.past).toEqual([saved, ...weeks.slice(2)]);
});

test.each(['before', 'after'])(
  'refocus replaces old QueryClient history resolving %s the new read',
  async (order) => {
    const { client, Connected } = await connectedToday();
    const stale = Promise.withResolvers();
    const fresh = Promise.withResolvers();
    const updated = [{ ...weeks[1], body: 'another tab' }];
    api.fetchPast
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(fresh.promise);
    await render(Connected);
    await render(Connected, false);
    await render(Connected);
    expect(api.fetchPast).toHaveBeenCalledTimes(2);
    if (order === 'before') {
      await act(async () => stale.resolve(weeks));
      expect(today.pastStatus).toBe('loading');
    }
    await act(async () => fresh.resolve(updated));
    if (order === 'after') await act(async () => stale.resolve(weeks));
    expect(today.past).toEqual(updated);
    client.clear();
  },
);

test('retry after a failed modal refresh rebuilds the visible range without a cursor', async () => {
  const saved = { ...weeks[0], body: 'saved' };
  const latest = [saved, ...weeks.slice(2, 42)];
  api.loadPastEntries
    .mockResolvedValueOnce(weeks.slice(0, 21))
    .mockResolvedValueOnce(weeks.slice(20, 41))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(latest);
  await render(Today);
  await act(async () => today.loadMore());
  await act(async () => today.applySavedPastEntry(saved));
  expect(today.pastStatus).toBe('error');
  await act(async () => today.retryPast());
  expect(api.loadPastEntries).toHaveBeenLastCalledWith(date, 'week', 41);
  expect(today.past).toEqual(latest);
});

test('a pending preference on refocus cannot expose or advance the previous cursor', async () => {
  const { client, Connected } = await connectedToday();
  const settings = Promise.withResolvers();
  api.fetchPast
    .mockResolvedValueOnce(weeks.slice(0, 21))
    .mockResolvedValueOnce([]);
  await render(Connected);
  const previousMore = today.loadMore;
  await render(Connected, false);
  api.readCycle.mockReturnValueOnce(settings.promise);
  await render(Connected);
  await act(async () => previousMore());
  expect(today.pastStatus).toBe('loading');
  expect(today.past).toEqual([]);
  expect(api.fetchPast).toHaveBeenCalledTimes(1);
  await act(async () => settings.resolve(null));
  expect(today.pastStatus).toBe('ready');
  expect(today.past).toEqual([]);
  expect(api.fetchPast).toHaveBeenCalledTimes(2);
  client.clear();
});

test('회고 재조회는 이전 요청을 교체하고 같은 기간의 일기 화면 요청은 유지한다', async () => {
  let journal;
  const { client, Connected } = await connectedToday(function Reader() {
    journal = api.useJournalEntry();
    return null;
  });
  await render(Connected);
  const old = Promise.withResolvers();
  const calendar = Promise.withResolvers();
  api.loadEntriesInRange
    .mockReturnValueOnce(calendar.promise)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce([second]);
  const dates = ['2026-12-01', '2027-01-01'];
  const original = journal.loadEntriesInRange(...dates);
  const stale = journal
    .loadEntriesInRange(...dates, 'review')
    .catch(() => null);
  expect(await journal.loadEntriesInRange(...dates, 'review')).toEqual([
    second,
  ]);
  old.resolve([first]);
  calendar.resolve([first]);
  expect(await stale).toBeNull();
  expect(await original).toEqual([first]);
  client.clear();
});
