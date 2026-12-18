import { journalSchema } from './variant';
import 'react-native-url-polyfill/auto';
import './pkceCrypto';
import { createClient } from '@supabase/supabase-js';
import { authStorage } from './storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const sessionStorageKey = 'still-me-session:' + (url ?? '');

export const supabase =
  url && publishableKey
    ? createClient(url, publishableKey, {
        db: { schema: journalSchema },
        auth: {
          storage: authStorage,
          storageKey: sessionStorageKey,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          flowType: 'pkce',
        },
      })
    : null;
