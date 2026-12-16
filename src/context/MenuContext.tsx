import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { activeRegionCode } from '../config/regions';
import { getLocalMenu } from '../data/localMenu';
import { fetchRemoteMenu } from '../data/menuRepository';
import type { MenuSnapshot, MenuSource, MenuStatus } from '../data/menuTypes';
import { isSupabaseConfigured } from '../lib/supabase';

type MenuContextValue = MenuSnapshot & {
  status: MenuStatus;
  source: MenuSource;
  error: string | null;
  refresh: () => void;
};

const MenuContext = createContext<MenuContextValue | null>(null);

function describeError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Could not load the live menu.';
}

export function MenuProvider({ children }: PropsWithChildren) {
  const [snapshot, setSnapshot] = useState<MenuSnapshot>(() => getLocalMenu(activeRegionCode));
  const [status, setStatus] = useState<MenuStatus>(isSupabaseConfigured ? 'loading' : 'ready');
  const [source, setSource] = useState<MenuSource>('local');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let active = true;

    fetchRemoteMenu(activeRegionCode)
      .then((remoteMenu) => {
        if (!active) return;
        setSnapshot(remoteMenu);
        setSource('remote');
        setStatus('ready');
      })
      .catch((fetchError: unknown) => {
        if (!active) return;
        // Keep the local menu available so browsing never breaks.
        setStatus('error');
        setError(describeError(fetchError));
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  const refresh = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  const value = useMemo(
    () => ({ ...snapshot, status, source, error, refresh }),
    [snapshot, status, source, error, refresh],
  );

  return <MenuContext.Provider value={value}>{children}</MenuContext.Provider>;
}

export function useMenu() {
  const context = useContext(MenuContext);
  if (!context) {
    throw new Error('useMenu must be used within a MenuProvider');
  }
  return context;
}
