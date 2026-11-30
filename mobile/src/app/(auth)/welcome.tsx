import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

const BACKGROUND = require('@/assets/images/welcome_bg.png');

/** Figma 1 — landing screen. */
export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  return (
    <View style={styles.root}>
      <Image source={BACKGROUND} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="bottom" />
      <View style={[styles.logo, { top: height * 0.2 }]}>
        <Logo width={Math.min(250, width * 0.58)} />
      </View>
      <View style={[styles.actions, { bottom: insets.bottom + height * 0.06 }]}>
        <Button title="Login" variant="soft" onPress={() => router.push('/login')} style={styles.button} />
        <Button title="Sign up" variant="light" onPress={() => router.push('/sign-up')} style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#D2CBC3',
  },
  logo: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 16,
  },
  button: {
    width: 168,
  },
});
