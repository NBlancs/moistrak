import { Tabs } from 'expo-router';

import { LoadingGate } from '@/components/loading-gate';
import { PillTabBar } from '@/components/pill-tab-bar';
import { useAuth } from '@/store/auth-provider';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors } from '@/theme';

export default function TabsLayout() {
  const { system, status, error, reload } = useMoistrak();
  const { signOut } = useAuth();

  // First load after sign-in. Later reloads keep the tabs mounted.
  if (!system) return <LoadingGate error={status === 'error' ? error : null} onRetry={reload} onSignOut={signOut} />;

  // Home is declared first so it is the landing tab (and Android back returns to it);
  // PillTabBar arranges the tabs in the design's order.
  return (
    <Tabs
      tabBar={(props) => <PillTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="history" options={{ title: 'Watering history' }} />
      <Tabs.Screen name="zones" options={{ title: 'Zones' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
