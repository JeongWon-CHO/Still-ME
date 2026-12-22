import { getDatabase } from '../store';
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

export async function loadPastGoalYears(owner: string, year: number) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ year: number; data: string }>(
    'SELECT year, data FROM yearly_goals WHERE owner = ? AND year < ? ORDER BY year DESC',
    owner,
    year,
  );
  return rows
    .map((row) => ({ year: row.year, ...parseGoalYear(row.data) }))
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
