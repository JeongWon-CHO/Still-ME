export type Goal = {
  id: string;
  title: string;
  originalTitle: string;
  dropped: boolean;
};

export type GoalAssessment = Goal & {
  percent: number | null;
  note: string;
  needsReassessment: boolean;
};

export const GOAL_TITLE_LIMIT = 80;
export const PERCENT_STEP = 5;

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

export function snapPercent(value: number) {
  return Math.max(
    0,
    Math.min(100, Math.round(value / PERCENT_STEP) * PERCENT_STEP),
  );
}

export function restoreGoalAssessments(
  goals: Goal[],
  saved: GoalAssessment[],
): GoalAssessment[] {
  const byId = new Map(saved.map((item) => [item.id, item]));
  return goals.map((goal) => {
    const previous = byId.get(goal.id);
    const changed = previous !== undefined && previous.title !== goal.title;
    return {
      ...goal,
      percent: changed ? null : (previous?.percent ?? null),
      note: previous?.note ?? '',
      needsReassessment:
        (previous?.needsReassessment ?? false) ||
        (changed && previous.percent !== null),
    };
  });
}
