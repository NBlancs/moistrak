import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors, shadow } from '@/theme';

type CardProps = ViewProps & {
  /** `alert` = soft red, for zones below their threshold. */
  tone?: 'default' | 'alert';
};

/** White outlined card from the Home screen. */
export function Card({ tone = 'default', style, ...rest }: CardProps) {
  return <View style={[styles.base, tone === 'alert' && styles.alert, style]} {...rest} />;
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 24,
    padding: 18,
    ...shadow.soft,
  },
  alert: {
    backgroundColor: '#FFF7F5',
    borderColor: '#F4CFC6',
  },
});
