import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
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
              <View style={loginStyles.option}>
                <AppleAuthentication.AppleAuthenticationButton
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
                {auth.recent === 'apple' && (
                  <Text style={loginStyles.recent}>최근 Apple로 로그인</Text>
                )}
              </View>
            )}
            <View style={loginStyles.option}>
              <Pressable
                accessibilityRole="button"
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
              {auth.recent === 'google' && (
                <Text style={loginStyles.recent}>최근 Google로 로그인</Text>
              )}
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
            {auth.pending && (
              <Text accessibilityLiveRegion="polite" style={loginStyles.note}>
                로그인 중이에요.
              </Text>
            )}
            {(auth.message || !auth.configured) && (
              <Text accessibilityRole="alert" style={loginStyles.note}>
                {auth.message ?? '로그인 기능이 아직 연결되지 않았어요.'}
              </Text>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const loginStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#151310' },
  safe: { flex: 1 },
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
  option: { gap: 6 },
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
  recent: { color: secondaryText, fontSize: 12, textAlign: 'center' },
  guest: {
    alignSelf: 'center',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  guestLabel: { color: secondaryText, fontSize: 14, textAlign: 'center' },
  note: { color: secondaryText, fontSize: 14, textAlign: 'center' },
});
