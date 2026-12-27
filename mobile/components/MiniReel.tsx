import Svg, { G, Path, Rect } from 'react-native-svg';

/** Little drawings that stand in for somebody's saves: the opening and the welcome tour share them. */
const PAPER = '#F7EFE4';
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Pasta, gym, mountains, sun, music. Each path is [shape, line width], where no width means filled in. */
const ART: { color: string; paths: [string, number?][] }[] = [
  { color: '#0F6B58', paths: [['M-20 2H20A20 19 0 0 1 -20 2Z'], ['M-9 -8c-4 -5 4 -7 0 -13M1 -8c-4 -5 4 -7 0 -13M11 -8c-4 -5 4 -7 0 -13', 3]] },
  { color: '#D6336C', paths: [['M-12 0H12M-22 -5V5M22 -5V5', 5], ['M-14 -10V10M14 -10V10', 7]] },
  { color: '#3B6FB6', paths: [['M-24 14L-6 -12L4 2L10 -6L24 14Z'], [dot(14, -15, 5)]] },
  { color: '#E0A13A', paths: [[dot(0, 0, 9)], ['M0 -18V-14M0 14V18M-18 0H-14M14 0H18M-13 -13L-10 -10M10 10L13 13M13 -13L10 -10M-10 10L-13 13', 3.5]] },
  { color: '#7A5BC0', paths: [['M-8 12V-14L14 -18V8', 4], [dot(-13, 12, 6) + dot(9, 8, 6)]] },
];
export const [PASTA, GYM, TRAVEL, SUN, MUSIC] = ART.keys();

/** Fills its parent. Its natural shape is 70 by 110. */
export const MiniReel = ({ art }: { art: number }) => (
  <Svg width="100%" height="100%" viewBox="-35 -55 70 110">
    <Rect x={-35} y={-55} width={70} height={110} rx={13} fill={ART[art].color} />
    <G transform="translate(0 -8)">
      {ART[art].paths.map(([d, line]) => (
        <Path key={d} d={d} fill={line ? 'none' : PAPER} stroke={line ? PAPER : 'none'} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </G>
    <Path d="M-26 36L-17 41.5L-26 47Z" fill={PAPER} />
    <Path d="M-8.5 41.5H22.5" stroke={PAPER} strokeWidth={5} strokeLinecap="round" opacity={0.6} />
  </Svg>
);

/** The app's icon, drawn. Same shapes as assets/brand/icon.svg; `edge` keeps it visible on black. */
export const AppIcon = ({ edge }: { edge: string }) => (
  <Svg width="100%" height="100%" viewBox="0 0 256 256">
    <Rect x={2} y={2} width={252} height={252} rx={58} fill="#1C1C20" stroke={edge} strokeWidth={4} />
    <G transform="translate(128 128) scale(0.93) translate(-128 -129)">
      {[12, 184].map(x => <Rect key={x} x={x} y={80} width={60} height={98} rx={20} fill="#5B5761" />)}
      {[38, 158].map(x => <Rect key={x} x={x} y={55} width={60} height={148} rx={24} fill="#A09990" />)}
      <Path fill="#1C1C20" d="M72 228L128 191L184 228Z" />
      <Path fill="#F5EDE1" d="M66 62A32 32 0 0 1 98 30L158 30A32 32 0 0 1 190 62L190 205.43A13 13 0 0 1 170.48 216.68L134.52 195.82A13 13 0 0 0 121.48 195.82L85.52 216.68A13 13 0 0 1 66 205.43Z" />
      <Path fill="#D9683A" d="M100 93.09A8 8 0 0 1 112.01 86.17L148.07 107.08A8 8 0 0 1 148.07 120.92L112.01 141.83A8 8 0 0 1 100 134.91Z" />
    </G>
  </Svg>
);
