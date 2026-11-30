import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

/** White circle with a gray silhouette, as in the Dashboard / History headers. */
export function Avatar({ size = 52 }: { size?: number }) {
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <MaterialCommunityIcons name="account" size={size * 0.86} color="#B9B2AE" style={{ marginTop: size * 0.14 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
