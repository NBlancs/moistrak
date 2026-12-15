import { createContext, use, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { api } from '@/services';
import { loadRememberMe, loadSession, saveRememberMe, saveSession } from '@/services/session-storage';
import type { AuthSession, SocialProvider, UpdateProfileInput, User } from '@/types/domain';

type AuthContextValue = {
  session: AuthSession | null;
  /** True until a saved session has been looked up on launch. */
  restoring: boolean;
  signIn: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithProvider: (provider: SocialProvider) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updateProfile: (patch: UpdateProfileInput) => Promise<User>;
  uploadAvatar: (base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp') => Promise<User>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Holds the signed-in session and persists it across launches when "Remember me" is enabled.
 * Navigation reacts to it through `Stack.Protected` in `src/app/_layout.tsx`.
 */
export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [restoring, setRestoring] = useState(true);
  const rememberSessionRef = useRef(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadSession(), loadRememberMe()]).then(([stored, rememberPref]) => {
      if (cancelled) return;
      rememberSessionRef.current = rememberPref.enabled;
      if (stored && rememberPref.enabled) {
        api.setSession(stored);
        setSession(stored);
        if (stored.user.role === undefined) {
          void api
            .getMe()
            .then((freshUser) => {
              if (cancelled) return;
              setSession((current) => {
                if (!current) return current;
                const next = { ...current, user: freshUser };
                api.setSession(next);
                void saveSession(rememberSessionRef.current ? next : null);
                return next;
              });
            })
            .catch(() => undefined);
        }
      } else if (stored && !rememberPref.enabled) {
        void saveSession(null);
      }
      setRestoring(false);
    });

    // Keep refreshed tokens saved only when Remember me is active; drop expired sessions cleanly.
    const unsubscribe = api.onSessionChange((next) => {
      setSession(next);
      void saveSession(next && rememberSessionRef.current ? next : null);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const begin = (next: AuthSession, rememberMe = true) => {
    rememberSessionRef.current = rememberMe;
    api.setSession(next);
    setSession(next);
    void saveSession(rememberMe ? next : null);
  };

  const applyUser = (user: User): User => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, user };
      api.setSession(next);
      void saveSession(rememberSessionRef.current ? next : null);
      return next;
    });
    return user;
  };

  const value: AuthContextValue = {
    session,
    restoring,
    signIn: async (email, password, rememberMe = true) => {
      const next = await api.signIn(email, password);
      void saveRememberMe({
        enabled: rememberMe,
        email: rememberMe ? email.trim() : '',
        password: rememberMe ? password : '',
      });
      begin(next, rememberMe);
    },
    signUp: async (name, email, password) => {
      const next = await api.signUp(name, email, password);
      void saveRememberMe({ enabled: true, email: email.trim(), password });
      begin(next, true);
    },
    signInWithProvider: async (provider) => begin(await api.signInWithProvider(provider), true),
    requestPasswordReset: (email) => api.requestPasswordReset(email),
    updateProfile: async (patch) => applyUser(await api.updateProfile(patch)),
    uploadAvatar: async (base64, mimeType) => applyUser(await api.uploadAvatar(base64, mimeType)),
    changePassword: async (currentPassword, newPassword) => {
      const next = await api.changePassword(currentPassword, newPassword);
      if (rememberSessionRef.current) {
        void saveRememberMe({ enabled: true, email: next.user.email, password: newPassword });
      }
      begin(next, rememberSessionRef.current);
    },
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
