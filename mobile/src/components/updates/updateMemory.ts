import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { EMPTY_MEMORY, parseMemory, type UpdateMemory } from '@/updates/updatePrompt';

const KEY = 'moistrak.update_memory';

export async function loadUpdateMemory(): Promise<UpdateMemory> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
    return parseMemory(raw);
  } catch {
    return { ...EMPTY_MEMORY };
  }
}

export async function saveUpdateMemory(memory: UpdateMemory): Promise<void> {
  try {
    const encoded = JSON.stringify(memory);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(KEY, encoded);
      return;
    }
    await SecureStore.setItemAsync(KEY, encoded);
  } catch {
    // Storage unavailable; update prompts simply reset on next launch.
  }
}

type SheetListener = () => void;
const sheetListeners = new Set<SheetListener>();

/** Opens the update sheet from Settings > About. False if no sheet host is mounted. */
export const requestUpdateSheet = (): boolean => {
  sheetListeners.forEach((listener) => listener());
  return sheetListeners.size > 0;
};

export const onUpdateSheetRequest = (listener: SheetListener): (() => void) => {
  sheetListeners.add(listener);
  return () => {
    sheetListeners.delete(listener);
  };
};
