import { Text as NativeText, StyleSheet, type TextProps as NativeTextProps } from 'react-native';

import { colors, fonts } from '@/theme';

export type TextVariant =
  | 'title'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'bodySemiBold'
  | 'bodyBold'
  | 'caption'
  | 'label'
  | 'overline'
  | 'value';

export type TextProps = NativeTextProps & {
  variant?: TextVariant;
  color?: string;
};

/** App text with the design's type scale (Poppins headings, Open Sans body). */
export function Text({ variant = 'body', color, style, ...rest }: TextProps) {
  return <NativeText style={[styles[variant], color ? { color } : null, style]} {...rest} />;
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.heading, fontSize: 34, lineHeight: 42, color: colors.primary },
  heading: { fontFamily: fonts.headingBold, fontSize: 20, lineHeight: 28, color: colors.text },
  subheading: { fontFamily: fonts.headingSemiBold, fontSize: 16, lineHeight: 22, color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text },
  bodySemiBold: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 21, color: colors.text },
  bodyBold: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 21, color: colors.text },
  caption: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  label: { fontFamily: fonts.bodySemiBold, fontSize: 13, lineHeight: 18, color: colors.text },
  overline: { fontFamily: fonts.bodySemiBold, fontSize: 13, lineHeight: 18, letterSpacing: 0.6, color: colors.text },
  value: { fontFamily: fonts.headingSemiBold, fontSize: 22, lineHeight: 28, color: colors.text },
});
