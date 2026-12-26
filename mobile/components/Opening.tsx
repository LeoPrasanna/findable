import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Appearance, Easing, Platform, StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Svg, { Path } from 'react-native-svg';
import { typeface } from '../constants/theme';
import {
  DURATION, FADE, FADE_FROM, LIT, NAME, POP, RING, SLOTS, TIMES, shown, type Layer,
} from './openingDeck';

/**
 * The opening: the app icon's cards flick past, one lands and lights up, and the
 * app is there. Under two seconds, once per cold start (owner, 2026-12-26).
 *
 * constants/theme.ts rejects "decorative entry animation", and this is the one
 * agreed exception. What keeps it honest: it is an OVERLAY, so the session check
 * and the library load run underneath it, so on most starts it hides a wait rather than adding one.
 *
 * ⚠️ IT MUST NEVER BE ABLE TO TRAP ANYONE. Three independent ways out: the
 * animation ending, a timer that does not care whether the animation ran, and
 * expo-router's own hide of the native splash if this never mounts at all —
 * which is why `preventAutoHideAsync` is deliberately NOT called here.
 *
 * ⚠️ THE FIRST FRAME IS THE NATIVE SPLASH. Same drawing, same size, same
 * background, so the handoff is invisible. `SPLASH_WIDTH` is `imageWidth` in
 * app.json and 0.55 is the mark's scale inside splash-icon.png: change one and
 * the icon visibly jumps at launch. The native half needs a build to change.
 */
const SPLASH_WIDTH = 250;
const U = (SPLASH_WIDTH / 256) * 0.55;

/** The phone's own scheme, not the in-app preference: that is what the native
 *  splash follows, and the preference has not been read from disk yet. */
const PALETTE = {
  light: { bg: '#FFFFFF', card: '#1C1C20', near: '#A89F95', far: '#D9D3CB', name: '#1C1C20' },
  dark: { bg: '#000000', card: '#F5EDE1', near: '#A09990', far: '#5B5761', name: '#F7F4EF' },
};
const PLAY = '#D9683A';

// Cut, not cross-fade: a fading copy of the still icon over the moving one
// ghosts. Android fades for 400ms unless told otherwise.
if (Platform.OS !== 'web') SplashScreen.setOptions({ duration: 1, fade: false });

/** A box in icon units, placed by its centre's offset from the middle. */
const box = (w: number, h: number, dx = 0, dy = 0) => ({
  position: 'absolute' as const,
  width: w * U,
  height: h * U,
  left: (dx - w / 2) * U,
  top: (dy - h / 2) * U,
});

export const Opening = memo(function Opening() {
  const [done, setDone] = useState(Platform.OS === 'web');
  const [c] = useState(() => PALETTE[Appearance.getColorScheme() === 'dark' ? 'dark' : 'light']);
  const t = useRef(new Animated.Value(0)).current;
  const started = useRef(false);

  useEffect(() => {
    const id = setTimeout(() => setDone(true), DURATION + 1500);
    return () => clearTimeout(id);
  }, []);

  if (done) return null;

  const start = () => {
    if (started.current) return;
    started.current = true;
    SplashScreen.hide();
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(still => {
      // Reduce Motion: the icon holds still and fades. No shuffle.
      if (still) t.setValue(FADE_FROM);
      Animated.timing(t, {
        toValue: 1,
        duration: still ? 160 : DURATION,
        delay: 60, // one beat for the native splash to actually come down
        easing: Easing.linear,
        useNativeDriver: true,
      }).start(() => setDone(true));
    });
  };

  const track = (outputRange: number[]) => t.interpolate({ inputRange: TIMES, outputRange });
  const moving = (l: Layer) => ({
    opacity: track(l.opacity),
    transform: [{ scaleX: track(l.scaleX) }, { scaleY: track(l.scaleY) }],
  });
  const play = (fill: string) => (
    <Svg width="100%" height="100%" viewBox="75 69 90 90">
      <Path fill={fill} d="M100 93.09A8 8 0 0 1 112.01 86.17L148.07 107.08A8 8 0 0 1 148.07 120.92L112.01 141.83A8 8 0 0 1 100 134.91Z" />
    </Svg>
  );

  return (
    <Animated.View
      onLayout={start}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: c.bg, opacity: track(FADE) }]}
    >
      <View style={styles.middle}>
        {/* Deepest first: slot 0 is the front card. */}
        {[5, 4, 3, 2, 1, 0].map(depth => {
          const s = SLOTS[depth];
          return (
            <Animated.View key={depth} style={[styles.middle, { transform: [{ translateX: track(s.x.map(x => x * U)) }] }]}>
              {shown(s.far) && (
                <Animated.View style={[box(80, 98), { borderRadius: 20 * U, backgroundColor: c.far }, moving(s.far)]} />
              )}
              {shown(s.near) && (
                <Animated.View style={[box(100, 148), { borderRadius: 24 * U, backgroundColor: c.near }, moving(s.near)]} />
              )}
              {shown(s.card) && (
                <Animated.View style={[box(124, 198), moving(s.card)]}>
                  <Svg width="100%" height="100%" viewBox="66 30 124 198">
                    {/* The notch shows the background, not the card behind it. */}
                    <Path fill={c.bg} d="M72 228L128 191L184 228Z" />
                    <Path fill={c.card} d="M66 62A32 32 0 0 1 98 30L158 30A32 32 0 0 1 190 62L190 205.43A13 13 0 0 1 170.48 216.68L134.52 195.82A13 13 0 0 0 121.48 195.82L85.52 216.68A13 13 0 0 1 66 205.43Z" />
                  </Svg>
                </Animated.View>
              )}
              {depth < 2 && (
                <Animated.View style={[box(90, 90, -8, -15), { transform: [{ scale: track(s.play) }] }]}>
                  {play(c.near)}
                </Animated.View>
              )}
              {depth === 0 && (
                <Animated.View style={[box(90, 90, -8, -15), { opacity: track(LIT), transform: [{ scale: track(s.play.map((p, i) => p * POP[i])) }] }]}>
                  {play(PLAY)}
                </Animated.View>
              )}
            </Animated.View>
          );
        })}
        <Animated.View
          style={[box(192, 192, -4, -15), styles.ring, { opacity: track(RING.opacity), transform: [{ scale: track(RING.scale) }] }]}
        />
        <Animated.Text
          allowFontScaling={false}
          style={[styles.name, { color: c.name, opacity: track(NAME), transform: [{ translateY: track(NAME.map(n => 10 * (1 - n))) }] }]}
        >
          Findable
        </Animated.Text>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  middle: { width: 0, height: 0 },
  ring: { borderRadius: 96 * U, borderWidth: 2, borderColor: PLAY },
  name: {
    position: 'absolute',
    top: 84,
    left: -120,
    width: 240,
    textAlign: 'center',
    fontFamily: typeface.wordmark,
    fontSize: 26,
    letterSpacing: -0.65,
  },
});
