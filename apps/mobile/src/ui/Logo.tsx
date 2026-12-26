import Svg, { G, Path, Rect } from 'react-native-svg';

/** The mark: a question mark whose dot is a microphone. Same artwork as the app icon. */
export function Logo({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size * 0.64} height={size} viewBox="0 0 64 100" accessible={false}>
      <G stroke={color} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d="M13 24C13 11 21 5 32 5S51 12 51 22.5C51 34 32 34 32 47" strokeWidth={9} />
        <Rect x={24.5} y={58} width={15} height={21} rx={7.5} fill={color} stroke="none" />
        <Path d="M17.5 70.5a14.5 14.5 0 0 0 29 0M32 85v10M23.5 95.5h17" strokeWidth={4.2} />
      </G>
    </Svg>
  );
}
