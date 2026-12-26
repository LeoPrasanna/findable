import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { Icon } from './Icon';
import { colors, font, isDark, radius, spacing, themed, typeface } from '../constants/theme';

/**
 * What a save can do, one small moving picture at a time (owner's pick, 2026-12-26). It
 * replaced eight paragraphs under the paste box.
 *
 * ⚠️ THE PAGE MUST STAY FAST, and these rules are what keeps it so:
 *  - The page draws first; the first picture arrives after it has settled (`mode`), and
 *    each of the others when its card is reached. All four at once was one long block.
 *  - One picture plays at a time, ONCE, then holds its finished frame. Nothing loops, so
 *    a page left open costs nothing.
 *  - Only moves, sizes and fades, all on the native driver. No image, no video, no new
 *    dependency (a native one would also need two builds).
 *
 * ⚠️ NO PART MAY HAVE AN ALL-ZERO FRAME: see EmptySlate.tsx for the iPhone bug it causes.
 *
 * Drawn in a 342×230 box; `u` is points per unit. Times are seconds on the card's own clock.
 */
const W = 342;
const H = 230;
const SECONDS = 4;   // the movement ends by 3.2; the rest is time to look at it
const ORANGE = '#E96B34';
const FOOD = '#0F6B58';
const GYM = '#D6336C';

type Clock = Animated.Value;
type Scene = (p: { t: Clock; u: number; c: Tones }) => ReactNode;
type Tones = { sheet: string; edge: string; bar: string; ink: string; soft: string; onInk: string };

const out = (k: number) => 1 - (1 - k) ** 3;
const both = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const back = (k: number) => 1 + 2.6 * (k - 1) ** 3 + 1.6 * (k - 1) ** 2;
const K = Array.from({ length: 11 }, (_, i) => i / 10);

/** From one value to another between two moments. Eleven points: smooth, and cheap to hand over. */
const tween = (t: Clock, a: number, b: number, from: number, to: number, ease = out) => t.interpolate({
  inputRange: K.map(k => a + (b - a) * k),
  outputRange: K.map(k => from + (to - from) * ease(k)),
  extrapolate: 'clamp',
});
/** Straight lines between [moment, value] pairs. */
const keys = (t: Clock, ...pairs: [number, number][]) => t.interpolate({
  inputRange: pairs.map(p => p[0]), outputRange: pairs.map(p => p[1]), extrapolate: 'clamp',
});
const at = (u: number, x: number, y: number, w: number, h: number, r = 0): ViewStyle => ({
  position: 'absolute', left: x * u, top: y * u, width: w * u, height: h * u, borderRadius: r * u,
});
const mid: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

/** Springs in: used for anything that lands. */
function Pop({ t, a, style, children }: { t: Clock; a: number; style: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <Animated.View style={[style, { opacity: tween(t, a, a + 0.15, 0, 1), transform: [{ scale: tween(t, a, a + 0.35, 0.6, 1, back) }] }]}>
      {children}
    </Animated.View>
  );
}
/** A line of text, drawn from its left edge. */
function Line({ t, u, a, x, y, w, h = 8, color }: { t: Clock; u: number; a: number; x: number; y: number; w: number; h?: number; color: string }) {
  return (
    <Animated.View
      style={[at(u, x, y, w, h, h / 2), {
        backgroundColor: color,
        transform: [{ translateX: tween(t, a, a + 0.3, (-w / 2) * u, 0) }, { scaleX: tween(t, a, a + 0.3, 0.001, 1) }],
      }]}
    />
  );
}
const Tick = ({ t, u, a, x, y }: { t: Clock; u: number; a: number; x: number; y: number }) => (
  <Pop t={t} a={a} style={[at(u, x - 13, y - 13, 26, 26, 13), mid, { backgroundColor: ORANGE }]}>
    <Icon name="checkmark" size={16 * u} color="#FFF" />
  </Pop>
);
/** Stands in for the picture of someone's save. */
const Save = ({ u, icon, color, style }: { u: number; icon: string; color: string; style: StyleProp<ViewStyle> }) => (
  <View style={[style, mid, { backgroundColor: color }]}><Icon name={icon} size={34 * u} color="#FFF" /></View>
);

/** A link becomes a finished card. */
const Fills: Scene = ({ t, u, c }) => (
  <>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: keys(t, [0.95, 1], [1.2, 0]) }]}>
      <Pop t={t} a={0.1} style={[at(u, 83, 97, 176, 36, 18), styles.sheet, { backgroundColor: c.sheet, borderColor: c.edge }]}>
        <View style={[at(u, 14, 8, 20, 20), mid]}><Icon name="link" size={17 * u} color={ORANGE} /></View>
        <View style={[at(u, 44, 13, 112, 8, 4), { backgroundColor: c.bar }]} />
      </Pop>
    </Animated.View>
    <Animated.View
      style={[at(u, 47, 47, 248, 136, 18), styles.sheet, {
        backgroundColor: c.sheet, borderColor: c.edge,
        opacity: tween(t, 1, 1.2, 0, 1), transform: [{ scale: tween(t, 1, 1.4, 0.86, 1, back) }],
      }]}
    >
      <View style={[at(u, 12, 15, 78, 104, 12), { backgroundColor: c.soft }]} />
      <Animated.View style={[at(u, 12, 15, 78, 104, 12), { opacity: tween(t, 1.5, 1.95, 0, 1) }]}>
        <Save u={u} icon="season" color={FOOD} style={at(u, 0, 0, 78, 104, 12)} />
      </Animated.View>
      <Line t={t} u={u} a={1.95} x={104} y={22} w={118} h={13} color={c.ink} />
      {[126, 112, 74].map((w, i) => <Line key={w} t={t} u={u} a={2.25 + i * 0.2} x={104} y={51 + i * 20} w={w} color={c.bar} />)}
    </Animated.View>
    <Tick t={t} u={u} a={2.9} x={292} y={50} />
  </>
);

/** Recipes and workouts open into steps, and the steps get ticked. */
const Steps: Scene = ({ t, u, c }) => (
  <>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: tween(t, 0.75, 1.2, 93 * u, 0, both) }] }]}>
      <Pop t={t} a={0.1} style={at(u, 47, 61, 78, 104, 12)}>
        <Save u={u} icon="barbell" color={GYM} style={[at(u, 0, 0, 78, 104, 12), styles.behind]} />
      </Pop>
      <Pop t={t} a={0.2} style={at(u, 36, 63, 78, 104, 12)}>
        <Save u={u} icon="season" color={FOOD} style={[at(u, 0, 0, 78, 104, 12), styles.front]} />
      </Pop>
    </Animated.View>
    {[108, 84, 98].map((w, i) => {
      const a = 1.05 + i * 0.18;
      const done = 1.95 + i * 0.42;
      return (
        <Animated.View
          key={w}
          style={[at(u, 144, 41 + i * 53, 178, 42, 12), styles.sheet, {
            backgroundColor: c.sheet, borderColor: c.edge,
            opacity: tween(t, a, a + 0.35, 0, 1), transform: [{ translateX: tween(t, a, a + 0.35, 24 * u, 0) }],
          }]}
        >
          <View style={[at(u, 12, 10, 21, 21, 11), { borderWidth: 1.5, borderColor: c.bar }]} />
          <Tick t={t} u={u} a={done} x={22.5} y={20.5} />
          <Animated.View style={[at(u, 46, 16, w, 9, 4.5), { backgroundColor: c.ink, opacity: tween(t, done, done + 0.25, 1, 0.38) }]} />
        </Animated.View>
      );
    })}
  </>
);

/** A pile sorts itself into kinds, then one search finds the one. */
const KINDS = [FOOD, GYM, '#3B6FB6', '#E0A13A'];
const PILE = [2, 0, 3, 1, 1, 3, 0, 2, 0, 2, 1, 3].map((kind, i, all) => ({
  kind, row: all.slice(0, i).filter(k => k === kind).length, x: 34 + (i % 6) * 46, y: i < 6 ? 84 : 134,
}));
const Finds: Scene = ({ t, u, c }) => (
  <>
    {[...PILE.keys()].sort((a, b) => Number(wanted(a)) - Number(wanted(b))).map(i => {
      const { kind, row, x, y } = PILE[i];
      const left = 39 + kind * 70;
      const top = 74 + row * 44;
      const move = (from: number) => tween(t, 0.75 + i * 0.03, 1.25 + i * 0.03, from * u, 0, both);
      const me = wanted(i);
      const land = 0.05 + i * 0.025;
      const tile = (
        <Animated.View
          style={[at(u, left, top, 54, 36, 8), mid, {
            backgroundColor: KINDS[kind],
            opacity: me ? tween(t, land, land + 0.25, 0, 1) : keys(t, [land, 0], [land + 0.25, 1], [2.35, 1], [2.7, 0.12]),
            transform: [{ translateX: move(x - left - 6) }, { translateY: move(y - top) }, { scale: tween(t, 0.75, 1.25, 0.8, 1) }],
          }]}
        >
          {me && (
            <Animated.View style={[at(u, 0, 0, 54, 36, 8), mid, styles.found, { opacity: tween(t, 2.35, 2.6, 0, 1) }]}>
              <Icon name="play" size={13 * u} color="#FFF" />
            </Animated.View>
          )}
        </Animated.View>
      );
      return me ? (
        // Its centre is brought to the middle of the picture, and it grows there.
        <Animated.View
          key={i}
          style={[StyleSheet.absoluteFill, {
            transform: [
              { translateX: tween(t, 2.35, 2.75, 0, (W / 2 - left - 27) * u * 2, both) },
              { translateY: tween(t, 2.35, 2.75, 0, ((H / 2 - top - 18) * 2 + 21) * u, both) },
              { scale: tween(t, 2.35, 2.75, 1, 2, both) },
            ],
          }]}
        >
          {tile}
        </Animated.View>
      ) : <View key={i} style={StyleSheet.absoluteFill}>{tile}</View>;
    })}
    <Animated.View
      style={[at(u, 61, 20, 220, 36, 18), styles.sheet, {
        backgroundColor: c.sheet, borderColor: c.edge,
        opacity: tween(t, 1.6, 1.9, 0, 1), transform: [{ translateY: tween(t, 1.6, 1.9, -24 * u, 0) }],
      }]}
    >
      <View style={[at(u, 12, 8, 20, 20), mid]}><Icon name="search" size={16 * u} color={c.ink} /></View>
      <View style={[at(u, 40, 7, 120, 22), styles.typed]}>
        {[...'pasta'].map((letter, i) => (
          <Animated.Text
            key={i}
            allowFontScaling={false}
            style={[styles.letter, { color: c.ink, fontSize: 15 * u, opacity: tween(t, 1.9 + i * 0.08, 1.92 + i * 0.08, 0, 1) }]}
          >
            {letter}
          </Animated.Text>
        ))}
      </View>
    </Animated.View>
  </>
);
function wanted(i: number) { return PILE[i].kind === 0 && PILE[i].row === 1; }

/** A private post is locked, so its text goes into Notes. */
const Private: Scene = ({ t, u, c }) => (
  <>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: tween(t, 0.95, 1.35, 89 * u, 0, both) }] }]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, {
          transform: [{ translateX: keys(t, [0.55, 0], [0.61, 5 * u], [0.69, -5 * u], [0.77, 4 * u], [0.85, -2 * u], [0.92, 0]) }],
        }]}
      >
        <Pop t={t} a={0.1} style={[at(u, 38, 57, 88, 116, 13), mid, { backgroundColor: c.soft }]}>
          <Icon name="lock" size={34 * u} color={c.bar} />
        </Pop>
        <Tick t={t} u={u} a={2.7} x={122} y={61} />
      </Animated.View>
    </Animated.View>
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: tween(t, 1, 1.35, 0, 1), transform: [{ translateX: tween(t, 1, 1.35, 22 * u, 0) }] }]}
    >
      <View style={[at(u, 146, 46, 172, 92, 14), styles.sheet, { backgroundColor: c.sheet, borderColor: c.edge }]}>
        <Text allowFontScaling={false} style={[at(u, 15, 9, 100, 18), styles.word, { color: c.bar, fontSize: 12 * u }]}>Notes</Text>
        {[136, 122, 80].map((w, i) => <Line key={w} t={t} u={u} a={1.5 + i * 0.12} x={15} y={33 + i * 18} w={w} color={c.ink} />)}
      </View>
      <Animated.View
        style={[at(u, 146, 148, 172, 36, 18), mid, {
          backgroundColor: c.ink, opacity: tween(t, 1.8, 2.1, 0.35, 1),
          transform: [{ scale: keys(t, [2.25, 1], [2.37, 0.93], [2.5, 1]) }],
        }]}
      >
        <Text allowFontScaling={false} style={[styles.word, { color: c.onInk, fontSize: 13 * u }]}>Re-summarize</Text>
      </Animated.View>
    </Animated.View>
  </>
);

const CARDS: { scene: Scene; words: string }[] = [
  { scene: Fills, words: 'Saved in a moment. The picture and summary fill in by themselves.' },
  { scene: Steps, words: 'Recipes and workouts turn into steps.' },
  { scene: Finds, words: 'Sorted for you. Find any save in seconds.' },
  { scene: Private, words: 'Private post? Paste its text into Notes, then Re-summarize.' },
];
const LAST = CARDS.length - 1;

export const SaveTour = memo(function SaveTour() {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width - spacing.lg * 2, 420);
  // Smaller on a short phone, or the words under the picture hide behind the button.
  const u = Math.min(w / W, (height * 0.3) / H);
  const clocks = useRef(CARDS.map(() => new Animated.Value(0))).current;
  const pager = useRef<ScrollView>(null);
  const [n, setN] = useState(0);
  const now = useRef(0);
  const played = useRef(new Set<number>());
  /** It turns its own pages until someone turns one. */
  const auto = useRef(true);
  const [mode, setMode] = useState<'wait' | 'play' | 'still'>('wait');
  const reached = useRef(0);
  reached.current = Math.max(reached.current, n);

  useEffect(() => {
    let alive = true;
    const id = setTimeout(async () => {
      const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (!alive) return;
      // Reduce Motion: every picture is already finished, and no page turns by itself.
      if (still) clocks.forEach(t => t.setValue(SECONDS));
      setMode(still ? 'still' : 'play');
    }, 300);
    return () => { alive = false; clearTimeout(id); clocks.forEach(t => t.stopAnimation()); };
  }, [clocks]);

  useEffect(() => {
    now.current = n;
    if (mode !== 'play' || played.current.has(n)) return;
    played.current.add(n);
    Animated.timing(clocks[n], {
      toValue: SECONDS, duration: SECONDS * 1000, easing: Easing.linear, useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && auto.current && now.current === n && n < LAST) pager.current?.scrollTo({ x: (n + 1) * w, animated: true });
    });
  }, [n, mode, clocks, w]);

  /** The page on screen decides which picture plays, however it got there. */
  const settle = (x: number) => {
    const i = Math.round(x / w);
    if (Math.abs(x / w - i) < 0.02 && i >= 0 && i <= LAST) setN(i);
  };

  const c: Tones = isDark()
    ? { sheet: '#26262B', edge: '#3A3A41', bar: '#6B6771', ink: '#F7F4EF', soft: '#3A3A41', onInk: '#101012' }
    : { sheet: '#FFFFFF', edge: '#DDD8D1', bar: '#CFC8BE', ink: '#1C1C20', soft: '#E4DFD8', onInk: '#FFFFFF' };

  return (
    <View style={[styles.wrap, { width: w }]}>
      {/* onScroll as well as onMomentumScrollEnd: web never fires the second one. */}
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScrollBeginDrag={() => { auto.current = false; }}
        onScroll={e => settle(e.nativeEvent.contentOffset.x)}
        onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.x)}
      >
        {CARDS.map(({ scene: Picture, words }, i) => (
          <View key={words} style={{ width: w }}>
            {/* The words below say all of it, so a screen reader skips the drawing. */}
            <View
              style={[styles.stage, { height: H * u }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <View style={{ width: W * u, height: H * u }}>
                {(mode === 'still' || (mode === 'play' && i <= reached.current)) && <Picture t={clocks[i]} u={u} c={c} />}
              </View>
            </View>
            <Text style={styles.words}>{words}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.rail} accessible accessibilityLabel={`${n + 1} of ${CARDS.length}`}>
        {CARDS.map((card, i) => {
          const bar = (w - LAST * 6) / CARDS.length;
          return (
            <View key={card.words} style={[styles.track, { width: bar }]}>
              <Animated.View
                style={[styles.fill, { width: bar }, i < n ? null : i > n ? styles.none : {
                  transform: [{ translateX: keys(clocks[i], [0, -bar], [SECONDS, 0]) }],
                }]}
              />
            </View>
          );
        })}
      </View>

      <Text style={styles.fine}>
        AI has a daily limit and can slip, so every summary can be edited. Posts stay their creator’s.
      </Text>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  wrap: { marginTop: spacing.lg, alignSelf: 'center' },
  stage: { alignItems: 'center', borderRadius: radius.lg, backgroundColor: colors.card, overflow: 'hidden' },
  words: {
    color: colors.textPrimary, fontFamily: typeface.body, fontSize: font.lg, lineHeight: 25,
    marginTop: spacing.md, minHeight: 50, paddingRight: spacing.sm,
  },
  rail: { flexDirection: 'row', gap: 6, marginTop: spacing.md },
  track: { height: 3, backgroundColor: colors.ghostLine, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.textPrimary },
  none: { opacity: 0 },
  fine: {
    color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 18, marginTop: spacing.md,
  },

  sheet: { borderWidth: 1 },
  behind: { transform: [{ rotate: '8deg' }] },
  front: { transform: [{ rotate: '-4deg' }] },
  found: { borderWidth: 1.5, borderColor: ORANGE },
  typed: { flexDirection: 'row', alignItems: 'center' },
  letter: { fontFamily: typeface.body },
  word: { fontFamily: typeface.displaySemi },
}));
