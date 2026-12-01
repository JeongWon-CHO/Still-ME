import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { color, styles, Text } from '../ui';
import { requireRecordConnection } from './RecordConnection';
import { goalSeason } from './rules';
import { loadGoalYear } from './storage';

export function GoalShortcut({ today }: { today: Date }) {
  const router = useRouter();
  const userId = useAuth().session?.user.id;
  const { title, midyear } = goalSeason(today);
  const year = today.getFullYear();
  const [showCheckIn, setShowCheckIn] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setShowCheckIn(false);
      if (!midyear) return;
      let active = true;
      void requireRecordConnection(userId)
        .then(() => loadGoalYear(userId ?? 'guest', year))
        .then(({ goals, checkIn }) => {
          if (active) setShowCheckIn(goals.length > 0 && !checkIn);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [midyear, userId, year]),
  );

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({
          pathname: '/yearly-goals',
          params: midyear && showCheckIn ? { checkIn: '1' } : {},
        })
      }
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
    >
      <View style={styles.row}>
        <Text style={styles.body}>{title}</Text>
        <ChevronRight size={17} color={color.muted} accessible={false} />
      </View>
      {midyear && showCheckIn && (
        <Text style={styles.muted}>중간 점검하기</Text>
      )}
    </Pressable>
  );
}
