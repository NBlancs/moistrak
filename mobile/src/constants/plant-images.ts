import type { ImageSourcePropType } from 'react-native';

import type { PlantImageKey } from '@/types/domain';

export const PLANT_IMAGES: Record<PlantImageKey, ImageSourcePropType> = {
  mango: require('@/assets/images/plants/mango.png'),
  lemon: require('@/assets/images/plants/lemon.png'),
  seedlings: require('@/assets/images/plants/seedlings.png'),
  strawberry: require('@/assets/images/plants/strawberry.png'),
};

export const PLANT_IMAGE_OPTIONS: { key: PlantImageKey; label: string }[] = [
  { key: 'mango', label: 'Mango' },
  { key: 'lemon', label: 'Citrus' },
  { key: 'seedlings', label: 'Seedlings' },
  { key: 'strawberry', label: 'Strawberry' },
];

/** Resolves either a built-in plant image key or an uploaded photo URL/URI. */
export function resolvePlantImage(image: string | undefined): ImageSourcePropType {
  if (image && image in PLANT_IMAGES) {
    return PLANT_IMAGES[image as PlantImageKey];
  }
  if (image && /^(https?:|data:|file:|content:|ph:)/i.test(image)) {
    return { uri: image };
  }
  return PLANT_IMAGES.seedlings;
}
