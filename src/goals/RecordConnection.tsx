import {
  addNetworkStateListener,
  getNetworkStateAsync,
  type NetworkState,
} from 'expo-network';
import { useFocusEffect } from 'expo-router';
import { ChevronLeft, WifiOff } from 'lucide-react-native';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../auth/supabase';
import { Button, color, Page, Text, styles } from '../ui';

const Connection = createContext(true);

export function useRecordOnline() {
  return useContext(Connection);
}

const connectionMessage =
  '로그인 상태에서는 인터넷에 연결해야 목표와 회고를 이용할 수 있어요.';

function isOnline(state: NetworkState) {
  return state.isConnected === true && state.isInternetReachable !== false;
}

export async function requireRecordConnection(userId?: string) {
  if (!userId) return;
  const state = await getNetworkStateAsync().catch(() => ({}));
  if (!isOnline(state)) throw new Error(connectionMessage);
  const account = await supabase?.auth.getUser();
  if (account?.data.user?.id !== userId) throw new Error(connectionMessage);
}

export function RecordConnection({
  children,
  onBack,
  topInset = true,
}: {
  children: ReactNode;
  onBack?: () => void;
  topInset?: boolean;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [status, setStatus] = useState<
    'checking' | 'retrying' | 'online' | 'offline'
  >('checking');
  const [opened, setOpened] = useState(false);
  const refreshOnFocus = useRef<() => void>(undefined);
  const retry = useRef<() => void>(undefined);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void requireRecordConnection(userId).then(
        () => {
          if (!active || current !== revision) return;
          setStatus('online');
          setOpened(true);
        },
        () => {
          if (active && current === revision) setStatus('offline');
        },
      );
    }
    refreshOnFocus.current = refresh;
    retry.current = () => {
      setStatus('retrying');
      refresh();
    };
    const network = addNetworkStateListener((state) => {
      if (isOnline(state)) {
        refresh();
      } else {
        revision += 1;
        setStatus('offline');
      }
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      refreshOnFocus.current = undefined;
      retry.current = undefined;
      network.remove();
      app.remove();
    };
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (userId) refreshOnFocus.current?.();
    }, [userId]),
  );

  if (!userId) return children;

  const online = status === 'online';
  return (
    <Connection.Provider value={online}>
      {opened && (
        <View style={[styles.safe, !online && connectionStyles.hidden]}>
          {children}
        </View>
      )}
      {!online && (
        <Page modal={Boolean(onBack)} topInset={topInset} fill>
          {status === 'checking' || status === 'retrying' ? (
            <ActivityIndicator
              color={color.ink}
              accessibilityLabel="인터넷 연결 확인 중"
              style={status === 'retrying' && connectionStyles.retrySpinner}
            />
          ) : (
            <>
              {onBack && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="뒤로 가기"
                  onPress={onBack}
                  style={connectionStyles.back}
                >
                  <ChevronLeft size={22} color={color.ink} accessible={false} />
                </Pressable>
              )}
              <View style={connectionStyles.spaceAbove} />
              <View style={connectionStyles.notice}>
                <WifiOff size={28} color={color.muted} accessible={false} />
                <View style={connectionStyles.message}>
                  <Text
                    accessibilityRole="header"
                    accessibilityLiveRegion="polite"
                    style={[styles.heading, connectionStyles.centered]}
                  >
                    지금은 연결할 수 없어요
                  </Text>
                  <Text style={[styles.muted, connectionStyles.centered]}>
                    인터넷 연결을 확인한 뒤 다시 시도해 주세요.
                  </Text>
                </View>
                <View style={connectionStyles.retry}>
                  <Button
                    label="다시 시도"
                    primary
                    fullWidth
                    onPress={() => retry.current?.()}
                  />
                </View>
              </View>
              <View style={connectionStyles.spaceBelow} />
            </>
          )}
        </Page>
      )}
    </Connection.Provider>
  );
}

const connectionStyles = StyleSheet.create({
  hidden: { display: 'none' },
  back: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    marginTop: -10,
    marginLeft: -18,
  },
  spaceAbove: { flexGrow: 1 },
  spaceBelow: { flexGrow: 5 },
  notice: { alignItems: 'center', gap: 14 },
  message: { gap: 6 },
  centered: { textAlign: 'center' },
  retry: { width: 132, maxWidth: '100%', marginTop: 24 },
  retrySpinner: { flexGrow: 1 },
});
