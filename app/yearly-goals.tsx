import { AccountScope } from '../src/auth/AccountScope';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Ellipsis, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useAuth } from '../src/auth/AuthProvider';
import { dateLabel, dayKey, fromKey } from '../src/dates';
import { Dialog } from '../src/Dialog';
import { GoalEditorScreen } from '../src/goals/GoalEditorScreen';
import { GoalGlow } from '../src/goals/GoalGlow';
import { goalGlowChange, type GlowChange } from '../src/goals/glowColors';
import {
  RecordConnection,
  requireRecordConnection,
  useRecordOnline,
} from '../src/goals/RecordConnection';
import {
  GOAL_TITLE_LIMIT,
  goalCriterionLabel,
  goalSeason,
  type Goal,
  type GoalCriterion,
} from '../src/goals/rules';
import {
  deleteGoalYear,
  loadGoalYear,
  loadPastGoalYears,
  saveGoalYear,
  type GoalYear,
} from '../src/goals/storage';
import { isStoredDataError } from '../src/storedJson';
import { Button, color, Page, styles, Text, TextInput } from '../src/ui';
import { useTodayDate } from '../src/useTodayDate';

export default function YearlyGoals() {
  const router = useRouter();
  const { checkIn, year: requestedYear } = useLocalSearchParams<{
    checkIn?: string;
    year?: string;
  }>();
  const today = fromKey(useTodayDate());
  const { currentYear, nextYear } = goalSeason(today);
  const [year] = useState(() =>
    nextYear !== undefined && requestedYear === String(nextYear)
      ? nextYear
      : currentYear,
  );
  const { session } = useAuth();
  const userId = session?.user.id;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/review');
  };
  if (!userId) return null;
  return (
    <AccountScope userId={userId} key={userId}>
      <RecordConnection onBack={back}>
        <Goals
          year={year}
          today={today}
          userId={userId}
          startCheckIn={checkIn === '1'}
          onBack={back}
        />
      </RecordConnection>
    </AccountScope>
  );
}

type Action =
  | { type: 'edit'; goal?: Goal }
  | { type: 'menu' | 'delete'; goal: Goal }
  | { type: 'clear'; year: number; failed?: boolean };

function Goals({
  year,
  today,
  userId,
  startCheckIn,
  onBack,
}: {
  year: number;
  today: Date;
  userId: string;
  startCheckIn: boolean;
  onBack: () => void;
}) {
  const online = useRecordOnline();
  const owner = userId;
  const { currentYear, midyear: checkInSeason } = goalSeason(today);
  const midyear = year === currentYear && checkInSeason;
  const upcoming = year > currentYear;
  const title = year === currentYear ? '올해의 목표' : `${year}년 목표`;
  const pastBefore = Math.min(year, currentYear);
  const [data, setData] = useState<GoalYear>();
  const [glowChange, setGlowChange] = useState<GlowChange>();
  // 손상된 데이터일 때만 지우기를 보여주고 일시적인 오류는 다시 시도만 허용한다.
  const [error, setError] = useState<'failed' | 'damaged'>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [action, setAction] = useState<Action>();
  const [checkingIn, setCheckingIn] = useState(false);
  const launchCheckIn = useRef(startCheckIn && midyear);
  const [checkInNote, setCheckInNote] = useState('');
  const [past, setPast] =
    useState<Awaited<ReturnType<typeof loadPastGoalYears>>>();
  const [pastYear, setPastYear] = useState<number>();
  const [hasPast, setHasPast] = useState(false);

  useEffect(() => {
    let active = true;
    void loadGoalYear(owner, year)
      .then((result) => {
        if (!active) return;
        setData(result);
        if (launchCheckIn.current && result.goals.length && !result.checkIn) {
          setCheckingIn(true);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(isStoredDataError(reason) ? 'damaged' : 'failed');
      });
    void loadPastGoalYears(owner, pastBefore)
      .then((years) => {
        if (active) setHasPast(years.length > 0);
      })
      .catch(() => {
        if (active) setHasPast(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, owner, pastBefore, year]);

  async function save(next: GoalYear, after: () => void) {
    if (pending.current || !online) return;
    pending.current = true;
    setBusy(true);
    try {
      await requireRecordConnection(userId);
      await saveGoalYear(owner, year, next);
      setGlowChange(goalGlowChange(data?.goals ?? [], next.goals));
      setData(next);
      after();
    } catch {
      Alert.alert('저장하지 못했어요', '연결을 확인하고 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function openEdit(goal?: Goal) {
    setAction({ type: 'edit', goal });
  }

  function saveGoal(value: string, criterion: GoalCriterion, goal?: Goal) {
    const title = value.trim();
    if (!data || !title || title.length > GOAL_TITLE_LIMIT) return;
    const goals = goal
      ? data.goals.map((item) =>
          item.id === goal.id ? { ...item, title, criterion } : item,
        )
      : [
          ...data.goals,
          {
            id: Crypto.randomUUID(),
            title,
            originalTitle: title,
            dropped: false,
            criterion,
          },
        ];
    void save({ ...data, goals }, () => setAction(undefined));
  }

  async function clearDamaged(target: number) {
    if (pending.current || !online) return;
    pending.current = true;
    setBusy(true);
    try {
      await requireRecordConnection(userId);
      await deleteGoalYear(owner, target);
    } catch {
      setAction({ type: 'clear', year: target, failed: true });
      pending.current = false;
      setBusy(false);
      return;
    }
    setAction(undefined);
    try {
      if (target === year) {
        setError(undefined);
        setAttempt((value) => value + 1);
      } else {
        // 삭제는 끝났으므로 목록을 다시 읽지 못하면 지난 목표 화면만 닫는다.
        const years = await loadPastGoalYears(owner, pastBefore);
        setPast(years);
        setHasPast(years.length > 0);
      }
    } catch {
      setPast(undefined);
      Alert.alert('지난 목표를 불러오지 못했어요.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function showPast() {
    try {
      await requireRecordConnection(userId);
      setPast(await loadPastGoalYears(owner, pastBefore));
    } catch {
      Alert.alert('지난 목표를 불러오지 못했어요.');
    }
  }

  const backLabel = past ? `${title}로 돌아가기` : '뒤로 가기';
  const goalCount = data?.goals.length ?? 0;
  const canCheckIn = midyear && data && (data.goals.length > 0 || data.checkIn);

  return (
    <Page modal fill automaticallyAdjustKeyboardInsets>
      <View style={goalStyles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          disabled={busy}
          onPress={() => {
            if (past) {
              setPast(undefined);
              setPastYear(undefined);
            } else onBack();
          }}
          style={[goalStyles.icon, goalStyles.back]}
        >
          <ChevronLeft color={color.ink} size={22} />
        </Pressable>
      </View>
      {past && (
        <Text style={styles.heading} accessibilityRole="header">
          지난 목표
        </Text>
      )}
      {past ? (
        past.length > 0 ? (
          past.map((record) =>
            record.damaged ? (
              <View key={record.year} style={styles.card}>
                <Text style={styles.body}>{record.year}년</Text>
                <Text style={styles.muted}>
                  저장된 목표가 손상돼 읽을 수 없어요.
                </Text>
                <Button
                  label={`${record.year}년 목표 지우기`}
                  disabled={busy || !online}
                  onPress={() =>
                    setAction({ type: 'clear', year: record.year })
                  }
                />
              </View>
            ) : (
              <View key={record.year} style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: pastYear === record.year }}
                  onPress={() =>
                    setPastYear(
                      pastYear === record.year ? undefined : record.year,
                    )
                  }
                  style={goalStyles.pastRow}
                >
                  <Text style={styles.body}>{record.year}년</Text>
                </Pressable>
                {pastYear === record.year && (
                  <>
                    {record.goals.map((goal) => (
                      <View key={goal.id}>
                        <Text style={styles.body}>{goal.title}</Text>
                        {goal.dropped && (
                          <Text style={styles.muted}>내려놓음</Text>
                        )}
                      </View>
                    ))}
                    {record.checkIn && (
                      <CheckInSummary checkIn={record.checkIn} />
                    )}
                  </>
                )}
              </View>
            ),
          )
        ) : (
          <Text style={styles.muted}>아직 지난 목표가 없어요.</Text>
        )
      ) : (
        <>
          {error && (
            <>
              <Text style={styles.body}>
                {error === 'damaged'
                  ? '저장된 목표가 손상돼 열 수 없어요.'
                  : '목표를 불러오지 못했어요.'}
              </Text>
              {error === 'damaged' && (
                <Text style={styles.muted}>
                  다시 시도해도 열리지 않으면 목표를 지워 주세요.
                </Text>
              )}
              <Button
                label="다시 시도"
                disabled={busy}
                onPress={() => {
                  setError(undefined);
                  setAttempt((value) => value + 1);
                }}
              />
              {error === 'damaged' && (
                <Button
                  label="목표 지우기"
                  disabled={busy || !online}
                  onPress={() => setAction({ type: 'clear', year })}
                />
              )}
            </>
          )}
          {!data && !error && (
            <Text style={styles.muted}>목표를 불러오는 중이에요.</Text>
          )}
          {data && (
            <>
              <View style={goalStyles.hero}>
                <Text style={goalStyles.headline} accessibilityRole="header">
                  {checkingIn && midyear
                    ? '지금도 이어가고 싶은 목표가 있나요?'
                    : upcoming
                      ? '내년에 해보고 싶은 일이 있나요?'
                      : goalCount
                        ? '잘 지키고 있나요?'
                        : '올해 해보고 싶은 일이 있나요?'}
                </Text>
                <View style={goalStyles.glowSpace}>
                  {goalCount > 0 ? (
                    <>
                      <Text style={goalStyles.orbLabel}>소망의 구</Text>
                      <GoalGlow
                        goals={data.goals}
                        change={glowChange}
                        active={online}
                      />
                    </>
                  ) : (
                    <View style={goalStyles.emptyGlowSpace}>
                      <View style={goalStyles.emptyGlow}>
                        <View
                          pointerEvents="none"
                          style={StyleSheet.absoluteFill}
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                        >
                          <Svg width="100%" height="100%" viewBox="0 0 194 194">
                            <Circle
                              cx={97}
                              cy={97}
                              r={96}
                              fill="none"
                              stroke={color.muted}
                              strokeOpacity={0.5}
                              strokeDasharray="4 5"
                            />
                          </Svg>
                        </View>
                      </View>
                    </View>
                  )}
                </View>
              </View>
              {goalCount === 0 && (
                <View style={goalStyles.firstGoalArea}>
                  <View style={goalStyles.firstGoalButton}>
                    <Button
                      label="첫 목표 추가"
                      primary
                      fullWidth
                      size="large"
                      disabled={busy}
                      onPress={() => openEdit()}
                    />
                  </View>
                </View>
              )}
              {goalCount > 0 && (
                <View style={styles.row}>
                  <Text
                    style={[styles.heading, goalStyles.label]}
                    accessibilityRole="header"
                  >
                    {title}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    accessibilityState={{ disabled: busy }}
                    onPress={() => openEdit()}
                    style={({ pressed }) => [
                      goalStyles.addGoal,
                      (busy || pressed) && goalStyles.pressed,
                    ]}
                  >
                    <Plus size={17} color={color.white} accessible={false} />
                    <Text style={goalStyles.addGoalLabel}>목표 추가</Text>
                  </Pressable>
                </View>
              )}
              {data.goals.map((goal) => (
                <View
                  key={goal.id}
                  style={[styles.card, styles.row, goalStyles.goalRow]}
                >
                  <View style={goalStyles.label}>
                    <Text style={styles.body}>{goal.title}</Text>
                    {goal.criterion && (
                      <Text style={styles.muted}>
                        {goalCriterionLabel(goal.criterion)}
                      </Text>
                    )}
                    {goal.dropped && <Text style={styles.muted}>내려놓음</Text>}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${goal.title} 관리`}
                    disabled={busy}
                    onPress={() => setAction({ type: 'menu', goal })}
                    style={goalStyles.icon}
                  >
                    <Ellipsis color={color.muted} size={20} />
                  </Pressable>
                </View>
              ))}
              {checkingIn && midyear ? (
                <View style={styles.card}>
                  <Text style={styles.body}>점검 메모 (선택)</Text>
                  <TextInput
                    accessibilityLabel="점검 메모"
                    editable={!busy}
                    multiline
                    style={styles.input}
                    value={checkInNote}
                    onChangeText={setCheckInNote}
                  />
                  <Button
                    label="점검 저장"
                    primary
                    disabled={busy}
                    onPress={() =>
                      void save(
                        {
                          ...data,
                          checkIn: {
                            date: data.checkIn?.date ?? dayKey(today),
                            note: checkInNote.trim(),
                          },
                        },
                        () => setCheckingIn(false),
                      )
                    }
                  />
                </View>
              ) : (
                <>
                  {data.checkIn && <CheckInSummary checkIn={data.checkIn} />}
                  {canCheckIn && (
                    <Button
                      label={data.checkIn ? '점검 메모 수정' : '중간 점검하기'}
                      disabled={busy}
                      onPress={() => {
                        setCheckInNote(data.checkIn?.note ?? '');
                        setCheckingIn(true);
                      }}
                    />
                  )}
                </>
              )}
              {hasPast && (
                <Button
                  label="지난 목표"
                  disabled={busy}
                  onPress={() => void showPast()}
                />
              )}
            </>
          )}
        </>
      )}
      {action?.type === 'edit' && data && (
        <GoalEditorScreen
          goal={action.goal}
          upcoming={upcoming}
          visible={online}
          busy={busy}
          onClose={() => {
            if (!busy) setAction(undefined);
          }}
          onSave={(title, criterion) => saveGoal(title, criterion, action.goal)}
        />
      )}
      {online && action?.type === 'clear' && (
        <Dialog
          title={`손상된 ${action.year}년 목표를 지울까요?`}
          message={
            action.failed
              ? '목표를 지우지 못했어요. 다시 시도해 주세요.'
              : '지운 목표는 복구할 수 없어요.'
          }
          onClose={() => {
            if (!busy) setAction(undefined);
          }}
        >
          <Button
            label="취소"
            disabled={busy}
            onPress={() => setAction(undefined)}
          />
          <Button
            label={busy ? '지우는 중…' : '지우기'}
            primary
            disabled={busy}
            onPress={() => void clearDamaged(action.year)}
          />
        </Dialog>
      )}
      {online &&
        (action?.type === 'menu' || action?.type === 'delete') &&
        data && (
          <Dialog
            title={
              action.type === 'delete'
                ? '목표를 삭제할까요?'
                : action.goal.title
            }
            message={
              action.type === 'delete' ? '목표 목록에서 지워져요.' : undefined
            }
            onClose={() => {
              if (!busy) setAction(undefined);
            }}
          >
            <Button
              label="취소"
              disabled={busy}
              onPress={() => setAction(undefined)}
            />
            {action.type === 'delete' ? (
              <Button
                label="삭제"
                primary
                disabled={busy}
                onPress={() =>
                  void save(
                    {
                      ...data,
                      goals: data.goals.filter(
                        ({ id }) => id !== action.goal.id,
                      ),
                    },
                    () => setAction(undefined),
                  )
                }
              />
            ) : (
              <>
                <Button
                  label="수정"
                  disabled={busy}
                  onPress={() => openEdit(action.goal)}
                />
                <Button
                  label={action.goal.dropped ? '다시 시작' : '내려놓기'}
                  disabled={busy}
                  onPress={() =>
                    void save(
                      {
                        ...data,
                        goals: data.goals.map((goal) =>
                          goal.id === action.goal.id
                            ? { ...goal, dropped: !goal.dropped }
                            : goal,
                        ),
                      },
                      () => setAction(undefined),
                    )
                  }
                />
                <Button
                  label="삭제"
                  disabled={busy}
                  onPress={() =>
                    setAction({ type: 'delete', goal: action.goal })
                  }
                />
              </>
            )}
          </Dialog>
        )}
    </Page>
  );
}

function CheckInSummary({
  checkIn,
}: {
  checkIn: NonNullable<GoalYear['checkIn']>;
}) {
  return (
    <View style={goalStyles.summary}>
      <Text style={styles.muted}>중간 점검 · {dateLabel(checkIn.date)}</Text>
      {checkIn.note && <Text style={styles.body}>{checkIn.note}</Text>}
    </View>
  );
}

const goalStyles = StyleSheet.create({
  header: {
    marginTop: -10,
  },
  back: { marginLeft: -18 },
  hero: { gap: 14 },
  headline: {
    color: color.ink,
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.7,
    fontWeight: '600',
    textAlign: 'center',
  },
  glowSpace: { flexGrow: 1, justifyContent: 'center', paddingVertical: 10 },
  orbLabel: { ...styles.muted, textAlign: 'center', top: 10 },
  emptyGlowSpace: { alignItems: 'center', paddingVertical: 26 },
  emptyGlow: {
    width: 194,
    maxWidth: '100%',
    aspectRatio: 1,
  },
  firstGoalArea: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 44,
  },
  firstGoalButton: { width: 180, maxWidth: '100%' },
  addGoal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: color.ink,
  },
  addGoalLabel: { ...styles.muted, color: color.white, fontWeight: '500' },
  pressed: { opacity: 0.65 },
  goalRow: { paddingVertical: 6, paddingRight: 8 },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
  input: {
    ...styles.body,
    width: '100%',
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  pastRow: { minHeight: 44, justifyContent: 'center' },
  summary: { gap: 4 },
});
