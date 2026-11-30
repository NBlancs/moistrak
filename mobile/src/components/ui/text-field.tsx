import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fonts, radius } from '@/theme';

import { Text } from './text';

type TextFieldProps = Omit<TextInputProps, 'style'> & {
  /** Small helper label above the input ("Please enter Email"). */
  label: string;
  error?: string | null;
  /** Renders a show/hide toggle and masks the value. */
  password?: boolean;
};

/** Pill-shaped input from the Login / Sign Up designs. */
export function TextField({ label, error, password = false, onFocus, onBlur, ...inputProps }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, focused && styles.fieldFocused, !!error && styles.fieldError]}>
        <TextInput
          placeholderTextColor={colors.placeholder}
          {...inputProps}
          accessibilityLabel={label}
          secureTextEntry={password && !revealed}
          autoCapitalize={password ? 'none' : inputProps.autoCapitalize}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={styles.input}
        />
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={10}
            onPress={() => setRevealed((value) => !value)}
            style={styles.toggle}>
            <MaterialCommunityIcons name={revealed ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.placeholder} />
          </Pressable>
        )}
      </View>
      {!!error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: '#444',
    marginLeft: 24,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 2,
    borderColor: colors.inputBorder,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    paddingLeft: 22,
    paddingRight: 14,
  },
  fieldFocused: {
    borderColor: colors.primary,
  },
  fieldError: {
    borderColor: colors.danger,
  },
  input: {
    flex: 1,
    fontFamily: fonts.button,
    fontSize: 16,
    color: colors.text,
    paddingVertical: 10,
  },
  toggle: {
    paddingLeft: 8,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.dangerText,
    marginLeft: 24,
  },
});
