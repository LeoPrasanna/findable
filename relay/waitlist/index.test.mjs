// node --experimental-strip-types relay/waitlist/index.test.mjs   (Notion is a stand-in; nothing leaves this computer)
import assert from 'node:assert/strict';
let serve, token = 'test', calls = [], answers = [];
globalThis.Deno = { env: { get: () => token }, serve: h => { serve = h; } };
globalThis.fetch = async (url, o) => { calls.push({ url, auth: o.headers.authorization, body: JSON.parse(o.body) }); const [status, body, headers] = answers.shift() ?? [200, {}]; return new Response(JSON.stringify(body), { status, headers }); };
const errors = []; console.error = (...a) => errors.push(a.join(' '));
await import('./index.ts');
let ip = 0;
const post = async (fields, { origin = 'https://leoprasanna.github.io', from = `10.0.0.${++ip}` } = {}) => { calls = []; const r = await serve(new Request('http://x', { method: 'POST', body: new URLSearchParams(fields), headers: { ...(origin && { origin }), 'x-forwarded-for': from } })); return [r.status, await r.json(), r]; };
const good = { name: 'Asha', email: 'asha@example.com' };

let [status, body, r] = await post({ ...good, saves: 'Recipes', other: ' Car repairs, jokes ', want: 'Find “that” pasta, quickly', place: 'Pune, India', test: 'Android', pro: '₹100', phone: '+91 98765 43210', from: 'cooks-insta' });
assert.deepEqual([status, body], [200, { ok: true }]); assert.equal(r.headers.get('access-control-allow-origin'), 'https://leoprasanna.github.io');
const p = calls[0].body.properties;
assert.equal(calls[0].url, 'https://api.notion.com/v1/pages'); assert.equal(p.Name.title[0].text.content, 'Asha'); assert.equal(p.Email.email, good.email); assert.deepEqual(p['Saves most'].multi_select, [{ name: 'Recipes' }]);
assert.equal(p['Also saves'].rich_text[0].text.content, 'Car repairs, jokes'); assert.equal(p['Wants from the app'].rich_text[0].text.content, 'Find “that” pasta, quickly'); assert.equal(p['City and country'].rich_text[0].text.content, 'Pune, India'); assert.equal(p['Wants to test'].select.name, 'Android'); assert.equal(p.Phone.phone_number, '+91 98765 43210'); assert.equal(p['Would pay'].select.name, '₹100'); assert.equal(p['Came from'].rich_text[0].text.content, 'cooks-insta');

const many = saves => [...Object.entries(good), ...saves.map(s => ['saves', s])];
await post(many(['Travel', 'Recipes', 'Travel', ''])); assert.deepEqual(calls[0].body.properties['Saves most'].multi_select, [{ name: 'Travel' }, { name: 'Recipes' }]); // several, each once
[status] = await post(many(['Travel', 'Hacked'])); assert.equal(status, 400); assert.equal(calls.length, 0);
for (const pro of ['₹100', '€5', '$5']) { await post({ ...good, pro }); assert.equal(calls[0].body.properties['Would pay'].select.name, pro); }
await post(good); assert.deepEqual(Object.keys(calls[0].body.properties), ['Name', 'Email', 'Came from']); // empty answers are left out
await post({ ...good, from: '<b>' }); assert.equal(calls[0].body.properties['Came from'].rich_text[0].text.content, 'general');
for (const bad of [{ email: 'a@b.co' }, { name: 'A' }, { ...good, email: 'asha@' }, { ...good, name: 'x'.repeat(61) }, { ...good, phone: 'call me' }, { ...good, want: 'x'.repeat(1001) }, { ...good, saves: 'Hacked' }, { ...good, other: 'x'.repeat(61) }, { ...good, test: 'Yes, iPhone' }, { ...good, pro: '₹1' }]) { [status, body] = await post(bad); assert.equal(status, 400, JSON.stringify(bad)); assert.ok(body.say); assert.equal(calls.length, 0); }
assert.equal((await post({ ...good, website: 'spam' }))[0], 200); assert.equal(calls.length, 0);
for (const origin of ['https://evil.example', '']) { assert.equal((await post(good, { origin }))[0], 403); assert.equal(calls.length, 0); }
assert.equal((await post({ ...good, extra: 'x'.repeat(12_000) }))[0], 413);

answers = [[429, { code: 'rate_limited' }, { 'retry-after': '1' }]]; assert.equal((await post(good))[0], 200); assert.equal(calls.length, 2); // waits, then saves
answers = [[400, { code: 'validation_error', message: 'asha@example.com is wrong' }]]; [status, body] = await post(good); assert.equal(status, 502); assert.match(body.say, /didn’t save/); assert.ok(!errors.join().includes('asha')); // never a false "you're in", never a detail in the log
token = ''; assert.equal((await post(good))[0], 502); assert.equal(calls.length, 0); token = 'test';
for (let i = 0; i < 20; i++) assert.equal((await post(good, { from: '9.9.9.9' }))[0], 200); assert.equal((await post(good, { from: '9.9.9.9' }))[0], 429);

const rows = (a, b) => Array.from({ length: b - a }, (_, i) => ({ properties: { Email: { email: `P${a + i}@example.com` } } })), get = async () => (await serve(new Request('http://x'))).json();
calls = []; answers = [[200, { results: [...rows(0, 60), { properties: { Email: { email: 'p0@EXAMPLE.com' } } }, { properties: {} }], has_more: true, next_cursor: 'c' }], [200, { results: rows(60, 72), has_more: false }]];
assert.deepEqual(await get(), { n: 72 }); assert.equal(calls[1].body.start_cursor, 'c'); await get(); assert.equal(calls.length, 2); // people, not rows; remembered for a minute
const now = Date.now; Date.now = () => now() + 70_000; answers = [[200, { results: rows(0, 1), has_more: false }]]; assert.deepEqual(await get(), { n: 1 }); // the real number, however small
await post(good); answers = [[200, { results: rows(0, 2), has_more: false }]]; assert.deepEqual(await get(), { n: 2 }); // and right after someone joins
console.log('waitlist: all passed');
