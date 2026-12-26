/** node --experimental-strip-types --no-warnings components/openingDeck.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script —
 * @expo/fingerprint hashes package.json's scripts block. See mobile/AGENTS.md.
 */
import assert from 'node:assert/strict';
import { TIMES, SLOTS, LIT, POP, RING, NAME, FADE, DURATION, FADE_FROM, shown } from './openingDeck.ts';

const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} vs ${b}`);

// Animated.interpolate throws on a mismatched or descending table, and it would
// throw at launch, on the first screen. This is the check that matters most.
const tables = [LIT, POP, RING.scale, RING.opacity, NAME, FADE,
  ...SLOTS.flatMap(s => [s.x, s.play, ...[s.card, s.near, s.far].flatMap(l => [l.opacity, l.scaleX, l.scaleY])])];
for (const t of tables) {
  assert.equal(t.length, TIMES.length);
  assert.ok(t.every(Number.isFinite));
}
assert.ok(TIMES.every((t, i) => i === 0 || t > TIMES[i - 1]), 'times must ascend');
assert.equal(TIMES[0], 0);
assert.equal(TIMES.at(-1), 1);

// The first frame must BE the native splash, or the handoff blinks; the frame
// before the fade must be the icon again.
for (const i of [0, TIMES.findIndex(t => t >= FADE_FROM)]) {
  near(SLOTS[0].x[i], 0, 'bookmark centred');
  near(SLOTS[0].card.opacity[i], 1, 'bookmark shown');
  near(SLOTS[0].near.opacity[i], 0, 'nothing grey in the notch');
  assert.deepEqual([1, 2].map(s => Math.round(SLOTS[s].x[i])).sort((a, b) => a - b), [-40, 40]);
  assert.deepEqual([3, 4].map(s => Math.round(SLOTS[s].x[i])).sort((a, b) => a - b), [-76, 76]);
  near(SLOTS[1].near.scaleX[i], 1, 'near card at its own size');
  near(SLOTS[3].far.scaleX[i], 1, 'far card at its own size');
  near(LIT[i], 1, 'play lit');
}
near(POP[0], 1, 'play at rest');

// No card may jump sideways between two real frames (the EPS pairs are the
// swaps, and are far shorter than a frame).
for (const s of SLOTS.slice(0, 2)) {
  s.x.forEach((x, i) => {
    if (i && TIMES[i] - TIMES[i - 1] > 0.001) assert.ok(Math.abs(x - s.x[i - 1]) < 45, `jump at ${TIMES[i]}`);
  });
}

// It covers the app, so it has to stay short and has to end clear.
assert.ok(DURATION <= 1000);
assert.equal(FADE.at(-1), 0);
assert.ok(!shown(SLOTS[0].far), 'the front slot never needs a far card');
console.log('openingDeck: ok');
