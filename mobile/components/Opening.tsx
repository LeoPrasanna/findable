import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Appearance, Dimensions, Easing, PixelRatio, Platform, StyleSheet, Text, View,
  type LayoutChangeEvent, type TextStyle, type ViewStyle,
} from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import Svg, { G, Path } from 'react-native-svg';
import { isDark, spacing, typeface } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { libraryTab } from './tabBarSize';
import { Icon } from './Icon';
import {
  BOOKMARK, BOX, CURSOR, FOUND, LEAVE, LIT, NAME, NAME_WIDTH, POP, QUERY, RING, SECONDS, SIDE, SIDE_SHOWN, TYPED, WAIT, type Track,
} from './openingDeck';

/**
 * The opening: your reels slide in as the app icon's cards, someone searches for
 * one, it comes up, and the app is there. About two seconds, once per cold start
 * (owner, 2026-12-26). When things happen lives in openingDeck.ts.
 *
 * Then it hands over: the name becomes the home page's title and the icon drops into the
 * Library tab. ⚠️ THAT WAITS FOR THE HOME PAGE, not for a clock. It used to leave at two
 * seconds sharp, and a page still being built under it is what looked rough.
 * Anywhere but home (signed out, a tapped reminder) it simply fades.
 *
 * constants/theme.ts rejects "decorative entry animation", and this is the one
 * agreed exception. What keeps it honest: it is an OVERLAY, so the session check
 * and the library load run underneath it, so on most starts it hides a wait rather than adding one.
 *
 * ⚠️ IT MUST NEVER BE ABLE TO TRAP ANYONE. Three independent ways out: the
 * animation ending (after WAIT at most), a timer that does not care whether it ran, and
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
  light: { bg: '#FFFFFF', card: '#1C1C20', near: '#A89F95', far: '#D9D3CB', ink: '#1C1C20', name: '#000000', sheet: '#FFFFFF', edge: '#DDD8D1' },
  dark: { bg: '#000000', card: '#F5EDE1', near: '#A09990', far: '#5B5761', ink: '#F7F4EF', name: '#F7F4EF', sheet: '#1C1C20', edge: '#3A3A41' },
};
const PLAY = '#D9683A';

// Cut, not cross-fade: a fading copy of the still icon over the moving one
// ghosts. Android fades for 400ms unless told otherwise.
if (Platform.OS !== 'web') SplashScreen.setOptions({ duration: 1, fade: false });

/** A box in points, placed by its centre's distance from the middle of the screen.
 *  Not a zero-sized wrapper: see EmptySlate.tsx for the iPhone bug those cause. */
const box = (w: number, h: number, dx = 0, dy = 0, r = 0): ViewStyle => ({
  position: 'absolute', left: '50%', top: '50%', width: w, height: h, marginLeft: dx - w / 2, marginTop: dy - h / 2, borderRadius: r,
});

/** Somebody's reels, 70 by 110: [path, line width], where no width means filled in. */
const PAPER = '#F7EFE4';
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ART: { color: string; paths: [string, number?][] }[] = [
  { color: '#0F6B58', paths: [['M-20 2H20A20 19 0 0 1 -20 2Z'], ['M-9 -8c-4 -5 4 -7 0 -13M1 -8c-4 -5 4 -7 0 -13M11 -8c-4 -5 4 -7 0 -13', 3]] },
  { color: '#D6336C', paths: [['M-12 0H12M-22 -5V5M22 -5V5', 5], ['M-14 -10V10M14 -10V10', 7]] },
  { color: '#3B6FB6', paths: [['M-24 14L-6 -12L4 2L10 -6L24 14Z'], [dot(14, -15, 5)]] },
  { color: '#E0A13A', paths: [[dot(0, 0, 9)], ['M0 -18V-14M0 14V18M-18 0H-14M14 0H18M-13 -13L-10 -10M10 10L13 13M13 -13L10 -10M-10 10L-13 13', 3.5]] },
  { color: '#7A5BC0', paths: [['M-8 12V-14L14 -18V8', 4], [dot(-13, 12, 6) + dot(9, 8, 6)]] },
];
const Reel = ({ art }: { art: number }) => (
  <Svg width="100%" height="100%" viewBox="-35 -55 70 110" style={[styles.reel, { backgroundColor: ART[art].color }]}>
    <G transform="translate(0 -8)">
      {ART[art].paths.map(([d, line]) => (
        <Path key={d} d={d} fill={line ? 'none' : PAPER} stroke={line ? PAPER : 'none'} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </G>
    <Path d="M-26 36L-17 41.5L-26 47Z" fill={PAPER} />
    <Path d="M-8.5 41.5H22.5" stroke={PAPER} strokeWidth={5} strokeLinecap="round" opacity={0.6} />
  </Svg>
);

/**
 * Text that is drawn again once Inter arrives. It loads after the first draw, and text already on
 * a phone's screen keeps the phone's own font, whose letters are not where the cursor thinks.
 * ⚠️ Its own component, so that ONLY the text is redrawn. Redrawing the opening while it plays
 * reconnects every animation, which can show each hidden piece for a frame.
 */
function Words({ style, children }: { style: TextStyle[]; children: string }) {
  const [ready] = useFonts({ Inter_500Medium, Inter_600SemiBold });
  return <Text key={String(ready)} allowFontScaling={false} numberOfLines={1} style={style}>{children}</Text>;
}

type Page = { home: boolean; top: number; bottom: number };
/**
 * Says when the page underneath is built, and which one it is.
 * ⚠️ Its own component for the same reason as Words: these change while the opening plays.
 */
function Underneath({ onReady }: { onReady: (page: Page) => void }) {
  const { loading, session } = useAuth();
  const { top, bottom } = useSafeAreaInsets();
  const home = usePathname() === '/' && !!session;
  useEffect(() => {
    if (loading) return;
    // Two frames on: the page has been drawn, and the app has a hand free to start the move.
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => onReady({ home, top, bottom })); });
    return () => cancelAnimationFrame(id);
  }, [loading, home, top, bottom, onReady]);
  return null;
}

export const Opening = memo(function Opening() {
  const [done, setDone] = useState(Platform.OS === 'web');
  const [c] = useState(() => PALETTE[Appearance.getColorScheme() === 'dark' ? 'dark' : 'light']);
  const [edge] = useState(() => Dimensions.get('window').width / 2 + 45);
  const t = useRef(new Animated.Value(0)).current; // seconds
  const e = useRef(new Animated.Value(0)).current; // seconds since it started to leave
  const shown = useRef(new Animated.Value(1)).current;
  // Where things go. Values, because the page decides them after everything here is drawn.
  const to = useRef({
    nameX: new Animated.Value(0), nameY: new Animated.Value(0), nameSize: new Animated.Value(0),
    iconX: new Animated.Value(0), iconY: new Animated.Value(0), iconSize: new Animated.Value(0), ring: new Animated.Value(1),
  }).current;
  const now = useRef({ started: false, told: false, left: false, w: 0, h: 0, page: null as Page | null }).current;

  useEffect(() => {
    const id = setTimeout(() => setDone(true), (SECONDS + WAIT + LEAVE.SECONDS + 1) * 1000);
    return () => clearTimeout(id);
  }, []);

  const fade = (duration: number) => Animated.timing(shown, { toValue: 0, duration, useNativeDriver: true }).start(() => setDone(true));

  /** Goes once the story is told AND the page is ready. `anyway`: it has waited long enough. */
  const leave = useCallback((anyway = false) => {
    if (now.left || !now.told || !(now.page || anyway)) return;
    now.left = true;
    // The name can only become the page's title if the page is in the same light.
    if (!now.page?.home || isDark() !== (c === PALETTE.dark)) { fade(320); return; }
    const { top, bottom } = now.page;
    // Landing.tsx's header: `lg` in from the left, `sm` under the notch, centred on its 36 point button.
    const text = 22 * PixelRatio.getFontScale();
    const size = text / 30;
    to.nameX.setValue(spacing.lg + (NAME_WIDTH * size) / 2 - now.w / 2);
    to.nameY.setValue(top + spacing.sm + Math.max(36, text * 1.21) / 2 - (now.h / 2 + 100));
    to.nameSize.setValue(size - 1);
    const tab = libraryTab(now.w, now.h, bottom);
    to.iconX.setValue(tab.x - now.w / 2);
    to.iconY.setValue(tab.y - now.h / 2);
    to.iconSize.setValue(tab.icon / 100 - 1);
    to.ring.setValue(tab.slot / 148);
    Animated.timing(e, {
      toValue: LEAVE.SECONDS, duration: LEAVE.SECONDS * 1000, easing: Easing.linear, useNativeDriver: true,
    }).start(() => setDone(true));
  }, []);
  const ready = useCallback((page: Page) => { now.page = page; leave(); }, []);

  if (done) return null;

  const start = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    now.w = layout.width; now.h = layout.height;
    if (now.started) return;
    now.started = true;
    SplashScreen.hide();
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(still => {
      // Reduce Motion: the icon holds still and fades. No reels, no search, nothing flies.
      if (still) { now.left = true; t.setValue(SECONDS); fade(160); return; }
      Animated.timing(t, {
        toValue: SECONDS,
        duration: SECONDS * 1000,
        delay: 60, // one beat for the native splash to actually come down
        easing: Easing.linear,
        useNativeDriver: true,
      }).start(() => { now.told = true; leave(); setTimeout(() => leave(true), WAIT * 1000); });
    });
  };

  const on = (track: Track) => t.interpolate(track);
  const go = (track: Track, by: Animated.Value) => Animated.multiply(e.interpolate(track), by);
  const card = (x: number, w: number, h: number, r: number, color: string) => (
    <View style={[box(w * U, h * U, x * U, 0, r * U), { backgroundColor: color }]} />
  );
  const play = (fill: string) => (
    <Svg width="100%" height="100%" viewBox="75 69 90 90">
      <Path fill={fill} d="M100 93.09A8 8 0 0 1 112.01 86.17L148.07 107.08A8 8 0 0 1 148.07 120.92L112.01 141.83A8 8 0 0 1 100 134.91Z" />
    </Svg>
  );

  // needsOffscreenAlphaCompositing: without it Android fades every layer on its own, and
  // whatever is hidden behind the bookmark, or under the search box's strip, shows through.
  return (
    <Animated.View
      onLayout={start}
      needsOffscreenAlphaCompositing
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.cover, { opacity: shown }]}
    >
      <Underneath onReady={ready} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: e.interpolate(LEAVE.cover) }]} />
      <Animated.View style={[box(148, 148), styles.ring, { opacity: e.interpolate(LEAVE.ring), transform: [
        { translateX: to.iconX }, { translateY: to.iconY }, { scale: Animated.multiply(e.interpolate(LEAVE.ringSize), to.ring) },
      ] }]} />

      {/* Under the icon, so on its way up it slips behind the cards instead of across them. */}
      <Animated.View
        style={[box(240, 40, 0, 100), styles.nameBox, { opacity: on(NAME.shown), transform: [
          { translateX: go(LEAVE.name, to.nameX) }, { translateY: Animated.add(on(NAME.y), go(LEAVE.name, to.nameY)) },
          { scale: Animated.add(1, go(LEAVE.name, to.nameSize)) },
        ] }]}
      >
        <Words style={[styles.name, { color: c.name }]}>Findable</Words>
      </Animated.View>

      {/* The icon, as one thing. Only as big as itself, so fading it on Android stays cheap. */}
      <Animated.View
        needsOffscreenAlphaCompositing
        style={[box(160, 160), { opacity: e.interpolate(LEAVE.icon), transform: [
          { translateX: go(LEAVE.iconX, to.iconX) }, { translateY: go(LEAVE.iconY, to.iconY) },
          { scale: Animated.add(1, go(LEAVE.iconY, to.iconSize)) },
        ] }]}
      >
      {card(-76, 80, 98, 20, c.far)}
      {card(76, 80, 98, 20, c.far)}
      {card(-40, 100, 148, 24, c.near)}
      {card(40, 100, 148, 24, c.near)}

      {SIDE.map(({ x, art, travel, size }) => (
        <Animated.View
          key={art}
          style={[box(70, 110), {
            opacity: on(SIDE_SHOWN),
            transform: [
              { translateX: on({ ...travel, outputRange: travel.outputRange.map(k => Math.sign(x) * edge * (1 - k) + x * U * 1.1 * k) }) },
              { scale: on(size) },
            ],
          }]}
        >
          <Reel art={art} />
        </Animated.View>
      ))}
      <Animated.View style={[box(70, 110), { opacity: on(FOUND.shown), transform: [{ translateY: on(FOUND.y) }, { scale: on(FOUND.size) }] }]}>
        <Reel art={0} />
        <Animated.View style={[styles.outline, { opacity: on(FOUND.outline) }]} />
      </Animated.View>

      <Animated.View style={[box(124 * U, 198 * U), { transform: [{ scale: on(BOOKMARK) }] }]}>
        <Svg width="100%" height="100%" viewBox="66 30 124 198">
          {/* The notch shows the background, not the card behind it. */}
          <Path fill={c.bg} d="M72 228L128 191L184 228Z" />
          <Path fill={c.card} d="M66 62A32 32 0 0 1 98 30L158 30A32 32 0 0 1 190 62L190 205.43A13 13 0 0 1 170.48 216.68L134.52 195.82A13 13 0 0 0 121.48 195.82L85.52 216.68A13 13 0 0 1 66 205.43Z" />
        </Svg>
      </Animated.View>
      <Animated.View style={[box(90 * U, 90 * U, -8 * U, -15 * U), { transform: [{ scale: on(POP) }] }]}>
        {play(c.near)}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: on(LIT) }]}>{play(PLAY)}</Animated.View>
      </Animated.View>
      <Animated.View style={[box(148, 148, -4, -8), styles.ring, { opacity: on(RING.shown), transform: [{ scale: on(RING.size) }] }]} />
      </Animated.View>

      <Animated.View
        needsOffscreenAlphaCompositing
        style={[box(236, 48, 0, 112, 24), styles.search, {
          backgroundColor: c.sheet, borderColor: c.edge,
          opacity: on(BOX.shown), transform: [{ translateY: on(BOX.y) }, { scale: on(BOX.size) }],
        }]}
      >
        <View style={styles.glass}><Icon name="search" size={21} strokeWidth={2.9} color={c.ink} /></View>
        <Words style={[styles.query, { color: c.ink }]}>{QUERY}</Words>
        <Animated.View style={[styles.strip, { backgroundColor: c.sheet, opacity: on(CURSOR), transform: [{ translateX: on(TYPED) }] }]} />
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  cover: { zIndex: 1000 },
  reel: { borderRadius: 13 },
  outline: { position: 'absolute', left: -7.5, right: -7.5, top: -7.5, bottom: -7.5, borderRadius: 20, borderWidth: 5, borderColor: PLAY },
  ring: { borderRadius: 74, borderWidth: 2.5, borderColor: PLAY },
  search: { borderWidth: 1.5, overflow: 'hidden' },
  glass: { position: 'absolute', left: 15, top: 12 },
  query: { position: 'absolute', left: 48.5, top: 10.5, lineHeight: 24, fontFamily: typeface.bodyBold, fontSize: 19 },
  strip: { position: 'absolute', left: 50, top: 11.5, width: 140, height: 22, borderLeftWidth: 2, borderLeftColor: PLAY },
  // Same face, same spacing for its size and no line height, exactly as `Wordmark` in kit.tsx: at the
  // end of the move this lies on top of the page's own title, and any difference is a visible jump.
  nameBox: { justifyContent: 'center' },
  name: { textAlign: 'center', fontFamily: typeface.wordmark, fontSize: 30, letterSpacing: -0.75 },
});
