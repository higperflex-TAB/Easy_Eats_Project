import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import type { Session } from '@supabase/supabase-js';
import { activeRegionCode } from '../config/regions';
import { claimStaffInvite, fetchMemberships } from '../data/orderRepository';
import type { MerchantMembership, RestaurantSettings } from '../data/orderTypes';
import { merchantSupabase } from '../lib/supabase';
import { unregisterPushToken } from '../lib/pushNotifications';

type MerchantContextValue = {
  session: Session | null;
  sessionLoading: boolean;
  memberships: MerchantMembership[];
  membership: MerchantMembership | null;
  membershipLoading: boolean;
  membershipError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  claimInvite: (code: string) => Promise<void>;
  refreshMemberships: () => Promise<void>;
  patchMembershipSettings: (restaurantId: string, patch: Partial<RestaurantSettings>) => void;
};

const MerchantContext = createContext<MerchantContextValue | null>(null);

export function friendlyAuthMessage(error: unknown) {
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
  if (lower.includes('password should be at least')) {
    return 'Use a password with at least 6 characters.';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return 'Enter a valid email address.';
  }
  if (lower.includes('not_authenticated')) {
    return 'Sign in to continue.';
  }
  if (lower.includes('invalid_invite_code')) {
    return 'That invite code is not valid.';
  }
  if (lower.includes('rate limit')) {
    return 'Too many attempts. Wait a moment and try again.';
  }
  return raw;
}

export function MerchantProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(Boolean(merchantSupabase));
  const [memberships, setMemberships] = useState<MerchantMembership[]>([]);
  const [loadedForUser, setLoadedForUser] = useState<string | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);

  useEffect(() => {
    const client = merchantSupabase;
    if (!client) return;

    let active = true;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setSessionLoading(false);
      })
      .catch(() => {
        if (active) setSessionLoading(false);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setSessionLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) return;

    let active = true;

    fetchMemberships()
      .then((rows) => {
        if (!active) return;
        setMemberships(rows);
        setLoadedForUser(userId);
        setMembershipError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadedForUser(userId);
        setMembershipError(
          error instanceof Error ? error.message : 'Could not load restaurant access.',
        );
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!merchantSupabase) throw new Error('Supabase is not configured.');
    const { error } = await merchantSupabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(friendlyAuthMessage(error));
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!merchantSupabase) throw new Error('Supabase is not configured.');
    const { data, error } = await merchantSupabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(friendlyAuthMessage(error));
    return { needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    if (!merchantSupabase) return;
    await unregisterPushToken(merchantSupabase);
    await merchantSupabase.auth.signOut();
  }, []);

  const refreshMemberships = useCallback(async () => {
    if (!userId) return;
    const rows = await fetchMemberships();
    setMemberships(rows);
    setLoadedForUser(userId);
    setMembershipError(null);
  }, [userId]);

  const claimInvite = useCallback(
    async (code: string) => {
      await claimStaffInvite(code, activeRegionCode);
      await refreshMemberships();
    },
    [refreshMemberships],
  );

  const patchMembershipSettings = useCallback(
    (restaurantId: string, patch: Partial<RestaurantSettings>) => {
      setMemberships((current) =>
        current.map((item) =>
          item.restaurantId === restaurantId && item.settings
            ? { ...item, settings: { ...item.settings, ...patch } }
            : item,
        ),
      );
    },
    [],
  );

  const visibleMemberships = useMemo(
    () =>
      userId
        ? memberships.filter((membership) => membership.regionCode === activeRegionCode)
        : [],
    [memberships, userId],
  );
  const membership = visibleMemberships[0] ?? null;
  const membershipLoading = Boolean(userId) && loadedForUser !== userId && !membershipError;

  const value = useMemo(
    () => ({
      session,
      sessionLoading,
      memberships: visibleMemberships,
      membership,
      membershipLoading,
      membershipError,
      signIn,
      signUp,
      signOut,
      claimInvite,
      refreshMemberships,
      patchMembershipSettings,
    }),
    [
      session,
      sessionLoading,
      visibleMemberships,
      membership,
      membershipLoading,
      membershipError,
      signIn,
      signUp,
      signOut,
      claimInvite,
      refreshMemberships,
      patchMembershipSettings,
    ],
  );

  return <MerchantContext.Provider value={value}>{children}</MerchantContext.Provider>;
}

export function useMerchant() {
  const context = useContext(MerchantContext);
  if (!context) {
    throw new Error('useMerchant must be used within a MerchantProvider');
  }
  return context;
}
