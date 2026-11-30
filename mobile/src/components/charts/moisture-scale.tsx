import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts } from '@/theme';
import { getMoistureBand, MOISTURE_BANDS } from '@/utils/moisture';

/** DRY / LOW / OPTIMAL / WET color scale with a marker at the current reading. */
export function MoistureScale({ value }: { value: number }) {
  const position = Math.min(100, Math.max(0, value));

  return (
    <View accessibilityRole="image" accessibilityLabel={`Moisture ${Math.round(value)} percent, ${getMoistureBand(value).label}`}>
      <View style={styles.labels}>
        {MOISTURE_BANDS.map((band, index) => (
          <Text key={band.key} style={[styles.label, index === MOISTURE_BANDS.length - 1 && styles.labelLast]}>
            {band.label.toUpperCase()}
          </Text>
        ))}
      </View>
      <View style={styles.bar}>
        <View style={styles.segments}>
          {MOISTURE_BANDS.map((band) => (
            <View key={band.key} style={[styles.segment, { backgroundColor: band.color }]} />
          ))}
        </View>
        <View style={[styles.marker, { left: `${position}%` }]} />
      </View>
      <View style={styles.labels}>
        {MOISTURE_BANDS.map((band, index) => (
          <Text key={band.key} style={[styles.range, index === MOISTURE_BANDS.length - 1 && styles.labelLast]}>
            {index === MOISTURE_BANDS.length - 1 ? `${band.from}–${band.to}%` : `${band.from}–${band.to}`}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: {
    flexDirection: 'row',
  },
  label: {
    flex: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    color: '#444444',
    marginBottom: 6,
  },
  labelLast: {
    textAlign: 'right',
  },
  range: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
    marginTop: 6,
  },
  bar: {
    height: 14,
  },
  segments: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 7,
    overflow: 'hidden',
  },
  segment: {
    flex: 1,
  },
  marker: {
    position: 'absolute',
    top: -6,
    width: 6,
    marginLeft: -3,
    height: 26,
    borderRadius: 3,
    backgroundColor: colors.text,
    borderWidth: 1.5,
    borderColor: colors.white,
  },
});
