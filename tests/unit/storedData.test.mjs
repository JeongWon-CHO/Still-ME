import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { reviewDb, sampleAssessment, sampleGoal } from './reviewDb.mjs';
import {
  loadCompletedReviews,
  loadReview,
  loadWeeklySummaries,
} from '../../src/review/storage';
import {
  deleteGoalYear,
  loadGoalYear,
  loadPastGoalYears,
} from '../../src/goals/storage';
import { StoredDataError } from '../../src/storedJson';

let db;
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
beforeEach(() => {
  db = reviewDb();
});
afterEach(() => db.close());

const week = '2026-06-01';
const year = '2026-01-01';
const insertReview = (cycle, period, answers, assessments = '[]', done = 1) =>
  db.runAsync(
    'INSERT INTO reviews VALUES (?,?,?,?,?,?,NULL)',
    'me',
    cycle,
    period,
    answers,
    done,
    assessments,
  );
const insertGoals = (year, data) =>
  db.runAsync('INSERT INTO yearly_goals VALUES (?,?,?)', 'me', year, data);

async function storedError(promise) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(StoredDataError);
  return error;
}

test('건너뛴 연간 답변의 null과 빈 배열은 정상 데이터로 복원한다', async () => {
  await insertReview('week', week, '[]');
  await insertReview('year', year, '["첫 답변",null,"끝"]');
  expect((await loadReview('me', 'week', week)).answers).toEqual([]);
  expect((await loadReview('me', 'year', year)).answers).toEqual([
    '첫 답변',
    null,
    '끝',
  ]);
  expect(await loadWeeklySummaries('me', week, '2026-07-01')).toEqual({
    summaries: [{ period: week, answer: undefined }],
    damaged: 0,
  });
});

test.each([
  ['객체', '{}', ''],
  ['문자열', '"답변"', ''],
  ['null', 'null', ''],
  ['숫자 답변', '["답변",1]', '[1]'],
  ['중첩 배열', '[["답변"]]', '[0]'],
])(
  '답변이 %s이면 상세 조회는 거부하고 목록은 손상으로 표시한다',
  async (_, answers, path) => {
    await insertReview('week', week, answers);
    const error = await storedError(loadReview('me', 'week', week));
    expect(error).toMatchObject({
      column: 'reviews.answers',
      path,
    });
    expect(await loadWeeklySummaries('me', week, '2026-07-01')).toEqual({
      summaries: [],
      damaged: 1,
    });
    expect(await loadCompletedReviews('me')).toEqual([
      { cycle: 'week', period: week, damaged: true },
    ]);
  },
);

test('목록 조회는 손상된 행만 표시하고 정상 행은 그대로 읽는다', async () => {
  await insertReview('week', week, '["정상"]');
  await insertReview('week', '2026-06-08', '{"0":"손상"}');
  await insertReview('week', '2026-06-15', '["임시"]', '[]', 0);
  expect(await loadCompletedReviews('me')).toEqual([
    { cycle: 'week', period: week, damaged: false, answers: ['정상'] },
    { cycle: 'week', period: '2026-06-08', damaged: true },
  ]);
  expect(await loadWeeklySummaries('me', week, '2026-07-01')).toEqual({
    summaries: [
      { period: '2026-06-15', answer: '임시' },
      { period: week, answer: '정상' },
    ],
    damaged: 1,
  });
});

test.each([
  ['배열이 아닌', {}, ''],
  ['필수 필드 누락', [{ id: 'g', note: '평가' }], '[0].title'],
  ['범위를 벗어난 달성률', [sampleAssessment({ percent: 120 })], '[0].percent'],
  ['숫자가 아닌 달성률', [sampleAssessment({ percent: '50' })], '[0].percent'],
  ['알 수 없는 결과', [sampleAssessment({ outcome: 'done' })], '[0].outcome'],
  [
    '알 수 없는 기준',
    [sampleAssessment({ criterion: { kind: 'daily' } })],
    '[0].criterion.kind',
  ],
  [
    '횟수 기준의 단위 누락',
    [sampleAssessment({ criterion: { kind: 'count', target: 3 } })],
    '[0].criterion.unit',
  ],
  [
    '문자열 실제 횟수',
    [sampleAssessment({ actualCount: '3' })],
    '[0].actualCount',
  ],
])('연간 목표 평가는 %s 데이터를 거부한다', async (_, assessments, path) => {
  await insertReview('year', year, '[]', JSON.stringify(assessments));
  const error = await storedError(loadReview('me', 'year', year));
  expect(error).toMatchObject({ column: 'reviews.goal_assessments', path });
});

test('연간 목표 평가는 선택 필드를 포함해 그대로 복원한다', async () => {
  const assessments = [
    sampleAssessment({
      criterion: { kind: 'count', target: 12, unit: '권' },
      percent: 50,
      actualCount: 6,
      outcome: 'partial',
      note: '절반',
    }),
    sampleAssessment({ id: 'h', criterion: undefined, actualCount: null }),
  ];
  await insertReview('year', year, '[]', JSON.stringify(assessments));
  expect((await loadReview('me', 'year', year)).assessments).toEqual(
    JSON.parse(JSON.stringify(assessments)),
  );
});

test('주간·월간 회고는 목표 평가 열을 읽지 않는다', async () => {
  await insertReview('week', week, '["답변"]', '{}');
  expect((await loadReview('me', 'week', week)).assessments).toEqual([]);
});

test('오류 메시지에 사용자가 작성한 내용을 담지 않는다', async () => {
  await insertReview('year', year, '["비밀 답변", 3]');
  const error = await storedError(loadReview('me', 'year', year));
  expect(error.message).not.toContain('비밀');
  expect(error.message).toBe('Invalid stored data in reviews.answers at [1]');
});

test.each([
  ['목표 목록이 배열이 아닌', { goals: {}, checkIn: null }, '.goals'],
  ['중간 점검 누락', { goals: [] }, '.checkIn'],
  [
    '중간 점검 메모 누락',
    { goals: [], checkIn: { date: '2026-06-01' } },
    '.checkIn.note',
  ],
  [
    '포기 여부 누락',
    { goals: [sampleGoal({ dropped: undefined })], checkIn: null },
    '.goals[0].dropped',
  ],
])('올해의 목표는 %s 데이터를 거부한다', async (_, data, path) => {
  await insertGoals(2026, JSON.stringify(data));
  await insertGoals(2025, JSON.stringify(data));
  const error = await storedError(loadGoalYear('me', 2026));
  expect(error).toMatchObject({ column: 'yearly_goals.data', path });
  expect(await loadPastGoalYears('me', 2026)).toEqual([
    { year: 2025, damaged: true },
  ]);
});

test('손상된 목표를 지우면 그 해만 빈 목표로 돌아간다', async () => {
  const valid = JSON.stringify({ goals: [sampleGoal()], checkIn: null });
  await insertGoals(2026, '{"goals":{}}');
  await insertGoals(2025, valid);
  await db.runAsync(
    'INSERT INTO yearly_goals VALUES (?,?,?)',
    'other',
    2026,
    valid,
  );
  await deleteGoalYear('me', 2026);
  expect(await loadGoalYear('me', 2026)).toEqual({ goals: [], checkIn: null });
  expect((await loadGoalYear('me', 2025)).goals).toHaveLength(1);
  expect((await loadGoalYear('other', 2026)).goals).toHaveLength(1);
});

test('올해의 목표와 지난 목표를 검증한 뒤 복원한다', async () => {
  const data = {
    goals: [sampleGoal(), sampleGoal({ id: 'h', criterion: undefined })],
    checkIn: { date: '2026-06-30', note: '' },
  };
  await insertGoals(2026, JSON.stringify(data));
  await insertGoals(2025, JSON.stringify({ goals: [], checkIn: null }));
  await insertGoals(2024, JSON.stringify(data));
  const parsed = JSON.parse(JSON.stringify(data));
  expect(await loadGoalYear('me', 2026)).toEqual(parsed);
  expect(await loadPastGoalYears('me', 2026)).toEqual([
    { year: 2024, damaged: false, ...parsed },
  ]);
});
