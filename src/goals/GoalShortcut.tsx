import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, Sparkle } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { color, styles, Text } from '../ui';
import { useRecordOnline } from './RecordConnection';
import { goalSeason } from './rules';
import { loadGoalYear } from './storage';

export function GoalShortcut({ today }: { today: Date }) {
  const router = useRouter();
  const owner = useAuth().session?.user.id ?? 'guest';
  const online = useRecordOnline();
  const { currentYear, nextYear, midyear } = goalSeason(today);
  const year = nextYear ?? currentYear;
  const [summary, setSummary] = useState<{
    owner: string;
    year: number;
    hasGoals: boolean;
    hasCheckIn: boolean;
  }>();
  const current =
    summary?.owner === owner && summary.year === year ? summary : undefined;
  const showCheckIn = midyear && current?.hasGoals && !current.hasCheckIn;
  const title = nextYear
    ? current
      ? `${nextYear}년 목표 ${current.hasGoals ? '보기' : '세우기'}`
      : `${nextYear}년 목표`
    : '올해의 목표';

  useFocusEffect(
    useCallback(() => {
      if (!online || (!nextYear && !midyear)) return;
      let active = true;
      void loadGoalYear(owner, year)
        .then(({ goals, checkIn }) => {
          if (active) {
            setSummary({
              owner,
              year,
              hasGoals: goals.length > 0,
              hasCheckIn: Boolean(checkIn),
            });
          }
        })
        .catch(() => {
          if (active) setSummary(undefined);
        });
      return () => {
        active = false;
      };
    }, [midyear, nextYear, online, owner, year]),
  );

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({
          pathname: '/yearly-goals',
          params: {
            year: String(year),
            ...(showCheckIn ? { checkIn: '1' } : {}),
          },
        })
      }
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
    >
      <View style={styles.row}>
        <View style={shortcutStyles.label}>
          {nextYear && (
            <Sparkle
              size={17}
              color="#F9CA12"
              fill="#FFE36B"
              accessible={false}
            />
          )}
          <Text style={[styles.body, shortcutStyles.title]}>{title}</Text>
        </View>
        <ChevronRight size={17} color={color.muted} accessible={false} />
      </View>
      {showCheckIn && <Text style={styles.muted}>중간 점검하기</Text>}
    </Pressable>
  );
}

const shortcutStyles = StyleSheet.create({
  label: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1 },
});
