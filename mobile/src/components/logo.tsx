import { Image } from 'expo-image';

const LOGO = require('@/assets/images/logo.png');
const ASPECT_RATIO = 228 / 57;

export function Logo({ width = 220 }: { width?: number }) {
  return (
    <Image
      source={LOGO}
      accessibilityRole="image"
      accessibilityLabel="MOISTRAK"
      contentFit="contain"
      style={{ width, height: width / ASPECT_RATIO }}
    />
  );
}
