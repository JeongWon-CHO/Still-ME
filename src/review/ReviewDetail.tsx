import { useFocusEffect } from 'expo-router';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  Pressable,
  type ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { Cycle } from '../dates';
import { Dialog } from '../Dialog';
import { RecordCardHeader } from '../RecordCardHeader';
import { AnnualProgress, AnnualReviewModal } from './AnnualReviewModal';
import { getAnnualNavigation } from './annualSteps';
import { ReviewQuestions, weeklyPrompt } from './ReviewQuestions';
import { reviewTitle, reviewTitles } from './labels';
import { RelatedRecords } from './RelatedRecords';
import { ReviewRecovery } from './ReviewRecovery';
import { useReview } from './useReview';
import {
  Button,
  color,
  Page,
  styles,
  Text,
  useTabContentBottomPadding,
} from '../ui';

const completionMessage = '회고를 완료했어요.';

export function ReviewDetail({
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
  const toastBottom = useTabContentBottomPadding() - 48;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const diaryListY = useRef<number | null>(null);

  const scrollToTop = useCallback(
    () => scroll.current?.scrollTo({ y: 0, animated: false }),
    [],
  );
  const {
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
    content,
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
    retryAnnualSave,
    annualSaveError,
    showCompletionToast,
    setShowCompletionToast,
  } = useReview({ cycle, archivedPeriod, today, onClose, scrollToTop });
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
  }, [showCompletionToast, setShowCompletionToast]);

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

  const title = reviewTitle(cycle, start, end);
  const showMonthOutsideCard = status !== 'ready' || !done;
  const showDiaryLink = status === 'ready' && entries.length > 0;
  const navigation = getAnnualNavigation(
    content.assessments.map(({ id }) => id),
    annualPage,
  );
  const context = cycle !== 'year' && (
    <RelatedRecords
      showHeading={contextBelow}
      contextStatus={contextStatus}
      entries={entries}
      weekly={weekly}
      damagedWeekly={damagedWeekly}
      onLayout={(event) => {
        diaryListY.current = event.nativeEvent.layout.y;
      }}
    />
  );
  const questions = (
    <ReviewQuestions
      cycle={cycle}
      start={start}
      reading={reading}
      busy={busy}
      done={done}
      inAnnualFunnel={inAnnualFunnel}
      content={content}
      original={original}
      changeAnswer={changeAnswer}
      changeAssessment={changeAssessment}
      navigation={navigation}
    />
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
                onPress={() => moveWeek(1)}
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
                onPress={() => moveWeek(-1)}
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
      {status !== 'ready' && (
        <ReviewRecovery
          status={status}
          year={start.slice(0, 4)}
          busy={busy}
          online={online}
          deleteStatus={deleteStatus}
          setDeleteStatus={setDeleteStatus}
          reload={reload}
          remove={remove}
        />
      )}
      {status === 'ready' && (
        <>
          {!contextBelow && context}
          {done ? (
            <View style={styles.card}>
              <RecordCardHeader
                label={cycle === 'week' ? weeklyPrompt : title}
                record="회고"
                compact
                busy={busy}
                hideActions={!reading}
                onEdit={edit}
                onDelete={() => setDeleteStatus('confirm')}
              />

              {questions}
            </View>
          ) : (
            <>
              {inAnnualFunnel && <AnnualProgress navigation={navigation} />}
              {questions}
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
                  <Button label="취소" disabled={busy} onPress={cancelEdit} />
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
    <AnnualReviewModal
      online={online}
      busy={busy}
      annualSaveError={annualSaveError}
      retryAnnualSave={retryAnnualSave}
      leaveOrMove={leaveOrMove}
      navigation={navigation}
      onComplete={() => save(true)}
    >
      {detail}
    </AnnualReviewModal>
  );
}

const reviewStyles = StyleSheet.create({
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
  contextDivider: {
    height: 1,
    backgroundColor: color.line,
    marginTop: 12,
    marginBottom: 8,
  },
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
  disabled: { opacity: 0.3 },
  pressed: { opacity: 0.65 },
});
