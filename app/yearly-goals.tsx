import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Ellipsis, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { dateLabel, dayKey, fromKey } from '../src/dates';
import { Dialog } from '../src/Dialog';
import { GoalGlow } from '../src/goals/GoalGlow';
import { goalGlowChange, type GlowChange } from '../src/goals/glowColors';
import {
  RecordConnection,
  requireRecordConnection,
  useRecordOnline,
} from '../src/goals/RecordConnection';
import { GOAL_TITLE_LIMIT, goalSeason, type Goal } from '../src/goals/rules';
import {
  loadGoalYear,
  loadPastGoalYears,
  saveGoalYear,
  type GoalYear,
} from '../src/goals/storage';
import { Button, color, Page, styles, Text, TextInput } from '../src/ui';
import { useTodayDate } from '../src/useTodayDate';

export default function YearlyGoals() {
  const router = useRouter();
  const { checkIn } = useLocalSearchParams<{ checkIn?: string }>();
  const today = fromKey(useTodayDate());
  const { session } = useAuth();
  const userId = session?.user.id;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/review');
  };
  return (
    <RecordConnection key={userId ?? 'guest'} onBack={back}>
      <Goals
        key={today.getFullYear()}
        today={today}
        userId={userId}
        startCheckIn={checkIn === '1'}
        onBack={back}
      />
    </RecordConnection>
  );
}

type Action =
  { type: 'edit'; goal?: Goal } | { type: 'menu' | 'delete'; goal: Goal };

function Goals({
  today,
  userId,
  startCheckIn,
  onBack,
}: {
  today: Date;
  userId?: string;
  startCheckIn: boolean;
  onBack: () => void;
}) {
  const online = useRecordOnline();
  const year = today.getFullYear();
  const owner = userId ?? 'guest';
  const { midyear, title } = goalSeason(today);
  const [data, setData] = useState<GoalYear>();
  const [glowChange, setGlowChange] = useState<GlowChange>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [action, setAction] = useState<Action>();
  const [text, setText] = useState('');
  const [firstGoal, setFirstGoal] = useState('');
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
      .catch(() => {
        if (active) setError(true);
      });
    void loadPastGoalYears(owner, year)
      .then((years) => {
        if (active) setHasPast(years.length > 0);
      })
      .catch(() => {
        if (active) setHasPast(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, owner, year]);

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
    setText(goal?.title ?? '');
    setAction({ type: 'edit', goal });
  }

  function saveGoal(value: string, goal?: Goal) {
    const title = value.trim();
    if (!data || !title || title.length > GOAL_TITLE_LIMIT) return;
    const goals = goal
      ? data.goals.map((item) =>
          item.id === goal.id ? { ...item, title } : item,
        )
      : [
          ...data.goals,
          {
            id: Crypto.randomUUID(),
            title,
            originalTitle: title,
            dropped: false,
          },
        ];
    void save({ ...data, goals }, () => {
      setFirstGoal('');
      setAction(undefined);
    });
  }

  async function showPast() {
    try {
      await requireRecordConnection(userId);
      setPast(await loadPastGoalYears(owner, year));
    } catch {
      Alert.alert('지난 목표를 불러오지 못했어요.');
    }
  }

  const backLabel = past ? '올해의 목표로 돌아가기' : '뒤로 가기';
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
          style={goalStyles.icon}
        >
          <ChevronLeft color={color.ink} size={22} />
        </Pressable>
        {(past || !goalCount) && (
          <Text style={goalStyles.screenTitle} accessibilityRole="header">
            {past ? '지난 목표' : title}
          </Text>
        )}
      </View>
      {past ? (
        past.length > 0 ? (
          past.map((record) => (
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
          ))
        ) : (
          <Text style={styles.muted}>아직 지난 목표가 없어요.</Text>
        )
      ) : (
        <>
          {error && (
            <>
              <Text style={styles.body}>목표를 불러오지 못했어요.</Text>
              <Button
                label="다시 시도"
                onPress={() => {
                  setError(false);
                  setAttempt((value) => value + 1);
                }}
              />
            </>
          )}
          {!data && !error && (
            <Text style={styles.muted}>목표를 불러오는 중이에요.</Text>
          )}
          {data && (
            <>
              <View style={goalStyles.hero}>
                <Text
                  style={[
                    goalStyles.headline,
                    goalCount > 0 && goalStyles.centered,
                  ]}
                  accessibilityRole="header"
                >
                  {checkingIn && midyear
                    ? '지금도 이어가고 싶은 목표가 있나요?'
                    : goalCount
                      ? '잘 지키고 있나요?'
                      : '올해 해보고 싶은 일이 있나요?'}
                </Text>
                <View style={goalStyles.glowSpace}>
                  <GoalGlow
                    goals={data.goals}
                    change={glowChange}
                    active={online}
                  />
                </View>
              </View>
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
              {!goalCount && (
                <View style={goalStyles.composer}>
                  <TextInput
                    accessibilityLabel="첫 목표"
                    placeholder="예. 한 달에 책 한 권 읽기"
                    placeholderTextColor={color.muted}
                    maxLength={GOAL_TITLE_LIMIT}
                    value={firstGoal}
                    onChangeText={setFirstGoal}
                    editable={!busy}
                    returnKeyType="done"
                    onSubmitEditing={() => saveGoal(firstGoal)}
                    style={goalStyles.firstInput}
                  />
                  <Button
                    label="첫 목표 저장"
                    primary
                    fullWidth
                    disabled={busy || !firstGoal.trim()}
                    onPress={() => saveGoal(firstGoal)}
                  />
                </View>
              )}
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
      {online && action && data && (
        <Dialog
          title={
            action.type === 'edit'
              ? action.goal
                ? '목표 수정'
                : '목표 추가'
              : action.type === 'delete'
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
          {action.type === 'edit' && (
            <TextInput
              accessibilityLabel="목표"
              placeholder="올해 해보고 싶은 일"
              placeholderTextColor={color.muted}
              maxLength={GOAL_TITLE_LIMIT}
              value={text}
              onChangeText={setText}
              returnKeyType="done"
              onSubmitEditing={() => saveGoal(text, action.goal)}
              editable={!busy}
              style={goalStyles.input}
            />
          )}
          <Button
            label="취소"
            disabled={busy}
            onPress={() => setAction(undefined)}
          />
          {action.type === 'edit' ? (
            <Button
              label="저장"
              primary
              disabled={busy || !text.trim()}
              onPress={() => saveGoal(text, action.goal)}
            />
          ) : action.type === 'delete' ? (
            <Button
              label="삭제"
              primary
              disabled={busy}
              onPress={() =>
                void save(
                  {
                    ...data,
                    goals: data.goals.filter(({ id }) => id !== action.goal.id),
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
                onPress={() => setAction({ type: 'delete', goal: action.goal })}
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  screenTitle: { ...styles.muted, color: color.ink, fontWeight: '500' },
  hero: { gap: 14 },
  headline: {
    color: color.ink,
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.7,
    fontWeight: '600',
  },
  centered: { textAlign: 'center' },
  glowSpace: { flexGrow: 1, justifyContent: 'center', paddingVertical: 10 },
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
  composer: { gap: 12, marginTop: 'auto' },
  firstInput: {
    ...styles.body,
    minHeight: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: color.line,
    paddingHorizontal: 18,
    backgroundColor: color.white,
  },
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
