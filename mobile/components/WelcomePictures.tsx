import { memo, useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './Icon';
import { AppIcon, GYM, MUSIC, MiniReel, PASTA, TRAVEL } from './MiniReel';
import { track } from './openingDeck';
import { colors, isDark, platformMeta, radius, typeface } from '../constants/theme';
import { Line, ORANGE, Pop, Tick, at, back, both, keys, mid, out, tones, tween, type Drawing, type Scene } from './picture';

/**
 * The welcome tour's pictures: one short story per page (owner, 2026-12-26: "slow,
 * understandable"). One thing happens at a time, the buttons carry their real names, and
 * a fingertip shows where to press.
 *
 * Each plays ONCE when its page arrives and then holds its last frame, so a page left open
 * costs nothing. Only the page on screen is ever built. The rules in picture.tsx apply.
 *
 * Drawn in a 342×372 box. Everything has landed by SECONDS.
 */
export const PICTURE = { w: 342, h: 372 };
const SECONDS = 7;

/**
 * The apps the import page names and shows. The guides exist for all six.
 * ⚠️ TAKE AN APP OUT IF ITS REAL FILE FAILS: a new user waits days for that file because
 * this page told them it would work. What has been tried is in TODO.md ("Try it with real exports").
 */
const IMPORTS = ['instagram', 'youtube', 'tiktok', 'linkedin', 'facebook', 'threads'];
const names = IMPORTS.map(p => platformMeta[p].label);
export const IMPORT_NAMES = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];

/* ── Parts ─────────────────────────────────────────────────────────────────── */

const fill = StyleSheet.absoluteFill;
type Words = { x: number; y: number; w: number; size?: number; face?: string; color?: string; align?: TextStyle['textAlign']; children: string };

/** One line of text in a box 22 high. */
const Word = ({ u, c, x, y, w, size = 15, face = typeface.body, color = c.ink, align = 'left', children }: Drawing & Words) => (
  <Text
    allowFontScaling={false}
    numberOfLines={1}
    style={[at(u, x, y, w, 22), { lineHeight: 22 * u, fontSize: size * u, fontFamily: face, color, textAlign: align }]}
  >
    {children}
  </Text>
);
/** Fades in, drifting up from `y` below its place. */
const Show = ({ t, u, a, d = 0.4, y = 0, style = fill, children }: Drawing & { a: number; d?: number; y?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) => (
  <Animated.View style={[style, { opacity: tween(t, a, a + d, 0, 1), transform: [{ translateY: tween(t, a, a + d, y * u, 0) }] }]}>
    {children}
  </Animated.View>
);
/** Words that replace each other in one place: [moment, words]. The last ones stay. */
const Swap = ({ says, d = 0.02, ...p }: Drawing & Omit<Words, 'children'> & { says: [number, string][]; d?: number }) => (
  <>
    {says.map(([a, words], i) => {
      const end = says[i + 1]?.[0];
      return (
        <Animated.View key={words} style={[fill, { opacity: end ? keys(p.t, [a, 0], [a + d, 1], [end - d, 1], [end, 0]) : keys(p.t, [a, 0], [a + d, 1]) }]}>
          <Word {...p}>{words}</Word>
        </Animated.View>
      );
    })}
  </>
);
/** A fingertip, down at `a`. */
const Tap = ({ t, u, a, x, y }: Drawing & { a: number; x: number; y: number }) => (
  <Animated.View
    style={[at(u, x - 14, y - 14, 28, 28, 14), {
      backgroundColor: ORANGE,
      opacity: keys(t, [a - 0.25, 0], [a, 0.45], [a + 0.12, 0.45], [a + 0.4, 0]),
      transform: [{ scale: keys(t, [a - 0.25, 1.6], [a, 1], [a + 0.12, 1], [a + 0.4, 1.8]) }],
    }]}
  />
);
/** A button that arrives, gets pressed, and leaves. */
const Press = ({ hit, y, a = 0.9, w = 200, label, ...p }: Drawing & { hit: number; y: number; a?: number; w?: number; label: string }) => (
  <>
    <Animated.View
      style={[at(p.u, 171 - w / 2, y - 22, w, 44, 22), {
        backgroundColor: p.c.ink,
        opacity: keys(p.t, [a, 0], [a + 0.4, 1], [hit + 0.4, 1], [hit + 0.7, 0]),
        transform: [{ translateY: tween(p.t, a, a + 0.45, 14 * p.u, 0) }, { scale: keys(p.t, [hit, 1], [hit + 0.15, 0.94], [hit + 0.3, 1]) }],
      }]}
    >
      <Word {...p} x={0} y={11} w={w} face={typeface.displaySemi} color={p.c.onInk} align="center">{label}</Word>
    </Animated.View>
    <Tap {...p} a={hit} x={171 + w * 0.22} y={y + 4} />
  </>
);
const paper = ({ c }: Drawing): ViewStyle => ({ backgroundColor: c.sheet, borderColor: c.edge, borderWidth: 1 });
/** A save, in the middle until its button is pressed; then it moves up to make room. */
const SaveCard = ({ art, title, sub, ...p }: Drawing & { art: number; title: string; sub: string }) => (
  <Animated.View style={[at(p.u, 36, 20, 270, 120), { transform: [{ translateY: tween(p.t, 2.3, 3, 60 * p.u, 0, both) }] }]}>
    <Pop t={p.t} a={0.2} style={[at(p.u, 0, 0, 270, 120, 18), paper(p)]}>
      <View style={at(p.u, 16, 11, 61, 96)}><MiniReel art={art} /></View>
      <Word {...p} x={92} y={36} w={170} size={18} face={typeface.displaySemi}>{title}</Word>
      <Word {...p} x={92} y={61} w={170} size={14} color={p.c.mid}>{sub}</Word>
    </Pop>
  </Animated.View>
);
const Row = ({ y, a, children, ...p }: Drawing & { y: number; a: number; children: ReactNode }) => (
  <Show {...p} a={a} d={0.45} y={24} style={[at(p.u, 36, y - 21, 270, 42, 12), paper(p)]}>{children}</Show>
);
/** A numbered step that gets ticked. */
const Step = ({ y, a, done, n, words, ...p }: Drawing & { y: number; a: number; done: number; n: number; words: string }) => (
  <Row {...p} y={y} a={a}>
    <View style={[at(p.u, 13, 8.5, 23, 23, 11.5), { borderWidth: 1.5, borderColor: p.c.bar }]} />
    <Word {...p} x={13} y={9} w={23} size={12.5} face={typeface.displaySemi} color={p.c.mid} align="center">{String(n)}</Word>
    <Tick t={p.t} u={p.u} a={done} x={24.5} y={20} />
    <Animated.View style={[fill, { opacity: tween(p.t, done, done + 0.3, 1, 0.5) }]}>
      <Word {...p} x={49} y={9} w={212}>{words}</Word>
    </Animated.View>
  </Row>
);
/** The line along the bottom that fills up or drains. */
const Gauge = ({ t, u, c, fills }: Drawing & { fills: Parameters<typeof track> }) => {
  const w = 266 * u;
  return (
    <View style={[at(u, 38, 346, 266, 6, 3), { backgroundColor: c.edge, overflow: 'hidden' }]}>
      <Animated.View
        style={[at(u, 0, 0, 266, 6, 3), {
          backgroundColor: ORANGE,
          transform: [{ translateX: t.interpolate(track(...fills.map(([a, b, x, y, e]): typeof fills[0] => [a, b, (x - 1) * w, (y - 1) * w, e]))) }],
        }]}
      />
    </View>
  );
};

/* ── 1. A messy pile of saves, then each goes to its own shelf ─────────────── */

const PILE = [[70, 96, -14, 0], [262, 250, 10, 1], [180, 80, 6, 2], [92, 296, 12, 1], [270, 110, -8, 2], [168, 204, -10, 0], [84, 196, 8, 2], [248, 314, -6, 0], [172, 310, 9, 1]]
  .map(([x, y, turn, shelf], i, all) => ({ x, y, turn, shelf, nth: all.slice(0, i).filter(o => o[3] === shelf).length }));

const Sorts: Scene = p => {
  const { t, u, c } = p;
  return (
    <>
      {['Recipes', 'Workouts', 'Travel'].map((name, i) => (
        <View key={name} style={fill}>
          <Show {...p} a={2.5 + i * 0.75}><Word {...p} x={38} y={33 + i * 114} w={200} face={typeface.displaySemi}>{name}</Word></Show>
          <Line t={t} u={u} a={2.5 + i * 0.75} x={38} y={58 + i * 114} w={266} h={1.5} color={c.bar} />
        </View>
      ))}
      {PILE.map(({ x, y, turn, shelf, nth }, i) => {
        const a = 2.6 + shelf * 0.75 + nth * 0.12;
        const [left, top] = [62 + nth * 68, 101 + shelf * 114];
        const move = (from: number, to: number) => tween(t, a, a + 0.65, from, to, both);
        return (
          <Animated.View
            key={i}
            style={[at(u, left - 22, top - 34.5, 44, 69), {
              transform: [
                { translateX: move((x - left) * u, 0) }, { translateY: move((y - top) * u, 0) },
                { rotate: t.interpolate({ inputRange: [a, a + 0.65], outputRange: [`${turn}deg`, '0deg'], extrapolate: 'clamp' }) },
                { scale: move(1.25, 1) },
              ],
            }]}
          >
            <Pop t={t} a={0.15 + i * 0.14} style={fill}><MiniReel art={[PASTA, GYM, TRAVEL][shelf]} /></Pop>
          </Animated.View>
        );
      })}
    </>
  );
};

/* ── 2. A question in plain words, and one save answers it ─────────────────── */

const TILES = ['#3B6FB6', '#E0A13A', '#D6336C', '#0F6B58', '#D6336C', '#0F6B58', '#E0A13A', '#3B6FB6', '#E0A13A', '#D6336C', '#3B6FB6', '#E0A13A'];
const ANSWER = 5;

const Ask: Scene = p => {
  const { t, u, c } = p;
  return (
    <>
      <Animated.View style={[fill, { opacity: tween(t, 3.25, 3.85, 1, 0.14) }]}>
        {TILES.map((color, i) => i !== ANSWER && (
          <Pop key={i} t={t} a={0.08 + i * 0.04} style={[at(u, 29 + (i % 4) * 74, 95 + Math.floor(i / 4) * 58, 62, 46, 10), { backgroundColor: color }]} />
        ))}
      </Animated.View>
      <Show {...p} a={0.9} d={0.5} y={-18} style={[at(u, 68, 26, 245, 44, 22), { backgroundColor: c.ink }]}>
        <View style={[at(u, 20, 11, 215, 22), styles.said, { gap: 4.4 * u }]}>
          {['What', 'was', 'that', 'quick', 'pasta?'].map((word, i) => (
            <Animated.Text
              key={word}
              allowFontScaling={false}
              style={{ fontFamily: typeface.body, fontSize: 15.5 * u, lineHeight: 22 * u, color: c.onInk, opacity: tween(t, 1.4 + i * 0.28, 1.5 + i * 0.28, 0, 1) }}
            >
              {word}
            </Animated.Text>
          ))}
        </View>
      </Show>
      <Show {...p} a={3.6} d={0.65} y={26} style={[at(u, 29, 185, 284, 120, 18), paper(p)]}>
        <Show {...p} a={4.2}>
          <Word {...p} x={100} y={18} w={178} size={17} face={typeface.displaySemi}>Creamy pasta</Word>
          <Word {...p} x={100} y={42} w={178} size={14} color={c.mid}>20 minutes, one pan.</Word>
        </Show>
        <Animated.View style={[at(u, 100, 77, 22, 22), styles.small]}><Tick t={t} u={u} a={4.9} x={11} y={11} /></Animated.View>
        <Show {...p} a={5.05}><Word {...p} x={128} y={77} w={150} size={13.5} face={typeface.displayMedium}>From your saves</Word></Show>
      </Show>
      {/* The one that was asked for: a tile like the others, until it turns over into the save. */}
      <Animated.View
        style={[at(u, 53, 201, 56, 88), {
          transform: [{ translateX: tween(t, 3.35, 4.2, 53 * u, 0, both) }, { translateY: tween(t, 3.35, 4.2, -69 * u, 0, both) }],
        }]}
      >
        <Animated.View style={[at(u, -7, 17, 70, 54, 14), { borderWidth: 2.5, borderColor: ORANGE, opacity: keys(t, [3, 0], [3.2, 1], [3.5, 1], [3.7, 0]) }]} />
        <Animated.View style={[fill, { opacity: tween(t, 3.6, 4.1, 1, 0) }]}>
          <Pop t={t} a={0.08 + ANSWER * 0.04} style={[at(u, -3, 21, 62, 46, 10), { backgroundColor: TILES[ANSWER] }]} />
        </Animated.View>
        <Animated.View style={[fill, { opacity: tween(t, 3.5, 3.9, 0, 1), transform: [{ scale: tween(t, 3.4, 4.2, 0.55, 1, both) }] }]}><MiniReel art={PASTA} /></Animated.View>
      </Animated.View>
    </>
  );
};

/* ── 3. Build Workout: the moves, then the rest timer runs ─────────────────── */

const Workout: Scene = p => (
  <>
    <SaveCard {...p} art={GYM} title="Leg day" sub="3 moves, 12 minutes" />
    <Press {...p} y={250} hit={1.75} label="Build Workout" />
    {[['Squats', '3 × 12'], ['Lunges', '3 × 10'], ['Plank', '45 seconds']].map(([name, much], i) => (
      <Row {...p} key={name} y={178 + i * 50} a={3 + i * 0.45}>
        <View style={[at(p.u, 19, 15, 10, 10, 5), { backgroundColor: '#D6336C' }]} />
        <Word {...p} x={43} y={9} w={110} face={typeface.displayMedium}>{name}</Word>
        <Word {...p} x={140} y={9} w={113} size={14.5} color={p.c.mid} align="right">{much}</Word>
      </Row>
    ))}
    <Show {...p} a={4.6}>
      <Word {...p} x={38} y={319} w={100} size={14.5} face={typeface.displaySemi}>Rest</Word>
      <Swap {...p} x={204} y={319} w={100} size={14.5} face={typeface.displaySemi} color={ORANGE} align="right" says={[[4.6, '0:30'], [5.4, '0:29'], [5.9, '0:28'], [6.4, '0:27'], [6.9, '0:26']]} />
      <Gauge {...p} fills={[[5, 6.9, 1, 0.86]]} />
    </Show>
  </>
);

/* ── 4. Get Recipe: what you need, then the steps, ticked one by one ───────── */

const Recipe: Scene = p => (
  <>
    <SaveCard {...p} art={PASTA} title="Creamy pasta" sub="20 minutes, one pan" />
    <Press {...p} y={250} hit={1.75} label="Get Recipe" />
    {[['Pasta', 36, 66], ['Garlic', 110, 68], ['Cream', 186, 72]].map(([name, x, w], i) => (
      <Show {...p} key={name} a={2.95 + i * 0.2} y={12} style={[at(p.u, x as number, 154, w as number, 28, 14), { backgroundColor: p.c.soft }]}>
        <Word {...p} x={0} y={3} w={w as number} size={13.5} face={typeface.displayMedium} align="center">{name as string}</Word>
      </Show>
    ))}
    {['Boil the pasta', 'Fry the garlic', 'Stir in the cream'].map((words, i) => (
      <Step {...p} key={words} n={i + 1} y={218 + i * 51} a={3.6 + i * 0.25} done={4.8 + i * 0.65} words={words} />
    ))}
  </>
);

/* ── 5. Get Action Steps: a lesson becomes things to do ────────────────────── */

const Study: Scene = p => (
  <>
    <SaveCard {...p} art={MUSIC} title="Learn 3 chords" sub="4 minute lesson" />
    <Press {...p} y={250} hit={1.75} w={206} label="Get Action Steps" />
    {['Practise G', 'Practise C', 'Play the song'].map((words, i) => (
      <Step {...p} key={words} n={i + 1} y={178 + i * 50} a={3 + i * 0.35} done={4.6 + i * 0.7} words={words} />
    ))}
    <Show {...p} a={3.95}>
      <Word {...p} x={38} y={319} w={150} size={14.5} face={typeface.displaySemi}>Today’s goal</Word>
      <Swap {...p} x={204} y={319} w={100} size={14.5} color={p.c.mid} align="right" says={[[3.95, '0 of 3'], [4.8, '1 of 3'], [5.5, '2 of 3'], [6.2, '3 of 3']]} />
      <Gauge {...p} fills={[[4.7, 5.1, 0, 1 / 3, both], [5.4, 5.8, 1 / 3, 2 / 3, both], [6.1, 6.5, 2 / 3, 1, both]]} />
    </Show>
  </>
);

/* ── 6. Share, pick Findable, and the reel never stops playing ─────────────── */

const Share: Scene = p => {
  const { t, u, c } = p;
  const white = (x: number, y: number, w: number, h: number, r: number, opacity = 1) => <View style={[at(u, x, y, w, h, r), { backgroundColor: '#FFF', opacity }]} />;
  const arc = (k: number) => (-16 * (1 - both(k)) - 46 * Math.sin(Math.PI * both(k))) * u;
  return (
    <>
      <Animated.View style={[at(u, 18, 28, 172, 316), { transform: [{ translateX: tween(t, 3.95, 4.6, 67 * u, 0, both) }] }]}>
        <Pop t={t} a={0.1} style={[at(u, 0, 0, 172, 316, 28), { backgroundColor: isDark() ? c.soft : c.ink }]}>
          <View style={[at(u, 6, 6, 160, 304, 22), styles.screen]}>
            <Animated.View
              style={[at(u, 26, 106, 108, 40), {
                transform: [{ translateY: t.interpolate(track(...[0, 1, 2, 3, 4, 5, 6].map((s): [number, number, number, number, typeof both] => [s, s + 1, (s % 2 ? -18 : 0) * u, (s % 2 ? 0 : -18) * u, both]))) }],
              }]}
            >
              {white(20, 16, 68, 8, 4)}{white(10, 0, 12, 40, 5)}{white(86, 0, 12, 40, 5)}{white(0, 9, 8, 22, 4)}{white(100, 9, 8, 22, 4)}
            </Animated.View>
            <View style={[at(u, 128, 174, 24, 24), mid]}><Ionicons name="heart" size={20 * u} color="#FFF" /></View>
            <View style={[at(u, 128, 212, 24, 24), mid]}><Ionicons name="paper-plane" size={18 * u} color="#FFF" /></View>
            {white(12, 256, 88, 8, 4, 0.85)}{white(12, 272, 60, 7, 3.5, 0.5)}{white(12, 291, 136, 3, 1.5, 0.35)}
            <View style={[at(u, 12, 291, 136, 3, 1.5), styles.clip]}>
              <Animated.View style={[at(u, 0, 0, 136, 3, 1.5), { backgroundColor: '#FFF', transform: [{ translateX: keys(t, [0, -120 * u], [SECONDS, -20 * u]) }] }]} />
            </View>
            <Animated.View
              style={[at(u, 0, 184, 160, 140, 20), {
                backgroundColor: c.sheet,
                transform: [{ translateY: t.interpolate(track([1.75, 2.35, 126 * u, 0, out], [3.5, 4, 0, 126 * u, both])) }],
              }]}
            >
              <View style={[at(u, 64, 9, 32, 4, 2), { backgroundColor: c.bar }]} />
              <View style={at(u, 12, 32, 40, 40)}><AppIcon edge={isDark() ? c.bar : '#1C1C20'} /></View>
              {[61, 109].map(x => (
                <View key={x} style={fill}>
                  <View style={[at(u, x, 33, 38, 38, 19), { backgroundColor: c.soft }]} />
                  <View style={[at(u, x + 5, 80, 28, 6, 3), { backgroundColor: c.bar }]} />
                </View>
              ))}
              <Word {...p} x={0} y={72} w={64} size={10} face={typeface.displayMedium} align="center">Findable</Word>
            </Animated.View>
          </View>
        </Pop>
      </Animated.View>
      <Tap {...p} a={1.6} x={231} y={258} />
      <Tap {...p} a={3.1} x={123} y={270} />
      <Pop t={t} a={4.1} style={at(u, 216, 140, 92, 92)}>
        <Animated.View style={[fill, { transform: [{ scale: keys(t, [5.2, 1], [5.35, 1.09], [5.55, 1]) }] }]}><AppIcon edge={isDark() ? c.bar : '#1C1C20'} /></Animated.View>
      </Pop>
      <Animated.View
        style={[at(u, 227, 131, 70, 110), {
          opacity: keys(t, [4.35, 0], [4.5, 1], [5.15, 1], [5.25, 0]),
          transform: [{ translateX: tween(t, 4.35, 5.25, -138 * u, 0, both) }, { translateY: tween(t, 4.35, 5.25, 0, 1, arc) }, { scale: tween(t, 4.35, 5.25, 0.62, 0.2, both) }],
        }]}
      >
        <MiniReel art={GYM} />
        {/* It leaves a screen of its own colour, so it needs an edge to be seen. */}
        <View style={[at(u, -3, -3, 76, 116, 16), { borderWidth: 4 * u, borderColor: '#FFF' }]} />
      </Animated.View>
      <Tick t={t} u={u} a={5.4} x={302} y={146} />
      <Show {...p} a={5.5}><Word {...p} x={202} y={243} w={120} face={typeface.displaySemi} align="center">Saved</Word></Show>
    </>
  );
};

/* ── 7. Ask any app for your file, wait for it, give it to Findable ────────── */

const Import: Scene = p => {
  const { t, u, c } = p;
  const x = IMPORTS.map((_, i) => 171 + (i - (IMPORTS.length - 1) / 2) * 50);
  const first = Math.min(1, IMPORTS.length - 1);
  const page = (
    <View style={[at(u, 0, 0, 44, 56, 7), paper(p)]}>
      {[[24, c.bar], [24, c.bar], [15, ORANGE]].map(([w, color], i) => <View key={i} style={[at(u, 9, 12 + i * 11, w as number, 5, 2.5), { backgroundColor: color as string }]} />)}
    </View>
  );
  return (
    <>
      {IMPORTS.map((app, i) => (
        <Pop key={app} t={t} a={0.15 + i * 0.1} style={[at(u, x[i] - 21, 33, 42, 42, 11), mid, paper(p)]}>
          <Ionicons name={platformMeta[app].icon as keyof typeof Ionicons.glyphMap} size={23 * u} color={c.ink} />
        </Pop>
      ))}
      <Tap {...p} a={1.45} x={x[first]} y={56} />
      {/* The first file, slowly. */}
      <Animated.View
        style={[at(u, 82, 148, 44, 56), {
          opacity: keys(t, [1.7, 0], [1.9, 1], [4.55, 1], [4.7, 0]),
          transform: [
            { translateX: t.interpolate(track([1.75, 2.5, (x[first] - 104) * u, 0, both], [4, 4.7, 0, 134 * u, both])) },
            { translateY: tween(t, 1.75, 2.5, -116 * u, 0, both) },
            { scale: t.interpolate(track([1.75, 2.5, 0.4, 1.1, both], [4, 4.7, 1.1, 0.3, both])) },
          ],
        }]}
      >
        {page}
      </Animated.View>
      {[0, 1, 2].map(i => {
        const a = 2.7 + i * 0.15;
        return (
          <Animated.View
            key={i}
            style={[at(u, 141 + i * 12, 174, 6, 6, 3), { backgroundColor: ORANGE, opacity: keys(t, [a - 0.1, 0], [a, 0.25], [a + 0.2, 1], [a + 0.45, 0.25], [a + 0.65, 1], [a + 0.85, 0.25], [a + 1, 0]) }]}
          />
        );
      })}
      {/* Then others follow, so it is plainly not about one app. */}
      {[3, 2, 5].filter(i => i < IMPORTS.length).map((i, nth) => {
        const a = 5.1 + nth * 0.45;
        return (
          <Animated.View
            key={i}
            style={[at(u, 149, 148, 44, 56), {
              opacity: keys(t, [a, 0], [a + 0.1, 1], [a + 0.65, 1], [a + 0.75, 0]),
              transform: [{ translateX: tween(t, a, a + 0.75, (x[i] - 171) * u, 0, both) }, { translateY: tween(t, a, a + 0.75, -116 * u, 0, both) }, { scale: tween(t, a, a + 0.75, 0.5, 0.3, both) }],
            }]}
          >
            {page}
          </Animated.View>
        );
      })}
      <Swap {...p} d={0.2} x={0} y={96} w={342} size={15.5} face={typeface.displaySemi} align="center" says={[[0.95, '1. Ask any app for your file'], [2.4, '2. It arrives. It can take a while'], [4, '3. Findable reads it in']]} />
      <Animated.View style={[at(u, 132, 137, 78, 78), { transform: [{ translateX: tween(t, 4.6, 5.2, 67 * u, 0, both) }] }]}>
        <Pop t={t} a={0.85} style={fill}>
          <Animated.View style={[fill, { transform: [{ scale: keys(t, ...[4.65, 5.8, 6.25, 6.7].flatMap((a): [number, number][] => [[a, 1], [a + 0.12, 1.07], [a + 0.28, 1]])) }] }]}>
            <AppIcon edge={isDark() ? c.bar : '#1C1C20'} />
          </Animated.View>
        </Pop>
      </Animated.View>
      {[0, 1, 2, 4, 2, 0, 4, 1, 1, 4, 0, 2].map((kind, i) => (
        <Pop key={i} t={t} a={4.85 + i * 0.16} style={[at(u, 37 + (i % 6) * 46, 240 + Math.floor(i / 6) * 42, 38, 32, 7), { backgroundColor: ['#0F6B58', '#D6336C', '#3B6FB6', '', '#7A5BC0'][kind] }]} />
      ))}
      <Swap {...p} x={71} y={330} w={200} size={16} face={typeface.displaySemi} align="center" says={[[4.9, '9 saves'], [5.2, '27 saves'], [5.55, '45 saves'], [5.9, '60 saves'], [6.25, '74 saves'], [6.7, '84 saves']]} />
    </>
  );
};

/* ── 8. Paste a link, and it becomes a finished save ───────────────────────── */

const First: Scene = p => {
  const { t, u, c } = p;
  return (
    <>
      <Animated.View style={[fill, { opacity: keys(t, [3.2, 1], [3.5, 0]) }]}>
        <Pop t={t} a={0.2} style={[at(u, 36, 105, 270, 54, 16), paper(p)]}>
          <Animated.View style={[fill, { opacity: keys(t, [1.65, 1], [1.8, 0]) }]}><Word {...p} x={18} y={15} w={240} color={c.mid}>Tap to paste the copied link</Word></Animated.View>
          <Show {...p} a={1.7} d={0.25}>
            <View style={[at(u, 16, 16, 20, 20), mid]}><Icon name="link" size={18 * u} color={ORANGE} /></View>
            <Word {...p} x={46} y={15} w={210} face={typeface.displayMedium}>instagram.com/reel/…</Word>
          </Show>
        </Pop>
      </Animated.View>
      <Tap {...p} a={1.4} x={150} y={136} />
      <Press {...p} y={212} a={0.6} hit={2.6} w={270} label="Save & Summarize" />
      <Animated.View style={[at(u, 36, 96, 270, 152, 18), paper(p), { opacity: tween(t, 3.4, 3.65, 0, 1), transform: [{ scale: tween(t, 3.4, 3.85, 0.88, 1, back) }] }]}>
        <View style={[at(u, 18, 19, 71, 112, 13), { backgroundColor: c.soft }]} />
        <Show {...p} a={3.95} d={0.5} style={at(u, 18, 19, 71, 112)}><MiniReel art={PASTA} /></Show>
        <Show {...p} a={4.35}><Word {...p} x={108} y={21} w={156} size={18} face={typeface.displaySemi}>Creamy pasta</Word></Show>
        <Line t={t} u={u} a={4.7} x={108} y={56} w={140} color={c.bar} />
        <Line t={t} u={u} a={4.95} x={108} y={74} w={104} color={c.bar} />
        {[['Recipe', 108, 62], ['Quick', 178, 56]].map(([name, x, w], i) => (
          <Show {...p} key={name} a={5.3 + i * 0.2} style={[at(u, x as number, 99, w as number, 26, 13), { backgroundColor: c.soft }]}>
            <Word {...p} x={0} y={2} w={w as number} size={12.5} face={typeface.displayMedium} align="center">{name as string}</Word>
          </Show>
        ))}
        <Tick t={t} u={u} a={5.8} x={266} y={3} />
      </Animated.View>
    </>
  );
};

export const SCENES = { sorts: Sorts, ask: Ask, workout: Workout, recipe: Recipe, study: Study, share: Share, import: Import, first: First };

/** One picture, playing once from the moment it is mounted. Give each page its own `key`. */
export const WelcomePicture = memo(function WelcomePicture({ scene: Scene, u }: { scene: Scene; u: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(still => {
      if (!alive) return;
      // Reduce Motion: the finished picture, straight away.
      if (still) { t.setValue(SECONDS); return; }
      // The delay lets the page finish sliding in first.
      Animated.timing(t, { toValue: SECONDS, duration: SECONDS * 1000, delay: 250, easing: Easing.linear, useNativeDriver: true }).start();
    });
    return () => { alive = false; t.stopAnimation(); };
  }, [t]);
  return (
    // The words on the page say all of it, so a screen reader skips the drawing.
    <View
      style={[styles.stage, { backgroundColor: colors.card }]}
      aria-hidden
    >
      {/* On a short phone the drawing is narrower than the page. The panel around it is not. */}
      <View style={{ width: PICTURE.w * u, height: PICTURE.h * u }}>
        <Scene t={t} u={u} c={tones()} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  stage: { alignItems: 'center', borderRadius: radius.lg, overflow: 'hidden' },
  said: { flexDirection: 'row' },
  small: { transform: [{ scale: 0.72 }] },
  screen: { backgroundColor: '#D6336C', overflow: 'hidden' },
  clip: { overflow: 'hidden' },
});
