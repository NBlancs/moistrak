import type { PropsWithChildren } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, spacing } from '@/theme';

import { OfflineBanner } from './offline-banner';

type ScreenProps = PropsWithChildren<{
  /** Pull-to-refresh reloads the monitoring snapshot. */
  refreshable?: boolean;
  /** Set to false when the screen renders its own list (e.g. FlatList). */
  scroll?: boolean;
  /** Temporarily disables scrolling (e.g. while dragging a card to reorder). */
  scrollEnabled?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}>;

/**
 * White tab screen with the offline banner and room for the floating tab bar.
 * Start the content with a `PageHeader`, which handles the top inset.
 */
export function Screen({ refreshable = false, scroll = true, scrollEnabled = true, contentStyle, children }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const { status, reload } = useMoistrak();

  return (
    <View style={styles.root}>
      <OfflineBanner topInset={insets.top} />
      {scroll ? (
        <ScrollView
          scrollEnabled={scrollEnabled}
          contentContainerStyle={[styles.content, { paddingBottom: tabBarInset + spacing.xxl }, contentStyle]}
          refreshControl={
            refreshable ? (
              <RefreshControl refreshing={status === 'loading'} onRefresh={reload} tintColor={colors.primary} colors={[colors.primary]} />
            ) : undefined
          }>
          {children}
        </ScrollView>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  fill: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.screen,
  },
});
