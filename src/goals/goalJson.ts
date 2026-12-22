import {
  array,
  boolean,
  fail,
  finiteNumber,
  nullable,
  parseStoredJson,
  record,
  string,
} from '../storedJson';
import type { GoalYear } from './storage';
import type { Goal, GoalAssessment, GoalCriterion } from './rules';

const outcomes = new Set(['achieved', 'partial', 'missed']);

function criterion(value: unknown, path: string): GoalCriterion {
  const item = record(value, path);
  switch (item.kind) {
    case 'once':
      break;
    case 'count':
      finiteNumber(item.target, `${path}.target`);
      string(item.unit, `${path}.unit`);
      break;
    case 'weekly':
      finiteNumber(item.target, `${path}.target`);
      break;
    default:
      fail(`${path}.kind`);
  }
  return item as GoalCriterion;
}

function goal(value: unknown, path: string): Goal {
  const item = record(value, path);
  string(item.id, `${path}.id`);
  string(item.title, `${path}.title`);
  string(item.originalTitle, `${path}.originalTitle`);
  boolean(item.dropped, `${path}.dropped`);
  if ('criterion' in item) criterion(item.criterion, `${path}.criterion`);
  return item as Goal;
}

function assessment(value: unknown, path: string): GoalAssessment {
  const item = goal(value, path) as Record<string, unknown>;
  const percent = nullable(finiteNumber)(item.percent, `${path}.percent`);
  if (percent !== null && (percent < 0 || percent > 100)) {
    fail(`${path}.percent`);
  }
  string(item.note, `${path}.note`);
  boolean(item.needsReassessment, `${path}.needsReassessment`);
  if ('actualCount' in item) {
    nullable(finiteNumber)(item.actualCount, `${path}.actualCount`);
  }
  if ('outcome' in item && !outcomes.has(item.outcome as string)) {
    fail(`${path}.outcome`);
  }
  return item as GoalAssessment;
}

function goalYear(value: unknown, path: string): GoalYear {
  const item = record(value, path);
  array(goal)(item.goals, `${path}.goals`);
  nullable((checkIn, checkInPath) => {
    const entry = record(checkIn, checkInPath);
    string(entry.date, `${checkInPath}.date`);
    string(entry.note, `${checkInPath}.note`);
    return entry;
  })(item.checkIn, `${path}.checkIn`);
  return item as GoalYear;
}

export const parseGoalAssessments = (raw: string) =>
  parseStoredJson('reviews.goal_assessments', raw, array(assessment));

export const parseGoalYear = (raw: string) =>
  parseStoredJson('yearly_goals.data', raw, goalYear);
