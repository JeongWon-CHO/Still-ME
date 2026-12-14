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
  finishDeletedAccountCleanup,
  requestAccountDeletion,
} from './deleteAccount';
import { nativeGoogleSignIn } from './nativeGoogleSignIn';
import { authStorage } from './storage';
import { sessionStorageKey, supabase } from './supabase';

type Provider = 'google' | 'apple';

const redirectTo = 'stillme://auth/callback';
const guestKey = 'guest-mode';
const recentKey = 'recent-login-provider';

type Auth = {
  ready: boolean;
  storageError: boolean;
  waitingForSession: boolean;
  offlineUserId: string | null;
  configured: boolean;
  session: Session | null;
  guest: boolean;
  recent: Provider | null;
  pending: Provider | null;
  message: string | null;
  retryStartup: () => void;
  enterGuest: () => Promise<boolean>;
  signIn: (provider: Provider) => Promise<void>;
  completeGoogle: (code: string, flowId?: string) => Promise<boolean>;
  reportGoogleFailure: (errorCode: unknown, description: unknown) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(
    supabase ? undefined : null,
  );
  const [guest, setGuest] = useState<boolean>();
  const [recent, setRecent] = useState<Provider | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(null);
  const [waitingForSession, setWaitingForSession] = useState(false);
  const [storageAttempt, setStorageAttempt] = useState(0);
  const [pending, setPending] = useState<Provider | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const signingIn = useRef(false);
  const signingOut = useRef(false);
  const hadSession = useRef(false);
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
    void Promise.all([
      authStorage.getItem(guestKey),
      authStorage.getItem(recentKey),
    ])
      .then(([storedGuest, storedRecent]) => {
        if (!active) return;
        setGuest(storedGuest === '1');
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
            const stored = storedSession
              ? (JSON.parse(storedSession) as Partial<Session>)
              : null;
            const id = stored?.user?.id;
            setOfflineUserId(typeof id === 'string' && id ? id : null);
            setSession(null);
          })
          .catch(() => {
            if (active) setStorageError(true);
          });
        return;
      }
      setWaitingForSession(false);
      setOfflineUserId(null);
      if (event === 'SIGNED_OUT' && hadSession.current && !signingOut.current) {
        setGuest(false);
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
    const subscription = AppleAuthentication.addRevokeListener(() => {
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
    setGuest(false);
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
          await authStorage.removeItem(guestKey);
          const { data, error } = await auth.exchangeCodeForSession(
            code,
            flowId ? { flowId } : undefined,
          );
          if (error || !data.session)
            throw error ?? new Error('Missing session');
          await rememberSignIn('google');
          return true;
        } catch (error) {
          if (guest) await authStorage.setItem(guestKey, '1').catch(() => {});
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
    [guest, rememberSignIn, reportGoogleFailure],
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
            await authStorage.removeItem(guestKey);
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
      await authStorage.removeItem(guestKey);
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce,
      });
      if (error || !data.session) throw error ?? new Error('Missing session');
      await rememberSignIn('apple');
    } catch (error) {
      if (
        typeof error === 'object' &&
        error &&
        'code' in error &&
        error.code === 'ERR_REQUEST_CANCELED'
      ) {
        return;
      }
      if (guest) await authStorage.setItem(guestKey, '1').catch(() => {});
      setMessage('로그인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      signingIn.current = false;
      setPending(null);
    }
  }

  async function enterGuest() {
    if (signingIn.current) return false;
    try {
      await authStorage.setItem(guestKey, '1');
      setGuest(true);
      setMessage(null);
      return true;
    } catch {
      setMessage('기기 저장소를 열지 못했어요. 다시 시도해 주세요.');
      return false;
    }
  }

  async function signOut() {
    if (!supabase || signingOut.current) return;
    signingOut.current = true;
    try {
      await authStorage.removeItem(guestKey);
      setGuest(false);
      setMessage(null);
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error && hadSession.current) throw error;
      await nativeGoogleSignIn?.signOut().catch(() => {});
    } finally {
      signingOut.current = false;
    }
  }

  async function deleteAccount() {
    if (!session || !supabase || signingOut.current) {
      throw new Error('An active account is required');
    }
    signingOut.current = true;
    try {
      await requestAccountDeletion(session);
      await authStorage.removeItem(recentKey).catch(() => {});
      setRecent(null);
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      await nativeGoogleSignIn?.signOut().catch(() => {});
      setGuest(false);
      setSession(null);
      await finishDeletedAccountCleanup().catch(() => {});
    } finally {
      signingOut.current = false;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        ready: guest !== undefined && session !== undefined,
        storageError,
        waitingForSession,
        offlineUserId,
        configured: supabase !== null,
        session: session ?? null,
        guest: guest === true,
        recent,
        pending,
        message,
        retryStartup: () => {
          setStorageError(false);
          setWaitingForSession(false);
          if (supabase) setSession(undefined);
          setStorageAttempt((count) => count + 1);
        },
        enterGuest,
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
