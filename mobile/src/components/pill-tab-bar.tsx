import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { use, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shadow, spacing } from '@/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  history: { label: 'History', icon: 'history', activeIcon: 'history' },
  zones: { label: 'Plants', icon: 'sprout-outline', activeIcon: 'sprout' },
  index: { label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  settings: { label: 'Settings', icon: 'cog-outline', activeIcon: 'cog' },
};

/** Visual order from the designs (independent of the navigator's route order). */
const ORDER = ['history', 'zones', 'index', 'settings'];
const position = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);

/**
 * Floating pill navigation, icons only. The active tab sits in a solid green circle, like the
 * LOGIN button. Screens read its height via `useTabBarInset`.
 */
export function PillTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reportHeight = use(BottomTabBarHeightCallbackContext);
  const focusedKey = state.routes[state.index]?.key;
  const routes = [...state.routes].sort((a, b) => position(a.name) - position(b.name));

  return (
    <View
      style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
      onLayout={(event) => reportHeight?.(event.nativeEvent.layout.height)}>
      <View style={styles.bar} accessibilityRole="tablist">
        {routes.map((route) => {
          const { options } = descriptors[route.key];
          const focused = route.key === focusedKey;
          const tab = TABS[route.name] ?? { label: route.name, icon: 'circle-outline', activeIcon: 'circle' };

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.title ?? tab.label}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              hitSlop={6}
              style={({ pressed }) => [styles.item, focused && styles.itemActive, pressed && styles.pressed]}>
              <MaterialCommunityIcons
                name={focused ? tab.activeIcon : tab.icon}
                size={focused ? 24 : 26}
                color={focused ? colors.white : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.screen + spacing.sm,
    pointerEvents: 'box-none',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 66,
    paddingHorizontal: spacing.sm,
    borderRadius: 33,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.floating,
  },
  item: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemActive: {
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.75,
  },
});
