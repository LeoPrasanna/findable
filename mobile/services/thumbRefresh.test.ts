/** node --experimental-strip-types --no-warnings services/thumbRefresh.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script (see
 * mobile/AGENTS.md). Runs the real queue against a fake server and a fake clock.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mock } from 'node:test';

const server = { asked: [] as string[], at: [] as number[], running: 0, most: 0, answer: (_id: string): any => ({}) };
Object.assign(globalThis, { server });
const fakeApi = 'data:text/javascript,' + encodeURIComponent(`
  const { server } = globalThis;
  export const api = { async refreshThumbnail(id) {
    server.asked.push(id); server.at.push(Date.now());
    server.most = Math.max(server.most, ++server.running);
    await null; server.running--;
    return server.answer(id);
  } };`);
register('data:text/javascript,' + encodeURIComponent(`
  export const resolve = (name, ctx, next) =>
    name === './api' ? { url: ${JSON.stringify(fakeApi)}, shortCircuit: true } : next(name, ctx);`));

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
const settle = async () => { for (let i = 0; i < 20; i++) await null; };
const pass = async (ms: number) => {
  for (let t = 0; t < ms; t += 500) { mock.timers.tick(500); await settle(); }
};
const { refreshThumb, clearThumbRefreshes } = await import('./thumbRefresh.ts');
const ok = (id: string) => ({ thumbnail_url: `fresh-${id}` });
const refuse = (status: number) => { throw Object.assign(new Error('no'), { status }); };

// A whole screen of blanks is repaired, not just the first three, one every 3 seconds.
server.answer = ok;
const screen = Array.from({ length: 24 }, (_, i) => `r${i}`);
const got = Promise.all(screen.map(refreshThumb));
await pass(24 * 3000);
assert.deepEqual(await got, screen.map(id => `fresh-${id}`));
assert.deepEqual(server.asked, screen);
assert.equal(server.most, 1);
assert.ok(server.at.every((t, i) => i === 0 || t - server.at[i - 1] >= 3000));

// Drawn again, a tile gets the answer it already had. Nobody is asked twice.
assert.equal(await refreshThumb('r5'), 'fresh-r5');
assert.equal(server.asked.length, 24);

// A post with no picture costs one attempt and does not hold up the next.
server.answer = id => (id === 'gone' ? refuse(422) : ok(id));
const pair = Promise.all([refreshThumb('gone'), refreshThumb('next')]);
await pass(6000);
assert.deepEqual(await pair, [null, 'fresh-next']);
assert.equal(await refreshThumb('gone'), null);
assert.equal(server.asked.length, 26);

// Told to stop: the one asked and everyone waiting are let go, and nothing more is sent...
server.answer = () => refuse(429);
const stopped = Promise.all(['a', 'b', 'c'].map(refreshThumb));
await pass(6000);
assert.deepEqual(await stopped, [null, null, null]);
assert.equal(server.asked.length, 27);
assert.equal(await refreshThumb('d'), null);
await pass(60_000);
assert.equal(server.asked.length, 27);

// ...until the rest is over, when the same tiles may ask again.
server.answer = ok;
await pass(15 * 60_000);
const again = refreshThumb('b');
await pass(3000);
assert.equal(await again, 'fresh-b');

// Signing out drops the queue ('x' had already been sent), and the next account starts clean.
const left = Promise.all(['x', 'y'].map(refreshThumb));
clearThumbRefreshes();
assert.deepEqual(await left, ['fresh-x', null]);
const before = server.asked.length;
const next = refreshThumb('x');
await pass(6000);
assert.equal(await next, 'fresh-x');
assert.equal(server.asked.length, before + 1);

mock.timers.reset();
console.log('thumbRefresh: all checks passed');
