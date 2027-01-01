/**
 * The motion of the opening animation, as plain numbers. `Opening.tsx` only draws.
 *
 * The app in two seconds: the reels you saved slide in and become the icon's cards,
 * someone types "that pasta reel", and that one comes up (owner's pick, 2026-12-26).
 *
 * ⚠️ WHY TABLES INSTEAD OF WORKLETS. The JS thread is at its busiest exactly now (first
 * render, session check, library load), so nothing here may run on it per frame. A table
 * goes to the native driver once, and plain node can check it.
 *
 * Times are seconds. Distances are points from the middle of the screen, except where
 * they are multiplied by `U` in Opening.tsx (the icon's own 256-unit canvas).
 */
export const SECONDS = 2;
/** The first frame is the phone's own splash, which has one size. From there it grows into `fit`, this phone's size. */
export const settle = (fit: number) => track([0.04, 0.5, 1, fit, both]);
/** How much longer the finished icon may wait for the home page to be ready underneath it. */
export const WAIT = 1.5;

type Ease = (k: number) => number;
const out: Ease = k => 1 - (1 - k) ** 3;
const both: Ease = k => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const back: Ease = k => 1 + 2.3 * (k - 1) ** 3 + 1.3 * (k - 1) ** 2;
/** There and back again: rises to `by` and returns to where it started. */
const bump = (by: number): Ease => k => by * Math.sin(Math.PI * k);

export type Track = { inputRange: number[]; outputRange: number[]; extrapolate: 'clamp' };
const K = Array.from({ length: 11 }, (_, i) => i / 10);
/** One value over time: [from this second, to this one, start value, end value]. Holds in between. */
export const track = (...moves: [number, number, number, number, Ease?][]): Track => ({
  inputRange: moves.flatMap(([a, b, , , ease]) => (ease ? K : [0, 1]).map(k => a + (b - a) * k)),
  outputRange: moves.flatMap(([, , x, y, ease]) => (ease ? K.map(k => x + (y - x) * ease(k)) : [x, y])),
  extrapolate: 'clamp',
});

/** The other saves: [resting place in icon units, resting size, which drawing]. Far pair first, so the near pair covers it. */
export const SIDE = ([[-76, 0.49, 1], [76, 0.49, 2], [-40, 0.73, 3], [40, 0.73, 4]] as const).map(([x, size, art], i) => ({
  x, art,
  /** 0 = past the edge of the screen, 1 = home. The screen's width is only known when drawing. */
  travel: track([0.04 + i * 0.08, 0.46 + i * 0.08, 0, 1, out]),
  size: track([0.04 + i * 0.08, 0.46 + i * 0.08, 0.95, size, out]),
}));
/** They keep their colours until the search finds one, then they are the icon's plain cards. */
export const SIDE_SHOWN = track([1.04, 1.34, 1, 0]);

/** The pasta reel: drops in behind the bookmark, comes up when it is asked for, goes back. */
export const FOUND = {
  y: track([0.3, 0.66, -230, 0, both], [1, 1.28, 0, -106, back], [1.5, 1.72, -106, 0, both]),
  size: track([1, 1.28, 0.86, 0.94, back], [1.5, 1.72, 0.94, 0.8, both]),
  /** Off while it waits: its corners would show through the bookmark's notch. */
  shown: track([0.3, 0.36, 0, 1], [0.66, 0.67, 1, 0], [1, 1.01, 0, 1], [1.72, 1.73, 1, 0]),
  outline: track([1.2, 1.32, 0, 1], [1.5, 1.72, 1, 0]),
};
export const BOOKMARK = track([0.6, 0.76, 1, 2, bump(0.05)]);

export const QUERY = 'that pasta reel';
/** Where each letter ends, in points: Inter Medium at 19. Change the words or the size and measure again. */
export const ENDS = [0, 6.5, 17.9, 28.7, 35.2, 40.2, 52, 63, 73.2, 79.7, 90.5, 95.6, 103, 113.7, 124.9, 129.7];
/**
 * ⚠️ NOTHING IS TYPED. Text cannot change on the native driver, so the whole phrase is there
 * from the start under a blank strip, and the strip (the cursor is its left edge) jumps along
 * one letter at a time.
 */
export const TYPED = track(...ENDS.slice(1).map((end, i): [number, number, number, number] => {
  const at = 0.46 + (0.46 * (i + 0.5)) / QUERY.length;
  return [at, at + 0.008, i ? ENDS[i] : -2, end]; // -2: the first letter leans left of its own box
}));
export const CURSOR = track([1, 1.01, 1, 0]);
export const BOX = {
  shown: track([0.22, 0.42, 0, 1, out], [1.46, 1.6, 1, 0]),
  y: track([0.22, 0.42, 14, 0, out]),
  size: track([1.46, 1.6, 1, 0.94]),
};

/** The orange play button: lit on the still icon, out while searching, lit again as the answer. */
export const LIT = track([0, 0.16, 1, 0], [1.64, 1.9, 0, 1]);
export const POP = track([1.64, 1.9, 1, 2, bump(0.18)]);
export const RING = { size: track([1.64, 2, 0.32, 1, out]), shown: track([1.64, 1.65, 0, 1], [1.65, 2, 1, 0]) };
export const NAME = { shown: track([1.58, 1.8, 0, 1]), y: track([1.58, 1.8, 12, 0, out]) };

/**
 * Into the home page, on its own clock, which starts when that page is ready: the name glides up
 * and IS the page's title, and the stack of cards drops into the Library tab, where saves live.
 * Everything has its own place to go, so nothing just vanishes (owner, 2026-12-26).
 *
 * 0 = where the opening left it, 1 = its place on the page. The page holds back until the name is
 * home: any sooner and there are two titles on screen, and words showing through words.
 */
export const LEAVE = {
  SECONDS: 0.9,
  name: track([0, 0.46, 0, 1, both]),
  /** Across first, then down: a drop with a curve to it, not a straight slide. */
  iconX: track([0.06, 0.58, 0, 1, out]),
  iconY: track([0.06, 0.62, 0, 1, both]),
  icon: track([0.58, 0.7, 1, 0]),
  cover: track([0.36, 0.7, 1, 0, both]),
  /** The tab answers: that is where they went. */
  ringSize: track([0.6, 0.9, 0.55, 1.2, out]),
  ring: track([0.6, 0.64, 0, 1], [0.64, 0.9, 1, 0]),
};
/** "Findable" at 30 points, first letter to last. Change the size or the spacing and measure again. */
export const NAME_WIDTH = 118.1;
