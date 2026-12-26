/** node --experimental-strip-types --no-warnings services/importParse.test.ts
 *
 * Invoked directly from .github/workflows/mobile-ci.yml, NOT as an npm script.
 * See mobile/AGENTS.md. Fixtures are synthetic, in the shapes named in importParse.ts.
 */
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { importChoices, parseDate, readExport } from './importParse.ts';

const zip = (files: Record<string, unknown>) => zipSync(Object.fromEntries(
  Object.entries(files).map(([k, v]) => [k, strToU8(typeof v === 'string' ? v : JSON.stringify(v))])));
const IG = 'https://www.instagram.com';

// ── Instagram, older shape. The messages file sits in the same zip and is never read.
let r = readExport(zip({
  'your_instagram_activity/saved/saved_posts.json': { saved_saved_media: [
    { title: 'cook', string_map_data: { 'Saved on': { href: `${IG}/reel/OLD/`, timestamp: 1600000000 } } },
    { title: 'chef', string_map_data: { 'Saved on': { href: `${IG}/p/NEW/`, timestamp: 1700000000 } } },
    { title: 'dupe', string_map_data: { 'Saved on': { href: `${IG}/p/NEW/`, timestamp: 1700000000 } } },
  ] },
  'your_instagram_activity/messages/inbox/a/message_1.json': { messages: [{ content: `${IG}/reel/PRIVATE/` }] },
}));
assert.deepEqual(r.items.map(i => [i.url, i.uploader, i.saved_at]),
  [[`${IG}/p/NEW/`, 'chef', 1700000000], [`${IG}/reel/OLD/`, 'cook', 1600000000]]);   // newest first
assert.deepEqual(r.counts, { instagram: 2 });

// ── Instagram, newer shape: caption kept, Meta's mangled UTF-8 undone, owner's PROFILE link not mistaken for the post.
const mangled = String.fromCharCode(...new TextEncoder().encode('Café 🍝 100% easy'));
const entry = (url: string) => ({ timestamp: 1700000000, media: [], label_values: [
  { title: 'Owner', dict: [{ dict: [{ label: 'URL', value: `${IG}/_u/cook` }, { label: 'Username', value: 'cook' }] }] },
  { label: 'URL', value: url, href: url }, { label: 'Caption', value: mangled },
] });
r = readExport(zip({
  'your_instagram_activity/saved/saved_posts.json': [entry(`${IG}/reel/ABC/`)],
  'your_instagram_activity/threads/saved_threads.json': [entry('https://www.threads.com/t/XYZ')],
}));
assert.deepEqual(r.counts, { instagram: 1, threads: 1 });
assert.deepEqual(r.items[0], { url: `${IG}/reel/ABC/`, text: 'Café 🍝 100% easy', uploader: 'cook', saved_at: 1700000000 });

// ── YouTube: Watch later and other playlists in; playlist ids, channel ids and comments out.
r = readExport(zip({
  'Takeout/YouTube und YouTube Music/playlists/Watch later-videos.csv': 'Video-ID,Zeitstempel\ndQw4w9WgXcQ,2024-01-05T12:34:56+00:00\n\n',
  'Takeout/YouTube und YouTube Music/playlists/playlists.csv': 'Playlist ID,Title\nPLabcdefghijklmnopqrstuvwxyz012345,2024-01-05\n',
}));
assert.deepEqual(r.items, [{ url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', text: undefined, uploader: undefined,
  saved_at: Date.UTC(2024, 0, 5, 12, 34) / 1000 }]);

// ── TikTok: Favorites only. Browsing history in the same file must not come in.
r = readExport(zip({ 'user_data_tiktok.json': { Activity: {
  'Video Browsing History': { VideoList: [{ Date: '2024-01-01 00:00:00', Link: 'https://www.tiktokv.com/share/video/111/' }] },
  'Favorite Videos': { FavoriteVideoList: [{ Date: '2024-01-02 03:04:05', Link: 'https://www.tiktokv.com/share/video/222/' }] },
} } }));
assert.deepEqual(r.items.map(i => i.url), ['https://www.tiktok.com/@/video/222']);
assert.equal(readExport(strToU8(JSON.stringify({ Activity: { 'Favorite Videos': { FavoriteVideoList: null },
  'Video Browsing History': { VideoList: [{ Link: 'https://www.tiktokv.com/share/video/1/' }] } } }))).problem, 'nothing-saved');

// ── LinkedIn: posts in, jobs out.
r = readExport(zip({ 'Saved Items.csv': 'savedItem,CreatedTime\nhttps://www.linkedin.com/feed/update/urn:li:activity:7,"25/12/26, 1:30 PM"\nhttps://www.linkedin.com/jobs/view/9,1/1/26\n' }));
assert.deepEqual(r.items.map(i => [i.url, i.saved_at]),
  [['https://www.linkedin.com/feed/update/urn:li:activity:7', Date.UTC(2026, 11, 25, 13, 30) / 1000]]);

// ── Facebook: a saved video, a saved Instagram reel, and a page link that isn't a post.
const fb = (url: string) => ({ timestamp: 1700000000, title: 'You saved a video.', attachments: [{ data: [{ external_context: { name: 'Big talk', url } }] }] });
r = readExport(zip({ 'your_facebook_activity/saved_items_and_collections/your_saved_items.json':
  { saves_v2: [fb('https://www.facebook.com/watch/?v=1'), fb(`${IG}/reel/FB/`), fb('https://www.facebook.com/somepage')] } }));
assert.deepEqual(r.counts, { facebook: 1, instagram: 1 });
assert.deepEqual([r.items[0].text, r.items[0].uploader], ['Big talk', undefined]);

// ── A file picked already unzipped, and each way it can be the wrong file.
assert.equal(readExport(strToU8('\uFEFF' + JSON.stringify([entry(`${IG}/p/ONE/`)]))).items.length, 1);
assert.equal(readExport(zip({ 'your_instagram_activity/saved/saved_posts.html': '<html>' })).problem, 'wrong-format');
assert.equal(readExport(strToU8('<html>')).problem, 'wrong-format');
assert.equal(readExport(zip({ 'photos/a.txt': 'hi' })).problem, 'nothing-saved');
assert.equal(readExport(zip({ 'saved_posts.json': '{"broken' })).problem, 'unreadable');
assert.equal(readExport(new Uint8Array([0x50, 0x4b, 3, 4, 9])).problem, 'unreadable');
assert.equal(readExport(new Uint8Array()).problem, 'nothing-saved');

// ── Look-alike hosts never pass as a post.
for (const bad of ['https://instagram.com.evil.example/p/A/', 'https://evil.example/?u=https://www.instagram.com/p/A/', 'http://10.0.0.5/instagram.com/p/A'])
  assert.equal(readExport(strToU8(JSON.stringify([{ href: bad }]))).items.length, 0, bad);

assert.equal(parseDate('12/25/26'), Date.UTC(2026, 11, 25) / 1000);      // can't be day-first, so it isn't
assert.equal(parseDate('5/1/24, 12:05 AM'), Date.UTC(2024, 0, 5, 0, 5) / 1000);
assert.equal(parseDate('soon'), undefined);

// ── How many to offer: never more than fits, and the suggestion leaves space for new saves.
assert.deepEqual(importChoices(800, 246, 50), { options: [50, 100, 196, 246], best: 196 });
assert.deepEqual(importChoices(30, 246, 50), { options: [30], best: 30 });       // it all fits: nothing to choose
assert.deepEqual(importChoices(230, 246, 50), { options: [50, 100, 196, 230], best: 196 });
assert.deepEqual(importChoices(400, 15, 20), { options: [10, 15], best: 10 });
assert.deepEqual(importChoices(400, 50, 50), { options: [10, 25, 50], best: 10 });
assert.deepEqual(importChoices(400, 3, 50), { options: [3], best: 3 });
assert.deepEqual(importChoices(400, 0, 50), { options: [], best: 0 });
assert.deepEqual(importChoices(0, 246, 50), { options: [], best: 0 });
assert.deepEqual(importChoices(300, null, 50), { options: [50, 100, 300], best: 300 });

console.log('importParse: ok');
