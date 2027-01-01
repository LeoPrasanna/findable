import { memo, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Animated, Easing, AccessibilityInfo } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fit, isDark, spacing } from '../constants/theme';
import { BURST, COVER, FACE, LIT, LOOP, REST, SLOTS, TICK, type Track } from './emptyDeck';

/**
 * The picture on an empty Slate: finished tasks step past like cards in a deck, and it
 * stops on the app icon, which lights up (owner's pick, 2026-12-26).
 *
 * ⚠️ IT SAYS *DONE*, NOT *EMPTY*. Arriving here is an achievement, so the obvious
 * drawings (a dusty box, a shrugging character) would say the wrong thing.
 *
 * ⚠️ NO NEW DEPENDENCY, and that is load-bearing: a Lottie or Rive runtime is a NATIVE
 * module, which moves the fingerprint and costs two builds. This is Views, `Animated` and
 * the react-native-svg the icons already use, so it ships over the air.
 *
 * ⚠️ NO PART OF THIS MAY HAVE AN ALL-ZERO FRAME (0×0 at 0,0). iPhone reuses old views,
 * and it does not reposition a reused one whose new frame is all zeros, so the view stays
 * wherever its last owner put it. Groups were 0×0 at first: right on the first visit, and
 * from the second one on the front card sat off to the side or off the screen. So every
 * group fills the stage, even though it only holds other parts.
 */

/** Points per unit of the drawing. The deck itself is about 300 units wide. */
const U = 0.75 * fit;
const STAGE = { width: 300 * fit, height: 180 * fit };
const ORANGE = '#E96B34';   // the icon's own colour; `colors.accent` is black in light mode
const PAPER = '#F5EDE1';
const INK = '#1C1C20';

/** Where the lines of text sit on each of the three tasks. */
const TITLE = [48, 58, 44];
const LINES = [[104, 70, 96], [104, 84, 60], [104, 96, 88]];

const BOOKMARK = 'M66 62A32 32 0 0 1 98 30L158 30A32 32 0 0 1 190 62L190 205.43A13 13 0 0 1 170.48 216.68L134.52 195.82A13 13 0 0 0 121.48 195.82L85.52 216.68A13 13 0 0 1 66 205.43Z';
const PLAY = 'M100 93.09A8 8 0 0 1 112.01 86.17L148.07 107.08A8 8 0 0 1 148.07 120.92L112.01 141.83A8 8 0 0 1 100 134.91Z';
const RAYS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * 2 * Math.PI + 0.3;
  const end = 160 + ((i * 7) % 5) * 9;
  const point = (r: number) => `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
  return `M${point(end - 22)}L${point(end)}`;
}).join('');

/** A box in drawing units, placed by its centre's offset from the middle. */
const box = (w: number, h: number, dx = 0, dy = 0, r = 0) => ({
  position: 'absolute' as const,
  width: w * U,
  height: h * U,
  left: STAGE.width / 2 + (dx - w / 2) * U,
  top: STAGE.height / 2 + (dy - h / 2) * U,
  borderRadius: r * U,
});
/** The same, given its left edge: for lines of text. */
const line = (w: number, h: number, left: number, top: number) => box(w, h, left + w / 2, top + h / 2, h / 2);

/** Memoised so the screen's own updates do not rebuild the running animation. */
export const EmptySlate = memo(function EmptySlate() {
  /**
   * ⚠️ REDUCE MOTION HOLDS THE FINISHED FRAME, the icon lit. A repeating animation is
   * exactly what that setting exists to stop, and this is the frame with the meaning.
   */
  const [still, setStill] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(on => { if (alive) setStill(on); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', on => setStill(!!on));
    return () => { alive = false; sub?.remove(); };
  }, []);

  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) { t.setValue(REST); return; }
    t.setValue(0);
    const loop = Animated.loop(
      Animated.timing(t, { toValue: LOOP, duration: LOOP * 1000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [still, t]);

  const on = (r: Track) => t.interpolate(r);
  const map = (r: Track, f: (v: number) => number): Track => ({ ...r, outputRange: r.outputRange.map(f) });
  const c = isDark()
    ? { near: '#A09990', far: '#5B5761', mark: PAPER, edge: colors.background }
    : { near: '#A89F95', far: '#D9D3CB', mark: INK, edge: '#CFC8BE' };
  const card = box(148, 188, 0, 0, 24);
  const place = (depth: number) => [StyleSheet.absoluteFill, {
    opacity: on(SLOTS[depth].opacity),
    transform: [{ translateX: on(map(SLOTS[depth].x, x => x * U)) }, { scale: on(SLOTS[depth].scale) }],
  }];

  return (
    // The picture is the only thing here, so it carries the words a screen reader needs.
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="image"
      accessibilityLabel="All clear. Nothing to follow through on."
    >
      <View style={STAGE}>
        <Animated.View style={[box(400, 400), { opacity: on(BURST.opacity), transform: [{ scale: on(BURST.scale) }] }]}>
          <Svg width="100%" height="100%" viewBox="-200 -200 400 400">
            <Path d={RAYS} stroke={ORANGE} strokeWidth={4.5} strokeLinecap="round" />
          </Svg>
        </Animated.View>

        {/* Deepest first. Everything behind the front card is blank on purpose: see emptyDeck.ts. */}
        {[5, 4, 3, 2, 1].map(depth => (
          <Animated.View key={depth} style={place(depth)}>
            <View style={[box(154, 194, 0, 0, 27), { backgroundColor: colors.background }]} />
            <View style={[card, { backgroundColor: c.near }]} />
            <Animated.View style={[card, { backgroundColor: c.far, opacity: on(SLOTS[depth].far) }]} />
          </Animated.View>
        ))}

        <Animated.View style={place(0)}>
          {TICK.map((tick, i) => (
            <Animated.View key={i} style={[StyleSheet.absoluteFill, { opacity: on(FACE[i]) }]}>
              <View style={[box(154, 194, 0, 0, 27), { backgroundColor: c.edge }]} />
              <View style={[card, { backgroundColor: PAPER }]} />
              <View style={[box(34, 34, -38, -52, 17), styles.ring]} />
              <Animated.View style={[box(34, 34, -38, -52, 17), styles.tick, { opacity: on(tick), transform: [{ scale: on(map(tick, v => 0.5 + v / 2)) }] }]}>
                <Svg width="60%" height="60%" viewBox="0 0 20 20">
                  <Path d="M3 10.5L8 16L17.5 4.5" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </Animated.View>
              <Animated.View style={[line(TITLE[i], 11, -10, -58), { backgroundColor: INK, opacity: on(map(tick, v => 1 - v * 0.6)) }]} />
              {LINES[i].map((w, n) => <View key={n} style={[line(w, 8, -52, -14 + n * 20), styles.text]} />)}
            </Animated.View>
          ))}

          <Animated.View style={[StyleSheet.absoluteFill, { opacity: on(FACE[3]) }]}>
            <View style={box(152, 224)}>
              <Svg width="100%" height="100%" viewBox="60.14 24 135.72 200">
                <Path d={BOOKMARK} fill={colors.background} stroke={colors.background} strokeWidth={5} />
                <Path d={BOOKMARK} fill={c.mark} />
                <Path d={PLAY} fill="#8B867F" />
              </Svg>
            </View>
            <Animated.View style={[box(100, 100, -4, -11), { opacity: on(LIT), transform: [{ scale: on(map(LIT, v => 1 + v * 0.12)) }] }]}>
              <Svg width="100%" height="100%" viewBox="79.36 69.36 89.28 89.28">
                <Path d={PLAY} fill={ORANGE} />
              </Svg>
            </Animated.View>
          </Animated.View>

          <Animated.View style={[StyleSheet.absoluteFill, { opacity: on(COVER) }]}>
            <View style={[box(154, 194, 0, 0, 27), { backgroundColor: colors.background }]} />
            <View style={[card, { backgroundColor: c.near }]} />
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  ring: { borderWidth: 3, borderColor: '#8B867F' },
  tick: { backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  text: { backgroundColor: '#CFC4B5' },
});
