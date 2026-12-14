import type { AnnualPageId } from '../review/annualSteps';
import { getDatabase } from '../store';
import type { Goal, GoalAssessment } from './rules';

export type GoalYear = {
  goals: Goal[];
  checkIn: { date: string; note: string } | null;
};

export async function loadGoalYear(owner: string, year: number) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ data: string }>(
    'SELECT data FROM yearly_goals WHERE owner = ? AND year = ?',
    owner,
    year,
  );
  return row
    ? (JSON.parse(row.data) as GoalYear)
    : { goals: [], checkIn: null };
}

export async function loadPastGoalYears(owner: string, year: number) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ year: number; data: string }>(
    'SELECT year, data FROM yearly_goals WHERE owner = ? AND year < ? ORDER BY year DESC',
    owner,
    year,
  );
  return rows
    .map((row) => ({ year: row.year, ...(JSON.parse(row.data) as GoalYear) }))
    .filter(({ goals, checkIn }) => goals.length || checkIn);
}

export async function saveGoalYear(
  owner: string,
  year: number,
  data: GoalYear,
) {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO yearly_goals (owner, year, data) VALUES (?, ?, ?)
     ON CONFLICT (owner, year) DO UPDATE SET data = excluded.data`,
    owner,
    year,
    JSON.stringify(data),
  );
}

export async function loadSavedAssessments(owner: string, period: string) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ data: string }>(
    "SELECT goal_assessments AS data FROM reviews WHERE owner = ? AND cycle = 'year' AND period = ?",
    owner,
    period,
  );
  return row?.data ? (JSON.parse(row.data) as GoalAssessment[]) : [];
}

export async function saveAnnualReview(
  owner: string,
  period: string,
  answers: string[],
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
