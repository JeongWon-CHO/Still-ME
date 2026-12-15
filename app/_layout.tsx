import { useFonts } from 'expo-font';
import { Observe, ObserveRoot } from 'expo-observe';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { AppHeader } from '../src/AppHeader';
import { AuthProvider, useAuth } from '../src/auth/AuthProvider';
import { OfflineDraftScreen } from '../src/journal/OfflineDraftScreen';
import { Button, color, Page, styles, Text } from '../src/ui';

Observe.configure({
  sampleRate: 0,
  errorSampleRate: 1,
  networkTraces: false,
  ignoredEvents: ['expo.feedback'],
});

const fontAssets = {
  Makgeolli: require('../assets/Makgeolli.otf'),
  'Pretendard-Light': require('pretendard/dist/public/static/alternative/Pretendard-Light.ttf'),
  'Pretendard-Regular': require('pretendard/dist/public/static/alternative/Pretendard-Regular.ttf'),
  'Pretendard-Medium': require('pretendard/dist/public/static/alternative/Pretendard-Medium.ttf'),
  'Pretendard-SemiBold': require('pretendard/dist/public/static/alternative/Pretendard-SemiBold.ttf'),
  'Pretendard-Bold': require('pretendard/dist/public/static/alternative/Pretendard-Bold.ttf'),
};

function Navigation() {
  const {
    ready,
    storageError,
    waitingForSession,
    offlineUserId,
    retryStartup,
    session,
    guest,
  } = useAuth();
  if (storageError) {
    return (
      <Page modal>
        <AppHeader />
        <Text style={styles.body}>기기 저장소를 열지 못했어요.</Text>
        <Button label="다시 시도" onPress={retryStartup} />
      </Page>
    );
  }
  if (waitingForSession && offlineUserId) {
    return (
      <OfflineDraftScreen
        key={offlineUserId}
        userId={offlineUserId}
        onRetry={retryStartup}
      />
    );
  }
  if (waitingForSession) {
    return (
      <Page modal>
        <AppHeader />
        <Text style={styles.body}>
          로그인 상태를 확인하려면 인터넷 연결이 필요해요.
        </Text>
        <Button label="다시 시도" onPress={retryStartup} />
      </Page>
    );
  }
  if (!ready) {
    return (
      <View style={[styles.safe, { justifyContent: 'center' }]}>
        <ActivityIndicator
          color={color.ink}
          accessibilityLabel="로그인 상태 확인 중"
        />
      </View>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={guest || Boolean(session)}>
        <Stack.Screen name="(guest)" />
        <Stack.Screen name="yearly-goals" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ statusBarStyle: 'light' }} />
        <Stack.Screen name="auth/callback" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen
          name="account"
          options={{
            title: '계정',
            headerShown: true,
            headerBackButtonDisplayMode: 'minimal',
            headerStyle: { backgroundColor: color.canvas },
            headerTintColor: color.ink,
            headerShadowVisible: false,
          }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  if (!fontsLoaded && !fontError) return null;
  return (
    <ObserveRoot>
      <AuthProvider>
        <StatusBar style="dark" />
        <Navigation />
      </AuthProvider>
    </ObserveRoot>
  );
}
