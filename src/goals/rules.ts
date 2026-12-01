export type GoalCriterion =
  | { kind: 'once' }
  | { kind: 'count'; target: number; unit: string }
  | { kind: 'weekly'; target: number };

export type Goal = {
  id: string;
  title: string;
  originalTitle: string;
  dropped: boolean;
  criterion?: GoalCriterion;
};

export type GoalOutcome = 'achieved' | 'partial' | 'missed';

export type GoalAssessment = Goal & {
  percent: number | null;
  note: string;
  needsReassessment: boolean;
  actualCount?: number | null;
  outcome?: GoalOutcome;
};

export const GOAL_TITLE_LIMIT = 80;
export const PERCENT_STEP = 5;
export const PARTIAL_MIN = PERCENT_STEP;
export const PARTIAL_MAX = 100 - PERCENT_STEP;
export const GOAL_COUNT_DIGITS = 6;

export function sameGoalCriterion(a?: GoalCriterion, b?: GoalCriterion) {
  if (a?.kind !== b?.kind) return false;
  if (a?.kind === 'count' && b?.kind === 'count') {
    return a.target === b.target && a.unit === b.unit;
  }
  if (a?.kind === 'weekly' && b?.kind === 'weekly') {
    return a.target === b.target;
  }
  return true;
}

export function goalCriterionLabel(criterion: GoalCriterion) {
  switch (criterion.kind) {
    case 'once':
      return '한 번 해보기';
    case 'count':
      return `목표 ${criterion.target}${criterion.unit}`;
    case 'weekly':
      return `매주 ${criterion.target}회`;
  }
}

export function goalCountResult(value: string, target: number) {
  const digits = value.replace(/\D/g, '').slice(0, GOAL_COUNT_DIGITS);
  if (!digits) return { actualCount: null, percent: null };
  const actualCount = Number(digits);
  return {
    actualCount,
    percent: Math.min(100, Math.round((actualCount / target) * 100)),
  };
}

export function goalSeason(today: Date) {
  const month = today.getMonth();
  const year = today.getFullYear();
  return {
    inReview: month < 2,
    midyear: month >= 5 && month <= 10,
    title:
      month === 0 || month === 11 ? `${year}년 올해의 목표` : '올해의 목표',
  };
}

export function snapPartialPercent(value: number) {
  return Math.max(
    PARTIAL_MIN,
    Math.min(PARTIAL_MAX, Math.round(value / PERCENT_STEP) * PERCENT_STEP),
  );
}

export function goalOutcome({ outcome, percent }: GoalAssessment) {
  if (outcome || percent === null) return outcome;
  if (percent === 100) return 'achieved';
  if (percent === 0) return 'missed';
  return 'partial';
}

export function restoreGoalAssessments(
  goals: Goal[],
  saved: GoalAssessment[],
): GoalAssessment[] {
  const byId = new Map(saved.map((item) => [item.id, item]));
  return goals.map((goal) => {
    const previous = byId.get(goal.id);
    const changed =
      previous !== undefined &&
      (previous.title !== goal.title ||
        !sameGoalCriterion(previous.criterion, goal.criterion));
    return {
      ...goal,
      percent: changed ? null : (previous?.percent ?? null),
      actualCount: changed ? null : (previous?.actualCount ?? null),
      outcome: changed ? undefined : previous?.outcome,
      note: previous?.note ?? '',
      needsReassessment:
        (previous?.needsReassessment ?? false) ||
        (changed &&
          (previous.percent !== null || previous.outcome !== undefined)),
    };
  });
}
