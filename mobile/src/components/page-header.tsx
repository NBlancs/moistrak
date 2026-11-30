import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, spacing } from '@/theme';

import { BlobImage, BLOBS } from './blob-image';
import { HeaderActions } from './header-actions';
import { Logo } from './logo';
import { Text } from './ui/text';

type PageHeaderProps = {
  title: string;
  /** Small line above the title ("Good evening, Demo", "3 active zones"). */
  eyebrow?: string;
  /** Plant photo cropped into the top-right blob. */
  photo: ImageSourcePropType;
  /** Change to swap the photo (e.g. when switching zones). */
  photoKey?: string;
  /** Usually a StatusChip under the title. */
  status?: ReactNode;
  showProfile?: boolean;
};

/**
 * Top of every main tab, taken from the Login screen: blob photo, logo, bold green title.
 * Place it first inside a Screen / list with horizontal padding `spacing.screen` and no top padding;
 * it bleeds to the screen edges and handles the status-bar inset itself.
 */
export function PageHeader({ title, eyebrow, photo, photoKey, status, showProfile = true }: PageHeaderProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { system } = useMoistrak();
  // When offline, the banner above the scroll view already covers the status bar.
  const top = system?.online === false ? 0 : insets.top;
  const photoWidth = Math.min(width * 0.44, 200);
  const titleSize = Math.min(34, width * 0.08);

  return (
    <View style={[styles.root, { paddingTop: top + spacing.lg }]}>
      <BlobImage key={photoKey} source={photo} shape={BLOBS.topRight} width={photoWidth} style={styles.photo} />
      <View style={[styles.actions, { top: top + spacing.sm }]}>
        <HeaderActions showProfile={showProfile} />
      </View>
      <View style={[styles.intro, { maxWidth: width - photoWidth - spacing.screen }]}>
        <Logo width={124} />
        {!!eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
        <Text accessibilityRole="header" style={[styles.title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.22) }]}>
          {title}
        </Text>
        {status && <View style={styles.status}>{status}</View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    marginHorizontal: -spacing.screen,
    paddingHorizontal: spacing.screen,
  },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  actions: {
    position: 'absolute',
    right: spacing.lg,
  },
  intro: {
    minHeight: 168,
  },
  eyebrow: {
    marginTop: 26,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: '#444444',
  },
  title: {
    fontFamily: fonts.heading,
    color: colors.primary,
  },
  status: {
    marginTop: 6,
  },
});
