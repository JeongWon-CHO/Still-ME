import {
  ChevronDown,
  ChevronUp,
  Flag,
  Plus,
  Target,
} from 'lucide-react-native';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { Button, color, styles, Text, TextInput } from '../ui';
import {
  GOAL_COUNT_DIGITS,
  goalCountResult,
  goalCriterionLabel,
  goalOutcome,
  PARTIAL_MAX,
  PARTIAL_MIN,
  PERCENT_STEP,
  snapPartialPercent,
  type GoalAssessment,
  type GoalOutcome,
} from './rules';

const THUMB_RADIUS = 9;
const outcomeLabels: Record<GoalOutcome, string> = {
  achieved: '달성',
  partial: '일부 달성',
  missed: '미달성',
};
const partialRange = PARTIAL_MAX - PARTIAL_MIN;

function PercentSlider({
  goal,
  disabled,
  onChange,
}: {
  goal: GoalAssessment;
  disabled: boolean;
  onChange: (percent: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const usable = Math.max(width - THUMB_RADIUS * 2, 0);
  const { percent } = goal;
  const position =
    percent === null ? 50 : ((percent - PARTIAL_MIN) / partialRange) * 100;
  const update = (x: number) => {
    if (usable > 0 && !disabled) {
      onChange(
        snapPartialPercent(
          PARTIAL_MIN + ((x - THUMB_RADIUS) / usable) * partialRange,
        ),
      );
    }
  };
  const pan = usePanGesture({
    enabled: !disabled,
    runOnJS: true,
    maxPointers: 1,
    activeOffsetX: [-6, 6],
    failOffsetY: [-7, 7],
    onActivate: ({ x }) => update(x),
    onUpdate: ({ x }) => update(x),
  });
  const tap = useTapGesture({
    enabled: !disabled,
    runOnJS: true,
    maxDistance: 6,
    onActivate: ({ x }) => update(x),
  });
  const gesture = useCompetingGestures(pan, tap);

  return (
    <View>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${goal.title} 달성률`}
          accessibilityState={{ disabled }}
          accessibilityValue={
            percent === null
              ? {
                  min: PARTIAL_MIN,
                  max: PARTIAL_MAX,
                  text: '아직 입력하지 않은 달성률',
                }
              : {
                  min: PARTIAL_MIN,
                  max: PARTIAL_MAX,
                  now: percent,
                  text: `${percent}%`,
                }
          }
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (disabled) return;
            const step =
              nativeEvent.actionName === 'increment'
                ? PERCENT_STEP
                : -PERCENT_STEP;
            onChange(snapPartialPercent((percent ?? 50) + step));
          }}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={sliderStyles.target}
        >
          <View pointerEvents="none" style={sliderStyles.track}>
            {percent !== null && (
              <View style={[sliderStyles.fill, { width: `${position}%` }]} />
            )}
            <View
              style={[
                sliderStyles.thumb,
                { left: `${position}%` },
                percent === null && sliderStyles.emptyThumb,
              ]}
            />
          </View>
        </View>
      </GestureDetector>
      <View style={styles.row} accessible={false}>
        <Text style={styles.muted}>{PARTIAL_MIN}%</Text>
        {percent !== null && (
          <Text accessible={false} style={sliderStyles.value}>
            {percent}%
          </Text>
        )}
        <Text style={styles.muted}>{PARTIAL_MAX}%</Text>
      </View>
    </View>
  );
}

export function GoalAssessments({
  goals,
  reading,
  busy,
  inFunnel,
  onChange,
}: {
  goals: GoalAssessment[];
  reading: boolean;
  busy: boolean;
  inFunnel: boolean;
  onChange: (
    id: string,
    change: Partial<
      Pick<
        GoalAssessment,
        'percent' | 'actualCount' | 'note' | 'needsReassessment' | 'outcome'
      >
    >,
  ) => void;
}) {
  if (!goals.length) return null;

  return (
    <View style={sliderStyles.section}>
      {!reading && (
        <Text style={styles.body}>올해 세운 목표를 얼마나 달성했나요?</Text>
      )}
      {goals.map((goal) => (
        <Assessment
          key={goal.id}
          goal={goal}
          reading={reading}
          busy={busy}
          inFunnel={inFunnel}
          onChange={onChange}
        />
      ))}
    </View>
  );
}

function Assessment({
  goal,
  reading,
  busy,
  inFunnel,
  onChange,
}: {
  goal: GoalAssessment;
  reading: boolean;
  busy: boolean;
  inFunnel: boolean;
  onChange: Parameters<typeof GoalAssessments>[0]['onChange'];
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const [noteOpened, setNoteOpened] = useState<boolean>();
  const showNote = !inFunnel || (noteOpened ?? Boolean(goal.note.trim()));
  const { criterion, percent, actualCount } = goal;
  const outcome = goalOutcome(goal);
  const outcomes: GoalOutcome[] =
    criterion?.kind === 'once'
      ? ['achieved', 'missed']
      : ['achieved', 'partial', 'missed'];
  const labels =
    criterion?.kind === 'once'
      ? { ...outcomeLabels, achieved: '해냈어요', missed: '아직 못 했어요' }
      : outcomeLabels;
  const hasOriginal = !inFunnel && goal.title !== goal.originalTitle;
  const GoalIcon = inFunnel ? Flag : Target;
  const result =
    criterion?.kind === 'count'
      ? percent !== null && actualCount != null
        ? `${actualCount}${criterion.unit} · ${percent}%`
        : undefined
      : outcome &&
        (outcome === 'partial' && percent !== null
          ? `${labels[outcome]} · ${percent}%`
          : labels[outcome]);

  function selectOutcome(choice: GoalOutcome) {
    const next = outcome === choice ? undefined : choice;
    onChange(goal.id, {
      outcome: next,
      percent: next === 'achieved' ? 100 : next === 'missed' ? 0 : null,
      needsReassessment: false,
    });
  }

  return (
    <View style={inFunnel ? sliderStyles.funnelGoal : styles.card}>
      <View
        style={inFunnel ? sliderStyles.goalCallout : sliderStyles.goalSummary}
      >
        <View style={sliderStyles.goalHeading}>
          <GoalIcon size={18} color={color.ink} accessible={false} />
          <Text
            style={[
              sliderStyles.goalTitle,
              !inFunnel && sliderStyles.recordGoalTitle,
            ]}
          >
            {goal.title}
          </Text>
        </View>
        {(criterion || goal.dropped || hasOriginal) && (
          <View style={sliderStyles.metadata}>
            {criterion && (
              <Text style={styles.muted}>{goalCriterionLabel(criterion)}</Text>
            )}
            {goal.dropped && <Text style={styles.muted}>내려놓음</Text>}
            {hasOriginal && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="초기 목표"
                accessibilityState={{ expanded: showOriginal }}
                onPress={() => setShowOriginal((value) => !value)}
                style={sliderStyles.originalButton}
              >
                <Text style={styles.muted}>초기 목표</Text>
                {showOriginal ? (
                  <ChevronUp size={14} color={color.muted} accessible={false} />
                ) : (
                  <ChevronDown
                    size={14}
                    color={color.muted}
                    accessible={false}
                  />
                )}
              </Pressable>
            )}
          </View>
        )}
        {hasOriginal && showOriginal && (
          <Text style={sliderStyles.originalText}>{goal.originalTitle}</Text>
        )}
      </View>
      {reading ? (
        <>
          {result && <Text style={styles.body}>{result}</Text>}
          {goal.note && <Text style={styles.body}>{goal.note}</Text>}
        </>
      ) : (
        <>
          {goal.needsReassessment && (
            <Text style={styles.muted}>
              목표가 바뀌었어요. 달성 결과를 다시 기록해 주세요.
            </Text>
          )}
          {criterion?.kind === 'count' ? (
            <View style={sliderStyles.choices}>
              <TextInput
                accessibilityLabel={`${goal.title} 실제 횟수`}
                placeholder="실제 횟수"
                placeholderTextColor={color.muted}
                inputMode="numeric"
                maxLength={GOAL_COUNT_DIGITS}
                editable={!busy}
                style={sliderStyles.countInput}
                value={actualCount == null ? '' : String(actualCount)}
                onChangeText={(value) => {
                  if (!/^\d*$/.test(value)) return;
                  onChange(goal.id, {
                    ...goalCountResult(value, criterion.target),
                    needsReassessment: false,
                  });
                }}
              />
              <Text style={styles.body}>{criterion.unit}</Text>
              {percent !== null && (
                <Text style={sliderStyles.value}>{percent}%</Text>
              )}
            </View>
          ) : (
            <>
              {criterion?.kind === 'weekly' && (
                <Text style={styles.body}>
                  이 기준을 얼마나 꾸준히 지켰나요?
                </Text>
              )}
              <View style={sliderStyles.choices}>
                {outcomes.map((choice) => (
                  <Button
                    key={choice}
                    label={labels[choice]}
                    disabled={busy}
                    selected={outcome === choice}
                    primary={outcome === choice}
                    onPress={() => selectOutcome(choice)}
                  />
                ))}
              </View>
              {outcome === 'partial' && (
                <PercentSlider
                  goal={goal}
                  disabled={busy}
                  onChange={(percent) =>
                    onChange(goal.id, { percent, needsReassessment: false })
                  }
                />
              )}
            </>
          )}
          <View style={sliderStyles.noteField}>
            {inFunnel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy, expanded: showNote }}
                disabled={busy}
                onPress={() => {
                  if (showNote) Keyboard.dismiss();
                  setNoteOpened(!showNote);
                }}
                style={sliderStyles.addNote}
              >
                <Plus size={16} color={color.muted} accessible={false} />
                <Text style={styles.muted}>메모 남기기 (선택)</Text>
              </Pressable>
            ) : (
              <Text style={styles.body}>목표 메모 (선택)</Text>
            )}
            {showNote && (
              <TextInput
                accessibilityLabel={`${goal.title} ${inFunnel ? '메모 남기기' : '목표 메모'} (선택)`}
                placeholder="느낀 점이나 기억할 일을 적어보세요."
                placeholderTextColor={color.muted}
                editable={!busy}
                multiline
                autoFocus={inFunnel && noteOpened === true}
                onFocus={inFunnel ? () => setNoteOpened(true) : undefined}
                style={[sliderStyles.note, inFunnel && sliderStyles.funnelNote]}
                value={goal.note}
                onChangeText={(note) => onChange(goal.id, { note })}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

const sliderStyles = StyleSheet.create({
  funnelGoal: { gap: 10, paddingTop: 4 },
  funnelNote: { borderColor: '#d6d3d1', minHeight: 92 },
  goalSummary: { gap: 10 },
  goalCallout: {
    gap: 2,
    marginVertical: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pale,
  },
  goalHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalTitle: { ...styles.body, flex: 1 },
  recordGoalTitle: { fontWeight: '600' },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  countInput: {
    ...styles.body,
    minWidth: 84,
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  section: { gap: 10 },
  value: { ...styles.muted, color: color.ink, fontWeight: '600' },
  target: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: THUMB_RADIUS,
  },
  track: { height: 4, borderRadius: 2, backgroundColor: color.line },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.ink },
  thumb: {
    position: 'absolute',
    top: 2 - THUMB_RADIUS,
    marginLeft: -THUMB_RADIUS,
    width: THUMB_RADIUS * 2,
    height: THUMB_RADIUS * 2,
    borderRadius: THUMB_RADIUS,
    backgroundColor: color.ink,
  },
  emptyThumb: {
    backgroundColor: color.white,
    borderWidth: 1.5,
    borderColor: color.muted,
  },
  metadata: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
  },
  originalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
  },
  originalText: {
    ...styles.muted,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: color.line,
  },
  noteField: { gap: 6, marginTop: 6 },
  addNote: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  note: {
    ...styles.body,
    minHeight: 76,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.canvas,
    textAlignVertical: 'top',
  },
});
