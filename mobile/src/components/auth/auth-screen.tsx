import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import { Text } from '@/components/ui/text';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { colors, fonts, spacing } from '@/theme';

type AuthScreenProps = PropsWithChildren<{
  title: string;
  /** Absolutely positioned blob photos around the form. */
  decorations: ReactNode;
}>;

/** Shared layout for Login / Sign Up: blob photos, logo, big title, form. */
export function AuthScreen({ title, decorations, children }: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const logoTop = Math.max(insets.top + spacing.xxl, width * 0.37);
  const titleGap = Math.min(110, Math.max(36, height * 0.1));
  const extraAndroidKb = Platform.OS === 'android' ? keyboardHeight : 0;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.scroll, { minHeight: height }]}>
        {decorations}
        <View style={[styles.content, { paddingTop: logoTop, paddingBottom: insets.bottom + 96 + extraAndroidKb }]}>
          <View style={styles.logo}>
            <Logo width={140} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { marginTop: titleGap }]}>
            {title}
          </Text>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scroll: {
    flexGrow: 1,
  },
  content: {
    paddingHorizontal: 40,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  logo: {
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 40,
    lineHeight: 50,
    color: colors.primary,
    marginBottom: spacing.xl,
    marginLeft: 8,
  },
});
