import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { OpenSans_400Regular, OpenSans_600SemiBold, OpenSans_700Bold } from '@expo-google-fonts/open-sans';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/poppins';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppUpdatePrompt } from '@/components/updates/AppUpdatePrompt';
import {
  configurePushNotifications,
  requestPushPermission,
  subscribeToNotificationTaps,
} from '@/services/push-notifications';
import { AuthProvider, useAuth } from '@/store/auth-provider';
import { MoistrakProvider } from '@/store/moistrak-provider';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync();
configurePushNotifications();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
    OpenSans_400Regular,
    OpenSans_600SemiBold,
    OpenSans_700Bold,
    ...MaterialCommunityIcons.font,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootNavigator fontsReady={fontsLoaded || !!fontError} />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { session, restoring } = useAuth();
  const signedIn = session !== null;
  const isAdmin = signedIn && session.user.role === 'admin';
  const isRegularUser = signedIn && !isAdmin;
  const ready = fontsReady && !restoring;

  // Keep the splash screen up until fonts are loaded and any saved session is restored.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  useEffect(() => {
    if (!isRegularUser) return;
    void requestPushPermission();
    return subscribeToNotificationTaps((target) => {
      router.push(target);
    });
  }, [isRegularUser]);

  if (!ready) return null;

  return (
    <MoistrakProvider enabled={isRegularUser}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={isAdmin}>
          <Stack.Screen name="admin" />
        </Stack.Protected>
        <Stack.Protected guard={isRegularUser}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      <AppUpdatePrompt suppressed={!signedIn} />
    </MoistrakProvider>
  );
}
