import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AuthSession } from '@/types/domain';

const KEY = 'moistrak.session';

/** Keeps the signed-in session across app launches: encrypted SecureStore on devices, localStorage on web. */
export async function loadSession(): Promise<AuthSession | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    return parsed?.token && parsed.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: AuthSession | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (session) globalThis.localStorage?.setItem(KEY, JSON.stringify(session));
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Storage unavailable (private browsing, keystore error): the user just signs in again next time.
  }
}
