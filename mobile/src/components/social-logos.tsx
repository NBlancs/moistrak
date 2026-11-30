import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

export function FacebookLogo({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Circle cx={24} cy={24} r={24} fill="#1877F2" />
      <Path
        d="M33.3 30.9 34.4 24h-6.6v-4.5c0-1.9.9-3.7 3.9-3.7h3v-5.9s-2.7-.5-5.3-.5c-5.4 0-9 3.3-9 9.2V24h-6v6.9h6V48c1.2.2 2.4.3 3.7.3s2.5-.1 3.7-.3V30.9h5.5Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

export function InstagramLogo({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Defs>
        <RadialGradient id="igGradient" cx="0.3" cy="1.07" r="1.2">
          <Stop offset="0" stopColor="#FFDD55" />
          <Stop offset="0.1" stopColor="#FFDD55" />
          <Stop offset="0.5" stopColor="#FF543E" />
          <Stop offset="1" stopColor="#C837AB" />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={48} height={48} rx={12} fill="url(#igGradient)" />
      <Rect x={10} y={10} width={28} height={28} rx={8} fill="none" stroke="#FFFFFF" strokeWidth={3} />
      <Circle cx={24} cy={24} r={6.5} fill="none" stroke="#FFFFFF" strokeWidth={3} />
      <Circle cx={32.5} cy={15.5} r={2} fill="#FFFFFF" />
    </Svg>
  );
}
