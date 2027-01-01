/** node --experimental-strip-types --no-warnings services/wake.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script. See mobile/AGENTS.md.
 */
import assert from 'node:assert/strict';
import { waker } from './wake.ts';

/** A server with a script: each try takes `ms` and gives a status, or `null` for no internet. */
function play(script: [number, number | null][]) {
  let clock = 1e9, pings = 0;
  const said: boolean[] = [];
  const server = waker(
    async () => {
      const [ms, status] = script[Math.min(pings++, script.length - 1)];
      clock += ms;
      if (status === null) throw new TypeError('Network request failed');
      return status;
    },
    () => clock,
    async ms => { clock += ms; },
  );
  server.watch(w => said.push(w));
  return { server, said, pings: () => pings, pass: (ms: number) => { clock += ms; }, clock: () => clock };
}

// Awake: one quick question, nothing said on screen, and no more questions for ten minutes.
{
  const p = play([[300, 200]]);
  await p.server.ready();
  await p.server.ready();
  p.pass(9 * 60_000);
  await p.server.ready();
  assert.equal(p.pings(), 1);
  assert.ok(!p.said.includes(true));
  p.pass(2 * 60_000);
  await p.server.ready();
  assert.equal(p.pings(), 2);
}

// A real answer counts as much as /health does.
{
  const p = play([[300, 200]]);
  p.server.answered();
  await p.server.ready();
  assert.equal(p.pings(), 0);
}

// The first tester's server: nearly two minutes to wake. Everyone waits together, and it is said out loud.
{
  const p = play([[50_000, 0], [50_000, 0], [12_000, 200]]);
  await Promise.all([p.server.ready(), p.server.ready(), p.server.ready()]);
  assert.equal(p.pings(), 3);
  assert.deepEqual([p.said.includes(true), p.said.at(-1)], [true, false]);
}

// Someone who starts listening halfway through is told at once.
{
  let answer = (_: number) => {};
  const server = waker(() => new Promise(done => { answer = done; }), Date.now, async () => {});
  const ready = server.ready();
  answer(0);
  await new Promise(done => setTimeout(done, 5));
  const said: boolean[] = [];
  server.watch(w => said.push(w));
  answer(200);
  await ready;
  assert.deepEqual(said, [true, false]);
}

// Render refusing at the door (429, 502, 503) is asleep too, not broken.
{
  const p = play([[200, 429], [200, 503], [200, 502], [200, 200]]);
  await p.server.ready();
  assert.equal(p.pings(), 4);
}

// No internet says so within seconds. Nobody should watch "waking up" on a plane.
{
  const p = play([[20, null]]);
  const start = p.clock();
  await assert.rejects(p.server.ready(), /internet/);
  assert.equal(p.pings(), 3);
  assert.ok(p.clock() - start < 5000);
  assert.ok(!p.said.includes(true));
}

// One lost second of signal is not "no internet", and after a failure the next try starts again.
{
  const p = play([[20, null], [20, null], [300, 200]]);
  await p.server.ready();
  const q = play([[20, null], [20, null], [20, null], [300, 200]]);
  await assert.rejects(q.server.ready());
  await q.server.ready();
}

// It does give up in the end.
{
  const p = play([[50_000, 0]]);
  const start = p.clock();
  await assert.rejects(p.server.ready(), /too long/);
  assert.ok(p.clock() - start < 5 * 60_000);
}

console.log('wake: ok');
