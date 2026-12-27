/** node --experimental-strip-types --no-warnings components/openingDeck.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script —
 * @expo/fingerprint hashes package.json's scripts block. See mobile/AGENTS.md.
 */
import assert from 'node:assert/strict';
import * as deck from './openingDeck.ts';
import type { Track } from './openingDeck.ts';

const { SECONDS, WAIT, LEAVE, SIDE, SIDE_SHOWN, FOUND, BOOKMARK, QUERY, ENDS, TYPED, CURSOR, BOX, LIT, POP, RING, NAME } = deck;

/** What the phone's own interpolation does with a table. */
const at = ({ inputRange: a, outputRange: b }: Track, t: number) => {
  if (t <= a[0]) return b[0];
  const i = a.findIndex(x => x >= t);
  if (i < 0) return b.at(-1)!;
  return a[i] === a[i - 1] ? b[i] : b[i - 1] + ((b[i] - b[i - 1]) * (t - a[i - 1])) / (a[i] - a[i - 1]);
};
const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} vs ${b}`);

// Animated.interpolate throws on a mismatched or descending table, and it would
// throw at launch, on the first screen. This is the check that matters most.
const isTrack = (v: any): v is Track => Array.isArray(v?.inputRange);
const all = (v: any): Track[] => (isTrack(v) ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(all) : []);
const tracks = all({ ...deck });
assert.ok(tracks.length > 20, 'found the tables');
for (const { inputRange, outputRange } of tracks) {
  assert.equal(inputRange.length, outputRange.length);
  assert.ok([...inputRange, ...outputRange].every(Number.isFinite));
  assert.ok(inputRange.every((t, i) => i === 0 || t >= inputRange[i - 1]), 'times must ascend');
  assert.ok(inputRange[0] >= 0 && inputRange.at(-1)! <= SECONDS, 'nothing outside the opening');
}

// The first frame must BE the native splash, or the handoff blinks; the last
// one must be the icon again, with the name, because it may have to wait there.
for (const t of [0, SECONDS]) {
  near(at(LIT, t), 1, 'play lit');
  near(at(POP, t), 1, 'play at rest');
  near(at(BOOKMARK, t), 1, 'bookmark at rest');
  near(at(FOUND.shown, t), 0, 'no reel');
  near(at(RING.shown, t), 0, 'no ring');
  near(at(BOX.shown, t), 0, 'no search box');
}
SIDE.forEach(s => near(at(s.travel, 0), 0, 'side reels start off screen'));
near(at(SIDE_SHOWN, SECONDS), 0, 'side reels have become the cards');
near(at(NAME.shown, 0), 0, 'no name yet');
near(at(NAME.shown, SECONDS), 1, 'the name is the answer');

// The story, in order: everything is home before the search ends, and only then does one come up.
SIDE.forEach(s => near(at(s.travel, 1), 1, 'home before the search ends'));
near(at(FOUND.y, 1), 0, 'the pasta reel waits behind the bookmark');
near(at(FOUND.shown, 0.85), 0, 'out of sight, or it shows in the notch');
near(at(FOUND.y, 1.4), -106, 'and comes up');
near(at(FOUND.outline, 1.4), 1, 'marked as the one');

// The whole phrase has been typed before the cursor and its strip go.
assert.equal(ENDS.length, QUERY.length + 1);
assert.ok(ENDS.every((x, i) => i === 0 || x > ENDS[i - 1]));
near(at(TYPED, CURSOR.inputRange[0]), ENDS.at(-1)!, 'all typed');

// Leaving: nothing has moved when it starts, and by the end each has arrived and the page is clear.
const { SECONDS: GONE, ...leave } = LEAVE;
assert.ok(all(leave).every(({ inputRange }) => inputRange.at(-1)! <= GONE), 'nothing after it has left');
for (const [k, first, last] of [['name', 0, 1], ['iconX', 0, 1], ['iconY', 0, 1], ['icon', 1, 0], ['cover', 1, 0], ['ring', 0, 0]] as const) {
  assert.equal(at(LEAVE[k], 0), first, `${k} starts`);
  near(at(LEAVE[k], GONE), last, `${k} ends`);
}
// One title at a time: the name is home before the page's own can be made out.
const peek = LEAVE.cover.inputRange.find(t => at(LEAVE.cover, t) < 0.9)!;
assert.ok(at(LEAVE.name, peek) > 0.98, 'the name is home before the page shows');

// It covers the app, so it has to stay short, even at its longest.
assert.ok(SECONDS <= 2 && WAIT <= 1.5 && GONE < 1);
console.log('openingDeck: ok');
