import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { color, styles, Text, TextInput } from '../ui';
import { PERCENT_STEP, snapPercent, type GoalAssessment } from './rules';

const THUMB_RADIUS = 9;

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
  const update = (x: number) => {
    if (usable > 0 && !disabled) {
      onChange(snapPercent(((x - THUMB_RADIUS) / usable) * 100));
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
              ? { min: 0, max: 100, text: '아직 입력하지 않은 달성률' }
              : { min: 0, max: 100, now: percent, text: `${percent}%` }
          }
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (disabled) return;
            const step =
              nativeEvent.actionName === 'increment'
                ? PERCENT_STEP
                : -PERCENT_STEP;
            onChange(snapPercent((percent ?? 0) + step));
          }}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={sliderStyles.target}
        >
          <View pointerEvents="none" style={sliderStyles.track}>
            {percent !== null && (
              <>
                <View style={[sliderStyles.fill, { width: `${percent}%` }]} />
                <View style={[sliderStyles.thumb, { left: `${percent}%` }]} />
              </>
            )}
          </View>
        </View>
      </GestureDetector>
      <View style={styles.row} accessible={false}>
        <Text style={styles.muted}>0%</Text>
        {percent !== null && (
          <Text accessible={false} style={sliderStyles.value}>
            {percent}%
          </Text>
        )}
        <Text style={styles.muted}>100%</Text>
      </View>
    </View>
  );
}

export function GoalAssessments({
  goals,
  reading,
  busy,
  onChange,
}: {
  goals: GoalAssessment[];
  reading: boolean;
  busy: boolean;
  onChange: (
    id: string,
    change: Partial<
      Pick<GoalAssessment, 'percent' | 'note' | 'needsReassessment'>
    >,
  ) => void;
}) {
  if (!goals.length) return null;

  return (
    <View style={sliderStyles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        올해의 목표
      </Text>
      {!reading && (
        <Text style={styles.body}>올해 세운 목표를 얼마나 달성했나요?</Text>
      )}
      {goals.map((goal) => (
        <Assessment
          key={goal.id}
          goal={goal}
          reading={reading}
          busy={busy}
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
  onChange,
}: {
  goal: GoalAssessment;
  reading: boolean;
  busy: boolean;
  onChange: Parameters<typeof GoalAssessments>[0]['onChange'];
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  return (
    <View style={styles.card}>
      <Text style={styles.body}>{goal.title}</Text>
      {goal.dropped && <Text style={styles.muted}>내려놓음</Text>}
      {goal.title !== goal.originalTitle && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showOriginal }}
            onPress={() => setShowOriginal((value) => !value)}
            style={sliderStyles.originalButton}
          >
            <Text style={styles.muted}>
              처음 적은 목표 {showOriginal ? '접기' : '보기'}
            </Text>
          </Pressable>
          {showOriginal && (
            <Text style={styles.muted}>{goal.originalTitle}</Text>
          )}
        </>
      )}
      {reading ? (
        <>
          {goal.percent !== null && (
            <Text style={styles.body}>{goal.percent}%</Text>
          )}
          {goal.note && <Text style={styles.body}>{goal.note}</Text>}
        </>
      ) : (
        <>
          {goal.needsReassessment && (
            <Text style={styles.muted}>
              목표가 바뀌었어요. 달성률을 다시 골라 주세요.
            </Text>
          )}
          <PercentSlider
            goal={goal}
            disabled={busy}
            onChange={(percent) =>
              onChange(goal.id, { percent, needsReassessment: false })
            }
          />
          <TextInput
            accessibilityLabel={`${goal.title} 한 줄 돌아보기`}
            placeholder="한 줄 돌아보기 (선택)"
            placeholderTextColor={color.muted}
            editable={!busy}
            multiline
            style={sliderStyles.note}
            value={goal.note}
            onChangeText={(note) => onChange(goal.id, { note })}
          />
        </>
      )}
    </View>
  );
}

const sliderStyles = StyleSheet.create({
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
  originalButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  note: { ...styles.body, minHeight: 44 },
});
