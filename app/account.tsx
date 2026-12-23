import { isDevelopmentApp } from '../src/auth/variant';
import { LogOut, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { AppleAccountMismatchError } from '../src/auth/deleteAccount';
import { color, Page, styles, Text } from '../src/ui';

type AccountAction = 'logout' | 'delete';
type Failure = AccountAction | 'apple-mismatch';

// Shown when the app could not revoke the Apple link itself.
function showAppleUnlinkGuide() {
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
}

export default function Account() {
  const { session, signOut, deleteAccount } = useAuth();
  const working = useRef(false);
  const [pending, setPending] = useState<AccountAction | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const deleting = pending === 'delete';

  async function run(action: AccountAction) {
    if (working.current) return;
    working.current = true;
    setPending(action);
    setFailed(null);
    try {
      if (action === 'logout') {
        await signOut();
        return;
      }
      const result = await deleteAccount();
      if (result === 'deleted') Alert.alert('겹날 계정을 삭제했어요');
      if (result === 'deleted-apple-linked') showAppleUnlinkGuide();
    } catch (error) {
      setFailed(
        error instanceof AppleAccountMismatchError ? 'apple-mismatch' : action,
      );
    } finally {
      working.current = false;
      setPending(null);
    }
  }

  function confirmLogout() {
    Alert.alert(
      '이 기기에서 로그아웃할까요?',
      '다시 로그인하면 서버에 저장한 일기와 사진을 볼 수 있어요.',
      [
        { text: '취소', style: 'cancel' },
        { text: '로그아웃', onPress: () => void run('logout') },
      ],
    );
  }

  function confirmDeletion() {
    const confirmsApple =
      Platform.OS === 'ios' &&
      session?.user.identities?.some(
        (identity) => identity.provider === 'apple',
      );
    Alert.alert(
      '계정을 삭제할까요?',
      '계정과 함께 서버에 저장한 일기와 사진이 삭제돼요. 이 기기에 저장된 회고와 목표, 이전 버전에서 남긴 일기 초안도 함께 삭제돼요.\n\n삭제한 데이터는 복구할 수 없어요.' +
        (confirmsApple
          ? '\n\nApple 계정을 한 번 더 확인한 뒤 겹날의 Apple 로그인 연결도 함께 해제해요.'
          : ''),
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
      <View style={[styles.card, accountStyles.card]}>
        <View style={accountStyles.identity}>
          {session?.user.email ? (
            <>
              <Text style={styles.muted}>이메일</Text>
              <Text style={styles.body}>{session.user.email}</Text>
            </>
          ) : (
            <Text style={styles.body}>로그인한 계정</Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            disabled: pending !== null,
            busy: pending === 'logout',
          }}
          disabled={pending !== null}
          onPress={confirmLogout}
          style={({ pressed }) => [
            styles.row,
            accountStyles.action,
            accountStyles.logout,
            (pressed || pending !== null) && accountStyles.inactive,
          ]}
        >
          <Text style={[styles.body, accountStyles.actionText]}>
            {pending === 'logout' ? '로그아웃 중…' : '이 기기에서 로그아웃'}
          </Text>
          <LogOut size={18} color={color.muted} accessible={false} />
        </Pressable>
      </View>
      {failed === 'logout' && (
        <Text accessibilityRole="alert" style={styles.muted}>
          로그아웃하지 못했어요. 다시 시도해 주세요.
        </Text>
      )}

      {isDevelopmentApp ? (
        <Text style={styles.muted}>
          개발용 앱은 일기와 사진을 따로 저장해요. 계정은 겹날과 공유하므로
          여기서는 삭제할 수 없어요.
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            disabled: pending !== null,
            busy: deleting,
          }}
          disabled={pending !== null}
          onPress={confirmDeletion}
          style={({ pressed }) => [
            styles.card,
            styles.row,
            accountStyles.action,
            accountStyles.deleteCard,
            (pressed || pending === 'logout') && accountStyles.inactive,
          ]}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={[
              styles.body,
              accountStyles.actionText,
              accountStyles.destructive,
            ]}
          >
            {deleting ? '계정 삭제 중…' : '계정 삭제'}
          </Text>
          {deleting ? (
            <ActivityIndicator
              size="small"
              color={accountStyles.destructive.color}
              accessible={false}
            />
          ) : (
            <Trash2
              size={18}
              color={accountStyles.destructive.color}
              accessible={false}
            />
          )}
        </Pressable>
      )}
      {failed === 'apple-mismatch' && (
        <Text accessibilityRole="alert" style={styles.muted}>
          겹날에 로그인한 Apple ID와 다른 Apple ID로 확인했어요. 같은 Apple ID로
          다시 시도해 주세요.
        </Text>
      )}
      {failed === 'delete' && (
        <Text accessibilityRole="alert" style={styles.muted}>
          계정 삭제를 완료하지 못했어요. 인터넷 연결을 확인하고 다시 시도해
          주세요.
        </Text>
      )}
    </Page>
  );
}

const accountStyles = StyleSheet.create({
  card: { padding: 0, gap: 0 },
  identity: { padding: 18, gap: 4 },
  action: { minHeight: 52, paddingHorizontal: 18, paddingVertical: 12 },
  actionText: { flex: 1 },
  logout: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  deleteCard: { marginTop: 10 },
  destructive: { color: '#a53030', fontWeight: '500' },
  inactive: { opacity: 0.65 },
});
