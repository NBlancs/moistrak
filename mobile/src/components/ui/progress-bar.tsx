import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '@/theme';

type ProgressBarProps = {
  /** 0–100 */
  value: number;
  color?: string;
  trackColor?: string;
  height?: number;
  /** Optional marker position (0–100), e.g. the moisture threshold. */
  marker?: number;
  markerColor?: string;
  style?: StyleProp<ViewStyle>;
};

const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

export function ProgressBar({
  value,
  color = colors.accent,
  trackColor = colors.track,
  height = 6,
  marker,
  markerColor = colors.white,
  style,
}: ProgressBarProps) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: trackColor }, style]}>
      <View style={[styles.fill, { width: `${clampPercent(value)}%`, backgroundColor: color, borderRadius: height / 2 }]} />
      {marker !== undefined && (
        <View
          style={[
            styles.marker,
            { left: `${clampPercent(marker)}%`, height: height + 8, top: -4, backgroundColor: markerColor },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'visible',
  },
  fill: {
    height: '100%',
  },
  marker: {
    position: 'absolute',
    width: 3,
    marginLeft: -1.5,
    borderRadius: 2,
  },
});
