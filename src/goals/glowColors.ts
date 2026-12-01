import { sameGoalCriterion, type Goal } from './rules';

const colors = [
  [118, 133, 240],
  [153, 117, 234],
  [220, 123, 204],
  [241, 144, 158],
  [232, 158, 100],
  [101, 190, 161],
  [98, 177, 219],
];

function rgb(red: number, green: number, blue: number) {
  return `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`;
}

function goalColor(id: string) {
  let hash = 0;
  for (const character of id) {
    hash = Math.imul(hash, 31) + character.charCodeAt(0);
  }
  const position = ((hash >>> 0) / 2 ** 32) * colors.length;
  const index = Math.floor(position);
  const amount = position - index;
  const next = colors[(index + 1) % colors.length];
  return colors[index].map(
    (channel, i) => channel + (next[i] - channel) * amount,
  );
}

export type GlowPalette = { primary: string; secondary: string };

export function goalPalette(goals: Goal[]): GlowPalette {
  const active = goals.filter((goal) => !goal.dropped);
  const latest = active.at(-1);
  if (!latest) return { primary: '#C0BFF0', secondary: '#D5C5E8' };

  const [red, green, blue] = goalColor(latest.id);
  const older = active.slice(0, -1);
  const total = [0, 0, 0];
  for (const goal of older) {
    const color = goalColor(goal.id);
    for (let channel = 0; channel < total.length; channel++) {
      total[channel] += color[channel];
    }
  }
  return {
    primary: rgb(red, green, blue),
    secondary: older.length
      ? rgb(
          total[0] / older.length,
          total[1] / older.length,
          total[2] / older.length,
        )
      : '#8E83EE',
  };
}

export type GlowChange = { kind: 'add' | 'remove' | 'edit'; color: string };

export function goalGlowChange(
  before: Goal[],
  after: Goal[],
): GlowChange | undefined {
  const previous = new Map(before.map((goal) => [goal.id, goal]));
  for (const goal of after) {
    const old = previous.get(goal.id);
    previous.delete(goal.id);
    const [red, green, blue] = goalColor(goal.id);
    const color = rgb(red, green, blue);
    if (!old || (old.dropped && !goal.dropped)) return { kind: 'add', color };
    if (old.dropped !== goal.dropped) return { kind: 'remove', color };
    if (
      old.title !== goal.title ||
      !sameGoalCriterion(old.criterion, goal.criterion)
    ) {
      return { kind: 'edit', color };
    }
  }
  const removed = previous.values().next().value;
  if (!removed) return undefined;
  const [red, green, blue] = goalColor(removed.id);
  return { kind: 'remove', color: rgb(red, green, blue) };
}
