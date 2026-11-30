import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';
import { defaultSproutAvatar } from '@/utils/avatar';

type AvatarProps = {
  uri?: string | null;
  seed?: string;
  size?: number;
};

/** Circular user avatar cached in memory and on disk via expo-image, defaulting to DiceBear Sprouts. */
export function Avatar({ uri, seed = 'moistrak', size = 52 }: AvatarProps) {
  const resolved = uri?.trim() ? uri : defaultSproutAvatar(seed);
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Image
        source={{ uri: resolved }}
        cachePolicy="memory-disk"
        contentFit="cover"
        transition={150}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
