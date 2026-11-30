import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { AppHeader } from '../src/AppHeader';
import { useAuth } from '../src/auth/AuthProvider';
import { Button, Page, styles, Text } from '../src/ui';

export default function Account() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function logout() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(false);
    try {
      await signOut();
    } catch {
      setError(true);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <Page modal>
      <AppHeader />
      <Text accessibilityRole="header" style={styles.heading}>
        계정
      </Text>
      <View style={styles.card}>
        <Text style={styles.body}>
          {session?.user.email ?? '로그인했어요.'}
        </Text>
      </View>
      <Button
        label="이 기기에서 로그아웃"
        disabled={busy}
        onPress={() => void logout()}
      />
      <Button
        label="오늘로 돌아가기"
        onPress={() => router.dismissTo('/(guest)')}
      />
      {error && (
        <Text accessibilityRole="alert" style={styles.muted}>
          로그아웃하지 못했어요. 다시 시도해 주세요.
        </Text>
      )}
    </Page>
  );
}
