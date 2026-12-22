import { beforeEach, afterEach, test, expect, vi } from 'vitest';
import { reviewDb, sampleAssessment } from './reviewDb.mjs';
import {
  loadReview,
  saveReview,
  deleteReview,
  saveAnnualReview,
  loadWeeklySummaries,
  loadCompletedReviews,
} from '../../src/review/storage';
import { StoredDataError } from '../../src/storedJson';

let db;
vi.mock('../../src/store', () => ({ getDatabase: async () => db }));
beforeEach(() => {
  db = reviewDb();
});
afterEach(() => db.close());

const year = '2026-01-01';
test('연간 답변과 평가, 작성 단계는 같은 행에서 한 번에 복원한다', async () => {
  const read = vi.spyOn(db, 'getFirstAsync');
  const assessments = [sampleAssessment({ note: '목표' })];
  await saveAnnualReview(
    'me',
    year,
    ['첫 답변', null, '끝'],
    assessments,
    'goal:g',
  );
  expect(await loadReview('me', 'year', year)).toEqual({
    done: false,
    answers: ['첫 답변', null, '끝'],
    assessments,
    draftStep: 'goal:g',
  });
  expect(read).toHaveBeenCalledTimes(1);
});
test('완료 후 도착한 임시 저장은 무시하고 명시적인 수정은 허용한다', async () => {
  const save = (answer, page) =>
    saveAnnualReview(
      'me',
      year,
      [answer],
      [sampleAssessment({ note: answer })],
      page,
    );
  await save('작성', 'question:0');
  await save('완료', null);
  await save('늦은 저장', 'question:2');
  expect(await loadReview('me', 'year', year)).toEqual({
    done: true,
    answers: ['완료'],
    assessments: [sampleAssessment({ note: '완료' })],
    draftStep: null,
  });
  await save('수정', null);
  expect((await loadReview('me', 'year', year)).answers).toEqual(['수정']);
});
test('주간 요약은 월 시작을 포함하고 다음 달 시작을 제외하며 최신순으로 첫 답변을 반환한다', async () => {
  for (const period of [
    '2026-05-25',
    '2026-06-01',
    '2026-06-29',
    '2026-07-01',
  ]) {
    await saveReview('me', 'week', period, [period, '두 번째'], true);
  }
  await saveReview('other', 'week', '2026-06-01', ['비공개'], true);
  await saveReview('me', 'month', '2026-06-01', ['월간'], true);
  expect(await loadWeeklySummaries('me', '2026-06-01', '2026-07-01')).toEqual({
    summaries: ['2026-06-29', '2026-06-01'].map((period) => ({
      period,
      answer: period,
    })),
    damaged: 0,
  });
});
test('완료 목록과 삭제는 계정, 기간, 주기를 구분한다', async () => {
  await saveReview('me', 'week', year, ['삭제'], true);
  await saveReview('me', 'month', year, ['임시'], false);
  await saveReview('me', 'week', '2026-01-08', ['유지'], true);
  await saveReview('other', 'week', year, ['다른 계정'], true);
  await deleteReview('me', 'week', year);
  expect(await loadReview('me', 'week', year)).toBeNull();
  expect(await loadCompletedReviews('me')).toEqual([
    { cycle: 'week', period: '2026-01-08', damaged: false, answers: ['유지'] },
  ]);
  expect((await loadReview('me', 'month', year)).answers).toEqual(['임시']);
  expect((await loadReview('other', 'week', year)).answers).toEqual([
    '다른 계정',
  ]);
});
test('손상된 답변을 빈 회고로 취급하지 않는다', async () => {
  await db.runAsync(
    "INSERT INTO reviews(owner,cycle,period,answers,done) VALUES ('me','week',?,'[',1)",
    year,
  );
  const error = await loadReview('me', 'week', year).catch((e) => e);
  expect(error).toBeInstanceOf(StoredDataError);
  expect(error.cause).toBeInstanceOf(SyntaxError);
  expect(await loadCompletedReviews('me')).toEqual([
    { cycle: 'week', period: year, damaged: true },
  ]);
});
