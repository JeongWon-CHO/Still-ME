import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type NativeGoogleSignIn = {
  isConfigured(): boolean;
  signIn(
    nonce: string,
  ): Promise<{ idToken: string; accessToken: string } | null>;
  signOut(): Promise<void>;
};

const googleSignIn =
  Platform.OS === 'ios'
    ? requireOptionalNativeModule<NativeGoogleSignIn>('StillMeGoogleSignIn')
    : null;

export const nativeGoogleSignIn = googleSignIn?.isConfigured()
  ? googleSignIn
  : null;
