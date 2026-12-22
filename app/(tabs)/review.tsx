import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../../src/AppHeader';
import { useAccountId } from '../../src/auth/AccountScope';
import { type Cycle, fromKey } from '../../src/dates';
import {
  RecordConnection,
  requireRecordConnection,
} from '../../src/goals/RecordConnection';
import { ReviewDetail } from '../../src/review/ReviewDetail';
import { ReviewHome } from '../../src/review/ReviewHome';
import { styles } from '../../src/ui';
import { useTodayDate } from '../../src/useTodayDate';

export default function Reviews() {
  const todayKey = useTodayDate();
  const today = useMemo(() => fromKey(todayKey), [todayKey]);
  const [selection, setSelection] = useState<{
    cycle: Cycle;
    period?: string;
    openedOn: Date;
  }>();
  const close = useCallback(() => setSelection(undefined), []);
  const userId = useAccountId();
  const owner = userId;
  const opening = useRef<symbol | null>(null);
  useFocusEffect(
    useCallback(
      () => () => {
        opening.current = null;
      },
      [],
    ),
  );

  async function open(cycle: Cycle, period?: string) {
    if (opening.current) return;
    const request = Symbol();
    opening.current = request;
    try {
      await requireRecordConnection(userId);
      if (opening.current !== request) return;
      setSelection({ cycle, period, openedOn: today });
    } catch {
      if (opening.current !== request) return;
      Alert.alert('인터넷 연결을 확인해 주세요.');
    } finally {
      if (opening.current === request) opening.current = null;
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

const reviewStyles = StyleSheet.create({
  homeHeader: { paddingBottom: 12 },
});
