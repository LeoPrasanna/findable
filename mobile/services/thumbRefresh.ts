import { api } from './api';

/**
 * Repair a tile whose preview image will never load again.
 *
 * ⚠️ WHY THIS IS NEEDED AT ALL, measured rather than assumed (2026-08-15):
 * Instagram's CDN links are SIGNED and carry an `oe=<hex>` expiry. A scan of the
 * real library found saves whose thumbnail died about **five days** after the
 * save — the stored URL returns 403 forever after that. No amount of client-side
 * retrying helps, because the URL itself is dead. YouTube is unaffected
 * (`i.ytimg.com` is unsigned), which is exactly why the owner saw it as
 * "sometimes": it is Instagram-shaped, not random.
 *
 * The same call also repairs the other half of the bug — reels whose extraction
 * failed at save time and never had a thumbnail at all.
 *
 * ⚠️ ONE AT A TIME, ONE EVERY THREE SECONDS. Every repair is a page fetch from Instagram
 * on our server's single address, which saving a post also depends on. This used to run
 * three at once and DROP the rest, so a screen full of blank tiles fixed three and
 * stopped. Now they wait their turn. A repair lasts, because services/thumbStore.ts
 * keeps the picture on the phone once it has loaded.
 *
 * ⚠️ 429 MEANS STOP, NOT RETRY. The server sends it when Instagram has refused us or the
 * hour's budget is spent. Everything still waiting is let go and nothing is asked for a
 * while; those tiles count as never tried, so they ask again when next drawn.
 *
 * ⚠️ OTHERWISE ONE ATTEMPT PER REEL PER APP SESSION. In memory on purpose: a failed
 * repair should be tried again on the next launch, when the post may be public again.
 *
 * ponytail: first come, first served, so a tile scrolled past still gets its turn before
 * the one on screen now. Put visible tiles first if the wait ever bothers anyone.
 *
 * ⚠️ DELIBERATE EXCEPTION TO "A CARD MUST NOT CALL THE API" (see ReelCard's
 * delete note). That rule exists because a card cannot honestly REPORT a
 * failure — a swallowed delete looked like success. It does not apply here:
 * this call is non-destructive, and its failure state is the empty frame the
 * tile was already showing. Routing it through the screen would mean threading
 * a callback through three different grids to fix a picture.
 */

const GAP_MS = 3_000;
const REST_MS = 15 * 60_000;

/** Every repair asked for this session. A promise rather than a flag, so a tile drawn
 *  again, or on a second screen, gets the answer instead of staying blank. */
const repairs = new Map<string, Promise<string | null>>();
let waiting: { id: string; done: (url: string | null) => void }[] = [];
let working = false;
let lastStart = 0;
let restUntil = 0;
/** Bumped on sign-out, so a worker still mid-wait never touches the next account. */
let session = 0;

/**
 * Ask the server for a current thumbnail URL. Resolves to the new URL, or null if there
 * isn't one (private/deleted post, offline, or repairs are resting).
 *
 * Never rejects — a broken picture must not surface an error to the user.
 */
export function refreshThumb(reelId: string): Promise<string | null> {
  const asked = repairs.get(reelId);
  if (asked) return asked;
  if (!reelId || Date.now() < restUntil) return Promise.resolve(null);
  const repair = new Promise<string | null>(done => { waiting.push({ id: reelId, done }); });
  repairs.set(reelId, repair);
  void work();
  return repair;
}

async function work(): Promise<void> {
  if (working) return;
  working = true;
  const mine = session;
  while (waiting.length > 0) {
    const early = lastStart + GAP_MS - Date.now();
    if (early > 0) await new Promise<void>(r => { setTimeout(r, early); });
    if (mine !== session) return;
    const { id, done } = waiting.shift()!;
    lastStart = Date.now();
    try {
      done((await api.refreshThumbnail(id)).thumbnail_url || null);
    } catch (e: any) {
      done(null);
      if (mine === session && e?.status === 429) {
        restUntil = Date.now() + REST_MS;
        repairs.delete(id);
        letGo();
      }
    }
    if (mine !== session) return;
  }
  working = false;
}

function letGo(): void {
  for (const { id, done } of waiting) { repairs.delete(id); done(null); }
  waiting = [];
}

/** Sign-out: the next account's tiles must not inherit this one's attempts. */
export function clearThumbRefreshes(): void {
  session++;
  letGo();
  repairs.clear();
  working = false;
  restUntil = 0;
}
