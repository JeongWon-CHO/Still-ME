import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { dateLabel } from '../dates';
import { styles, Text } from '../ui';
import type { useReview } from './useReview';

type Props = Pick<
  ReturnType<typeof useReview>,
  'contextStatus' | 'entries' | 'weekly' | 'damagedWeekly'
> & {
  showHeading: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
};

export function RelatedRecords({
  showHeading,
  contextStatus,
  entries,
  weekly,
  damagedWeekly,
  onLayout,
}: Props) {
  return (
    <View style={reviewStyles.context} onLayout={onLayout}>
      {showHeading && (
        <Text style={styles.heading} accessibilityRole="header">
          관련 일기
        </Text>
      )}
      {contextStatus !== 'ready' ? (
        <Text style={[styles.muted, reviewStyles.emptyEntries]}>
          {contextStatus === 'loading'
            ? '관련 기록을 불러오는 중이에요.'
            : '관련 기록을 불러오지 못했어요.'}
        </Text>
      ) : (
        entries.length === 0 && (
          <Text style={[styles.muted, reviewStyles.emptyEntries]}>
            이 기간의 일기가 없어요.
          </Text>
        )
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
      {damagedWeekly > 0 && (
        <Text style={styles.muted}>
          읽을 수 없는 주간 회고 {damagedWeekly}개는 빼고 보여줘요.
        </Text>
      )}
    </View>
  );
}

const reviewStyles = StyleSheet.create({
  emptyEntries: { textAlign: 'center' },
  context: { gap: styles.content.gap },
});
