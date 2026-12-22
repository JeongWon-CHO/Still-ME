import type { Cycle } from '../dates';
import { parseGoalAssessments } from '../goals/goalJson';
import type { GoalAssessment } from '../goals/rules';
import { getDatabase } from '../store';
import {
  array,
  nullable,
  parseStoredJson,
  readOrDamaged,
  string,
} from '../storedJson';
import type { AnnualPageId } from './annualSteps';

export type ReviewAnswers = (string | null)[];

// 연간 답변은 건너뛴 칸이 null로 저장된다.
const parseAnswers = (raw: string): ReviewAnswers =>
  parseStoredJson('reviews.answers', raw, array(nullable(string)));

type ReviewRow = {
  cycle: Cycle;
  period: string;
  answers: string;
  done: number;
  draft_step: string | null;
  goal_assessments: string;
};

// 일기 범위 조회를 시작하기 전에 로컬 DB 초기화 실패를 확인한다.
export async function ensureReviewStorageReady() {
  await getDatabase();
}

export async function loadReview(owner: string, cycle: Cycle, period: string) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ReviewRow>(
    'SELECT * FROM reviews WHERE owner = ? AND cycle = ? AND period = ?',
    owner,
    cycle,
    period,
  );
  if (!row) return null;
  return {
    answers: parseAnswers(row.answers),
    done: Boolean(row.done),
    draftStep: row.draft_step,
    assessments:
      cycle === 'year' && row.goal_assessments
        ? parseGoalAssessments(row.goal_assessments)
        : [],
  };
}

export async function loadWeeklySummaries(
  owner: string,
  start: string,
  end: string,
) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Pick<ReviewRow, 'period' | 'answers'>>(
    "SELECT period, answers FROM reviews WHERE owner = ? AND cycle = 'week' AND period >= ? AND period < ? ORDER BY period DESC",
    owner,
    start,
    end,
  );
  // 주간 요약은 참고 자료라 손상된 주는 빼고 개수만 알린다.
  const summaries: { period: string; answer: string | null | undefined }[] = [];
  let damaged = 0;
  for (const { period, answers } of rows) {
    const result = readOrDamaged(() => parseAnswers(answers));
    if (result.damaged) damaged += 1;
    else summaries.push({ period, answer: result.value[0] });
  }
  return { summaries, damaged };
}

export async function loadCompletedReviews(owner: string) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<
    Pick<ReviewRow, 'cycle' | 'period' | 'answers'>
  >(
    'SELECT cycle, period, answers FROM reviews WHERE owner = ? AND done = 1',
    owner,
  );
  return rows.map(({ cycle, period, answers }) => {
    const result = readOrDamaged(() => parseAnswers(answers));
    return result.damaged
      ? { cycle, period, damaged: true as const }
      : { cycle, period, damaged: false as const, answers: result.value };
  });
}

export async function saveReview(
  owner: string,
  cycle: 'week' | 'month',
  period: string,
  answers: ReviewAnswers,
  complete: boolean,
) {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO reviews (owner, cycle, period, answers, done) VALUES (?, ?, ?, ?, ?)',
    owner,
    cycle,
    period,
    JSON.stringify(answers),
    complete ? 1 : 0,
  );
}

export async function deleteReview(
  owner: string,
  cycle: Cycle,
  period: string,
) {
  const db = await getDatabase();
  await db.runAsync(
    'DELETE FROM reviews WHERE owner = ? AND cycle = ? AND period = ?',
    owner,
    cycle,
    period,
  );
}

export async function saveAnnualReview(
  owner: string,
  period: string,
  answers: ReviewAnswers,
  assessments: GoalAssessment[],
  draftStep: AnnualPageId | null,
) {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO reviews (owner, cycle, period, answers, done, goal_assessments, draft_step)
     VALUES (?, 'year', ?, ?, ?, ?, ?)
     ON CONFLICT (owner, cycle, period) DO UPDATE SET
       answers = excluded.answers,
       done = excluded.done,
       goal_assessments = excluded.goal_assessments,
       draft_step = excluded.draft_step
     WHERE reviews.done = 0 OR excluded.done = 1`,
    owner,
    period,
    JSON.stringify(answers),
    draftStep === null ? 1 : 0,
    JSON.stringify(assessments),
    draftStep,
  );
}
