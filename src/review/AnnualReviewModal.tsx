import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, color, styles, Text } from '../ui';
import type { getAnnualNavigation } from './annualSteps';
import type { useReview } from './useReview';

type Navigation = ReturnType<typeof getAnnualNavigation>;

export function AnnualProgress({ navigation }: { navigation: Navigation }) {
  const { annualSections, currentPage, currentSection } = navigation;
  return (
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
  );
}

type Props = Pick<
  ReturnType<typeof useReview>,
  'online' | 'busy' | 'annualSaveError' | 'retryAnnualSave' | 'leaveOrMove'
> & {
  navigation: Navigation;
  onComplete: () => void;
  children: ReactNode;
};

export function AnnualReviewModal({
  online,
  busy,
  annualSaveError,
  retryAnnualSave,
  leaveOrMove,
  navigation,
  onComplete,
  children,
}: Props) {
  const { previousPage, nextPage } = navigation;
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
          {children}
          <SafeAreaView edges={['bottom', 'left', 'right']}>
            <View style={[styles.content, reviewStyles.annualFooter]}>
              {annualSaveError && (
                <View style={styles.row}>
                  <Text
                    style={[styles.muted, reviewStyles.period]}
                    accessibilityLiveRegion="polite"
                  >
                    {annualSaveError}
                  </Text>
                  <Button
                    label="다시 시도"
                    disabled={busy}
                    onPress={retryAnnualSave}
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
                      nextPage ? leaveOrMove(nextPage.id) : onComplete()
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
  annualStepHeader: { gap: 6 },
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
  period: { flexShrink: 1 },
});
