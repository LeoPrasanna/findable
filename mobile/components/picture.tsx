import { type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from './Icon';
import { track } from './openingDeck';
import { colors, isDark } from '../constants/theme';

/**
 * The parts the small moving pictures are made of (SaveTour, WelcomePictures).
 *
 * `u` is points per drawing unit, so a picture is one drawing at any size. Times are seconds
 * on the picture's own clock. Only moves, sizes and fades, all on the native driver.
 *
 * ⚠️ NO PART MAY HAVE AN ALL-ZERO FRAME: see EmptySlate.tsx for the iPhone bug it causes.
 */
export const ORANGE = '#E96B34';

export type Clock = Animated.Value;
export type Tones = { sheet: string; edge: string; bar: string; ink: string; soft: string; onInk: string; mid: string };
export type Drawing = { t: Clock; u: number; c: Tones };
export type Scene = (p: Drawing) => ReactNode;

export const tones = (): Tones => ({
  mid: colors.textSecondary,
  ...(isDark()
    ? { sheet: '#26262B', edge: '#3A3A41', bar: '#6B6771', ink: '#F7F4EF', soft: '#3A3A41', onInk: '#101012' }
    : { sheet: '#FFFFFF', edge: '#DDD8D1', bar: '#CFC8BE', ink: '#1C1C20', soft: '#E4DFD8', onInk: '#FFFFFF' }),
});

type Ease = (k: number) => number;
export const out: Ease = k => 1 - (1 - k) ** 3;
export const both: Ease = k => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const back: Ease = k => 1 + 2.6 * (k - 1) ** 3 + 1.6 * (k - 1) ** 2;

/** From one value to another between two moments. */
export const tween = (t: Clock, a: number, b: number, from: number, to: number, ease = out) =>
  t.interpolate(track([a, b, from, to, ease]));
/** Straight lines between [moment, value] pairs. */
export const keys = (t: Clock, ...pairs: [number, number][]) => t.interpolate({
  inputRange: pairs.map(p => p[0]), outputRange: pairs.map(p => p[1]), extrapolate: 'clamp',
});
export const at = (u: number, x: number, y: number, w: number, h: number, r = 0): ViewStyle => ({
  position: 'absolute', left: x * u, top: y * u, width: w * u, height: h * u, borderRadius: r * u,
});
export const mid: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

/** Springs in: used for anything that lands. */
export function Pop({ t, a, style, children }: { t: Clock; a: number; style: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <Animated.View style={[style, { opacity: tween(t, a, a + 0.15, 0, 1), transform: [{ scale: tween(t, a, a + 0.35, 0.6, 1, back) }] }]}>
      {children}
    </Animated.View>
  );
}
/** A line of text, drawn from its left edge. */
export function Line({ t, u, a, x, y, w, h = 8, color }: { t: Clock; u: number; a: number; x: number; y: number; w: number; h?: number; color: string }) {
  return (
    <Animated.View
      style={[at(u, x, y, w, h, h / 2), {
        backgroundColor: color,
        transform: [{ translateX: tween(t, a, a + 0.3, (-w / 2) * u, 0) }, { scaleX: tween(t, a, a + 0.3, 0.001, 1) }],
      }]}
    />
  );
}
export const Tick = ({ t, u, a, x, y }: { t: Clock; u: number; a: number; x: number; y: number }) => (
  <Pop t={t} a={a} style={[at(u, x - 13, y - 13, 26, 26, 13), mid, { backgroundColor: ORANGE }]}>
    <Icon name="checkmark" size={16 * u} color="#FFF" />
  </Pop>
);
