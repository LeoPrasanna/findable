/** node --experimental-strip-types --no-warnings services/thumbStore.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script (see
 * mobile/AGENTS.md). Runs the real module against a fake phone disk: a Map of path to text.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';

const disk = new Map<string, string>();
/** What the next downloads do. `hold` keeps one open until released. */
const net = { fail: false, hold: null as Promise<void> | null, count: 0 };
Object.assign(globalThis, { disk, net });

const FAKES: Record<string, string> = {
  'react-native': `export const Platform = { OS: 'ios' };`,
  'expo-file-system': `
    const { disk, net } = globalThis;
    const join = p => p.map(x => x.uri ?? x).join('/');
    export const Paths = { cache: { uri: 'file:///cache' } };
    export class File {
      constructor(...p) { this.uri = join(p); }
      get name() { return this.uri.split('/').pop(); }
      delete() { if (!disk.delete(this.uri)) throw new Error('missing'); }
      moveSync(to) { disk.set(to.uri, disk.get(this.uri)); disk.delete(this.uri); this.uri = to.uri; }
      static async downloadFileAsync(url, to) {
        net.count++;
        disk.set(to.uri, 'half');
        if (net.hold) await net.hold;
        if (net.fail) throw new Error('dropped');
        disk.set(to.uri, 'whole');
      }
    }
    export class Directory {
      constructor(...p) { this.uri = join(p); }
      create() {}
      list() { return [...disk.keys()].filter(k => k.startsWith(this.uri + '/')).map(k => new File(k)); }
      delete() { for (const f of this.list()) f.delete(); }
    }`,
};
const asModule = (code: string) => 'data:text/javascript,' + encodeURIComponent(code);
register(asModule(`
  const fakes = ${JSON.stringify(Object.fromEntries(Object.entries(FAKES).map(([k, v]) => [k, asModule(v)])))};
  export const resolve = (name, ctx, next) =>
    fakes[name] ? { url: fakes[name], shortCircuit: true } : next(name, ctx);`));

disk.set('file:///cache/thumbs/old.jpg', 'whole');       // from an earlier launch
disk.set('file:///cache/thumbs/cut.part', 'half');       // the app was closed mid-download
const { localThumb, keepThumb, dropThumb, clearThumbs } = await import('./thumbStore.ts');
const IG = 'https://scontent-x.cdninstagram.com/v/a.jpg?oe=1';

// Copies survive a restart; half-finished ones do not.
assert.equal(localThumb('old'), 'file:///cache/thumbs/old.jpg');
assert.equal(localThumb('cut'), null);
assert.equal(disk.has('file:///cache/thumbs/cut.part'), false);

// Kept once, however many tiles show it.
await Promise.all([keepThumb('a', IG), keepThumb('a', IG)]);
await keepThumb('a', IG);
assert.equal(net.count, 1);
assert.equal(disk.get(localThumb('a')!), 'whole');

// YouTube links never expire, and a lookalike host is not Instagram.
await keepThumb('yt', 'https://i.ytimg.com/vi/x/hqdefault.jpg');
await keepThumb('evil', 'https://cdninstagram.com.evil.example/a.jpg');
assert.equal(net.count, 1);

// A dropped download leaves nothing behind, and can be tried again.
net.fail = true;
await keepThumb('b', IG);
assert.equal(localThumb('b'), null);
assert.equal([...disk.keys()].some(k => k.includes('/b.')), false);
net.fail = false;
await keepThumb('b', IG);
assert.ok(localThumb('b'));

dropThumb('b');
assert.equal(localThumb('b'), null);
assert.equal(disk.has('file:///cache/thumbs/b.jpg'), false);
dropThumb('never-had-one');

// Signing out empties the folder, including a download that was still running.
let release = () => {};
net.hold = new Promise<void>(r => { release = r; });
const late = keepThumb('late', IG);
clearThumbs();
release();
await late;
assert.equal(disk.size, 0);
assert.equal(localThumb('late'), null);
assert.equal(localThumb('a'), null);

// And the next account can keep its own.
net.hold = null;
await keepThumb('late', IG);
assert.ok(localThumb('late'));

console.log('thumbStore: all checks passed');
