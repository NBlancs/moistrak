import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { Text } from '@/components/ui/text';
import { colors, fonts } from '@/theme';
import type { TrendPoint } from '@/types/domain';
import { mixColor } from '@/utils/moisture';

type TrendBarsProps = {
  points: TrendPoint[];
  /** Draws a dashed line at this moisture level (%). */
  threshold?: number;
  height?: number;
};

const LABEL_SPACE = 20;
const LOW_COLOR = '#BFE6CC';
const HIGH_COLOR = colors.primary;
const BELOW_THRESHOLD_COLOR = '#F4A594';
const GUIDE_COLOR = '#555555';

/** Hourly moisture bars (oldest → now) for a white card; lighter bars = drier soil. */
export function TrendBars({ points, threshold, height = 160 }: TrendBarsProps) {
  const [width, setWidth] = useState(0);
  const plotHeight = height - LABEL_SPACE;
  const thresholdY = threshold === undefined ? null : LABEL_SPACE + plotHeight * (1 - threshold / 100);

  return (
    <View>
      <View
        style={[styles.plot, { height }]}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        accessibilityRole="image"
        accessibilityLabel={`Moisture over the last ${points.length} hours: ${points.map((p) => Math.round(p.moisture)).join(', ')} percent`}>
        {points.map((point, index) => {
          const below = threshold !== undefined && point.moisture < threshold;
          const color = below ? BELOW_THRESHOLD_COLOR : mixColor(LOW_COLOR, HIGH_COLOR, (point.moisture - 35) / 40);
          const isNow = index === points.length - 1;
          return (
            <View key={point.timestamp} style={styles.column}>
              <Text style={[styles.value, isNow && styles.valueNow]}>{Math.round(point.moisture)}%</Text>
              <View style={[styles.bar, { height: Math.max(6, (plotHeight * point.moisture) / 100), backgroundColor: color }]} />
            </View>
          );
        })}
        {thresholdY !== null && width > 0 && (
          <Svg width={width} height={height} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
            <Line x1={0} x2={width} y1={thresholdY} y2={thresholdY} stroke={GUIDE_COLOR} strokeWidth={1.5} strokeDasharray="6 5" />
          </Svg>
        )}
      </View>
      <View style={styles.baseline} />
      <View style={styles.axis}>
        <Text style={styles.axisLabel}>{points.length}h ago</Text>
        {threshold !== undefined && (
          <View style={styles.legend}>
            <Svg width={18} height={4}>
              <Line x1={0} x2={18} y1={2} y2={2} stroke={GUIDE_COLOR} strokeWidth={1.5} strokeDasharray="4 3" />
            </Svg>
            <Text style={styles.axisLabel}>Threshold {Math.round(threshold)}%</Text>
          </View>
        )}
        <Text style={[styles.axisLabel, styles.axisNow]}>Now</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  plot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  column: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  value: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textMuted,
    marginBottom: 4,
  },
  valueNow: {
    fontFamily: fonts.bodyBold,
    color: colors.primary,
  },
  bar: {
    width: '100%',
    borderRadius: 10,
  },
  baseline: {
    height: 1,
    backgroundColor: colors.border,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  axisLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
  axisNow: {
    fontFamily: fonts.bodySemiBold,
    color: colors.primary,
  },
});
