import { useId } from 'react';
import { View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from 'react-native-svg';

export type BlobShape = { width: number; height: number; path: string };

/** Organic photo masks traced from the Figma screens (viewBox units). */
export const BLOBS = {
  /** Login, top-left corner (strawberries). */
  topLeft: {
    width: 180,
    height: 160,
    path: 'M0 0H180C179 30 170 52 163 76C155 104 140 116 118 132C96 148 72 162 46 152C28 145 14 134 0 132Z',
  },
  /** Login, bottom-right corner (mangoes). */
  bottomRight: {
    width: 160,
    height: 180,
    path: 'M160 0V180H6C2 166 8 154 16 142C26 126 18 108 30 92C42 76 64 74 80 58C96 42 104 22 126 12C140 6 150 2 160 0Z',
  },
  /** Sign Up & Zone Monitor, top-right corner (seedlings). */
  topRight: {
    width: 170,
    height: 165,
    path: 'M16 0H170V150C156 161 134 166 113 158C93 150 86 132 63 128C40 124 18 116 8 92C-2 68 4 38 10 20C12 12 13 5 16 0Z',
  },
  /** Sign Up, bottom-left corner (citrus leaves). */
  bottomLeft: {
    width: 140,
    height: 170,
    path: 'M0 8C22 -2 50 -2 70 8C90 18 92 42 102 58C112 74 138 80 138 108C138 134 112 142 100 154C92 162 88 168 84 170H0Z',
  },
  circle: {
    width: 100,
    height: 100,
    path: 'M50 0A50 50 0 1 1 49.99 0Z',
  },
} satisfies Record<string, BlobShape>;

type BlobImageProps = {
  source: ImageSourcePropType;
  shape: BlobShape;
  /** Rendered width in points; height follows the shape's aspect ratio. */
  width: number;
  style?: StyleProp<ViewStyle>;
};

/** A photo clipped to an organic blob shape. Purely decorative. */
export function BlobImage({ source, shape, width, style }: BlobImageProps) {
  const clipId = `blob${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const height = (width * shape.height) / shape.width;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, pointerEvents: 'none' }, style]}>
      <Svg width={width} height={height} viewBox={`0 0 ${shape.width} ${shape.height}`}>
        <Defs>
          <ClipPath id={clipId}>
            <Path d={shape.path} />
          </ClipPath>
        </Defs>
        <SvgImage
          href={source}
          x={0}
          y={0}
          width={shape.width}
          height={shape.height}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${clipId})`}
        />
      </Svg>
    </View>
  );
}
