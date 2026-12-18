import { applicationId } from 'expo-application';

// Use the installed binary's identity even when Metro serves a different config.
// Unknown binaries must never default to production data.
export const isDevelopmentApp = applicationId !== 'com.ahinarium.stillme';
export const journalSchema = isDevelopmentApp ? 'dev' : 'public';
export const loginCallback = isDevelopmentApp
  ? 'stillme-dev://auth/callback'
  : 'stillme://auth/callback';
