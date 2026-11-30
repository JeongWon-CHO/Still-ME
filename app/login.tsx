import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { CircleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../src/auth/AuthProvider';
import { color, Text } from '../src/ui';

const providerButtonHeight = 52;
const secondaryText = '#eee9e2';

export default function Login() {
  const auth = useAuth();
  const router = useRouter();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [enteringGuest, setEnteringGuest] = useState(false);
  const [navigateGuest, setNavigateGuest] = useState(false);
  const disabled = !auth.configured || auth.pending !== null || enteringGuest;
  const notice =
    auth.message ??
    (!auth.configured ? '로그인 기능이 아직 연결되지 않았어요.' : null);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      void AppleAuthentication.isAvailableAsync()
        .then(setAppleAvailable)
        .catch(() => {});
    }
  }, []);

  async function continueAsGuest() {
    if (auth.guest) {
      router.dismissTo('/');
      return;
    }
    setEnteringGuest(true);
    try {
      if (await auth.enterGuest()) setNavigateGuest(true);
    } finally {
      setEnteringGuest(false);
    }
  }

  useEffect(() => {
    if (auth.guest && navigateGuest) router.dismissTo('/');
  }, [auth.guest, navigateGuest, router]);

  return (
    <View style={loginStyles.screen}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image
          accessible={false}
          resizeMode="cover"
          source={require('../assets/blsv-tulips.jpg')}
          style={loginStyles.photoImage}
        />
        <View style={loginStyles.photoShade} />
      </View>
      {notice && (
        <SafeAreaView
          edges={['top', 'left', 'right']}
          pointerEvents="none"
          style={loginStyles.noticeLayer}
        >
          <View style={loginStyles.notice}>
            <CircleAlert accessible={false} color="#f5d98b" size={21} />
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              lineBreakStrategyIOS="hangul-word"
              style={loginStyles.noticeText}
            >
              {notice}
            </Text>
          </View>
        </SafeAreaView>
      )}
      <SafeAreaView style={loginStyles.safe}>
        <ScrollView contentContainerStyle={loginStyles.content}>
          <View style={loginStyles.brand}>
            <Image
              accessible={false}
              resizeMode="contain"
              source={require('../assets/still-me-logo-2.png')}
              style={loginStyles.logo}
            />
            <NativeText accessibilityRole="header" style={loginStyles.name}>
              겹날
            </NativeText>
          </View>
          <View style={loginStyles.actions}>
            {appleAvailable && (
              <View>
                <AppleAuthentication.AppleAuthenticationButton
                  accessibilityHint={
                    auth.recent === 'apple'
                      ? '이 기기에서 최근 로그인'
                      : undefined
                  }
                  accessibilityState={{
                    disabled,
                    busy: auth.pending === 'apple',
                  }}
                  pointerEvents={disabled ? 'none' : 'auto'}
                  buttonType={
                    AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                  }
                  buttonStyle={
                    AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  }
                  cornerRadius={providerButtonHeight / 2}
                  style={[loginStyles.apple, disabled && loginStyles.dimmed]}
                  onPress={() => {
                    if (!disabled) void auth.signIn('apple');
                  }}
                />
                {auth.recent === 'apple' && <RecentLoginChip />}
              </View>
            )}
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityHint={
                  auth.recent === 'google'
                    ? '이 기기에서 최근 로그인'
                    : undefined
                }
                accessibilityState={{
                  disabled,
                  busy: auth.pending === 'google',
                }}
                disabled={disabled}
                onPress={() => void auth.signIn('google')}
                style={({ pressed }) => [
                  loginStyles.google,
                  (disabled || pressed) && loginStyles.dimmed,
                ]}
              >
                <Image
                  accessible={false}
                  resizeMode="contain"
                  source={require('../assets/google-g.png')}
                  style={loginStyles.googleLogo}
                />
                <NativeText style={loginStyles.googleLabel}>
                  Google로 계속하기
                </NativeText>
              </Pressable>
              {auth.recent === 'google' && <RecentLoginChip />}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                disabled: auth.pending !== null || enteringGuest,
              }}
              disabled={auth.pending !== null || enteringGuest}
              onPress={() => void continueAsGuest()}
              style={({ pressed }) => [
                loginStyles.guest,
                (pressed || auth.pending !== null || enteringGuest) &&
                  loginStyles.dimmed,
              ]}
            >
              <Text style={loginStyles.guestLabel}>
                {auth.guest ? '기기 기록으로 돌아가기' : '로그인 없이 써보기'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function RecentLoginChip() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={loginStyles.recentChip}
    >
      <Text style={loginStyles.recentLabel}>최근</Text>
    </View>
  );
}

const loginStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#151310' },
  safe: { flex: 1 },
  noticeLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    alignItems: 'center',
    paddingTop: 12,
    paddingHorizontal: 20,
  },
  notice: {
    width: '100%',
    maxWidth: 416,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(44, 42, 39, 0.95)',
  },
  noticeText: { flex: 1, color: color.white, fontSize: 14, fontWeight: '500' },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingTop: 96,
    paddingBottom: 16,
  },
  photoImage: { width: '100%', height: '100%' },
  photoShade: {
    ...StyleSheet.absoluteFill,
    backgroundImage:
      'linear-gradient(to bottom, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.5) 34%, rgba(0, 0, 0, 0.2) 49%, rgba(0, 0, 0, 0.68) 72%, rgba(0, 0, 0, 0.88) 100%)',
  },
  brand: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginBottom: 72,
    paddingHorizontal: 24,
  },
  logo: { width: 160, height: 160, tintColor: color.white },
  name: {
    color: color.white,
    fontFamily: 'Makgeolli',
    fontSize: 42,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    maxWidth: 456,
    paddingHorizontal: 28,
    gap: 10,
  },
  google: {
    minHeight: providerButtonHeight,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: color.white,
    borderRadius: providerButtonHeight / 2,
  },
  googleLogo: { width: 18, height: 18 },
  googleLabel: {
    color: '#1f1f1f',
    fontSize: 18,
    fontWeight: '600',
    flexShrink: 1,
  },
  apple: { width: '100%', height: providerButtonHeight },
  dimmed: { opacity: 0.5 },
  recentChip: {
    position: 'absolute',
    top: -6,
    end: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: '#f5d98b',
  },
  recentLabel: { color: '#473612', fontSize: 11, fontWeight: '600' },
  guest: {
    alignSelf: 'center',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  guestLabel: { color: secondaryText, fontSize: 14, textAlign: 'center' },
});
