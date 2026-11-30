import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { use } from 'react';

/**
 * Height of the floating tab bar, so scrollable content can end above it.
 * Returns 0 outside the tab navigator (e.g. on the Notifications screen).
 */
export function useTabBarInset() {
  return use(BottomTabBarHeightContext) ?? 0;
}
