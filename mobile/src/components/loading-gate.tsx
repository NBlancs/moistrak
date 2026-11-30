import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme';

import { Logo } from './logo';
import { Button } from './ui/button';
import { Text } from './ui/text';

type LoadingGateProps = {
  error: string | null;
  onRetry: () => void;
  /** Lets the user leave a session that can't load (shown with the error). */
  onSignOut?: () => void;
};

/** Full-screen state while the first snapshot loads (or failed to). */
export function LoadingGate({ error, onRetry, onSignOut }: LoadingGateProps) {
  return (
    <View style={styles.root}>
      <Logo width={200} />
      {error ? (
        <View style={styles.error}>
          <Text variant="bodySemiBold" style={styles.center}>
            Couldn&apos;t reach your MOISTRAK device
          </Text>
          <Text variant="caption" style={styles.center}>
            {error}
          </Text>
          <Button title="Try again" onPress={onRetry} style={styles.retry} />
          {onSignOut && (
            <Pressable accessibilityRole="button" onPress={onSignOut} hitSlop={8} style={styles.signOut}>
              <Text style={styles.signOutText}>Log out</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text variant="caption">Connecting to your garden…</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxl,
    padding: spacing.xxl,
    backgroundColor: colors.background,
  },
  loading: {
    alignItems: 'center',
    gap: spacing.md,
  },
  error: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  center: {
    textAlign: 'center',
  },
  retry: {
    marginTop: spacing.md,
    minWidth: 180,
  },
  signOut: {
    marginTop: spacing.sm,
    padding: spacing.sm,
  },
  signOutText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
});
