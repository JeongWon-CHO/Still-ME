import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  confirmAppleForDeletion,
  finishDeletedAccountCleanup,
  isCanceled,
  requestAccountDeletion,
} from './deleteAccount';
import { nativeGoogleSignIn } from './nativeGoogleSignIn';
import { authStorage } from './storage';
import { sessionStorageKey, supabase } from './supabase';

import { loginCallback as redirectTo } from './variant';

type Provider = 'google' | 'apple';

const recentKey = 'recent-login-provider';

type Auth = {
  ready: boolean;
  storageError: boolean;
  waitingForSession: boolean;
  configured: boolean;
  session: Session | null;
  recent: Provider | null;
  pending: Provider | null;
  message: string | null;
  retryStartup: () => void;
  signIn: (provider: Provider) => Promise<void>;
  completeGoogle: (code: string, flowId?: string) => Promise<boolean>;
  reportGoogleFailure: (errorCode: unknown, description: unknown) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<AccountDeletion>;
};

/**
 * canceled: the user dismissed the Apple confirmation; nothing was deleted.
 * deleted-apple-linked: deleted, but the Apple link could not be revoked here.
 */
export type AccountDeletion = 'canceled' | 'deleted' | 'deleted-apple-linked';

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(
    supabase ? undefined : null,
  );
  const [recent, setRecent] = useState<Provider | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [waitingForSession, setWaitingForSession] = useState(false);
  const [storageAttempt, setStorageAttempt] = useState(0);
  const [pending, setPending] = useState<Provider | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const signingIn = useRef(false);
  const signingOut = useRef(false);
  const hadSession = useRef(false);
  // Deletion revokes the Apple link itself; if the server then fails, keep the
  // session so the account screen can report the failure and retry.
  const revokingApple = useRef(false);
  const googleExchange = useRef<{ code: string; result: Promise<boolean> }>(
    null,
  );

  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    let active = true;
    let authEvent = 0;
    void finishDeletedAccountCleanup().catch(() => {});
    void authStorage
      .getItem(recentKey)
      .then((storedRecent) => {
        if (!active) return;
        if (storedRecent === 'google' || storedRecent === 'apple') {
          setRecent(storedRecent);
        }
      })
      .catch(() => {
        if (active) setStorageError(true);
      });

    const auth = supabase?.auth;
    if (!auth)
      return () => {
        active = false;
      };

    const {
      data: { subscription },
    } = auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      const revision = ++authEvent;
      if (event === 'INITIAL_SESSION' && !nextSession) {
        // The SDK keeps the saved session when a refresh fails temporarily offline.
        void authStorage
          .getItem(sessionStorageKey)
          .then((storedSession) => {
            if (!active || revision !== authEvent) return;
            setWaitingForSession(Boolean(storedSession));
            setSession(null);
          })
          .catch(() => {
            if (active) setStorageError(true);
          });
        return;
      }
      setWaitingForSession(false);
      if (event === 'SIGNED_OUT' && hadSession.current && !signingOut.current) {
        setMessage('로그인이 만료됐어요. 다시 로그인해 주세요.');
      }
      hadSession.current = nextSession !== null;
      setSession(nextSession);
    });

    const updateRefresh = (state: typeof AppState.currentState) => {
      if (state === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    };
    updateRefresh(AppState.currentState);
    const appState = AppState.addEventListener('change', updateRefresh);
    return () => {
      active = false;
      subscription.unsubscribe();
      appState.remove();
      void auth.stopAutoRefresh();
    };
  }, [storageAttempt]);

  const appleSubject = session?.user.identities?.find(
    (identity) => identity.provider === 'apple',
  )?.id;
  useEffect(() => {
    if (Platform.OS !== 'ios' || !appleSubject || !supabase) return;
    const auth = supabase.auth;
    revokingApple.current = false;
    const subscription = AppleAuthentication.addRevokeListener(() => {
      if (revokingApple.current) return;
      void AppleAuthentication.getCredentialStateAsync(appleSubject)
        .then((state) => {
          if (
            state ===
            AppleAuthentication.AppleAuthenticationCredentialState.REVOKED
          ) {
            return auth.signOut({ scope: 'local' });
          }
        })
        .catch(() => {});
    });
    return () => subscription.remove();
  }, [appleSubject]);

  const rememberSignIn = useCallback(async (provider: Provider) => {
    setRecent(provider);
    await authStorage.setItem(recentKey, provider).catch(() => {});
  }, []);

  const reportGoogleFailure = useCallback(
    (errorCode: unknown, description: unknown) => {
      const expired =
        errorCode === 'flow_state_expired' ||
        (errorCode === 'bad_oauth_state' &&
          typeof description === 'string' &&
          description.includes('expired'));
      setMessage(
        expired
          ? 'Google 로그인 요청이 만료됐어요. 다시 로그인해 주세요.'
          : 'Google 로그인을 완료하지 못했어요. 다시 시도해 주세요.',
      );
    },
    [],
  );

  const completeGoogle = useCallback(
    (code: string, flowId?: string) => {
      if (!supabase) return Promise.resolve(false);
      if (googleExchange.current?.code === code)
        return googleExchange.current.result;
      const auth = supabase.auth;
      const result = (async () => {
        try {
          // The browser result and Android deep link can both deliver this code.
          const { data, error } = await auth.exchangeCodeForSession(
            code,
            flowId ? { flowId } : undefined,
          );
          if (error || !data.session)
            throw error ?? new Error('Missing session');
          await rememberSignIn('google');
          return true;
        } catch (error) {
          reportGoogleFailure(
            typeof error === 'object' && error && 'code' in error
              ? error.code
              : null,
            null,
          );
          return false;
        }
      })();
      googleExchange.current = { code, result };
      return result;
    },
    [rememberSignIn, reportGoogleFailure],
  );

  async function signIn(provider: Provider) {
    if (!supabase || signingIn.current) return;
    signingIn.current = true;
    setPending(provider);
    setMessage(null);
    try {
      if (provider === 'google') {
        if (nativeGoogleSignIn) {
          const nonce = Crypto.randomUUID();
          const credential = await nativeGoogleSignIn.signIn(
            await Crypto.digestStringAsync(
              Crypto.CryptoDigestAlgorithm.SHA256,
              nonce,
            ),
          );
          if (!credential) return;

          try {
            const { data, error } = await supabase.auth.signInWithIdToken({
              provider: 'google',
              token: credential.idToken,
              access_token: credential.accessToken,
              nonce,
            });
            if (error || !data.session)
              throw error ?? new Error('Missing session');
          } catch (error) {
            await nativeGoogleSignIn.signOut().catch(() => {});
            throw error;
          }
          await rememberSignIn('google');
          return;
        }

        googleExchange.current = null;
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            skipBrowserRedirect: true,
            queryParams: { prompt: 'select_account' },
          },
        });
        if (error) throw error;

        const result = await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectTo,
        );
        if (result.type !== 'success') return;
        const callback = new URL(result.url);
        const expected = new URL(redirectTo);
        const code = callback.searchParams.get('code');
        if (
          callback.protocol !== expected.protocol ||
          callback.host !== expected.host ||
          callback.pathname !== expected.pathname
        ) {
          throw new Error('Invalid OAuth callback');
        }
        if (!code) {
          const fragment = new URLSearchParams(callback.hash.slice(1));
          reportGoogleFailure(
            callback.searchParams.get('error_code') ??
              fragment.get('error_code'),
            callback.searchParams.get('error_description') ??
              fragment.get('error_description'),
          );
          return;
        }
        await completeGoogle(
          code,
          callback.searchParams.get('sb_flow_id') ?? undefined,
        );
        return;
      }

      const nonce = Crypto.randomUUID();
      const credential = await AppleAuthentication.signInAsync({
        nonce: await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          nonce,
        ),
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) throw new Error('Missing Apple ID token');
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce,
      });
      if (error || !data.session) throw error ?? new Error('Missing session');
      await rememberSignIn('apple');
    } catch (error) {
      if (isCanceled(error)) return;
      setMessage('로그인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      signingIn.current = false;
      setPending(null);
    }
  }

  async function signOut() {
    if (!supabase || signingOut.current) return;
    signingOut.current = true;
    try {
      setMessage(null);
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error && hadSession.current) throw error;
      await nativeGoogleSignIn?.signOut().catch(() => {});
    } finally {
      signingOut.current = false;
    }
  }

  async function deleteAccount(): Promise<AccountDeletion> {
    if (!session || !supabase || signingOut.current) {
      throw new Error('An active account is required');
    }
    signingOut.current = true;
    try {
      const apple = await confirmAppleForDeletion(appleSubject);
      if (!apple) return 'canceled';
      const { appleAuthorizationCode } = apple;
      if (appleAuthorizationCode) revokingApple.current = true;
      await requestAccountDeletion(session, appleAuthorizationCode);
      await authStorage.removeItem(recentKey).catch(() => {});
      setRecent(null);
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      await nativeGoogleSignIn?.signOut().catch(() => {});
      setSession(null);
      await finishDeletedAccountCleanup().catch(() => {});
      return appleSubject && !appleAuthorizationCode
        ? 'deleted-apple-linked'
        : 'deleted';
    } finally {
      signingOut.current = false;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        ready: session !== undefined,
        storageError,
        waitingForSession,
        configured: supabase !== null,
        session: session ?? null,
        recent,
        pending,
        message,
        retryStartup: () => {
          setStorageError(false);
          setWaitingForSession(false);
          if (supabase) setSession(undefined);
          setStorageAttempt((count) => count + 1);
        },
        signIn,
        completeGoogle,
        reportGoogleFailure,
        signOut,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('AuthProvider is required');
  return auth;
}
