/**
 * The motion of the opening animation, as plain numbers.
 *
 * The app icon is a deck: a bookmark in front, cards stepping back either side.
 * Opening the app flicks two cards past and settles on the third, which lights
 * up — "found it". This file works out where every card is on every frame;
 * `Opening.tsx` only draws.
 *
 * ⚠️ WHY PRECOMPUTED ARRAYS INSTEAD OF WORKLETS. The JS thread is at its busiest
 * exactly now (first render, session check, library load), so nothing here may
 * run on it per frame. Handing `Animated.interpolate` a table keeps the whole
 * thing on the native driver, and a table can be checked by plain node.
 *
 * ⚠️ SIX SLOTS, NOT SIX CARDS. RN cannot animate zIndex on the native driver, so
 * each slot is a DEPTH (0 = front) and jumps to whichever card is at that depth.
 * Every card looks the same, so the jump is invisible — provided it happens
 * between frames, which is what the EPS pairs around each crossing are for.
 *
 * Units are the icon's own 256-unit canvas (mobile/assets/brand/icon.svg).
 */
/** Was 1000: the cards went past too fast to see (owner, 2026-12-26). */
export const DURATION = 1800;
/** Everything has landed by here; the rest is the fade into the app. */
export const FADE_FROM = 0.84;

const FLICK_END = 0.58;
const FLICKS = 2;
const EPS = 1e-4;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const out = (x: number) => 1 - (1 - x) ** 3;
const phase = (t: number, a: number, b: number, ease = inOut) => ease(clamp((t - a) / (b - a)));

/** Card size by distance from the front: bookmark, near card, far card, gone. */
const OFF = [0, 40, 76, 58];
const W = [124, 100, 80, 60];
const H = [198, 148, 98, 70];
const at = (track: number[], a: number) => {
  const i = Math.min(2, Math.floor(a));
  return lerp(track[i], track[i + 1], a - i);
};

/** How far through the deck we are at time `t` (0..1): 0 → FLICKS. */
const progress = (t: number) => FLICKS * phase(t, 0, FLICK_END);

/** Signed distance from the front of the card at depth `slot`. */
function distance(slot: number, u: number) {
  const cards = [];
  for (let i = -3; i <= FLICKS + 3; i++) cards.push(i - u);
  return cards.sort((a, b) => Math.abs(a) - Math.abs(b))[slot];
}

/** Sample times: an even 60, plus a pair hugging every moment two cards swap depth. */
export const TIMES: number[] = (() => {
  const times = Array.from({ length: 61 }, (_, i) => i / 60);
  for (let target = 0.5; target < FLICKS; target += 0.5) {
    let lo = 0;
    let hi = FLICK_END;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (progress(mid) < target) lo = mid; else hi = mid;
    }
    times.push(lo - EPS, lo + EPS);
  }
  return times.sort((a, b) => a - b);
})();

export type Layer = { opacity: number[]; scaleX: number[]; scaleY: number[] };
export type Slot = { x: number[]; play: number[]; card: Layer; near: Layer; far: Layer };

function slot(depth: number): Slot {
  const s = TIMES.map(t => {
    // Nudged off the exact ends, where two cards are equally far and "which
    // one is nearer" is a coin toss that would show up as a card teleporting.
    return distance(depth, clamp(progress(t), 1e-6, FLICKS - 1e-6));
  });
  const a = s.map(v => Math.min(3, Math.abs(v)));
  const layer = (kind: 0 | 1 | 2, opacity: (d: number) => number): Layer => ({
    opacity: a.map(opacity),
    scaleX: a.map(d => at(W, d) / W[kind]),
    scaleY: a.map(d => at(H, d) / H[kind]),
  });
  return {
    // The bump throws a card wide as it crosses, so two never overlap mid-swap.
    x: s.map((v, i) => Math.sign(v) * (at(OFF, a[i])
      + (a[i] < 1 ? 40 * Math.sin(Math.PI * a[i]) : a[i] < 2 ? 26 * Math.sin(Math.PI * (a[i] - 1)) : 0))),
    play: a.map(d => clamp(1 - d / 0.85)),
    card: layer(0, d => clamp((1 - d) / 0.7)),
    near: layer(1, d => (d < 0.3 ? d / 0.3 : clamp(2 - d))),
    far: layer(2, d => (d <= 1 ? 0 : clamp(3 - d))),
  };
}

export const SLOTS: Slot[] = [0, 1, 2, 3, 4, 5].map(slot);

/** Is this layer ever visible? Most are not, and each costs a native view. */
export const shown = (l: Layer) => l.opacity.some(o => o > 0.01);

/** The orange play button: on at rest, off for the shuffle, then it lands. */
export const LIT = TIMES.map(t => (t < 0.3 ? 1 - phase(t, 0, 0.1) : phase(t, 0.54, 0.62, out)));
export const POP = TIMES.map(t => (t < 0.62 ? lerp(1, 1.24, phase(t, 0.54, 0.62, out)) : lerp(1.24, 1, phase(t, 0.62, 0.78))));
export const RING = {
  scale: TIMES.map(t => lerp(0.31, 1, phase(t, 0.56, 0.84, out))),
  opacity: TIMES.map(t => (t < 0.56 ? 0 : 0.6 * (1 - phase(t, 0.56, 0.84, out)))),
};
export const NAME = TIMES.map(t => phase(t, 0.46, 0.66, out));
export const FADE = TIMES.map(t => 1 - phase(t, FADE_FROM, 1));
