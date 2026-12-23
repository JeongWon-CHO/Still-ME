// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert } from 'react-native';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import YearlyGoals from '../../app/yearly-goals';
import { reviewDb, sampleGoal } from './reviewDb.mjs';

let db, root, container, today, params;
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => today }));
vi.mock('../../src/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => params,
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
  today = '2026-12-31';
  params = {};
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
  db.getAllAsync(
    'SELECT owner, year, data FROM yearly_goals ORDER BY owner, year',
  );

const damaged = '저장된 목표가 손상돼 열 수 없어요.';

test('올해의 목표가 손상되면 저장할 수 없고 확인 후에만 지운다', async () => {
  const valid = JSON.stringify({ goals: [sampleGoal()], checkIn: null });
  await insertGoals(2026, '{"goals":{},"checkIn":null}');
  await insertGoals(2025, valid);
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'other',
    2026,
    valid,
  );
  const before = await goalRows();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  expect(container.textContent).toContain(damaged);
  expect(buttons()).toEqual(['뒤로 가기', '다시 시도', '목표 지우기']);
  await click('다시 시도');
  expect(container.textContent).toContain(damaged);
  await click('목표 지우기');
  await click('취소');
  expect(writes).not.toHaveBeenCalled();
  expect(await goalRows()).toEqual(before);

  await click('목표 지우기');
  await click('지우기');
  expect(writes).toHaveBeenCalledTimes(1);
  expect(await goalRows()).toEqual(
    before.filter((r) => !(r.owner === 'me' && r.year === 2026)),
  );
  expect(container.textContent).not.toContain(damaged);
  expect(buttons()).toContain('첫 목표 추가');
});

test('일시적인 조회 실패에는 목표 지우기를 보여주지 않는다', async () => {
  await insertGoals(
    2026,
    JSON.stringify({ goals: [sampleGoal()], checkIn: null }),
  );
  vi.spyOn(db, 'getFirstAsync').mockRejectedValueOnce(new Error('disk'));
  await render();
  expect(container.textContent).toContain('목표를 불러오지 못했어요.');
  expect(buttons()).toEqual(['뒤로 가기', '다시 시도']);
  await click('다시 시도');
  expect(container.textContent).toContain('읽기');
});

test('목표 지우기에 실패하면 행을 유지하고 다시 지울 수 있다', async () => {
  await insertGoals(2026, '{"goals":{},"checkIn":null}');
  await render();
  await click('목표 지우기');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('지우기');
  expect(await goalRows()).toHaveLength(1);
  await click('지우기');
  expect(await goalRows()).toEqual([]);
  expect(buttons()).toContain('첫 목표 추가');
});

test('지난 목표 중 손상된 연도만 따로 표시하고 지우면 목록에서 빠진다', async () => {
  const current = JSON.stringify({ goals: [sampleGoal()], checkIn: null });
  await insertGoals(2026, current);
  await insertGoals(2025, '{"goals":[{"id":"old"}],"checkIn":null}');
  await insertGoals(
    2024,
    JSON.stringify({ goals: [sampleGoal({ title: '달리기' })], checkIn: null }),
  );
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  await click('지난 목표');
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(container.textContent).toContain(
    '저장된 목표가 손상돼 읽을 수 없어요.',
  );
  expect(buttons()).toContain('2024년');
  expect(writes).not.toHaveBeenCalled();
  await click('2025년 목표 지우기');
  await click('지우기');
  expect(await goalRows()).toEqual([
    { owner: 'me', year: 2024, data: expect.any(String) },
    { owner: 'me', year: 2026, data: current },
  ]);
  expect(container.textContent).not.toContain('읽을 수 없어요');
  expect(buttons()).toContain('2024년');
});

test('지난 목표를 지운 뒤 목록을 다시 읽지 못해도 삭제 실패로 안내하지 않는다', async () => {
  await insertGoals(
    2026,
    JSON.stringify({ goals: [sampleGoal()], checkIn: null }),
  );
  await insertGoals(2025, '{"goals":{},"checkIn":null}');
  await render();
  await click('지난 목표');
  await click('2025년 목표 지우기');
  vi.spyOn(db, 'getAllAsync').mockRejectedValueOnce(new Error('disk'));
  await click('지우기');
  expect(await goalRows()).toHaveLength(1);
  expect(Alert.alert).toHaveBeenCalledWith('지난 목표를 불러오지 못했어요.');
  expect(buttons()).not.toContain('지우기');
  expect(container.textContent).toContain('읽기');
});

test('1월에 지난해 회고에서 이동하면 올해 목표를 유지하고 지난 목표에서 지난해만 지운다', async () => {
  today = '2027-01-01';
  params = { year: '2026' };
  const current = JSON.stringify({ goals: [sampleGoal()], checkIn: null });
  await insertGoals(2027, current);
  await insertGoals(2026, 'null');
  await render();
  expect(container.textContent).toContain('읽기');
  await click('지난 목표');
  await click('2026년 목표 지우기');
  await click('지우기');
  expect(await goalRows()).toEqual([
    { owner: 'me', year: 2027, data: current },
  ]);
});

test('올해 목표를 지운 뒤 재조회 실패 시 다시 읽기만 허용한다', async () => {
  await insertGoals(2026, 'null');
  await render();
  await click('목표 지우기');
  vi.spyOn(db, 'getFirstAsync').mockRejectedValueOnce(new Error('disk'));
  await click('지우기');
  expect(await goalRows()).toEqual([]);
  expect(container.textContent).toContain('목표를 불러오지 못했어요.');
  expect(buttons()).toEqual(['뒤로 가기', '다시 시도']);
  await click('다시 시도');
  expect(container.textContent).not.toContain('목표를 불러오지 못했어요.');
});
