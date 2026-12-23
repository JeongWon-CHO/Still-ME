// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { StoredDataError } from '../../src/storedJson';
import YearlyGoals from '../../app/yearly-goals';
import Reviews from '../../app/(tabs)/review';
import { reviewDb, sampleAssessment, sampleGoal } from './reviewDb.mjs';

let online, input, today, account, db, root, container, appState, focused;
const backHandlers = new Set();
const scrollTo = vi.fn();
const range = vi.fn();
const connection = vi.fn();
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
vi.mock('../../src/auth/AccountScope', () => ({
  useAccountId: () => account,
  AccountScope: ({ children }) => children,
}));
vi.mock('../../src/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: account } } }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'new' }));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
}));
vi.mock('../../src/goals/GoalGlow', () => ({ GoalGlow: () => null }));
vi.mock('../../src/goals/GoalEditorScreen', () => ({
  GoalEditorScreen: () => null,
}));
vi.mock('../../src/useTodayDate', () => ({ useTodayDate: () => today }));
vi.mock('../../src/journal/useJournalEntry', () => ({
  useJournalEntry: () => ({ loadEntriesInRange: range }),
}));
const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push }),
  useLocalSearchParams: () => push.mock.lastCall[0].params,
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
  BackHandler: {
    addEventListener: (event, handler) => {
      if (event === 'hardwareBackPress') backHandlers.add(handler);
      return { remove: () => backHandlers.delete(handler) };
    },
  },
  StyleSheet: { create: (s) => s },
  View: function View({ children, onLayout }) {
    React.useLayoutEffect(() => {
      onLayout?.({ nativeEvent: { layout: { y: 240 } } });
    }, [onLayout]);
    return children;
  },
  Text: 'span',
  Modal: ({ children, onRequestClose, visible = true }) =>
    visible && (
      <>
        {children}
        <button onClick={onRequestClose}>모달 종료</button>
      </>
    ),
  KeyboardAvoidingView: ({ children }) => children,
  Pressable: ({ accessibilityLabel, onPress, disabled, children }) => (
    <button disabled={disabled} onClick={onPress}>
      {accessibilityLabel ?? children}
    </button>
  ),
  FlatList: ({
    data,
    renderItem,
    ListHeaderComponent,
    ListEmptyComponent,
    ListFooterComponent,
  }) => (
    <>
      {ListHeaderComponent}
      {data.length === 0 && ListEmptyComponent}
      {data.map((item) => (
        <div key={item.cycle + item.period}>{renderItem({ item })}</div>
      ))}
      {ListFooterComponent}
    </>
  ),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children, onAccessibilityEscape }) => (
    <>
      {children}
      {onAccessibilityEscape && (
        <button onClick={onAccessibilityEscape}>접근성 종료</button>
      )}
    </>
  ),
}));
vi.mock('lucide-react-native', () => ({
  Ellipsis: () => null,
  Plus: () => null,
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronRight: () => null,
}));
vi.mock('../../src/ui', () => ({
  Text: 'span',
  Page: function Page({ children, scrollRef }) {
    React.useImperativeHandle(scrollRef, () => ({ scrollTo }), []);
    return children;
  },
  color: {},
  styles: { content: {} },
  useTabContentBottomPadding: () => 0,
  Button: ({ label, disabled, onPress }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  TextInput: ({ value, editable, onChangeText }) => (
    <button disabled={!editable} onClick={() => onChangeText(input)}>
      입력{value}
    </button>
  ),
}));
vi.mock('../../src/AppHeader', () => ({ AppHeader: () => null }));
vi.mock('../../src/Dialog', () => ({
  Dialog: ({ title, message, children }) => (
    <>
      {title}
      {message}
      {children}
    </>
  ),
}));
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
  useRecordOnline: () => online,
  requireRecordConnection: (...args) => connection(...args),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  focused = true;
  online = true;
  input = '새 답변';
  today = '2026-12-31';
  account = 'me';
  db = reviewDb();
  container = document.createElement('div');
  root = createRoot(container);
  connection.mockReset().mockResolvedValue(undefined);
  backHandlers.clear();
  scrollTo.mockClear();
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

test('주간 관련 일기는 일반 상세에서는 답변 앞에, 보관함에서는 뒤에 표시한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','[\"주간 답변\"]',1,'[]',NULL)",
  );
  range.mockResolvedValue([{ date: '2026-12-22', body: '주간 일기' }]);
  await render();
  await click('주간 회고 열기');
  expect(container.textContent).toMatch(/주간 일기.*입력주간 답변/);
  await click('회고 목록으로 돌아가기');
  const item = [...container.querySelectorAll('button')].find((button) =>
    button.textContent.includes('주간 답변'),
  );
  await act(async () => item.click());
  expect(container.textContent).toMatch(/입력주간 답변.*관련 일기.*주간 일기/);
});

test('월간 관련 일기는 완료 버튼 아래에 표시하고 측정 위치로 이동한다', async () => {
  range.mockResolvedValue([{ date: '2026-12-01', body: '월간 일기' }]);
  await render();
  await click('월간 회고 열기');
  expect(container.textContent).toMatch(/회고 완료.*관련 일기.*월간 일기/);
  await click('관련 일기 보기');
  expect(scrollTo).toHaveBeenCalledWith({ y: 228, animated: true });
});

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
const answerNodes = () =>
  [...container.querySelectorAll('button')].filter((button) =>
    button.textContent.startsWith('입력'),
  );

test('월간 수정에서 빈 질문을 채워도 원본 기준 순서와 입력 노드를 유지한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','month','2026-12-01',?,1,'[]',NULL)",
    '[null,"기존"]',
  );
  await render();
  await click('월간 회고 열기');
  expect(answerNodes().map((node) => node.textContent)).toEqual(['입력기존']);
  await click('수정');
  const [, firstQuestion] = answerNodes();
  await act(async () => firstQuestion.click());
  expect(answerNodes()[0].textContent).toBe('입력기존');
  expect(answerNodes()[1]).toBe(firstQuestion);
  expect(firstQuestion.textContent).toBe('입력새 답변');
  await click('수정 저장');
  expect(JSON.parse((await row()).answers)).toEqual(['새 답변', '기존']);
});

test.each(['회고 목록으로 돌아가기', '모달 종료', '접근성 종료'])(
  '연간 %s 시 저장 성공 후에만 닫는다',
  async (event) => {
    await annual();
    vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
    await click(event);
    expect(container.textContent).toContain('입력새 답변');
    await click(event);
    expect(container.textContent).not.toContain('입력새 답변');
    expect((await row()).answers).toBe('["새 답변"]');
  },
);

test('연간 400ms 자동저장, 페이지 이동, 백그라운드 저장과 포커스 복귀', async () => {
  await render();
  await click('2026년 연간 회고 열기');
  const [first] = answerNodes();
  expect(first).toBeDefined();
  await click('입력');
  await act(async () => vi.advanceTimersByTimeAsync(399));
  expect(await row()).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(await row()).toMatchObject({
    draft_step: 'question:0',
    done: 0,
    answers: '["새 답변"]',
  });
  expect(answerNodes()[0]).toBe(first);
  await click('다음');
  expect(answerNodes()[0]).not.toBe(first);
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
    JSON.stringify({ goals: [goal], checkIn: null }),
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[]',0,?,'question:8')",
    JSON.stringify([sampleAssessment({ ...goal, note: ' 평가 ' })]),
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
    JSON.stringify([sampleAssessment({ note: '평가' })]),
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
  const answerInput = () =>
    [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '입력새 답변',
    );
  const before = answerInput();
  expect(before).toBeDefined();
  await revisit();
  expect(answerInput()).toBe(before);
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

const tick = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms));
async function annual(last = false) {
  if (last)
    await db.runAsync(
      "INSERT INTO reviews VALUES ('me','year','2026-01-01','[]',0,'[]','question:8')",
    );
  await render();
  await click('2026년 연간 회고 열기');
  await click('입력');
}

test('완료 실패 후 다시 시도는 임시 저장 대신 완료를 실행한다', async () => {
  await annual(true);
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('회고 완료');
  await click('다시 시도');
  expect(await row()).toMatchObject({ done: 1, draft_step: null });
});
test('연결 확인 중 계정이 바뀌면 이전 자동저장을 시작하지 않는다', async () => {
  await annual();
  const pending = Promise.withResolvers();
  connection.mockReturnValueOnce(pending.promise);
  await tick(400);
  account = 'other';
  await render();
  await act(async () => pending.resolve());
  expect(await row()).toBeNull();
});
test('연속 입력 후 백그라운드 저장 실패를 기존 타이머가 재시도하지 않는다', async () => {
  await annual();
  await tick(300);
  input = '최신';
  await click('입력새 답변');
  await tick(100);
  expect(await row()).toBeNull();
  const writes = vi
    .spyOn(db, 'runAsync')
    .mockRejectedValueOnce(new Error('disk'));
  await act(async () => appState('background'));
  await tick(400);
  expect(writes).toHaveBeenCalledTimes(1);
  await click('다시 시도');
  expect((await row()).answers).toBe('["최신"]');
});
test.each([true, false])(
  '자동저장 A와 B를 순차 실행하고 마지막 결과만 표시한다 (A 성공 %s)',
  async (success) => {
    await annual();
    const pending = Promise.withResolvers();
    const run = db.runAsync;
    const writes = vi
      .spyOn(db, 'runAsync')
      .mockImplementationOnce(async (...args) => {
        await pending.promise;
        return run(...args);
      });
    if (success) writes.mockRejectedValueOnce(new Error('B'));
    await tick(400);
    input = '최신';
    await click('입력새 답변');
    await tick(400);
    expect(writes).toHaveBeenCalledTimes(1);
    await act(async () =>
      success ? pending.resolve() : pending.reject(new Error('A')),
    );
    expect(container.textContent).toContain('입력최신');
    if (success) {
      expect((await row()).answers).toBe('["새 답변"]');
      await click('다시 시도');
    }
    expect((await row()).answers).toBe('["최신"]');
    expect(container.textContent).not.toContain('다시 시도');
  },
);
test('연결 복구 후 미저장 답변을 한 번 저장한다', async () => {
  await annual();
  online = false;
  await render();
  expect(container.textContent).not.toContain('모달 종료');
  expect(container.textContent).not.toContain('입력새 답변');
  await tick(500);
  expect(await row()).toBeNull();
  online = true;
  await render();
  expect(container.textContent).toContain('모달 종료');
  expect(container.textContent).toContain('입력새 답변');
  await tick(400);
  expect((await row()).answers).toBe('["새 답변"]');
});

test('완료 실패 뒤 입력을 고쳐 자동저장해도 다시 시도는 최신 답변을 완료한다', async () => {
  await annual(true);
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('회고 완료');
  input = '최신';
  await click('입력새 답변');
  await tick(400);
  expect((await row()).done).toBe(0);
  expect(container.textContent).toContain('회고를 완료하지 못했어요.');
  await click('다시 시도');
  expect((await row()).done).toBe(1);
  expect(JSON.parse((await row()).answers)[8]).toBe('최신');
});
test('자동저장 대기 중 완료하면 최신 내용만 쓰고 삭제 뒤 빈 회고가 다시 생기지 않는다', async () => {
  await annual(true);
  const writes = vi.spyOn(db, 'runAsync');
  await click('회고 완료');
  await tick(500);
  expect(writes).toHaveBeenCalledTimes(1);
  expect((await row()).done).toBe(1);
  await click('수정');
  await click('입력새 답변');
  await tick(500);
  expect(writes).toHaveBeenCalledTimes(1);
  await click('취소');
  await click('삭제 요청');
  await click('삭제');
  await tick(500);
  expect(await row()).toBeNull();
});
test('복원한 목표 페이지에서 평가만 수정해도 자동저장한다', async () => {
  const goal = {
    id: 'g',
    title: '걷기',
    originalTitle: '걷기',
    dropped: false,
    criterion: { kind: 'once' },
  };
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'me',
    2026,
    JSON.stringify({ goals: [goal], checkIn: null }),
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[]',0,?,'goal:g')",
    JSON.stringify([sampleAssessment({ ...goal, note: '평가' })]),
  );
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  await click('2026년 연간 회고 열기');
  await tick(400);
  expect(writes).not.toHaveBeenCalled();
  await click('평가');
  await tick(400);
  expect(JSON.parse((await row()).goal_assessments)[0].note).toBe('변경');
  expect((await row()).draft_step).toBe('goal:g');
});
test('이전 자동저장 실패가 대기 중인 최신 요청의 실패로 표시되지 않는다', async () => {
  await annual();
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  connection
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  await tick(400);
  input = '수정';
  await click('입력새 답변');
  await tick(400);
  await act(async () => first.reject(new Error('old')));
  expect(container.textContent).not.toContain('다시 시도');
  await act(async () => second.resolve());
  expect((await row()).answers).toBe('["수정"]');
});

const damagedReview = '저장된 회고가 손상돼 열 수 없어요.';
const damagedGoals = '2026년 목표가 손상돼 연간 회고를 열 수 없어요.';
async function expectUntouched(before, writes) {
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  await act(async () => appState?.('background'));
  await revisit();
  expect(writes).not.toHaveBeenCalled();
  expect(await row()).toEqual(before);
}
const rows = () =>
  db.getAllAsync(
    'SELECT owner, cycle, period, answers FROM reviews ORDER BY owner, cycle, period',
  );

test('손상된 연간 평가는 자동저장으로 덮어쓰지 않고 확인 후에만 지운다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[\"답변\"]',0,'[{\"id\":\"g\"}]','question:0')",
  );
  const before = await row();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  await click('2026년 연간 회고 열기');
  expect(container.textContent).toContain(damagedReview);
  expect(container.textContent).not.toContain('입력');
  await expectUntouched(before, writes);
  const hasConfirm = () =>
    [...container.querySelectorAll('button')].some(
      (b) => b.textContent === '지우기',
    );
  expect(hasConfirm()).toBe(false);
  await click('회고 지우기');
  expect(hasConfirm()).toBe(true);
  expect(container.textContent).toContain(
    '작성한 답변도 함께 지워지며 복구할 수 없어요.',
  );
  await click('취소');
  expect(hasConfirm()).toBe(false);
  expect(writes).not.toHaveBeenCalled();
  await click('회고 지우기');
  await click('지우기');
  expect(await row()).toBeNull();
  expect(container.textContent).not.toContain(damagedReview);
  expect(container.textContent).toContain('입력');
});

test.each(['2026-12-31', '2027-01-01'])(
  '%s에 손상된 목표가 있는 회고의 연도를 목표 화면에 전달하고 복구 후 다시 연다',
  async (date) => {
    today = date;
    await db.runAsync(
      'INSERT INTO yearly_goals VALUES (?,?,?)',
      'me',
      2026,
      '{"goals":{}}',
    );
    push.mockReset();
    const writes = vi.spyOn(db, 'runAsync');
    await render();
    await click('2026년 연간 회고 열기');
    expect(container.textContent).toContain(damagedGoals);
    expect(container.textContent).not.toContain('회고 지우기');
    await click('목표 화면으로');
    expect(push).toHaveBeenCalledWith({
      pathname: '/yearly-goals',
      params: { year: '2026' },
    });
    await expectUntouched(null, writes);
    writes.mockRestore();
    await db.runAsync(
      'UPDATE yearly_goals SET data = ?',
      JSON.stringify({ goals: [], checkIn: null }),
    );
    await click('다시 시도');
    expect(container.textContent).not.toContain(damagedGoals);
    expect(container.textContent).toContain('입력');
  },
);

test('손상된 주간 회고는 저장할 수 없고 지우면 그 행만 사라진다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','{}',0,'[]',NULL)",
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-14','[\"지난주\"]',1,'[]',NULL)",
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('other','week','2026-12-21','{}',0,'[]',NULL)",
  );
  const before = await rows();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  await click('주간 회고 열기');
  expect(container.textContent).toContain(damagedReview);
  expect(container.textContent).not.toContain('회고 저장');
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  await revisit();
  expect(writes).not.toHaveBeenCalled();
  expect(await rows()).toEqual(before);
  await click('회고 지우기');
  await click('지우기');
  expect(await rows()).toEqual(
    before.filter((r) => !(r.owner === 'me' && r.period === '2026-12-21')),
  );
  expect(container.textContent).toContain('회고 저장');
});

test('일시적인 조회 실패에는 지우기를 보여주지 않고 다시 시도로 연다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','[\"기록\"]',1,'[]',NULL)",
  );
  await render();
  vi.spyOn(db, 'getFirstAsync').mockRejectedValueOnce(new Error('disk'));
  await click('주간 회고 열기');
  expect(container.textContent).toContain('회고를 불러오지 못했어요.');
  expect(container.textContent).not.toContain('회고 지우기');
  await click('다시 시도');
  expect(container.textContent).toContain('입력기록');
});

test('손상된 회고 지우기에 실패하면 행을 유지하고 다시 지울 수 있다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','{}',1,'[]',NULL)",
  );
  await render();
  await click('주간 회고 열기');
  await click('회고 지우기');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('지우기');
  expect(await row()).not.toBeNull();
  await click('지우기');
  expect(await row()).toBeNull();
});

test('지난 회고 목록은 손상된 항목만 따로 표시하고 상세에서 지우면 목록에서 빠진다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-14','[\"정상 기록\"]',1,'[]',NULL)",
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-07','[1]',1,'[]',NULL)",
  );
  const damagedItem = '저장된 내용이 손상돼 읽을 수 없어요.';
  await render();
  expect(container.textContent).toContain('정상 기록');
  expect(container.textContent).toContain(damagedItem);
  const item = [...container.querySelectorAll('button')].find((b) =>
    b.textContent.includes(damagedItem),
  );
  await act(async () => item.click());
  expect(container.textContent).toContain(damagedReview);
  await click('회고 지우기');
  await click('지우기');
  expect(container.textContent).not.toContain(damagedReview);
  expect(container.textContent).not.toContain(damagedItem);
  expect(container.textContent).toContain('정상 기록');
});

test('지난 회고를 다시 불러오다 실패하면 이전 목록을 남기지 않는다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-14','[\"정상 기록\"]',1,'[]',NULL)",
  );
  await render();
  expect(container.textContent).toContain('정상 기록');
  vi.spyOn(db, 'getAllAsync').mockRejectedValueOnce(new Error('disk'));
  await revisit();
  expect(container.textContent).not.toContain('정상 기록');
  await click('지난 회고 다시 불러오기');
  expect(container.textContent).toContain('정상 기록');
});

test('주간 요약이 손상돼도 월간 회고는 열리고 손상된 주를 빼고 안내한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','{}',1,'[]',NULL)",
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-14','[\"정상 요약\"]',1,'[]',NULL)",
  );
  await render();
  await click('월간 회고 열기');
  const detail = container.textContent.split('회고 목록으로 돌아가기')[1];
  expect(detail).toContain('정상 요약');
  expect(detail).toContain('읽을 수 없는 주간 회고 1개는 빼고 보여줘요.');
  await click('입력');
  await click('임시 저장');
  expect(await rows()).toEqual([
    {
      owner: 'me',
      cycle: 'month',
      period: '2026-12-01',
      answers: '["새 답변"]',
    },
    {
      owner: 'me',
      cycle: 'week',
      period: '2026-12-14',
      answers: '["정상 요약"]',
    },
    { owner: 'me', cycle: 'week', period: '2026-12-21', answers: '{}' },
  ]);
});

test('편집본을 지키는 중 주간 요약이 손상되면 그 주만 빼고 월간 입력은 저장한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21',?,1,'[]',NULL)",
    '["이전 요약"]',
  );
  await render();
  await click('월간 회고 열기');
  // 뒤쪽 지난 회고 목록을 제외하고 월간 상세 화면만 확인한다.
  const detail = () => container.textContent.split('회고 목록으로 돌아가기')[1];
  expect(detail()).toContain('이전 요약');
  await click('입력');
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('임시 저장');
  await db.runAsync("UPDATE reviews SET answers = '[1]'");
  await revisit();
  expect(container.textContent).toContain('입력새 답변');
  expect(detail()).not.toContain('이전 요약');
  expect(detail()).toContain('읽을 수 없는 주간 회고 1개는 빼고 보여줘요.');
  await click('임시 저장');
  expect(
    await db.getAllAsync('SELECT cycle, answers FROM reviews ORDER BY cycle'),
  ).toEqual([
    { cycle: 'month', answers: '["새 답변"]' },
    { cycle: 'week', answers: '[1]' },
  ]);
});

test('완료된 연간 회고의 평가가 손상되면 수정 대신 지우기만 허용한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[\"완료 답변\"]',1,'{}',NULL)",
  );
  const before = await row();
  const writes = vi.spyOn(db, 'runAsync');
  await render();
  await click('2026년 연간 회고 열기');
  expect(container.textContent).toContain(damagedReview);
  expect(container.textContent).not.toContain('삭제 요청');
  expect(container.textContent).not.toContain('수정');
  await expectUntouched(before, writes);
  await click('회고 지우기');
  await click('지우기');
  expect(await row()).toBeNull();
});

test('평가는 정상이고 목표만 손상된 완료 연간 회고도 지운 뒤 목표 손상을 안내한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[\"완료 답변\"]',1,?,NULL)",
    JSON.stringify([sampleAssessment({ note: '평가' })]),
  );
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'me',
    2026,
    '{"goals":{}}',
  );
  await render();
  await click('2026년 연간 회고 열기');
  expect(container.textContent).toContain('입력완료 답변');
  const writes = vi.spyOn(db, 'runAsync');
  await click('삭제 요청');
  await click('삭제');
  expect(await row()).toBeNull();
  expect(writes).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain(damagedGoals);
});

test('손상된 보관함에서 계정을 바꾸면 새 계정의 완료된 월간 회고가 열린다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','month','2026-12-01',?,1,'[]',NULL)",
    '[null,"이전 계정 답변"]',
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21','null',1,'[]',NULL)",
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('other','month','2026-12-01',?,1,'[]',NULL)",
    '[null,"정상 답변"]',
  );
  const damagedItem = '저장된 내용이 손상돼 읽을 수 없어요.';
  await render();
  expect(container.textContent).toContain('이전 계정 답변');
  expect(container.textContent).toContain(damagedItem);
  expect(container.textContent).not.toContain('지난 회고 다시 불러오기');
  expect(container.textContent).not.toContain('정상 답변');

  account = 'other';
  await render();
  expect(container.textContent).not.toContain('이전 계정 답변');
  expect(container.textContent).not.toContain(damagedItem);
  expect(container.textContent).toContain('정상 답변');
  await click('월간 회고 열기');
  expect(container.textContent).toContain('입력정상 답변');
});
test('부분 작성한 연간 회고를 이어 쓰면 건너뛴 질문과 기존 답변이 유지된다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01',?,0,'[]','question:2')",
    '[null,"기존"]',
  );
  await render();
  await click('2026년 연간 회고 열기');
  await click('입력');
  await tick(400);
  const saved = await row();
  expect(saved).toMatchObject({ done: 0, draft_step: 'question:2' });
  expect(JSON.parse(saved.answers)).toEqual([null, '기존', '새 답변']);
});

test('일기 조회 중 저장 데이터 오류가 나면 정상 회고 지우기를 제공하지 않는다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','week','2026-12-21',?,1,'[]',NULL)",
    '["정상 회고"]',
  );
  range.mockRejectedValueOnce(new StoredDataError('entries.photos', '$'));
  await render();
  await click('주간 회고 열기');
  expect(container.textContent).toContain('회고를 불러오지 못했어요.');
  expect(container.textContent).not.toContain('회고 지우기');
  await click('다시 시도');
  expect(container.textContent).toContain('입력정상 회고');
});

test('연간 회고 삭제 후 목표 재조회 실패 시 삭제를 반복하지 않고 다시 읽는다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01',?,1,'[]',NULL)",
    '["완료"]',
  );
  await render();
  await click('2026년 연간 회고 열기');
  await click('삭제 요청');
  const writes = vi.spyOn(db, 'runAsync');
  const read = db.getFirstAsync;
  const reads = vi
    .spyOn(db, 'getFirstAsync')
    .mockImplementation(async (sql, ...args) => {
      if (sql.includes('FROM yearly_goals')) throw new Error('disk');
      return read(sql, ...args);
    });
  await click('삭제');
  reads.mockRestore();
  expect(await row()).toBeNull();
  expect(container.textContent).toContain('회고를 불러오지 못했어요.');
  expect(container.textContent).not.toContain('삭제하지 못했어요');
  await click('다시 시도');
  expect(container.textContent).toContain('입력');
  expect(writes).toHaveBeenCalledTimes(1);
});

test('손상 회고도 기간 종료일 순서에 맞춰 정상 회고 사이에 표시한다', async () => {
  for (const [date, answers] of [
    ['2026-12-07', '["오래된 기록"]'],
    ['2026-12-21', '["최근 기록"]'],
    ['2026-12-14', 'null'],
  ]) {
    await db.runAsync(
      "INSERT INTO reviews VALUES ('me','week',?,?,1,'[]',NULL)",
      date,
      answers,
    );
  }
  await render();
  expect(container.textContent).toMatch(
    /최근 기록.*저장된 내용이 손상돼 읽을 수 없어요.*오래된 기록/,
  );
});

test.each(['주간', '월간'])(
  '%s 상세에서만 Android 뒤로가기를 처리하고 목록으로 돌아간다',
  async (cycle) => {
    await render();
    expect(backHandlers.size).toBe(0);
    await click(cycle + ' 회고 열기');
    expect(container.textContent).toContain('회고 목록으로 돌아가기');
    focused = false;
    await render();
    expect(backHandlers.size).toBe(0);
    focused = true;
    await render();
    expect(backHandlers.size).toBe(1);
    const [back] = backHandlers;
    await act(async () => {
      expect(back()).toBe(true);
    });
    expect(container.textContent).not.toContain('회고 목록으로 돌아가기');
    expect(container.textContent).toContain(cycle + ' 회고 열기');
    expect(backHandlers.size).toBe(0);
  },
);

test('연간 평가에서 현재 목표만 표시하고 이전 질문으로 돌아갈 때 단계를 저장한다', async () => {
  const goals = ['a', 'b'].map((id) =>
    sampleGoal({ id, title: id, originalTitle: id }),
  );
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'me',
    2026,
    JSON.stringify({ goals, checkIn: null }),
  );
  const assessments = goals.map((goal) =>
    sampleAssessment({ ...goal, note: '평가' + goal.id }),
  );
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01','[]',0,?,'question:2')",
    JSON.stringify(assessments),
  );
  await render();
  await click('2026년 연간 회고 열기');
  await click('다음');
  expect(container.textContent).toContain('평가a');
  expect(container.textContent).not.toContain('평가b');
  await click('다음');
  expect(container.textContent).toContain('평가b');
  expect(container.textContent).not.toContain('평가a');
  await click('이전');
  expect((await row()).draft_step).toBe('goal:a');
  expect(container.textContent).toContain('평가a');
  await click('이전');
  expect((await row()).draft_step).toBe('question:2');
  expect(container.textContent).toContain('Q3.');
});

test('완료 연간 회고는 빈 질문과 빈 섹션을 숨기고 수정 시 다시 표시한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','year','2026-01-01',?,1,'[]',NULL)",
    JSON.stringify([null, '답변', '   ']),
  );
  await render();
  await click('2026년 연간 회고 열기');
  expect(answerNodes().map((node) => node.textContent)).toEqual(['입력답변']);
  expect(container.textContent).not.toContain('다가올 한 해를 바라보며');
  await click('수정');
  expect(answerNodes()).toHaveLength(9);
  expect(container.textContent).toContain('다가올 한 해를 바라보며');
});

test('연간 완료 재시도 중에는 이전, 완료, 재시도 버튼을 모두 비활성화한다', async () => {
  await annual(true);
  vi.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk'));
  await click('회고 완료');
  const pending = Promise.withResolvers();
  connection.mockReturnValueOnce(pending.promise);
  await click('다시 시도');
  for (const label of ['이전', '회고 완료', '다시 시도']) {
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === label,
    );
    expect(button?.disabled, label).toBe(true);
  }
  await act(async () => pending.resolve());
  expect((await row()).done).toBe(1);
});

test('월간 수정 중 참조 데이터가 손상돼도 편집본과 취소 원본을 유지한다', async () => {
  await db.runAsync(
    "INSERT INTO reviews VALUES ('me','month','2026-12-01',?,1,'[]',NULL)",
    '["원본"]',
  );
  await render();
  await click('월간 회고 열기');
  await click('수정');
  await click('입력원본');
  range.mockRejectedValueOnce(new StoredDataError('entries.photos', '$'));
  await revisit();
  expect(container.textContent).toContain('관련 기록을 불러오지 못했어요.');
  expect(container.textContent).toContain('입력새 답변');
  expect(container.textContent).not.toContain('회고 지우기');
  await click('취소');
  expect(container.textContent).toContain('입력원본');
});

test('1월에 두 해의 목표가 손상된 경우 회고에서 목표 화면으로 이동해 연도별로 복구한다', async () => {
  today = '2027-01-01';
  push.mockClear();
  for (const year of [2026, 2027]) {
    await db.runAsync(
      'INSERT INTO yearly_goals VALUES (?,?,?)',
      account,
      year,
      'null',
    );
  }
  await render();
  await click('2026년 연간 회고 열기');
  await click('목표 화면으로');
  expect(push).toHaveBeenCalledWith({
    pathname: '/yearly-goals',
    params: { year: '2026' },
  });
  await act(async () => {
    root.render(<YearlyGoals />);
  });
  expect(container.textContent).toContain('저장된 목표가 손상돼 열 수 없어요.');
  await click('목표 지우기');
  expect(container.textContent).toContain('손상된 2027년 목표를 지울까요?');
  await click('취소');
  expect(await db.getAllAsync('SELECT year FROM yearly_goals')).toHaveLength(2);
  await click('목표 지우기');
  await click('지우기');
  expect(await db.getAllAsync('SELECT year FROM yearly_goals')).toEqual([
    { year: 2026 },
  ]);
  await click('지난 목표');
  await click('2026년 목표 지우기');
  expect(container.textContent).toContain('손상된 2026년 목표를 지울까요?');
  await click('지우기');
  expect(await db.getAllAsync('SELECT year FROM yearly_goals')).toEqual([]);
  await render();
  await click('2026년 연간 회고 열기');
  expect(container.textContent).toContain('Q1.');
});
