import { useRef, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Button, Page, styles, Text } from '../src/ui';

export default function Account() {
  const { session, signOut, deleteAccount } = useAuth();
  const working = useRef(false);
  const [pending, setPending] = useState<'logout' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: 'logout' | 'delete') {
    if (working.current) return;
    working.current = true;
    setPending(action);
    setError(null);
    try {
      if (action === 'logout') {
        await signOut();
        return;
      }
      const usesApple = session?.user.identities?.some(
        (identity) => identity.provider === 'apple',
      );
      await deleteAccount();
      if (usesApple) {
        Alert.alert(
          '겹날 계정을 삭제했어요',
          'Apple 계정에서 겹날의 로그인 연결을 해제할 수 있어요. Apple 계정의 로그인 및 보안에서 Apple로 로그인을 열어 겹날을 선택해 주세요.',
          [
            { text: '닫기', style: 'cancel' },
            {
              text: 'Apple 계정 열기',
              onPress: () =>
                void Linking.openURL('https://account.apple.com/').catch(() =>
                  Alert.alert('Apple 계정 페이지를 열지 못했어요.'),
                ),
            },
          ],
        );
      } else {
        Alert.alert('겹날 계정을 삭제했어요');
      }
    } catch {
      setError(
        action === 'delete'
          ? '계정 삭제를 완료하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
          : '로그아웃하지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      working.current = false;
      setPending(null);
    }
  }

  function confirmDeletion() {
    Alert.alert(
      '계정을 삭제할까요?',
      '서버에 저장한 일기와 첨부 사진, 이 기기에 계정으로 저장한 일기 초안과 목표가 삭제돼요. 삭제 후에는 복구할 수 없어요.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '계정 삭제',
          style: 'destructive',
          onPress: () => void run('delete'),
        },
      ],
    );
  }

  return (
    <Page modal topInset={false}>
      <View style={styles.card}>
        <Text style={styles.body}>
          {session?.user.email ?? '로그인했어요.'}
        </Text>
      </View>
      <Button
        label="이 기기에서 로그아웃"
        disabled={pending !== null}
        onPress={() => void run('logout')}
      />
      <Button
        label={pending === 'delete' ? '계정 삭제 중…' : '계정 삭제'}
        disabled={pending !== null}
        onPress={confirmDeletion}
      />
      {error && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {error}
        </Text>
      )}
    </Page>
  );
}
