import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { AppState } from 'react-native';
import { requireRecordConnection } from '../goals/RecordConnection';
import type { GoalAssessment } from '../goals/rules';
import type { AnnualPageId } from './annualSteps';
import { saveAnnualReview, type ReviewAnswers } from './storage';

type Draft = {
  page: AnnualPageId;
  answers: ReviewAnswers;
  assessments: GoalAssessment[];
};

export function useAnnualDraft({
  owner,
  period,
  enabled,
  online,
  pendingWrite,
  page,
  answers,
  assessments,
}: Draft & {
  owner: string;
  period: string;
  enabled: boolean;
  online: boolean;
  pendingWrite: RefObject<Promise<void> | null>;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saved = useRef<Draft | null>(null);
  const tail = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [owner, period],
  );
  const reset = useCallback((draft: Draft) => {
    generation.current++;
    saved.current = draft;
    setFailed(false);
  }, []);

  // 명시적 작업이 pendingWrite를 선점한 뒤에는 새 자동저장이 들어오지 않는다.
  const drain = useCallback(async () => {
    clearTimeout(timer.current);
    await tail.current?.catch(() => undefined);
  }, []);

  const persist = useCallback(
    (target: AnnualPageId) => {
      clearTimeout(timer.current);
      const previous = tail.current;
      const session = generation.current;
      async function run() {
        await previous?.catch(() => undefined);
        if (session !== generation.current) return;
        const last = saved.current;
        if (
          last?.page === target &&
          last.answers === answers &&
          last.assessments === assessments
        )
          return;
        await requireRecordConnection(owner);
        if (session !== generation.current) return;
        await saveAnnualReview(owner, period, answers, assessments, target);
        if (session === generation.current)
          saved.current = { page: target, answers, assessments };
      }
      // 실제 저장 순서는 유지하되 실패 표시는 마지막 요청만 갱신한다.
      const request = run();
      tail.current = request;
      function settle(error: boolean) {
        if (tail.current !== request) return;
        tail.current = null;
        if (session === generation.current) setFailed(error);
      }
      void request.then(
        () => settle(false),
        () => settle(true),
      );
      return request;
    },
    [answers, assessments, owner, period],
  );

  const retry = useCallback(() => {
    if (!enabled || !online || pendingWrite.current) return;
    void persist(page);
  }, [enabled, online, pendingWrite, persist, page]);

  useLayoutEffect(() => {
    if (!enabled || !online) return;
    timer.current = setTimeout(retry, 400);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') retry();
    });
    return () => {
      clearTimeout(timer.current);
      subscription.remove();
    };
  }, [enabled, online, retry]);

  return { reset, drain, persist, retry, failed };
}
