/**
 * Waits for a server that has gone to sleep, instead of calling it broken.
 *
 * The free server sleeps after 15 quiet minutes. Waking took 37 seconds on a good day and
 * nearly two minutes for the first tester (2027-01-01), whose first sight of the app was
 * "Can't reach the server", because every request gave up after 55 seconds.
 *
 * ⚠️ IT ASKS /health, NEVER THE REAL REQUEST AGAIN. Sending a save twice can save it twice.
 * So everyone waits here first, together, and then each request goes out once, as before.
 */
/** Past this the server may have gone back to sleep. It does so after 15 quiet minutes. */
const FRESH = 10 * 60_000;
/** One try. An asleep server usually holds the line and then answers. */
const TRY = 50_000;
const GIVE_UP = 180_000;
/** No answer in time (0), or Render itself saying "not yet". */
const ASLEEP = [0, 429, 502, 503, 504];

export const OFFLINE = "Can't reach Findable. Check your internet and try again.";

/** `ping` gives the status, or 0 when nobody answered in time. It rejects when there is no internet. */
export function waker(
  ping: (ms: number) => Promise<number>,
  now = Date.now,
  sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms)),
) {
  let seen = -Infinity;
  let waiting: Promise<void> | null = null;
  let waking = false;
  let listen: (waking: boolean) => void = () => {};
  const tell = (now: boolean) => { waking = now; listen(now); };

  async function wait() {
    const start = now();
    for (let misses = 0; ;) {
      try {
        if (!ASLEEP.includes(await ping(TRY))) { seen = now(); return; }
        misses = 0;
        tell(true);
      } catch {
        // A phone that has just been picked up often has no signal for a second.
        if (++misses === 3) throw new Error(OFFLINE);
      }
      if (now() - start > GIVE_UP) throw new Error('The server is taking too long. Try again in a minute.');
      await sleep(misses ? 1000 : 3000);
    }
  }

  return {
    /** The server answered something, so it is awake. */
    answered: () => { seen = now(); },
    /** Resolves once the server is awake. Everyone who asks meanwhile shares one wait. */
    ready: () => {
      if (now() - seen < FRESH) return Promise.resolve();
      if (!waiting) {
        const slow = setTimeout(() => tell(true), 3000);
        waiting = wait().finally(() => { clearTimeout(slow); waiting = null; tell(false); });
      }
      return waiting;
    },
    /** Told `true` when a wait is long enough to mention, and `false` when it is over. */
    watch: (fn: (waking: boolean) => void) => {
      listen = fn;
      fn(waking);   // someone may sign in while it is already waking
      return () => { listen = () => {}; };
    },
  };
}
