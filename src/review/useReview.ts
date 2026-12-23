import { useAnnualDraft } from './useAnnualDraft';
import { useJournalEntry } from '../journal/useJournalEntry';
import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { useAccountId } from '../auth/AccountScope';
import { type Cycle, offsetDay, reviewEnd, reviewPeriod } from '../dates';
import {
  requireRecordConnection,
  useRecordOnline,
} from '../goals/RecordConnection';
import { restoreGoalAssessments, type GoalAssessment } from '../goals/rules';
import { loadGoalYear } from '../goals/storage';
import {
  firstAnnualPage,
  restoreAnnualPage,
  type AnnualPageId,
} from './annualSteps';
import {
  deleteReview,
  ensureReviewStorageReady,
  loadReview,
  loadWeeklySummaries,
  saveAnnualReview,
  saveReview,
  type ReviewAnswers,
} from './storage';
import type { Entry } from '../store';
import { isStoredDataError } from '../storedJson';

type Content = { answers: ReviewAnswers; assessments: GoalAssessment[] };
type Editor =
  | { mode: 'writing' | 'reading'; content: Content }
  | { mode: 'editing'; content: Content; original: Content };

export function useReview({
  cycle,
  archivedPeriod,
  today,
  onClose,
  scrollToTop,
}: {
  scrollToTop: () => void;
  cycle: Cycle;
  archivedPeriod?: string;
  today: Date;
  onClose: () => void;
}) {
  const { loadEntriesInRange } = useJournalEntry();
  const owner = useAccountId();
  const online = useRecordOnline();
  const [week, setWeek] = useState(0);

  const [editor, setEditor] = useState<Editor>({
    mode: 'writing',
    content: { answers: [], assessments: [] },
  });
  const { answers, assessments } = editor.content;
  const reading = editor.mode === 'reading';
  const done = editor.mode !== 'writing';
  const original = editor.mode === 'editing' ? editor.original : editor.content;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // 편집 중인 대상은 포커스 복귀 시 참고 자료만 다시 읽는다.
  const editingKey = useRef<string | null>(null);
  const [contextStatus, setContextStatus] = useState<
    'loading' | 'ready' | 'error'
  >('ready');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [weekly, setWeekly] = useState<
    { period: string; answer: string | null | undefined }[]
  >([]);
  const [damagedWeekly, setDamagedWeekly] = useState(0);
  // 손상된 데이터일 때만 복구 동작을 보여주고 일시적인 오류는 다시 시도만 허용한다.
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'error' | 'damaged-review' | 'damaged-goals'
  >('loading');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showCompletionToast, setShowCompletionToast] = useState(false);
  const pendingWrite = useRef<Promise<void> | null>(null);
  const [annualPage, setAnnualPage] = useState<AnnualPageId>(firstAnnualPage);
  const [completionFailed, setCompletionFailed] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState<'confirm' | 'error'>();
  const inAnnualFunnel = cycle === 'year' && !done && status === 'ready';
  const { start, end } = archivedPeriod
    ? { start: archivedPeriod, end: reviewEnd(archivedPeriod, cycle) }
    : reviewPeriod(
        cycle === 'week' ? offsetDay(today, -7 * week) : today,
        cycle,
      );
  const {
    reset: resetDraft,
    drain,
    persist: persistAnnualDraft,
    retry: retryDraft,
    failed: draftFailed,
  } = useAnnualDraft({
    owner,
    period: start,
    enabled: inAnnualFunnel,
    online,
    pendingWrite,
    page: annualPage,
    answers,
    assessments,
  });

  const key = JSON.stringify([owner, cycle, start]);
  const annualLoadKey = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      // reload가 attempt를 올리면 같은 기간이라도 처음부터 다시 조회한다.
      void attempt;
      if (cycle === 'year' && annualLoadKey.current === key) return;
      let active = true;
      setShowCompletionToast(false);
      const preserveEditor = editingKey.current === key;
      if (!preserveEditor) setStatus('loading');
      setContextStatus('loading');
      setEntries([]);
      setWeekly([]);
      setDamagedWeekly(0);
      async function load() {
        await pendingWrite.current;
        if (!active) return;
        await ensureReviewStorageReady();
        if (!active) return;
        const [diary, weeklySummaries, review] = await Promise.all([
          cycle === 'year' ? [] : loadEntriesInRange(start, end, 'review'),
          cycle === 'month'
            ? loadWeeklySummaries(owner, start, end)
            : { summaries: [], damaged: 0 },
          preserveEditor ? null : loadReview(owner, cycle, start),
        ]);
        if (!active) return;
        setEntries(diary);
        setWeekly(weeklySummaries.summaries);
        setDamagedWeekly(weeklySummaries.damaged);
        setContextStatus('ready');
        if (preserveEditor) return;
        const loadedAssessments = review?.assessments ?? [];
        const goalAssessments =
          cycle === 'year' && !review?.done
            ? restoreGoalAssessments(
                (await loadGoalYear(owner, Number(start.slice(0, 4)))).goals,
                loadedAssessments,
              )
            : loadedAssessments;
        if (!active) return;
        const loadedAnswers = review?.answers ?? [];
        setEditor({
          mode: review?.done ? 'reading' : 'writing',
          content: { answers: loadedAnswers, assessments: goalAssessments },
        });
        setDeleteStatus(undefined);
        if (cycle === 'year') {
          const page = restoreAnnualPage(
            review?.draftStep,
            goalAssessments.map(({ id }) => id),
          );
          resetDraft({
            page,
            answers: loadedAnswers,
            assessments: goalAssessments,
          });
          setAnnualPage(page);
          setCompletionFailed(false);
          annualLoadKey.current = key;
        }
        setStatus(archivedPeriod && !review?.done ? 'error' : 'ready');
      }
      void load().catch((error: unknown) => {
        if (!active) return;
        if (preserveEditor) setContextStatus('error');
        else if (!isStoredDataError(error)) setStatus('error');
        else if (error.column === 'yearly_goals.data')
          setStatus('damaged-goals');
        else if (
          error.column === 'reviews.answers' ||
          error.column === 'reviews.goal_assessments'
        )
          setStatus('damaged-review');
        else setStatus('error');
      });
      return () => {
        active = false;
      };
    }, [
      archivedPeriod,
      cycle,
      start,
      end,
      loadEntriesInRange,
      owner,
      key,
      resetDraft,
      attempt,
    ]),
  );

  // 조회를 처음부터 다시 실행한다. 편집 중인 내용이 없을 때만 호출한다.
  const reload = useCallback(() => {
    annualLoadKey.current = null;
    editingKey.current = null;
    setAttempt((value) => value + 1);
  }, []);

  const write = useCallback(async (operation: () => Promise<void>) => {
    if (pendingWrite.current) return;
    setBusy(true);
    pendingWrite.current = Promise.resolve().then(operation);
    try {
      await pendingWrite.current;
    } finally {
      pendingWrite.current = null;
      if (mounted.current) setBusy(false);
    }
  }, []);

  const leaveOrMove = useCallback(
    (nextPage?: AnnualPageId) => {
      if (pendingWrite.current) return;
      if (!inAnnualFunnel) {
        onClose();
        return;
      }
      Keyboard.dismiss();
      setCompletionFailed(false);
      void write(async () => {
        try {
          await persistAnnualDraft(nextPage ?? annualPage);

          if (!mounted.current) return;

          if (nextPage) {
            setAnnualPage(nextPage);
            scrollToTop();
          } else {
            onClose();
          }
        } catch {
          if (!mounted.current) return;

          Alert.alert('회고를 저장하지 못했어요. 다시 시도해 주세요.');
        }
      });
    },
    [
      annualPage,
      inAnnualFunnel,
      onClose,
      persistAnnualDraft,
      write,
      scrollToTop,
    ],
  );

  function save(complete: boolean) {
    if (pendingWrite.current || !online) return;

    const draft = answers;
    const goalDraft = assessments.map((goal) => ({
      ...goal,
      note: goal.note.trim(),
    }));
    if (complete && !draft.some((answer) => answer?.trim())) {
      if (inAnnualFunnel) {
        Keyboard.dismiss();
        setCompletionFailed(false);
        setAnnualPage(firstAnnualPage);
        scrollToTop();
      }
      Alert.alert('회고를 한 줄 이상 적어 주세요.');
      return;
    }
    editingKey.current = key;
    void write(async () => {
      try {
        if (cycle === 'year') {
          await drain();
          if (!mounted.current) return;
        }
        await requireRecordConnection(owner);
        if (!mounted.current) return;
        if (cycle === 'year') {
          await saveAnnualReview(owner, start, draft, goalDraft, null);
        } else {
          await saveReview(owner, cycle, start, draft, complete);
        }

        if (!mounted.current) return;
        if (cycle === 'year') setCompletionFailed(false);
        editingKey.current = null;
        setEditor({
          mode: complete ? 'reading' : 'writing',
          content: { answers: draft, assessments: goalDraft },
        });
        if (inAnnualFunnel) {
          scrollToTop();
        }
        if (editor.mode === 'writing') {
          if (complete) {
            Keyboard.dismiss();
            setShowCompletionToast(true);
          } else {
            Alert.alert('임시 저장했어요.');
          }
        }
      } catch {
        if (!mounted.current) return;
        if (inAnnualFunnel) setCompletionFailed(true);
        Alert.alert('회고를 저장하지 못했어요. 다시 시도해 주세요.');
      }
    });
  }

  function remove() {
    if (!deleteStatus || !online) return;
    const damaged = status === 'damaged-review';
    void write(async () => {
      try {
        if (cycle === 'year') {
          await drain();
          if (!mounted.current) return;
        }
        await requireRecordConnection(owner);
        if (!mounted.current) return;
        await deleteReview(owner, cycle, start);
        if (!mounted.current) return;
        setDeleteStatus(undefined);
        if (archivedPeriod) {
          onClose();
          return;
        }
        // 연간 회고는 목표를 다시 읽어야 하므로 지운 뒤 처음부터 조회한다.
        // 목표가 손상돼 있어도 회고 삭제는 이미 끝난 상태다.
        if (damaged || cycle === 'year') {
          reload();
          return;
        }
        setEditor({
          mode: 'writing',
          content: { answers: [], assessments: [] },
        });
      } catch {
        if (mounted.current) setDeleteStatus('error');
      }
    });
  }

  function moveWeek(delta: 1 | -1) {
    if (pendingWrite.current) return;
    editingKey.current = null;
    setStatus('loading');
    setWeek((value) => value + delta);
  }

  function edit() {
    if (!reading || pendingWrite.current) return;
    editingKey.current = key;
    setEditor({
      mode: 'editing',
      original: editor.content,
      content: editor.content,
    });
  }

  function cancelEdit() {
    if (editor.mode !== 'editing' || pendingWrite.current) return;
    editingKey.current = null;
    setEditor({ mode: 'reading', content: editor.original });
  }

  function changeContent(update: (current: Content) => Content) {
    if (pendingWrite.current) return;
    editingKey.current = key;
    setEditor((current) =>
      current.mode === 'reading'
        ? current
        : { ...current, content: update(current.content) },
    );
  }

  function changeAnswer(index: number, value: string) {
    changeContent((current) => {
      const next = [...current.answers];
      next[index] = value;
      return { ...current, answers: next };
    });
  }

  function changeAssessment(id: string, change: Partial<GoalAssessment>) {
    if (!online) return;
    changeContent((current) => ({
      ...current,
      assessments: current.assessments.map((goal) =>
        goal.id === id ? { ...goal, ...change } : goal,
      ),
    }));
  }
  return {
    week,
    moveWeek,
    start,
    end,
    online,
    contextStatus,
    entries,
    weekly,
    status,
    busy,
    reading,
    done,
    inAnnualFunnel,
    original,
    content: editor.content,
    edit,
    cancelEdit,
    changeAnswer,
    changeAssessment,
    save,
    remove,
    deleteStatus,
    setDeleteStatus,
    damagedWeekly,
    reload,
    annualPage,
    leaveOrMove,
    retryAnnualSave: completionFailed ? () => save(true) : retryDraft,
    annualSaveError: completionFailed
      ? '회고를 완료하지 못했어요.'
      : draftFailed
        ? '회고를 저장하지 못했어요.'
        : null,
    showCompletionToast,
    setShowCompletionToast,
  };
}
