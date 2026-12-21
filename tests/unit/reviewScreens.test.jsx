// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Reviews from '../../app/(tabs)/review';
import { reviewDb } from './reviewDb.mjs';

let today, account, db, root, container, appState, focused;
const range = vi.fn();
const connection = vi.fn();
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
vi.mock('../../src/auth/AccountScope', () => ({ useAccountId: () => account }));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => today }));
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
  GoalAssessments: ({ goals, onChange, reading }) =>
    goals.map((g) => (
      <button
        key={g.id}
        disabled={reading}
        onClick={() => onChange(g.id, { note: '변경' })}
      >
        {g.note}
      </button>
    )),
}));
vi.mock('../../src/goals/RecordConnection', () => ({
  RecordConnection: ({ children }) => children,
  useRecordOnline: () => true,
  requireRecordConnection: (...args) => connection(...args),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  focused = true;
  today = '2026-12-31';
  account = 'me';
  db = reviewDb();
  container = document.createElement('div');
  root = createRoot(container);
  connection.mockReset().mockResolvedValue(undefined);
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
    root.render(<Reviews key={account} />);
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

test('저장 중 탭 복귀 후 실패해도 월간 입력을 유지하고 다시 저장한다', async () => {
  await render();
  await click('월간 회고 열기');
  await click('입력');
  const pending = Promise.withResolvers();
  vi.spyOn(db, 'runAsync').mockReturnValueOnce(pending.promise);
  await click('임시 저장');
  focused = false;
  await render();
  focused = true;
  await render();
  await act(async () => pending.reject(new Error('disk')));
  expect(container.textContent).toContain('입력새 답변');
  await click('임시 저장');
  expect((await row()).answers).toBe('["새 답변"]');
});
test.each(['성공', '실패'])(
  '같은 주로 돌아온 뒤 첫 조회의 늦은 %s을 무시한다',
  async (result) => {
    const first = Promise.withResolvers();
    range.mockReturnValueOnce(first.promise);
    await render();
    await click('주간 회고 열기');
    await click('이전 주');
    await click('다음 주');
    await click('입력');
    await act(async () =>
      result === '성공' ? first.resolve([]) : first.reject(new Error('late')),
    );
    expect(container.textContent).toContain('입력새 답변');
  },
);
test('계정 전환으로 탭이 다시 마운트되면 이전 조회 결과가 섞이지 않는다', async () => {
  const first = Promise.withResolvers();
  range.mockReturnValueOnce(first.promise);
  await render();
  await click('주간 회고 열기');
  account = 'other';
  await render();
  await click('주간 회고 열기');
  await click('입력');
  await act(async () => first.resolve([]));
  await click('회고 저장');
  expect(await row()).toMatchObject({ owner: 'other', answers: '["새 답변"]' });
});
test('연간 수정 취소로 답변과 평가를 함께 복원하고 삭제 실패 후 재시도한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01',?,1,?,NULL)",
    '["원본"]',
    '[{"id":"g","note":"평가"}]',
  );
  await render();
  await click('2026년 연간 회고 열기');
  await click('수정');
  await click('입력원본');
  await click('평가');
  expect(container.textContent).toContain('변경');
  await click('취소');
  expect(container.textContent).toContain('입력원본');
  expect(container.textContent).toContain('평가');
  await click('삭제 요청');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('삭제');
  expect((await row()).done).toBe(1);
  await click('삭제');
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(await row()).toBeNull();
  expect(container.textContent).toContain('다음');
});

test('탭 이탈 전 진입 요청이 복귀 후 선택한 회고를 바꾸지 않는다', async () => {
  const pending = Promise.withResolvers();
  connection.mockReturnValueOnce(pending.promise);
  await render();
  await click('주간 회고 열기');
  focused = false;
  await render();
  focused = true;
  await render();
  await click('월간 회고 열기');
  await act(async () => pending.resolve());
  await click('입력');
  await click('임시 저장');
  expect((await row()).cycle).toBe('month');
});
test('같은 렌더에서 저장을 두 번 눌러도 한 번만 쓴다', async () => {
  await render();
  await click('주간 회고 열기');
  await click('입력');
  const writes = vi.spyOn(db, 'runAsync');
  const button = [...container.querySelectorAll('button')].find(
    (b) => b.textContent === '회고 저장',
  );
  await act(async () => {
    button.click();
    button.click();
  });
  expect(writes).toHaveBeenCalledTimes(1);
});
test('주간 저장 실패 후 다른 주로 이동하면 이전 입력을 가져오지 않는다', async () => {
  await render();
  await click('주간 회고 열기');
  await click('입력');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('회고 저장');
  expect(container.textContent).toContain('입력새 답변');
  await click('이전 주');
  expect(container.textContent).not.toContain('입력새 답변');
  expect(range).toHaveBeenCalledTimes(2);
});

test('연도가 바뀌어도 열어 둔 주간 회고는 처음 선택한 기간에 저장한다', async () => {
  await render();
  await click('주간 회고 열기');
  await click('입력');
  today = '2027-01-04';
  await render();
  await click('회고 저장');
  expect((await row()).period).toBe('2026-12-21');
});
test('조회 중 닫은 회고의 실패는 새 상세 화면에 영향을 주지 않는다', async () => {
  const first = Promise.withResolvers();
  range.mockReturnValueOnce(first.promise);
  await render();
  await click('주간 회고 열기');
  await click('회고 목록으로 돌아가기');
  await click('월간 회고 열기');
  await click('입력');
  await act(async () => first.reject(new Error('late')));
  expect(container.textContent).toContain('입력새 답변');
});
test('수정 저장 실패 후 탭 복귀 시 편집본을 보존하고 취소 시 원본으로 돌아간다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21',?,1,'[]',NULL)",
    '["원본"]',
  );
  await render();
  await click('주간 회고 열기');
  await click('수정');
  await click('입력원본');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('수정 저장');
  focused = false;
  await render();
  focused = true;
  await render();
  expect(container.textContent).toContain('입력새 답변');
  await click('취소');
  expect(container.textContent).toContain('입력원본');
  focused = false;
  await render();
  focused = true;
  await render();
  expect(range).toHaveBeenCalledTimes(3);
});

async function revisit() {
  focused = false;
  await render();
  focused = true;
  await render();
}

test.each(['주간', '월간'])(
  '%s 미저장 답변은 탭 복귀 후에도 남고 자동 저장되지 않는다',
  async (cycle) => {
    await render();
    await click(cycle + ' 회고 열기');
    await click('입력');
    await revisit();
    expect(container.textContent).toContain('입력새 답변');
    expect(await row()).toBeNull();
  },
);
test('완료 회고 수정 중 복귀하면 편집본과 취소할 원본을 모두 유지한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21',?,1,'[]',NULL)",
    '["원본"]',
  );
  await render();
  await click('주간 회고 열기');
  await click('수정');
  await click('입력원본');
  await revisit();
  expect(container.textContent).toContain('입력새 답변');
  await click('취소');
  expect(container.textContent).toContain('입력원본');
});
test('월간 저장 실패 후 복귀하면 수정 및 삭제된 일기와 주간 요약만 갱신한다', async () => {
  range.mockResolvedValueOnce([
    { date: '2026-12-01', body: '이전 일기' },
    { date: '2026-12-02', body: '삭제된 일기' },
  ]);
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21',?,1,'[]',NULL)",
    '["이전 요약"]',
  );
  await render();
  await click('월간 회고 열기');
  await click('입력');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('임시 저장');
  await db.runAsync('UPDATE reviews SET answers=?', '["최신 요약"]');
  range.mockResolvedValueOnce([{ date: '2026-12-01', body: '수정된 일기' }]);
  await revisit();
  expect(container.textContent).toContain('입력새 답변');
  expect(container.textContent).toContain('수정된 일기');
  expect(container.textContent).not.toContain('삭제된 일기');
  expect(container.textContent).toContain('최신 요약');
});

test('참조 조회가 늦게 끝나도 복귀 후 추가 입력과 완료 결과를 덮어쓰지 않는다', async () => {
  await render();
  await click('월간 회고 열기');
  await click('입력');
  const pending = Promise.withResolvers();
  range.mockReturnValueOnce(pending.promise);
  await revisit();
  await click('입력');
  await click('회고 완료');
  await act(async () =>
    pending.resolve([{ date: '2026-12-01', body: '갱신된 일기' }]),
  );
  expect(container.textContent).toContain('갱신된 일기');
  expect(container.textContent).toContain('수정');
  expect(JSON.parse((await row()).answers)).toEqual(['새 답변', '새 답변']);
});
test('참조 조회 실패 시 이전 일기를 숨기고 작성과 저장을 허용한다', async () => {
  range.mockResolvedValueOnce([{ date: '2026-12-01', body: '삭제된 일기' }]);
  await render();
  await click('주간 회고 열기');
  await click('입력');
  range.mockRejectedValueOnce(new Error('offline'));
  await revisit();
  expect(container.textContent).not.toContain('삭제된 일기');
  expect(container.textContent).toContain('관련 기록을 불러오지 못했어요.');
  await click('회고 저장');
  expect((await row()).done).toBe(1);
});
