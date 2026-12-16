import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import { activeRegionCode } from '../config/regions';
import { fetchCustomerOrders } from '../data/orderRepository';
import type { Order } from '../data/orderTypes';
import { supabase } from '../lib/supabase';
import { unregisterPushToken } from '../lib/pushNotifications';

type CustomerContextValue = {
  session: Session | null;
  sessionLoading: boolean;
  orders: Order[];
  ordersLoading: boolean;
  ordersError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
  ) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  adoptRecoverySession: (url: string) => Promise<boolean>;
};

const CustomerContext = createContext<CustomerContextValue | null>(null);

function authRedirectUrl(path: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}${path}`;
  }
  return Linking.createURL(path);
}

/**
 * The reset link lands on the web app when it exists, and on the app's own deep
 * link on a device. Both targets must also be allowed in the Supabase dashboard
 * (Authentication → URL Configuration → Redirect URLs).
 */
function resetRedirectUrl() {
  return authRedirectUrl('/reset-password');
}

/** A confirmed address comes back to Profile, where the customer signs in. */
function confirmationRedirectUrl() {
  return authRedirectUrl('/profile');
}

function friendlyAuthMessage(error: unknown) {
  const raw =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : 'Could not sign in.';
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Email or password is incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirm your email address first, then sign in.';
  }
  if (lower.includes('already registered')) {
    return 'That email already has an account. Sign in instead.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Use a password with at least 6 characters.';
  }
  if (lower.includes('should be different from the old')) {
    return 'Choose a password you have not used here before.';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return 'Enter a valid email address.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('email rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Too many attempts. Wait a few minutes and try again.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Could not reach QuickEats. Check your connection and try again.';
  }
  if (lower.includes('recovery') && (lower.includes('expired') || lower.includes('invalid'))) {
    return 'That reset link has expired. Request a new one.';
  }
  return raw;
}

export function CustomerProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(Boolean(supabase));
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const customerUserId = session?.user.id;

  const loadOrdersForUser = useCallback(async (userId: string) => {
    setOrdersLoading(true);
    setOrdersError(null);

    try {
      setOrders(await fetchCustomerOrders(userId, activeRegionCode));
    } catch (error) {
      setOrdersError(
        error instanceof Error ? error.message : 'Could not load your order history.',
      );
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let active = true;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setSessionLoading(false);
        if (data.session) void loadOrdersForUser(data.session.user.id);
      })
      .catch(() => {
        if (active) setSessionLoading(false);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setSessionLoading(false);
      if (!nextSession) {
        setOrders([]);
        setOrdersError(null);
      } else {
        void loadOrdersForUser(nextSession.user.id);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadOrdersForUser]);

  const refreshOrders = useCallback(async () => {
    if (!customerUserId) {
      setOrders([]);
      setOrdersError(null);
      return;
    }

    await loadOrdersForUser(customerUserId);
  }, [customerUserId, loadOrdersForUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Customer accounts need Supabase configuration.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(friendlyAuthMessage(error));
    if (data.session) await loadOrdersForUser(data.session.user.id);
  }, [loadOrdersForUser]);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      if (!supabase) throw new Error('Customer accounts need Supabase configuration.');
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: confirmationRedirectUrl(),
          data: {
            full_name: fullName.trim(),
          },
        },
      });
      if (error) throw new Error(friendlyAuthMessage(error));
      if (data.session) await loadOrdersForUser(data.session.user.id);
      return { needsConfirmation: !data.session };
    },
    [loadOrdersForUser],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await unregisterPushToken(supabase);
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(friendlyAuthMessage(error));
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Customer accounts need Supabase configuration.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: resetRedirectUrl(),
    });
    if (error) throw new Error(friendlyAuthMessage(error));
  }, []);

  const resendConfirmation = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Customer accounts need Supabase configuration.');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: confirmationRedirectUrl() },
    });
    if (error) throw new Error(friendlyAuthMessage(error));
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error('Customer accounts need Supabase configuration.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(friendlyAuthMessage(error));
  }, []);

  /**
   * A recovery link carries its tokens in the URL fragment. The client is set to
   * `detectSessionInUrl: false` so Expo Router owns navigation, which means we
   * adopt the session ourselves once the reset route opens.
   */
  const adoptRecoverySession = useCallback(async (url: string) => {
    if (!supabase) throw new Error('Customer accounts need Supabase configuration.');

    const fragment = url.split('#')[1] ?? '';
    const query = url.split('?')[1]?.split('#')[0] ?? '';
    const params = new URLSearchParams(fragment || query);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');

    if (!accessToken || !refreshToken) return false;

    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw new Error(friendlyAuthMessage(error));
    return true;
  }, []);

  const value = useMemo(
    () => ({
      session,
      sessionLoading,
      orders,
      ordersLoading,
      ordersError,
      signIn,
      signUp,
      signOut,
      refreshOrders,
      requestPasswordReset,
      resendConfirmation,
      updatePassword,
      adoptRecoverySession,
    }),
    [
      session,
      sessionLoading,
      orders,
      ordersLoading,
      ordersError,
      signIn,
      signUp,
      signOut,
      refreshOrders,
      requestPasswordReset,
      resendConfirmation,
      updatePassword,
      adoptRecoverySession,
    ],
  );

  return <CustomerContext.Provider value={value}>{children}</CustomerContext.Provider>;
}

export function useCustomer() {
  const context = useContext(CustomerContext);
  if (!context) {
    throw new Error('useCustomer must be used within a CustomerProvider');
  }
  return context;
}
