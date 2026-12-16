import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

function isHttpUrl(value: string) {
  return /^https?:\/\/[^\s]+$/i.test(value);
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && isHttpUrl(supabaseUrl),
);

const baseOptions = {
  db: {
    // Menu reads have an explicit Retry action in the app. Failing fast
    // keeps the fallback menu visible instead of waiting on 1s/2s/4s
    // automatic retries when the development project is unreachable.
    retry: false,
  },
} as const;

/**
 * The publishable/anon key is safe in the app because every table is protected
 * by Row Level Security. Never place the service-role key in an EXPO_PUBLIC_
 * variable or any other client-side file.
 */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      ...baseOptions,
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

/**
 * Restaurant staff use a second client with their own storage key. Customer and
 * staff sessions are separate identities: signing into the portal must not
 * replace the customer signed in on the same device, and signing out of the
 * customer account must not log the kitchen out mid-service.
 */
export const merchantSupabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      ...baseOptions,
      auth: {
        storage: AsyncStorage,
        storageKey: 'quickeats.merchant-auth-token',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
