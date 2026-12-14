import { useJournalEntry } from '../../src/journal/useJournalEntry';
import { useFocusEffect } from 'expo-router';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../../src/AppHeader';
import { useAuth } from '../../src/auth/AuthProvider';
import {
  Cycle,
  dateLabel,
  fromKey,
  offsetDay,
  reviewEnd,
  reviewPeriod,
} from '../../src/dates';
import { Dialog } from '../../src/Dialog';
import { GoalAssessments } from '../../src/goals/GoalAssessments';
import {
  RecordConnection,
  requireRecordConnection,
  useRecordOnline,
} from '../../src/goals/RecordConnection';
import {
  restoreGoalAssessments,
  type GoalAssessment,
} from '../../src/goals/rules';
import {
  loadGoalYear,
  loadSavedAssessments,
  saveAnnualReview,
} from '../../src/goals/storage';
import { RecordCardHeader } from '../../src/RecordCardHeader';
import {
  firstAnnualPage,
  getAnnualSections,
  restoreAnnualPage,
  type AnnualPageId,
} from '../../src/review/annualSteps';
import { reviewTitle, reviewTitles } from '../../src/review/labels';
import { ReviewHome } from '../../src/review/ReviewHome';
import { Entry, getDatabase, Review } from '../../src/store';
import {
  Button,
  color,
  Page,
  styles,
  Text,
  TextInput,
  useTabContentBottomPadding,
} from '../../src/ui';
import { useTodayDate } from '../../src/useTodayDate';

const yearly = [
  '올해를 한 문장으로 표현한다면?',
  '올해 가장 기억에 남는 순간은 무엇인가요?',
  '올해 ‘하길 잘했다’ 싶은 일이 있나요?',
  '1년 전의 나와 비교했을 때, 어떤 점에서 성장했다고 느끼나요?',
  '올해를 함께해 준 소중한 사람은 누구인가요?',
  '올해 바쁜 와중에도 시간을 내서 챙긴 건 뭐였나요?',
  '올해의 나에게 해주고 싶은 말은 무엇인가요?',
  '내년에는 어떤 사람이 되고 싶나요?',
  '1년 뒤의 나에게 편지를 남겨 주세요.',
];
const completionMessage = '회고를 완료했어요.';

type AnnualDraft = {
  page: AnnualPageId;
  answers: string[];
  assessments: GoalAssessment[];
};

export default function Reviews() {
  const todayKey = useTodayDate();
  const today = useMemo(() => fromKey(todayKey), [todayKey]);
  const [selection, setSelection] = useState<{
    cycle: Cycle;
    period?: string;
    openedOn: Date;
  }>();
  const close = useCallback(() => setSelection(undefined), []);
  const userId = useAuth().session?.user.id;
  const owner = userId ?? 'guest';
  const opening = useRef(false);

  async function open(cycle: Cycle, period?: string) {
    if (opening.current) return;
    opening.current = true;
    try {
      await requireRecordConnection(userId);
      setSelection({ cycle, period, openedOn: today });
    } catch {
      Alert.alert('인터넷 연결을 확인해 주세요.');
    } finally {
      opening.current = false;
    }
  }

  return (
    <View style={styles.safe}>
      {!selection && (
        <SafeAreaView edges={['top', 'left', 'right']}>
          <View
            style={[styles.content, styles.tabContent, reviewStyles.homeHeader]}
          >
            <AppHeader />
          </View>
        </SafeAreaView>
      )}
      <RecordConnection topInset={Boolean(selection)}>
        <View style={styles.safe}>
          <View
            style={styles.safe}
            pointerEvents={selection ? 'none' : 'auto'}
            accessibilityElementsHidden={Boolean(selection)}
            importantForAccessibility={
              selection ? 'no-hide-descendants' : 'auto'
            }
          >
            <ReviewHome
              owner={owner}
              today={today}
              visible={!selection}
              onOpen={(cycle, period) => void open(cycle, period)}
            />
          </View>
          {selection && (
            <GestureHandlerRootView style={StyleSheet.absoluteFill}>
              <ReviewDetail
                cycle={selection.cycle}
                archivedPeriod={selection.period}
                today={selection.openedOn}
                onClose={close}
              />
            </GestureHandlerRootView>
          )}
        </View>
      </RecordConnection>
    </View>
  );
}

function ReviewDetail({
  cycle,
  archivedPeriod,
  today,
  onClose,
}: {
  cycle: Cycle;
  archivedPeriod?: string;
  today: Date;
  onClose: () => void;
}) {
  const { loadEntriesInRange } = useJournalEntry();
  const userId = useAuth().session?.user.id;
  const owner = userId ?? 'guest';
  const online = useRecordOnline();
  const [week, setWeek] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [editAnswers, setEditAnswers] = useState<string[] | null>(null);
  const [assessments, setAssessments] = useState<GoalAssessment[]>([]);
  const [editAssessments, setEditAssessments] = useState<GoalAssessment[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [weekly, setWeekly] = useState<
    { period: string; answer: string | undefined }[]
  >([]);
  const [done, setDone] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [busy, setBusy] = useState(false);
  const [showCompletionToast, setShowCompletionToast] = useState(false);
  const toastBottom = useTabContentBottomPadding() - 48;
  const pendingWrite = useRef<Promise<void> | null>(null);
  const [annualPage, setAnnualPage] = useState<AnnualPageId>(firstAnnualPage);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const savedAnnualDraft = useRef<AnnualDraft | null>(null);
  const annualDraftWrite = useRef<Promise<void> | null>(null);
  const annualDraftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [deleteStatus, setDeleteStatus] = useState<'confirm' | 'error'>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const diaryListY = useRef<number | null>(null);

  const reading = done && editAnswers === null;
  const inAnnualFunnel = cycle === 'year' && !done && status === 'ready';
  const contextBelow = Boolean(archivedPeriod) || cycle === 'month';

  useEffect(() => {
    if (!showCompletionToast) return;
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(completionMessage, {
        queue: true,
      });
    }
    const timeout = setTimeout(() => setShowCompletionToast(false), 3000);
    return () => clearTimeout(timeout);
  }, [showCompletionToast]);

  const { start, end } = archivedPeriod
    ? { start: archivedPeriod, end: reviewEnd(archivedPeriod, cycle) }
    : reviewPeriod(
        cycle === 'week' ? offsetDay(today, -7 * week) : today,
        cycle,
      );

  const annualLoadKey = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const key = `${owner}:${start}`;
      if (cycle === 'year' && annualLoadKey.current === key) return;
      let active = true;
      setShowCompletionToast(false);
      setStatus('loading');
      async function load() {
        await pendingWrite.current;
        if (!active) return;
        const db = await getDatabase();
        const [diary, review, weeks, loadedAssessments] = await Promise.all([
          cycle === 'year' ? [] : loadEntriesInRange(start, end),
          db.getFirstAsync<Review>(
            'SELECT * FROM reviews WHERE owner = ? AND cycle = ? AND period = ?',
            owner,
            cycle,
            start,
          ),
          cycle === 'month'
            ? db.getAllAsync<Review>(
                "SELECT * FROM reviews WHERE owner = ? AND cycle = 'week' AND period >= ? AND period < ? ORDER BY period DESC",
                owner,
                start,
                end,
              )
            : [],
          cycle === 'year' ? loadSavedAssessments(owner, start) : [],
        ]);
        if (!active) return;
        const goalAssessments =
          cycle === 'year' && !review?.done
            ? restoreGoalAssessments(
                (await loadGoalYear(owner, Number(start.slice(0, 4)))).goals,
                loadedAssessments,
              )
            : loadedAssessments;
        if (!active) return;
        const loadedAnswers = review
          ? (JSON.parse(review.answers) as string[])
          : [];
        const weeklySummaries = weeks.map(({ period, answers }) => ({
          period,
          answer: (JSON.parse(answers) as string[])[0],
        }));
        setEntries(diary);
        setWeekly(weeklySummaries);
        setAnswers(loadedAnswers);
        setEditAnswers(null);
        setAssessments(goalAssessments);
        setDeleteStatus(undefined);
        setDone(Boolean(review?.done));
        if (cycle === 'year') {
          const page = restoreAnnualPage(
            review?.draft_step,
            goalAssessments.map(({ id }) => id),
          );
          savedAnnualDraft.current = {
            page,
            answers: loadedAnswers,
            assessments: goalAssessments,
          };
          setAnnualPage(page);
          setDraftSaveFailed(false);
          annualLoadKey.current = key;
        }
        setStatus(archivedPeriod && !review?.done ? 'error' : 'ready');
      }
      void load().catch(() => {
        if (active) setStatus('error');
      });
      return () => {
        active = false;
      };
    }, [archivedPeriod, cycle, start, end, loadEntriesInRange, owner]),
  );

  const write = useCallback(async (operation: () => Promise<void>) => {
    if (pendingWrite.current) return;
    setBusy(true);
    pendingWrite.current = Promise.resolve().then(operation);
    try {
      await pendingWrite.current;
    } finally {
      pendingWrite.current = null;
      setBusy(false);
    }
  }, []);

  const persistAnnualDraft = useCallback(
    (page: AnnualPageId) => {
      const previousWrite = annualDraftWrite.current;
      const operation = async () => {
        await previousWrite?.catch(() => undefined);
        const saved = savedAnnualDraft.current;
        if (
          saved?.page === page &&
          saved.answers === answers &&
          saved.assessments === assessments
        )
          return;
        await requireRecordConnection(userId);
        await saveAnnualReview(owner, start, answers, assessments, page);
        savedAnnualDraft.current = { page, answers, assessments };
      };
      const pending = operation().finally(() => {
        if (annualDraftWrite.current === pending)
          annualDraftWrite.current = null;
      });
      annualDraftWrite.current = pending;
      return pending;
    },
    [answers, assessments, owner, start, userId],
  );

  const autoSaveAnnualDraft = useCallback(() => {
    if (!online || pendingWrite.current) return;
    void persistAnnualDraft(annualPage).then(
      () => setDraftSaveFailed(false),
      () => setDraftSaveFailed(true),
    );
  }, [annualPage, online, persistAnnualDraft]);

  useLayoutEffect(() => {
    if (!inAnnualFunnel) return;
    const timer = setTimeout(autoSaveAnnualDraft, 400);
    annualDraftTimer.current = timer;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') autoSaveAnnualDraft();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [autoSaveAnnualDraft, inAnnualFunnel]);

  const leaveOrMove = useCallback(
    (nextPage?: AnnualPageId) => {
      if (pendingWrite.current) return;
      if (!inAnnualFunnel) {
        onClose();
        return;
      }
      Keyboard.dismiss();
      clearTimeout(annualDraftTimer.current);
      void write(async () => {
        try {
          await persistAnnualDraft(nextPage ?? annualPage);
          setDraftSaveFailed(false);
          if (nextPage) {
            setAnnualPage(nextPage);
            scroll.current?.scrollTo({ y: 0, animated: false });
          } else {
            onClose();
          }
        } catch {
          setDraftSaveFailed(true);
          Alert.alert('회고를 저장하지 못했어요. 다시 시도해 주세요.');
        }
      });
    },
    [annualPage, inAnnualFunnel, onClose, persistAnnualDraft, write],
  );

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          leaveOrMove();
          return true;
        },
      );
      return () => subscription.remove();
    }, [leaveOrMove]),
  );

  function save(complete: boolean) {
    if (pendingWrite.current || !online) return;
    if (inAnnualFunnel) clearTimeout(annualDraftTimer.current);
    const draft = editAnswers ?? answers;
    const goalDraft = (
      editAnswers === null ? assessments : editAssessments
    ).map((goal) => ({ ...goal, note: goal.note.trim() }));
    if (complete && !draft.some((answer) => answer?.trim())) {
      if (inAnnualFunnel) {
        Keyboard.dismiss();
        setAnnualPage(firstAnnualPage);
        scroll.current?.scrollTo({ y: 0, animated: false });
      }
      Alert.alert('회고를 한 줄 이상 적어 주세요.');
      return;
    }
    void write(async () => {
      try {
        await requireRecordConnection(userId);
        if (cycle === 'year') {
          await annualDraftWrite.current?.catch(() => undefined);
          await saveAnnualReview(owner, start, draft, goalDraft, null);
          setAssessments(goalDraft);
          setDraftSaveFailed(false);
        } else {
          const db = await getDatabase();
          await db.runAsync(
            'INSERT OR REPLACE INTO reviews (owner, cycle, period, answers, done) VALUES (?, ?, ?, ?, ?)',
            owner,
            cycle,
            start,
            JSON.stringify(draft),
            complete ? 1 : 0,
          );
        }
        setAnswers(draft);
        setDone(complete);
        setEditAnswers(null);
        if (inAnnualFunnel) {
          scroll.current?.scrollTo({ y: 0, animated: false });
        }
        if (editAnswers === null) {
          if (complete) {
            Keyboard.dismiss();
            setShowCompletionToast(true);
          } else {
            Alert.alert('임시 저장했어요.');
          }
        }
      } catch {
        if (inAnnualFunnel) setDraftSaveFailed(true);
        Alert.alert('회고를 저장하지 못했어요. 다시 시도해 주세요.');
      }
    });
  }

  function remove() {
    if (!deleteStatus || !online) return;
    void write(async () => {
      try {
        await requireRecordConnection(userId);
        const nextAssessments =
          cycle === 'year' && !archivedPeriod
            ? restoreGoalAssessments(
                (await loadGoalYear(owner, Number(start.slice(0, 4)))).goals,
                [],
              )
            : [];
        const db = await getDatabase();
        await db.runAsync(
          'DELETE FROM reviews WHERE owner = ? AND cycle = ? AND period = ?',
          owner,
          cycle,
          start,
        );
        setAssessments(nextAssessments);
        const emptyAnswers: string[] = [];
        setAnswers(emptyAnswers);
        if (cycle === 'year') {
          savedAnnualDraft.current = {
            page: firstAnnualPage,
            answers: emptyAnswers,
            assessments: nextAssessments,
          };
          setAnnualPage(firstAnnualPage);
          setDraftSaveFailed(false);
        }
        setDone(false);
        setDeleteStatus(undefined);
        if (archivedPeriod) onClose();
      } catch {
        setDeleteStatus('error');
      }
    });
  }

  function changeAnswer(index: number, value: string) {
    if (pendingWrite.current) return;
    const update = editAnswers === null ? setAnswers : setEditAnswers;
    update((current: string[] | null) => {
      const next = [...(current ?? [])];
      next[index] = value;
      return next;
    });
  }

  const title = reviewTitle(cycle, start, end);
  const showMonthOutsideCard = status !== 'ready' || !done;
  const showDiaryLink = status === 'ready' && entries.length > 0;
  const month = Number(start.slice(5, 7));
  const prompts =
    cycle === 'week'
      ? ['한 주를 돌아보며']
      : cycle === 'month'
        ? [
            `${month}월을 한 문장으로 표현한다면?`,
            `${month}월에는 뭘 할 때 가장 행복했나요?`,
            `${month}월에 가장 힘들었던 순간을 어떻게 보냈나요?`,
            `${month}월에 조금 더 익숙해지거나 잘하게 된 건 무엇인가요?`,
            `${month}월에 평소와 다르게 해본 일 중 뭐가 기억에 남나요?`,
            `${month}월에 이루고 싶었던 일을 위해 뭘 했나요?`,
          ]
        : yearly;
  const hints =
    cycle === 'month'
      ? [
          `나의 ${month}월은…`,
          '산책, 좋아하는 사람과 보낸 시간 등',
          '그때 했던 일이나 도움을 받은 일',
          '전보다 수월해진 일이나 익숙해진 습관',
          '새로 가본 곳이나 바꿔본 일상',
          '목표를 위해 실제로 해본 일',
        ]
      : cycle === 'year'
        ? [
            '나의 한 해는…',
            '오래도록 기억하고 싶은 순간',
            '먼저 연락한 일이나 미뤄뒀다가 해본 일',
            '예전보다 편하게 내 의견을 말한 순간',
            '고마운 사람과 그 이유',
            '잠깐이라도 산책한 시간이나 가족에게 안부를 전한 일',
            '수고한 자신에게 전하는 이야기',
            '이루고 싶은 것, 닮고 싶은 모습',
            '안녕, ' + (Number(start.slice(0, 4)) + 1) + '년의 나야.',
          ]
        : [];
  const draft = editAnswers ?? answers;
  const fields = prompts.map((prompt, index) => ({
    prompt,
    prefix: cycle === 'week' ? '' : `Q${index + 1}. `,
    index,
    answered: Boolean(answers[index]?.trim()),
  }));
  const answeredFields = fields.filter(({ answered }) => answered);
  const unansweredFields = fields.filter(({ answered }) => !answered);
  const goalDraft = editAnswers === null ? assessments : editAssessments;
  const renderGoalAssessments = (goals: GoalAssessment[]) => (
    <GoalAssessments
      goals={goals}
      reading={reading}
      busy={busy}
      inFunnel={inAnnualFunnel}
      onChange={(id, change) => {
        if (pendingWrite.current || !online) return;
        const update =
          editAnswers === null ? setAssessments : setEditAssessments;
        update((previous) =>
          previous.map((goal) =>
            goal.id === id ? { ...goal, ...change } : goal,
          ),
        );
      }}
    />
  );
  const annualSections = getAnnualSections(goalDraft.map(({ id }) => id));
  const annualPages = annualSections.flatMap(({ pages }, sectionIndex) =>
    pages.map((page, indexInSection) => ({
      ...page,
      sectionIndex,
      indexInSection,
    })),
  );
  const pageIndex = Math.max(
    0,
    annualPages.findIndex(({ id }) => id === annualPage),
  );
  const currentPage = annualPages[pageIndex];
  const currentSection = annualSections[currentPage.sectionIndex];
  const previousPage = annualPages[pageIndex - 1];
  const nextPage = annualPages[pageIndex + 1];
  const pageFields = !inAnnualFunnel
    ? fields
    : 'answerIndex' in currentPage
      ? [fields[currentPage.answerIndex]]
      : [];

  function renderPrompt({ prompt, prefix }: (typeof fields)[number]) {
    return (
      <>
        {prefix !== '' && (
          <NativeText style={reviewStyles.questionNumber}>{prefix}</NativeText>
        )}
        {prompt}
      </>
    );
  }

  function renderCompletedField(field: (typeof fields)[number]) {
    const { prompt, prefix, index } = field;
    const editingQuestion = cycle !== 'week' && !reading;
    const value = draft[index] ?? '';
    const hint = hints[index] ?? '한 주를 돌아본 생각을 적어 보세요.';
    const showHint = editingQuestion && value.length === 0;
    const input = (
      <TextInput
        multiline
        scrollEnabled={false}
        accessibilityLabel={reading ? undefined : prefix + prompt}
        accessibilityHint={showHint ? hint : undefined}
        value={value}
        editable={!reading && !busy}
        placeholder={editingQuestion ? undefined : hint}
        placeholderTextColor={color.muted}
        underlineColorAndroid="transparent"
        style={
          editingQuestion
            ? [
                styles.body,
                reviewStyles.questionInput,
                showHint && StyleSheet.absoluteFill,
              ]
            : reviewStyles.completedInput
        }
        onChangeText={(text) => changeAnswer(index, text)}
      />
    );
    return (
      <View key={prompt} style={reviewStyles.answer}>
        {cycle !== 'week' && (
          <Text
            style={editingQuestion ? reviewStyles.questionPrompt : styles.muted}
          >
            {renderPrompt(field)}
          </Text>
        )}
        {editingQuestion ? (
          <View
            style={[
              reviewStyles.outlinedInput,
              reviewStyles.questionInputFrame,
            ]}
          >
            {showHint && (
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.muted, reviewStyles.questionPlaceholder]}
              >
                {hint}
              </Text>
            )}
            {input}
          </View>
        ) : (
          input
        )}
      </View>
    );
  }
  const context = cycle !== 'year' && (
    <View
      style={reviewStyles.context}
      onLayout={(event) => {
        diaryListY.current = event.nativeEvent.layout.y;
      }}
    >
      {contextBelow && (
        <Text style={styles.heading} accessibilityRole="header">
          관련 일기
        </Text>
      )}
      {entries.length === 0 && (
        <Text style={[styles.muted, reviewStyles.emptyEntries]}>
          이 기간의 일기가 없어요.
        </Text>
      )}
      {entries.map((entry) => (
        <View key={entry.date} style={styles.card}>
          <Text style={styles.muted}>{dateLabel(entry.date)}</Text>
          <Text style={styles.body}>{entry.body}</Text>
        </View>
      ))}
      {weekly.map((review) => (
        <View key={review.period} style={styles.card}>
          <Text style={styles.muted}>{dateLabel(review.period)} 주간 회고</Text>
          <Text style={styles.body}>{review.answer}</Text>
        </View>
      ))}
    </View>
  );
  const detail = (
    <Page scrollRef={scroll} modal={inAnnualFunnel}>
      <View style={reviewStyles.detailHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="회고 목록으로 돌아가기"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => leaveOrMove()}
          style={({ pressed }) => [
            reviewStyles.back,
            (busy || pressed) && reviewStyles.pressed,
          ]}
        >
          <ChevronLeft color={color.ink} size={22} />
        </Pressable>
        <Text style={styles.heading} accessibilityRole="header">
          {reviewTitles[cycle]}
        </Text>
      </View>
      {cycle === 'week' && !archivedPeriod ? (
        <View style={reviewStyles.weekPeriod}>
          <View style={styles.row}>
            <Text style={[styles.muted, reviewStyles.period]}>{title}</Text>
            <View style={reviewStyles.weekControls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="이전 주"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => {
                  setStatus('loading');
                  setWeek((value) => value + 1);
                }}
                style={({ pressed }) => [
                  reviewStyles.arrow,
                  (busy || pressed) && reviewStyles.pressed,
                ]}
              >
                <ChevronLeft color={color.ink} size={18} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="다음 주"
                accessibilityState={{ disabled: busy || week === 0 }}
                disabled={busy || week === 0}
                onPress={() => {
                  setStatus('loading');
                  setWeek((value) => value - 1);
                }}
                style={({ pressed }) => [
                  reviewStyles.arrow,
                  (busy || week === 0) && reviewStyles.disabled,
                  pressed && reviewStyles.pressed,
                ]}
              >
                <ChevronRight color={color.ink} size={18} />
              </Pressable>
            </View>
          </View>
          <Text style={styles.muted}>
            회고는 일기 목록 맨 아래에서 쓸 수 있어요.{'\n'}
            이번 주 회고는 다음 주 월요일부터 쓸 수 있어요.
          </Text>
          <View style={reviewStyles.divider} />
        </View>
      ) : cycle === 'month' ? (
        (showMonthOutsideCard || showDiaryLink) && (
          <View style={styles.row}>
            {showMonthOutsideCard && (
              <Text style={[styles.muted, reviewStyles.period]}>{title}</Text>
            )}
            {showDiaryLink && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (diaryListY.current !== null) {
                    scroll.current?.scrollTo({
                      y: Math.max(0, diaryListY.current - 12),
                      animated: true,
                    });
                  }
                }}
                style={({ pressed }) => [
                  reviewStyles.diaryLink,
                  pressed && reviewStyles.pressed,
                ]}
              >
                <Text style={styles.muted}>관련 일기 보기</Text>
                <ChevronDown color={color.muted} size={14} />
              </Pressable>
            )}
          </View>
        )
      ) : cycle === 'year' ? null : (
        <Text style={styles.muted}>{title}</Text>
      )}
      {status === 'loading' && (
        <Text style={styles.muted}>회고를 불러오는 중이에요.</Text>
      )}
      {status === 'error' && (
        <Text style={styles.muted}>회고를 불러오지 못했어요.</Text>
      )}
      {status === 'ready' && (
        <>
          {!contextBelow && context}
          {done ? (
            <View style={styles.card}>
              <RecordCardHeader
                label={cycle === 'week' ? prompts[0] : title}
                record="회고"
                compact
                busy={busy}
                hideActions={!reading}
                onEdit={() => {
                  setEditAnswers(answers);
                  setEditAssessments(assessments);
                }}
                onDelete={() => setDeleteStatus('confirm')}
              />
              {cycle === 'year' ? (
                annualSections
                  .flatMap(({ id, title, start, end }) => {
                    const sectionFields = fields
                      .slice(start, end)
                      .filter(({ answered }) => !reading || answered);
                    return id === 'goals' || sectionFields.length
                      ? [{ id, title, sectionFields }]
                      : [];
                  })
                  .map(({ id, title, sectionFields }, index) => (
                    <View
                      key={id}
                      style={[
                        reviewStyles.annualSection,
                        index > 0
                          ? reviewStyles.annualSectionBreak
                          : reviewStyles.annualFirstSection,
                      ]}
                    >
                      <Text style={styles.heading} accessibilityRole="header">
                        {title}
                      </Text>
                      {id === 'goals'
                        ? renderGoalAssessments(goalDraft)
                        : sectionFields.map(renderCompletedField)}
                    </View>
                  ))
              ) : cycle === 'month' ? (
                <View style={reviewStyles.monthlyQuestions}>
                  {answeredFields.map(renderCompletedField)}
                  {!reading &&
                    answeredFields.length > 0 &&
                    unansweredFields.length > 0 && (
                      <View style={reviewStyles.monthlyQuestionDivider} />
                    )}
                  {!reading && unansweredFields.map(renderCompletedField)}
                </View>
              ) : (
                (reading ? answeredFields : fields).map(renderCompletedField)
              )}
            </View>
          ) : (
            <>
              {inAnnualFunnel && (
                <View style={reviewStyles.annualStepHeader}>
                  <View style={reviewStyles.annualProgressRow}>
                    <Text
                      style={styles.muted}
                      accessibilityLabel={`전체 ${annualSections.length}단계 중 ${currentPage.sectionIndex + 1}단계, ${currentSection.pages.length}개 ${currentSection.id === 'goals' ? '목표' : '질문'} 중 ${currentPage.indexInSection + 1}번째`}
                    >
                      {currentPage.sectionIndex + 1} / {annualSections.length}
                    </Text>
                    <View
                      style={reviewStyles.progressBar}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      {annualSections.map(({ id, pages }, index) => {
                        const fraction =
                          index < currentPage.sectionIndex
                            ? 1
                            : index === currentPage.sectionIndex
                              ? (currentPage.indexInSection + 1) / pages.length
                              : 0;
                        return (
                          <View key={id} style={reviewStyles.progressTrack}>
                            <View
                              style={[
                                reviewStyles.progressFill,
                                { width: `${fraction * 100}%` },
                              ]}
                            />
                          </View>
                        );
                      })}
                    </View>
                  </View>
                  <Text
                    style={styles.heading}
                    accessibilityRole="header"
                    accessibilityLiveRegion="polite"
                  >
                    {currentSection.title}
                  </Text>
                </View>
              )}
              {inAnnualFunnel &&
                'goalId' in currentPage &&
                renderGoalAssessments(
                  goalDraft.filter(({ id }) => id === currentPage.goalId),
                )}
              {pageFields.map((field) => (
                <View
                  key={field.prompt}
                  style={
                    inAnnualFunnel ? reviewStyles.annualAnswer : styles.card
                  }
                >
                  <Text style={styles.body}>{renderPrompt(field)}</Text>
                  <TextInput
                    multiline
                    accessibilityLabel={field.prefix + field.prompt}
                    value={draft[field.index] ?? ''}
                    editable={!busy}
                    placeholder={
                      hints[field.index] ?? '한 주를 돌아본 생각을 적어 보세요.'
                    }
                    placeholderTextColor={color.muted}
                    style={[
                      styles.input,
                      inAnnualFunnel && reviewStyles.outlinedInput,
                    ]}
                    onChangeText={(value) => changeAnswer(field.index, value)}
                  />
                </View>
              ))}
            </>
          )}
          {!inAnnualFunnel && !reading && (
            <View
              style={
                cycle !== 'week' && !done
                  ? reviewStyles.stackedActions
                  : [
                      reviewStyles.actions,
                      (cycle === 'week' || done) && reviewStyles.centerActions,
                    ]
              }
            >
              {done ? (
                <>
                  <Button
                    label="취소"
                    disabled={busy}
                    onPress={() => setEditAnswers(null)}
                  />
                  <Button
                    label="수정 저장"
                    primary
                    disabled={busy}
                    onPress={() => save(true)}
                  />
                </>
              ) : (
                <>
                  <Button
                    label={cycle === 'week' ? '회고 저장' : '임시 저장'}
                    primary={cycle === 'week'}
                    fullWidth={cycle !== 'week'}
                    disabled={busy}
                    onPress={() => save(cycle === 'week')}
                  />
                  {cycle !== 'week' && (
                    <Button
                      label="회고 완료"
                      primary
                      fullWidth
                      disabled={busy}
                      onPress={() => save(true)}
                    />
                  )}
                </>
              )}
            </View>
          )}
          {cycle === 'month' && <View style={reviewStyles.contextDivider} />}
          {contextBelow && context}
          {online && reading && deleteStatus && (
            <Dialog
              title="회고를 삭제할까요?"
              message={
                deleteStatus === 'error'
                  ? '회고를 삭제하지 못했어요. 다시 시도해 주세요.'
                  : '삭제한 회고는 복구할 수 없어요.'
              }
              onClose={() => {
                if (!busy) setDeleteStatus(undefined);
              }}
            >
              <Button
                label="취소"
                disabled={busy}
                onPress={() => setDeleteStatus(undefined)}
              />
              <Button
                label={busy ? '삭제 중…' : '삭제'}
                primary
                disabled={busy}
                onPress={remove}
              />
            </Dialog>
          )}
        </>
      )}
    </Page>
  );

  if (!inAnnualFunnel) {
    return (
      <View style={styles.safe}>
        {detail}
        {status === 'ready' && reading && showCompletionToast && (
          <View
            pointerEvents="none"
            style={[reviewStyles.toastPosition, { bottom: toastBottom }]}
          >
            <Text accessibilityLiveRegion="polite" style={reviewStyles.toast}>
              {completionMessage}
            </Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <Modal
      visible={online}
      presentationStyle="fullScreen"
      onRequestClose={() => leaveOrMove()}
    >
      <GestureHandlerRootView
        style={styles.safe}
        onAccessibilityEscape={() => leaveOrMove()}
      >
        <KeyboardAvoidingView
          style={styles.safe}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {detail}
          <SafeAreaView edges={['bottom', 'left', 'right']}>
            <View style={[styles.content, reviewStyles.annualFooter]}>
              {draftSaveFailed && (
                <View style={styles.row}>
                  <Text
                    style={[styles.muted, reviewStyles.period]}
                    accessibilityLiveRegion="polite"
                  >
                    회고를 저장하지 못했어요.
                  </Text>
                  <Button
                    label="다시 시도"
                    disabled={busy}
                    onPress={autoSaveAnnualDraft}
                  />
                </View>
              )}
              <View style={styles.row}>
                {previousPage && (
                  <Button
                    label="이전"
                    disabled={busy}
                    onPress={() => leaveOrMove(previousPage.id)}
                  />
                )}
                <View style={reviewStyles.primaryAction}>
                  <Button
                    label={nextPage ? '다음' : '회고 완료'}
                    primary
                    fullWidth
                    disabled={busy}
                    onPress={() =>
                      nextPage ? leaveOrMove(nextPage.id) : save(true)
                    }
                  />
                </View>
              </View>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const reviewStyles = StyleSheet.create({
  homeHeader: { paddingBottom: 12 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: {
    marginLeft: -18,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekPeriod: { gap: 8 },
  divider: {
    alignSelf: 'center',
    width: 96,
    height: 1,
    marginVertical: 16,
    backgroundColor: color.muted,
    opacity: 0.3,
  },
  emptyEntries: { textAlign: 'center' },
  context: { gap: styles.content.gap },
  contextDivider: {
    height: 1,
    backgroundColor: color.line,
    marginTop: 12,
    marginBottom: 8,
  },
  annualSection: { gap: 14 },
  annualFirstSection: { marginTop: 8 },
  annualSectionBreak: {
    borderTopWidth: 1,
    borderTopColor: color.line,
    marginTop: 16,
    paddingTop: 26,
  },
  annualStepHeader: { gap: 6 },
  annualAnswer: { gap: 10 },
  outlinedInput: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#d6d3d1',
    borderRadius: 12,
  },
  annualProgressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  progressBar: { flex: 1, flexDirection: 'row', gap: 4 },
  progressTrack: {
    flex: 1,
    height: 5,
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: color.line,
  },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: color.ink },
  annualFooter: { paddingTop: 10, paddingBottom: 12, gap: 8 },
  primaryAction: { flex: 1 },
  toastPosition: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  toast: {
    ...styles.muted,
    color: color.white,
    backgroundColor: color.ink,
    textAlign: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    overflow: 'hidden',
  },
  diaryLink: {
    minHeight: 44,
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  period: { flexShrink: 1 },
  weekControls: { flexDirection: 'row' },
  arrow: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stackedActions: { gap: 10 },
  centerActions: { justifyContent: 'center' },
  answer: { gap: 4 },
  monthlyQuestions: { gap: 22 },
  monthlyQuestionDivider: {
    height: 1,
    marginVertical: 8,
    backgroundColor: color.line,
  },
  questionPrompt: { ...styles.body, fontWeight: '500' },
  questionNumber: { color: '#8B5E46' },
  questionInputFrame: {
    minHeight: 48,
    justifyContent: 'center',
    padding: 0,
  },
  questionInput: {
    minHeight: 46,
    paddingHorizontal: 12,
    // The iOS multiline input draws the text below the visual center.
    paddingTop: Platform.OS === 'ios' ? 7 : 10,
    paddingBottom: Platform.OS === 'ios' ? 13 : 10,
    textAlignVertical: 'top',
  },
  questionPlaceholder: { paddingHorizontal: 12, paddingVertical: 8 },
  completedInput: {
    ...styles.body,
    padding: 0,
    textAlignVertical: 'top',
    // Align the native input's text with the diary card's Text baseline.
    top: -3,
  },
  disabled: { opacity: 0.3 },
  pressed: { opacity: 0.65 },
});
