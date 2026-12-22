// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert } from 'react-native';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import YearlyGoals from '../../app/yearly-goals';
import { reviewDb, sampleGoal } from './reviewDb.mjs';

let db, root, container;
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => '2026-12-31' }));
vi.mock('../../src/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ canGoBack: () => true, back: vi.fn() }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'new' }));
vi.mock('react-native', () => ({
  Alert: { alert: vi.fn() },
  StyleSheet: { create: (s) => s, absoluteFill: {} },
  View: ({ children }) => children,
  Pressable: ({ accessibilityLabel, onPress, disabled, children }) => (
    <button disabled={disabled} onClick={onPress}>
      {accessibilityLabel ?? children}
    </button>
  ),
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
}));
vi.mock('lucide-react-native', () => ({
  ChevronLeft: () => null,
  Ellipsis: () => null,
  Plus: () => null,
}));
vi.mock('../../src/ui', () => ({
  Text: 'span',
  Page: ({ children }) => children,
  color: {},
  styles: {},
  Button: ({ label, disabled, onPress }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  TextInput: () => null,
}));
vi.mock('../../src/Dialog', () => ({ Dialog: ({ children }) => children }));
vi.mock('../../src/goals/GoalGlow', () => ({ GoalGlow: () => null }));
vi.mock('../../src/goals/GoalEditorScreen', () => ({
  GoalEditorScreen: () => null,
}));
vi.mock('../../src/goals/RecordConnection', () => ({
  RecordConnection: ({ children }) => children,
  useRecordOnline: () => true,
  requireRecordConnection: async () => undefined,
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(Alert.alert).mockReset();
  db = reviewDb();
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  db.close();
  vi.unstubAllGlobals();
});

const render = () =>
  act(async () => {
    root.render(<YearlyGoals />);
  });
const buttons = () =>
  [...container.querySelectorAll('button')].map((b) => b.textContent);
const click = (label) =>
  act(async () => {
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === label,
    );
    expect(button, container.textContent).toBeDefined();
    button.click();
  });
const insertGoals = (year, data) =>
  db.runAsync('INSERT INTO yearly_goals VALUES (?,?,?)', 'me', year, data);
const goalRows = () =>
  db.getAllAsync('SELECT year, data FROM yearly_goals ORDER BY year');

test('올해의 목표가 손상되면 오류만 보여주고 목표를 저장할 수 없다', async () => {
  await insertGoals(2026, '{"goals":{},"checkIn":null}');
  const before = await goalRows();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  expect(container.textContent).toContain('목표를 불러오지 못했어요.');
  expect(buttons()).toEqual(['뒤로 가기', '다시 시도']);
  await click('다시 시도');
  expect(container.textContent).toContain('목표를 불러오지 못했어요.');
  expect(writes).not.toHaveBeenCalled();
  expect(await goalRows()).toEqual(before);

  writes.mockRestore();
  await db.runAsync(
    'UPDATE yearly_goals SET data = ?',
    JSON.stringify({ goals: [sampleGoal()], checkIn: null }),
  );
  await click('다시 시도');
  expect(container.textContent).toContain('읽기');
  expect(container.textContent).not.toContain('목표를 불러오지 못했어요.');
});

test('지난 목표가 손상되면 올해 목표는 유지하고 지난 목표를 열지 않는다', async () => {
  const current = JSON.stringify({ goals: [sampleGoal()], checkIn: null });
  await insertGoals(2026, current);
  await insertGoals(2025, '{"goals":[{"id":"old"}],"checkIn":null}');
  const before = await goalRows();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  expect(container.textContent).toContain('읽기');
  await click('지난 목표');
  expect(Alert.alert).toHaveBeenCalledWith('지난 목표를 불러오지 못했어요.');
  expect(container.textContent).not.toContain('아직 지난 목표가 없어요.');
  expect(container.textContent).toContain('읽기');
  expect(writes).not.toHaveBeenCalled();
  expect(await goalRows()).toEqual(before);
});
