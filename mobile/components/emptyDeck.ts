/**
 * The motion of the Slate's empty picture, as plain numbers: three finished tasks
 * step past, and the deck stops on the app icon. `EmptySlate.tsx` only draws.
 *
 * Precomputed tables on the native driver, so nothing here runs per frame on the
 * JS thread and plain node can check it (emptyDeck.test.ts).
 *
 * ⚠️ SLOTS, NOT CARDS. RN cannot animate zIndex on the native driver, so a slot is a
 * DEPTH (0 = front) and jumps to whichever card is at that depth. Everything behind
 * the front is a blank card, so the jump cannot be seen, provided it happens between
 * frames: that is what the EPS pairs in TIMES are for.
 *
 * Times are seconds. Distances are units of the 400-wide drawing.
 */
export const LOOP = 6;
/** The finished frame, held when the phone asks for less motion. */
export const REST = 4.5;
export const FACES = 4;          // three tasks, then the icon's bookmark
const EPS = 1e-4;

/** When the deck moves on by one card. The last move brings the first card back. */
const STEPS = [[0.95, 1.4], [1.95, 2.4], [2.95, 3.45], [5.25, 5.75]] as const;

export type Track = { inputRange: number[]; outputRange: number[]; extrapolate: 'clamp' };

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const out = (x: number) => 1 - (1 - x) ** 3;
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** A value by distance from the front, straight between whole cards. */
const at = (stops: number[], a: number) => {
  const i = Math.min(2, Math.floor(a));
  return stops[i] + (stops[i + 1] - stops[i]) * (a - i);
};

/** How many cards have gone by at time `t`: 0 → 4. */
const progress = (t: number) => STEPS.reduce((n, [a, b]) => n + inOut(span(t, a, b)), 0);

/** Sampled only while something moves, plus a pair hugging every change of depth. */
export const TIMES: number[] = [...new Set([
  0,
  ...STEPS.flatMap(([a, b]) => {
    const mid = (a + b) / 2;
    return [
      ...Array.from({ length: 20 }, (_, i) => a + ((b - a) * i) / 19),
      a + EPS, mid - EPS, mid + EPS, b - EPS,
    ];
  }),
  LOOP,
])].sort((a, b) => a - b);

/** The card at each depth: which one it is, and its signed distance from the front. */
const order = (t: number) => {
  const p = progress(t);
  return Array.from({ length: 11 }, (_, n) => ({ card: n - 3, k: n - 3 - p }))
    .sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
};
const deck = TIMES.map(order);

const track = (outputRange: number[]): Track => ({ inputRange: TIMES, outputRange, extrapolate: 'clamp' });
/** A short one-off movement from `a` to `b`, eased. */
const eased = (a: number, b: number, from: number, to: number, ease = out): Track => {
  const inputRange = Array.from({ length: 9 }, (_, i) => a + ((b - a) * i) / 8);
  return { inputRange, outputRange: inputRange.map(t => from + (to - from) * ease(span(t, a, b))), extrapolate: 'clamp' };
};

/** Depths 0 to 5. `far` greys a card further as it goes back; the last one fades out. */
export const SLOTS = [0, 1, 2, 3, 4, 5].map(depth => {
  const k = deck.map(d => d[depth].k);
  const a = k.map(v => Math.min(3, Math.abs(v)));
  return {
    x: track(k.map((v, i) => Math.sign(v) * at([0, 70, 118, 128], a[i]))),
    scale: track(a.map(d => 0.98 * at([1, 0.79, 0.54, 0.4], d))),
    far: track(a.map(d => clamp(d - 1))),
    opacity: track(a.map(d => clamp(3 - d))),
  };
});

const front = deck.map(d => ({ face: ((d[0].card % FACES) + FACES) % FACES, a: Math.abs(d[0].k) }));

/** Which face the front card is showing. */
export const FACE = Array.from({ length: FACES }, (_, n) => track(front.map(f =>
  // The bookmark is taller than a card, so its ends go before the grey cover lands.
  (f.face !== n ? 0 : n === FACES - 1 ? clamp((0.5 - f.a) / 0.2) : 1))));
/** Greys the front card over completely by the moment it stops being the front one. */
export const COVER = track(front.map(f => clamp((f.a - 0.08) / 0.34)));

/** Each task is ticked just before it steps aside, and reset while it is out of sight. */
export const TICK = STEPS.slice(0, FACES - 1).map(([start]): Track => {
  const on = eased(start - 0.42, start - 0.14, 0, 1);
  return {
    inputRange: [0, ...on.inputRange, REST, REST + EPS, LOOP],
    outputRange: [0, ...on.outputRange, 1, 0, 0],
    extrapolate: 'clamp',
  };
});

/** The play button lights up as the icon lands, and goes out before it leaves. */
const lit = eased(3.4, 3.75, 0, 1);
export const LIT: Track = {
  inputRange: [...lit.inputRange, 5.1, 5.3], outputRange: [...lit.outputRange, 1, 0], extrapolate: 'clamp',
};
export const BURST = {
  scale: eased(3.42, 4.15, 0.62, 1),
  opacity: { inputRange: [3.42, 3.5, 3.8, 4.15], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' } as Track,
};
