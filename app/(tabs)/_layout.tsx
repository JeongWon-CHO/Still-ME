import { AccountScope, useAccountId } from '../../src/auth/AccountScope';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BlurTargetView, BlurView } from 'expo-blur';
import { isLoaded } from 'expo-font';
import { BookOpen, CalendarDays, History, Settings } from 'lucide-react-native';
import {
  addNotificationResponseReceivedListener,
  clearLastNotificationResponse,
  getLastNotificationResponse,
} from 'expo-notifications';
import { Tabs, useRouter } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
import {
  createRef,
  useEffect,
  useMemo,
  useState,
  type ComponentRef,
} from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { retryJournalPhotoCleanup } from '../../src/journal/journalPhotoCleanup';
import { refreshReminderTimeZone } from '../../src/reminders';
import { color, fonts } from '../../src/ui';

const tabs = [
  { name: 'index', title: '오늘', icon: CalendarDays, symbol: 'calendar' },
  { name: 'journal', title: '일기', icon: BookOpen, symbol: 'book' },
  {
    name: 'review',
    title: '회고',
    icon: History,
    symbol: 'clock.arrow.circlepath',
  },
  { name: 'settings', title: '설정', icon: Settings, symbol: 'gearshape' },
] as const;

export default function DiaryLayout() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <AccountScope key={session.user.id} userId={session.user.id}>
      <DiarySession />
    </AccountScope>
  );
}

function DiarySession() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <DiaryTabs />
    </QueryClientProvider>
  );
}

function DiaryTabs() {
  const userId = useAccountId();
  useEffect(() => {
    const retry = () => void retryJournalPhotoCleanup(userId).catch(() => {});
    retry();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') retry();
    });
    return () => subscription.remove();
  }, [userId]);
  const fontsLoaded = isLoaded(fonts['500']);
  const router = useRouter();
  const blurTargets = useMemo(
    () =>
      new Map<string, ReturnType<typeof createRef<ComponentRef<typeof View>>>>(
        tabs.map(({ name }) => [name, createRef<ComponentRef<typeof View>>()]),
      ),
    [],
  );
  const androidBlur =
    Platform.OS === 'android' && Number(Platform.Version) >= 31;
  useEffect(() => {
    const refresh = () => void refreshReminderTimeZone().catch(() => {});
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    function navigate(screen: unknown) {
      if (screen !== '/' && screen !== '/review') return;
      clearLastNotificationResponse();
      router.navigate(screen);
    }
    const notifications = addNotificationResponseReceivedListener((response) =>
      navigate(response.notification.request.content.data?.screen),
    );
    const initial = getLastNotificationResponse();
    const frame = requestAnimationFrame(() =>
      navigate(initial?.notification.request.content.data?.screen),
    );
    return () => {
      subscription.remove();
      notifications.remove();
      cancelAnimationFrame(frame);
    };
  }, [router]);

  if (Platform.OS === 'ios') {
    return (
      <>
        <StatusBar style="dark" />
        <NativeTabs tintColor={color.ink}>
          {tabs.map(({ name, title, symbol }) => (
            <NativeTabs.Trigger key={name} name={name}>
              <NativeTabs.Trigger.Icon sf={symbol} />
              <NativeTabs.Trigger.Label>{title}</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
          ))}
        </NativeTabs>
      </>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenLayout={({ children, route }) =>
          androidBlur ? (
            <BlurTargetView
              ref={blurTargets.get(route.name)}
              style={layoutStyles.scene}
            >
              {children}
            </BlurTargetView>
          ) : (
            <>{children}</>
          )
        }
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: color.ink,
          tabBarInactiveTintColor: color.muted,
          tabBarStyle: layoutStyles.tabBar,
          tabBarLabelPosition: 'below-icon',
          tabBarIconStyle: { marginBottom: 4 },
          tabBarLabelStyle: {
            fontSize: 12,
            fontFamily: fontsLoaded ? fonts['500'] : undefined,
            fontWeight: 'normal',
          },
          tabBarBackground: () =>
            androidBlur ? (
              <BlurView
                key={route.key}
                intensity={45}
                tint="light"
                blurTarget={blurTargets.get(route.name)}
                blurMethod="dimezisBlurViewSdk31Plus"
                style={[StyleSheet.absoluteFill, layoutStyles.glass]}
              />
            ) : (
              <View style={[StyleSheet.absoluteFill, layoutStyles.glass]} />
            ),
          tabBarHideOnKeyboard: true,
        })}
      >
        {tabs.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: tab.title,
              tabBarIcon: ({ color, size }) => (
                <tab.icon
                  color={typeof color === 'string' ? color : undefined}
                  size={size}
                />
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}

const layoutStyles = StyleSheet.create({
  scene: { flex: 1 },
  tabBar: {
    position: 'absolute',
    backgroundColor: 'transparent',
    borderTopColor: 'rgba(120, 113, 108, 0.2)',
    elevation: 0,
  },
  glass: { backgroundColor: 'rgba(255, 255, 255, 0.74)' },
});
