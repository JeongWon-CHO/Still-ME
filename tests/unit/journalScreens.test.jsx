// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Alert } from 'react-native';
import Journal from '../../app/(tabs)/journal';
import { useToday } from '../../src/today/useToday';

const api = vi.hoisted(() => ({
  loadEntry: vi.fn(),
  loadVersion: vi.fn(),
  loadEntriesInRange: vi.fn(),
  saveEntry: vi.fn(),
  loadPastEntries: vi.fn(),
}));
let focused;
vi.mock('expo-router', () => ({
  useIsFocused: () => focused,
  useFocusEffect: (callback) =>
    useEffect(() => (focused ? callback() : undefined), [callback, focused]),
}));
vi.mock('../../src/journal/useJournalEntry', () => ({
  useJournalEntry: () => api,
}));
vi.mock('../../src/store', () => ({
  getDatabase: async () => ({ getFirstAsync: async () => null }),
}));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => '2026-12-18' }));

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
vi.mock('../../src/RecordCardHeader', () => ({
  RecordCardHeader: ({ onEdit }) => <button onClick={onEdit}>목록 수정</button>,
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
  container = document.createElement('div');
  root = createRoot(container);
  vi.resetAllMocks();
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
  return null;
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
