import assert from 'node:assert/strict';
import { BURST, COVER, FACE, LIT, LOOP, REST, SLOTS, TICK, TIMES, type Track } from './emptyDeck.ts';

/** What `Animated.interpolate` does with a table. */
const read = (r: Track, t: number) => {
  const { inputRange: x, outputRange: y } = r;
  if (t <= x[0]) return y[0];
  for (let i = 1; i < x.length; i++) if (t <= x[i]) return y[i - 1] + ((y[i] - y[i - 1]) * (t - x[i - 1])) / (x[i] - x[i - 1]);
  return y[y.length - 1];
};
const all = [...SLOTS.flatMap(s => Object.values(s)), ...FACE, COVER, ...TICK, LIT, ...Object.values(BURST)];
const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 1e-3, `${why}: ${a} vs ${b}`);

for (const r of all) {
  assert.equal(r.inputRange.length, r.outputRange.length);
  assert.ok(r.outputRange.every(Number.isFinite), 'a broken number would crash the native driver');
  assert.ok(r.inputRange.every((v, i, x) => i === 0 || v > x[i - 1]), 'interpolate needs times that only go up');
}

// The loop has no seam: the deck looks the same at the end as at the start. (Depths 1/2
// and 3/4 are mirror images, so it is the set of places that has to match.)
const places = (t: number) => SLOTS.slice(0, 5).map(s => read(s.x, t)).sort((a, b) => a - b);
places(0).forEach((x, i) => near(x, places(LOOP)[i], 'deck at the loop point'));
[...FACE, COVER, ...TICK, LIT, BURST.opacity].forEach(r => near(read(r, 0), read(r, LOOP), 'loop point'));

// The resting frame is the finished one: bookmark in front, lit, nothing over it, no burst.
assert.deepEqual(FACE.map(r => read(r, REST)), [0, 0, 0, 1]);
assert.equal(read(COVER, REST), 0);
assert.equal(read(LIT, REST), 1);
assert.equal(read(BURST.opacity, REST), 0);
assert.equal(read(SLOTS[0].x, REST), 0);

// No card is ever seen to teleport: between two real frames a slot either moves a little,
// or it has just swapped depth, and then both cards involved are plain grey.
for (let t = 0; t < LOOP; t += 1 / 60) {
  const jump = Math.abs(read(SLOTS[0].x, t + 1 / 60) - read(SLOTS[0].x, t));
  if (jump > 25) assert.ok(read(COVER, t) > 0.99 || read(COVER, t + 1 / 60) > 0.99, `front card jumped in the open at ${t.toFixed(2)}s`);
}
// A task is ticked while it is the one in front, and is already ticked when it leaves.
TICK.forEach((r, i) => { near(read(r, 0.95 + i), 1, `task ${i} ticked before it steps aside`); near(read(r, i + 0.45), 0, `task ${i} starts open`); });

assert.ok(TIMES.length < 120, 'tables are read every frame; keep them small');
console.log('emptyDeck: all assertions passed');
