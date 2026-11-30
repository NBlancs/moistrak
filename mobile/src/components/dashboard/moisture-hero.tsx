import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { MoistureDonut } from '@/components/charts/moisture-donut';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { colors, fonts, shadow, spacing } from '@/theme';
import type { Zone } from '@/types/domain';
import { getMoistureBand, getZoneCondition } from '@/utils/moisture';

/** Deep-green soil moisture card — the Dashboard's focal point. */
export function MoistureHero({ zone }: { zone: Zone }) {
  const band = getMoistureBand(zone.moisture);
  const condition = getZoneCondition(zone);
  const heatAdjustment = zone.effectiveThreshold - zone.baseThreshold;
  const status = condition === 'below_threshold' ? 'Below threshold' : band.label;

  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={`Soil moisture ${Math.round(zone.moisture)} percent, ${status}. Irrigation threshold ${zone.effectiveThreshold} percent.`}>
      <MaterialCommunityIcons name="leaf" size={190} color="rgba(255,255,255,0.05)" style={styles.watermark} />

      <View style={styles.top}>
        <View style={styles.readout}>
          <Text style={styles.overline}>SOIL MOISTURE</Text>
          <Text style={styles.value}>
            {Math.round(zone.moisture)}
            <Text style={styles.unit}>%</Text>
          </Text>
          <View style={styles.status}>
            <View style={[styles.dot, { backgroundColor: condition === 'below_threshold' ? colors.danger : band.color }]} />
            <Text style={styles.statusText}>{status}</Text>
          </View>
        </View>
        <MoistureDonut value={zone.moisture} size={112} strokeWidth={12} color={colors.white} trackColor="rgba(255,255,255,0.16)">
          <MaterialCommunityIcons
            name={zone.pump.state === 'running' ? 'water-sync' : 'water-outline'}
            size={36}
            color={colors.white}
          />
        </MoistureDonut>
      </View>

      <View style={styles.meter}>
        <ProgressBar
          value={zone.moisture}
          marker={zone.effectiveThreshold}
          height={8}
          color={colors.white}
          trackColor="rgba(255,255,255,0.18)"
          markerColor={colors.scaleLow}
        />
        <View style={styles.meterLabels}>
          <Text style={styles.meterLabel}>Dry</Text>
          <View style={styles.thresholdLabel}>
            <View style={styles.thresholdSwatch} />
            <Text style={styles.meterLabel}>
              Threshold {zone.effectiveThreshold}%{heatAdjustment > 0 ? ` (+${heatAdjustment}% heat)` : ''}
            </Text>
          </View>
          <Text style={styles.meterLabel}>Wet</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.primary,
    borderRadius: 28,
    padding: 22,
    overflow: 'hidden',
    ...shadow.hero,
  },
  watermark: {
    position: 'absolute',
    right: -46,
    bottom: -56,
    transform: [{ rotate: '-18deg' }],
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  readout: {
    flex: 1,
  },
  overline: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.6,
    color: 'rgba(255,255,255,0.72)',
  },
  value: {
    fontFamily: fonts.heading,
    fontSize: 56,
    lineHeight: 66,
    color: colors.white,
  },
  unit: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 26,
    color: 'rgba(255,255,255,0.85)',
  },
  status: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontFamily: fonts.button,
    fontSize: 13,
    lineHeight: 18,
    color: colors.white,
  },
  meter: {
    marginTop: spacing.xl,
    gap: 10,
  },
  meterLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  thresholdLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  thresholdSwatch: {
    width: 3,
    height: 12,
    borderRadius: 2,
    backgroundColor: colors.scaleLow,
  },
  meterLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255,255,255,0.8)',
  },
});
