/** node --experimental-strip-types --no-warnings constants/phoneSize.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script. See mobile/AGENTS.md.
 */
import assert from 'node:assert/strict';
import { fitFor, gapFor, textFor } from './phoneSize.ts';

// A Pro Max, a big Android and a tablet look exactly as they were drawn.
for (const [w, h] of [[440, 956], [430, 932], [412, 915], [1024, 1366]]) assert.equal(fitFor(w, h), 1);

// Smaller phones shrink in step, and a phone on its side is still the same phone.
const fits = [320, 360, 375, 393, 412].map(w => fitFor(w, 800));
assert.deepEqual([...fits].sort((a, b) => a - b), fits);
assert.equal(new Set(fits).size, fits.length);
assert.equal(fitFor(800, 360), fitFor(360, 800));

// A short phone has less room than its width says (an old 16:9 Android, an iPhone SE).
assert.ok(fitFor(360, 640) < fitFor(360, 780));
assert.ok(fitFor(375, 667) < fitFor(375, 812));

// A heading takes the same share of a small phone as of a big one, give or take a rounding.
for (const w of [330, 360, 375, 393]) {
  const share = (textFor(29, fitFor(w, 800)) / w) / (29 / 412);
  assert.ok(Math.abs(share - 1) < 0.02, `heading is ${share} of its share at ${w}`);
}

// Nothing becomes too small to read, and small print is left alone.
for (const size of [10, 12, 14]) assert.equal(textFor(size, 0.78), size);
assert.equal(textFor(15, 0.78), 14);
assert.equal(textFor(44, 1), 44);
assert.equal(gapFor(24, 1), 24);

// No size yet (a window that has not been measured) must not shrink anything.
assert.equal(fitFor(0, 0), 1);

console.log('phoneSize: ok');
