/**
 * MOISTRAK design tokens. The look follows the Login screen: white canvas, deep green brand
 * color, outlined pill controls and soft tinted status colors.
 * Change a color here and it updates across the whole app.
 */

export const colors = {
  // Brand
  primary: '#0B5E3A', // headings, primary buttons, active tab
  accent: '#1DB954', // "good" dots

  // Surfaces
  background: '#FFFFFF', // white canvas, as on the Login screen
  surface: '#FFFFFF',
  border: '#E3E8E4', // soft outline for white cards
  primarySoft: '#E7F4EC', // tinted chips and icon bubbles
  infoSoft: '#E3EEFD',
  warningSoft: '#FFF4D6',
  dangerSoft: '#FDE8E4',

  // Text
  text: '#1F2A23',
  textMuted: '#5E6862',
  inputBorder: '#555555', // outlined pills (inputs, chips, secondary buttons)
  placeholder: '#5A5A5A',

  // Status
  success: '#1DB954',
  danger: '#E53935',
  dangerText: '#B3261E',
  warning: '#F2C94C',
  info: '#2F80ED',
  track: '#E4E9E5',

  // Moisture scale (DRY / LOW / OPTIMAL / WET)
  scaleDry: '#F03A3A',
  scaleLow: '#F7D154',
  scaleOptimal: '#11C064',
  scaleWet: '#1D4FB8',

  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.35)',
} as const;

export const fonts = {
  heading: 'Poppins_800ExtraBold',
  headingBold: 'Poppins_700Bold',
  headingSemiBold: 'Poppins_600SemiBold',
  button: 'Poppins_500Medium',
  buttonRegular: 'Poppins_400Regular',
  body: 'OpenSans_400Regular',
  bodySemiBold: 'OpenSans_600SemiBold',
  bodyBold: 'OpenSans_700Bold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  screen: 20, // horizontal screen padding
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const shadow = {
  soft: {
    boxShadow: '0px 6px 18px rgba(16, 35, 26, 0.06)',
  },
  floating: {
    boxShadow: '0px 10px 30px rgba(11, 94, 58, 0.18)',
  },
  hero: {
    boxShadow: '0px 14px 30px rgba(11, 94, 58, 0.28)',
  },
} as const;
