import { createContext, use, useEffect, useState, type PropsWithChildren } from 'react';

import { api } from '@/services';
import { loadSession, saveSession } from '@/services/session-storage';
import type { AuthSession, SocialProvider } from '@/types/domain';

type AuthContextValue = {
  session: AuthSession | null;
  /** True until a saved session has been looked up on launch. */
  restoring: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithProvider: (provider: SocialProvider) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Holds the signed-in session and keeps it on the device, so users stay signed in.
 * Navigation reacts to it through `Stack.Protected` in `src/app/_layout.tsx`.
 */
export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadSession().then((stored) => {
      if (cancelled) return;
      if (stored) {
        api.setSession(stored);
        setSession(stored);
      }
      setRestoring(false);
    });

    // The API renews tokens on its own; persist the new session (or drop an expired one).
    const unsubscribe = api.onSessionChange((next) => {
      setSession(next);
      void saveSession(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const begin = (next: AuthSession) => {
    api.setSession(next);
    setSession(next);
    void saveSession(next);
  };

  const value: AuthContextValue = {
    session,
    restoring,
    signIn: async (email, password) => begin(await api.signIn(email, password)),
    signUp: async (name, email, password) => begin(await api.signUp(name, email, password)),
    signInWithProvider: async (provider) => begin(await api.signInWithProvider(provider)),
    requestPasswordReset: (email) => api.requestPasswordReset(email),
    signOut: async () => {
      try {
        await api.signOut();
      } finally {
        api.setSession(null);
        setSession(null);
        void saveSession(null);
      }
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const context = use(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
