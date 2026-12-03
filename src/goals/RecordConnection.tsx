import {
  addNetworkStateListener,
  getNetworkStateAsync,
  type NetworkState,
} from 'expo-network';
import { useFocusEffect } from 'expo-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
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
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>(
    'checking',
  );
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
      setStatus('checking');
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
        <Page modal={Boolean(onBack)} topInset={topInset}>
          {status === 'checking' ? (
            <ActivityIndicator
              color={color.ink}
              accessibilityLabel="인터넷 연결 확인 중"
            />
          ) : (
            <>
              {onBack && <Button label="뒤로" onPress={onBack} />}
              <Text style={styles.body}>{connectionMessage}</Text>
              <Button label="다시 시도" onPress={() => retry.current?.()} />
            </>
          )}
        </Page>
      )}
    </Connection.Provider>
  );
}

const connectionStyles = StyleSheet.create({ hidden: { display: 'none' } });
