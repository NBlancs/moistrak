import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AuthSession } from '@/types/domain';

const SESSION_KEY = 'moistrak.session';
const REMEMBER_KEY = 'moistrak.remember_me';

export type RememberMePreference = {
  enabled: boolean;
  email: string;
  password: string;
};

const DEFAULT_REMEMBER: RememberMePreference = { enabled: true, email: '', password: '' };

async function readItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function writeItem(key: string, value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (value !== null) globalThis.localStorage?.setItem(key, value);
    else globalThis.localStorage?.removeItem(key);
    return;
  }
  if (value !== null) await SecureStore.setItemAsync(key, value);
  else await SecureStore.deleteItemAsync(key);
}

/** Keeps the signed-in session across app launches: encrypted SecureStore on devices, localStorage on web. */
export async function loadSession(): Promise<AuthSession | null> {
  try {
    const raw = await readItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    return parsed?.token && parsed.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: AuthSession | null): Promise<void> {
  try {
    await writeItem(SESSION_KEY, session ? JSON.stringify(session) : null);
  } catch {
    // Storage unavailable (private browsing, keystore error): the user signs in again next time.
  }
}

export async function loadRememberMe(): Promise<RememberMePreference> {
  try {
    const raw = await readItem(REMEMBER_KEY);
    if (!raw) return DEFAULT_REMEMBER;
    const parsed = JSON.parse(raw) as Partial<RememberMePreference>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      password: typeof parsed.password === 'string' ? parsed.password : '',
    };
  } catch {
    return DEFAULT_REMEMBER;
  }
}

export async function saveRememberMe(preference: RememberMePreference): Promise<void> {
  try {
    await writeItem(REMEMBER_KEY, JSON.stringify(preference));
  } catch {
    // Ignore storage unavailability.
  }
}
