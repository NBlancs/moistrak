import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { colors, fonts, radius } from '@/theme';

import { Text } from './text';

type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'light' | 'outline' | 'danger';

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  /** Letter-spaced uppercase label, as on the LOGIN / SIGN UP buttons. */
  emphasized?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  accessibilityHint?: string;
};

const VARIANTS: Record<ButtonVariant, { container: ViewStyle; label: string }> = {
  primary: { container: { backgroundColor: colors.primary }, label: colors.white },
  /** Outlined like the Login inputs. */
  secondary: { container: { borderWidth: 2, borderColor: colors.inputBorder, backgroundColor: colors.white }, label: '#333333' },
  soft: { container: { backgroundColor: 'rgba(78,158,111,0.92)' }, label: '#10231A' },
  light: {
    container: { backgroundColor: 'rgba(255,255,255,0.82)', borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
    label: '#10231A',
  },
  outline: { container: { borderWidth: 1.5, borderColor: colors.primary }, label: colors.primary },
  danger: { container: { borderWidth: 2, borderColor: colors.dangerText, backgroundColor: colors.white }, label: colors.dangerText },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  emphasized = false,
  style,
  labelStyle,
  accessibilityHint,
}: ButtonProps) {
  const config = VARIANTS[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        config.container,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={config.label} />
      ) : (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[styles.label, emphasized && styles.emphasized, { color: config.label }, labelStyle]}>
          {emphasized ? title.toUpperCase() : title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
  label: {
    fontFamily: fonts.button,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  emphasized: {
    fontFamily: fonts.buttonRegular,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: 2.5,
    textAlign: 'center',
  },
});
