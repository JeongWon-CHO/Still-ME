// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Reviews from '../../app/(tabs)/review';
import { reviewDb } from './reviewDb.mjs';

let db, root, container, appState, focused;
const range = vi.fn();
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
vi.mock('../../src/auth/AccountScope', () => ({ useAccountId: () => 'me' }));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => '2026-12-31' }));
vi.mock('../../src/journal/useJournalEntry', () => ({
  useJournalEntry: () => ({ loadEntriesInRange: range }),
}));
vi.mock('expo-router', () => ({
  useIsFocused: () => focused,
  useFocusEffect: (callback) =>
    useEffect(() => (focused ? callback() : undefined), [focused, callback]),
}));
vi.mock('react-native', () => ({
  Alert: { alert: vi.fn() },
  Keyboard: { dismiss: vi.fn() },
  Platform: { OS: 'android' },
  AppState: {
    addEventListener: (_, fn) => {
      appState = fn;
      return {
        remove: () => {
          appState = undefined;
        },
      };
    },
  },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  StyleSheet: { create: (s) => s },
  View: ({ children }) => children,
  Text: 'span',
  Modal: ({ children }) => children,
  KeyboardAvoidingView: ({ children }) => children,
  Pressable: ({ accessibilityLabel, onPress, disabled, children }) => (
    <button disabled={disabled} onClick={onPress}>
      {accessibilityLabel ?? children}
    </button>
  ),
  FlatList: ({ data, renderItem, ListHeaderComponent }) => (
    <>
      {ListHeaderComponent}
      {data.map((item) => (
        <div key={item.cycle + item.period}>{renderItem({ item })}</div>
      ))}
    </>
  ),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }) => children,
}));
vi.mock('lucide-react-native', () => ({
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronRight: () => null,
}));
vi.mock('../../src/ui', () => ({
  Text: 'span',
  Page: ({ children }) => children,
  color: {},
  styles: { content: {} },
  useTabContentBottomPadding: () => 0,
  Button: ({ label, disabled, onPress }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  TextInput: ({ value, editable, onChangeText }) => (
    <button disabled={!editable} onClick={() => onChangeText('새 답변')}>
      입력{value}
    </button>
  ),
}));
vi.mock('../../src/AppHeader', () => ({ AppHeader: () => null }));
vi.mock('../../src/Dialog', () => ({ Dialog: ({ children }) => children }));
vi.mock('../../src/RecordCardHeader', () => ({
  RecordCardHeader: ({ onEdit, onDelete }) => (
    <>
      <button onClick={onEdit}>수정</button>
      <button onClick={onDelete}>삭제 요청</button>
    </>
  ),
}));
vi.mock('../../src/goals/GoalShortcut', () => ({ GoalShortcut: () => null }));
vi.mock('../../src/goals/GoalAssessments', () => ({
  GoalAssessments: ({ goals }) => goals.map((g) => g.note).join(),
}));
vi.mock('../../src/goals/RecordConnection', () => ({
  RecordConnection: ({ children }) => children,
  useRecordOnline: () => true,
  requireRecordConnection: async () => {},
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  focused = true;
  db = reviewDb();
  container = document.createElement('div');
  root = createRoot(container);
  range.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  act(() => root.unmount());
  db.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const render = () =>
  act(async () => {
    root.render(<Reviews />);
  });
const click = (label) =>
  act(async () => {
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === label,
    );
    expect(button, container.textContent).toBeDefined();
    button.click();
  });
const row = () => db.getFirstAsync('SELECT * FROM reviews');

test('이전 주로 이동한 후 도착한 응답은 현재 입력과 저장 기간을 바꾸지 않는다', async () => {
  const slow = Promise.withResolvers();
  range.mockReturnValueOnce(slow.promise);
  await render();
  await click('주간 회고 열기');
  await click('이전 주');
  await click('입력');
  await act(async () => slow.resolve([]));
  await click('회고 저장');
  expect(await row()).toMatchObject({
    owner: 'me',
    cycle: 'week',
    period: '2026-12-14',
    done: 1,
    answers: '["새 답변"]',
  });
});
test('월간 임시 저장 실패 후 입력을 유지하고 재시도 및 완료한다', async () => {
  await render();
  await click('월간 회고 열기');
  await click('입력');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('임시 저장');
  expect(await row()).toBeNull();
  await click('임시 저장');
  expect(await row()).toMatchObject({
    cycle: 'month',
    done: 0,
    answers: '["새 답변"]',
  });
  await click('회고 완료');
  expect((await row()).done).toBe(1);
});
test('연간 400ms 자동저장, 페이지 이동, 백그라운드 저장과 포커스 복귀', async () => {
  await render();
  await click('2026년 연간 회고 열기');
  await click('입력');
  await act(async () => vi.advanceTimersByTimeAsync(399));
  expect(await row()).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(await row()).toMatchObject({
    draft_step: 'question:0',
    done: 0,
    answers: '["새 답변"]',
  });
  await click('다음');
  expect((await row()).draft_step).toBe('question:1');
  await click('입력');
  await act(async () => appState('background'));
  expect((await row()).answers).toBe('["새 답변","새 답변"]');
  focused = false;
  await render();
  focused = true;
  await render();
  expect(container.textContent).toContain('입력새 답변');
  expect(range).not.toHaveBeenCalled();
});
test('연간 완료는 진행 중인 자동저장을 기다리고 최신 답변과 평가를 함께 저장한다', async () => {
  const goal = {
    id: 'g',
    title: '읽기',
    originalTitle: '읽기',
    dropped: false,
    criterion: { kind: 'once' },
  };
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'me',
    2026,
    JSON.stringify({ goals: [goal] }),
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[]',0,?,'question:8')",
    JSON.stringify([{ ...goal, note: ' 평가 ' }]),
  );
  await render();
  await click('2026년 연간 회고 열기');
  const pending = Promise.withResolvers();
  const run = db.runAsync;
  const writes = vi
    .spyOn(db, 'runAsync')
    .mockImplementationOnce(async (...args) => {
      await pending.promise;
      return run(...args);
    });
  await click('입력');
  await act(async () => vi.advanceTimersByTimeAsync(400));
  await click('회고 완료');
  expect(writes).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve());
  const saved = await row();
  expect(saved).toMatchObject({ done: 1, draft_step: null });
  expect(JSON.parse(saved.answers)[8]).toBe('새 답변');
  expect(JSON.parse(saved.goal_assessments)[0].note).toBe('평가');
});
test('보관함에서 수정 취소 후 삭제하면 목록에서도 사라진다', async () => {
  await db.runAsync(
    "INSERT INTO reviews (owner,cycle,period,answers,done) VALUES ('me','week','2026-12-14',?,1)",
    '["기록"]',
  );
  await render();
  const archived = [...container.querySelectorAll('button')].find((b) =>
    b.textContent.includes('기록'),
  );
  await act(async () => archived.click());
  await click('수정');
  await click('입력기록');
  await click('취소');
  expect(container.textContent).toContain('입력기록');
  await click('삭제 요청');
  await click('삭제');
  expect(await row()).toBeNull();
  expect(container.textContent).not.toContain('기록');
});

test('월간 저장 중 탭에 복귀하면 저장이 끝난 뒤 다시 조회한다', async () => {
  await render();
  await click('월간 회고 열기');
  await click('입력');
  const pending = Promise.withResolvers();
  const run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementationOnce(async (...args) => {
    await pending.promise;
    return run(...args);
  });
  await click('임시 저장');
  focused = false;
  await render();
  focused = true;
  await render();
  expect(range).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve());
  expect(range).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain('입력새 답변');
});

test('연간 페이지 저장 실패 시 입력과 현재 단계를 유지하고 재시도한다', async () => {
  await render();
  await click('2026년 연간 회고 열기');
  await click('입력');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('다음');
  expect(container.textContent).toContain('입력새 답변');
  await click('다시 시도');
  expect(await row()).toMatchObject({
    answers: '["새 답변"]',
    draft_step: 'question:0',
  });
  await click('다음');
  expect((await row()).draft_step).toBe('question:1');
});
