import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { useNow } from '@/hooks/use-now';
import { useMoistrak } from '@/store/moistrak-provider';
import { fonts, spacing } from '@/theme';
import { timeAgo } from '@/utils/format';

import { Text } from './ui/text';

/**
 * Shown when the app loses Wi-Fi contact with the ESP32. Live data freezes,
 * but the device keeps irrigating with its locally stored thresholds.
 */
export function OfflineBanner({ topInset = 0 }: { topInset?: number }) {
  const { system } = useMoistrak();
  const now = useNow(10_000);
  if (!system || system.online) return null;

  return (
    <View style={[styles.banner, { paddingTop: topInset + spacing.md }]} accessibilityRole="alert">
      <MaterialCommunityIcons name="wifi-off" size={22} color="#7A4B00" />
      <View style={styles.copy}>
        <Text style={styles.title}>Device offline · last update {timeAgo(system.lastSyncAt, now)}</Text>
        <Text style={styles.body}>Watering continues on the ESP32 using its saved thresholds. Data will sync when Wi-Fi returns.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
    backgroundColor: '#FFF1C9',
    borderBottomWidth: 1,
    borderBottomColor: '#F1D58A',
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.md,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    lineHeight: 18,
    color: '#5C3A00',
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B4A10',
  },
});
