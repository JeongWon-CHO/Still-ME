import { getDatabase } from '../store';
import { readOrDamaged } from '../storedJson';
import { parseGoalYear } from './goalJson';
import type { Goal } from './rules';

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
  return row ? parseGoalYear(row.data) : { goals: [], checkIn: null };
}

export type PastGoalYear =
  | { year: number; damaged: true }
  | ({ year: number; damaged: false } & GoalYear);

export async function loadPastGoalYears(owner: string, year: number) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ year: number; data: string }>(
    'SELECT year, data FROM yearly_goals WHERE owner = ? AND year < ? ORDER BY year DESC',
    owner,
    year,
  );
  return rows.flatMap(({ year, data }): PastGoalYear[] => {
    const result = readOrDamaged(() => parseGoalYear(data));
    if (result.damaged) return [{ year, damaged: true }];
    const { goals, checkIn } = result.value;
    return goals.length || checkIn
      ? [{ year, damaged: false, goals, checkIn }]
      : [];
  });
}

// 손상된 목표를 지우면 그 해는 목표가 없는 상태로 돌아간다.
export async function deleteGoalYear(owner: string, year: number) {
  const db = await getDatabase();
  await db.runAsync(
    'DELETE FROM yearly_goals WHERE owner = ? AND year = ?',
    owner,
    year,
  );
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
