// node --experimental-strip-types relay/waitlist/index.test.mjs   (Notion is a stand-in; nothing leaves this computer)
import assert from 'node:assert/strict';
let serve, token = 'test', gmail = '', calls = [], answers = [], list = []; // list: who is in the table already
class NotFound extends Error {}
const mail = { 'gmial.com': [], 'g.com': null, 'example.com': [{ exchange: '.' }], 'gmail.co': [{ exchange: '' }], 'down.edu': new Error('no answer') }; // the rest get email
globalThis.Deno = { env: { get: k => k === 'GMAIL_APP_PASSWORD' ? gmail : k === 'SUPABASE_URL' ? 'https://x.supabase.co' : token }, serve: h => { serve = h; }, errors: { NotFound }, resolveDns: async at => { const m = at in mail ? mail[at] : [{ exchange: 'mx.' + at }]; if (!m) throw new NotFound(); if (m instanceof Error) throw m; return m; } };
globalThis.fetch = async (url, o) => { calls.push({ url, how: o.method, auth: o.headers.authorization, body: JSON.parse(o.body) }); const [status, body, headers] = answers.shift() ?? [200, url.includes('/query') ? { results: list, has_more: false } : {}]; return new Response(JSON.stringify(body), { status, headers }); };
const errors = []; console.error = (...a) => errors.push(a.join(' '));
await import('./index.ts');
let ip = 0;
const post = async (fields, { origin = 'https://findablesaves.com', from = `10.0.0.${++ip}` } = {}) => { calls = []; const r = await serve(new Request('http://x', { method: 'POST', body: new URLSearchParams(fields), headers: { ...(origin && { origin }), 'x-forwarded-for': from } })); return [r.status, await r.json(), r]; };
const good = { name: 'Asha', email: 'asharao@gmail.com' }, added = () => calls.find(c => c.url.endsWith('/v1/pages'))?.body.properties;

let [status, body, r] = await post({ ...good, saves: 'Recipes', other: ' Car repairs, jokes ', want: 'Find “that” pasta, quickly', place: 'Pune, India', test: 'Android', pro: '₹100', phone: '+91 98765 43210', from: 'cooks-insta' });
assert.deepEqual([status, body], [200, { ok: true }]); assert.equal(r.headers.get('access-control-allow-origin'), '*');
const p = added();
assert.equal(p.Name.title[0].text.content, 'Asha'); assert.equal(p.Email.email, good.email); assert.deepEqual(p['Saves most'].multi_select, [{ name: 'Recipes' }]);
assert.equal(p['Also saves'].rich_text[0].text.content, 'Car repairs, jokes'); assert.equal(p['Wants from the app'].rich_text[0].text.content, 'Find “that” pasta, quickly'); assert.equal(p['City and country'].rich_text[0].text.content, 'Pune, India'); assert.equal(p['Wants to test'].select.name, 'Android'); assert.equal(p.Phone.phone_number, '+91 98765 43210'); assert.equal(p['Would pay'].select.name, '₹100'); assert.equal(p['Came from'].rich_text[0].text.content, 'cooks-insta');

const many = saves => [...Object.entries(good), ...saves.map(s => ['saves', s])];
await post(many(['Travel', 'Recipes', 'Travel', ''])); assert.deepEqual(added()['Saves most'].multi_select, [{ name: 'Travel' }, { name: 'Recipes' }]); // several, each once
[status] = await post(many(['Travel', 'Hacked'])); assert.equal(status, 400); assert.equal(calls.length, 0);
for (const pro of ['₹100', '€5', '$5']) { await post({ ...good, pro }); assert.equal(added()['Would pay'].select.name, pro); }
await post(good); assert.deepEqual(Object.keys(added()), ['Name', 'Email', 'Came from']); // empty answers are left out
await post({ ...good, from: '<b>' }); assert.equal(added()['Came from'].rich_text[0].text.content, 'general');
for (const bad of [{ email: 'a@gmail.com' }, { name: 'A' }, { ...good, email: 'asharao@' }, { ...good, name: 'x'.repeat(61) }, { ...good, phone: 'call me' }, { ...good, want: 'x'.repeat(1001) }, { ...good, saves: 'Hacked' }, { ...good, other: 'x'.repeat(61) }, { ...good, test: 'Yes, iPhone' }, { ...good, pro: '₹1' }]) { [status, body] = await post(bad); assert.equal(status, 400, JSON.stringify(bad)); assert.ok(body.say); assert.equal(calls.length, 0); }
assert.equal((await post({ ...good, website: 'spam' }))[0], 200); assert.equal(calls.length, 0);
assert.equal((await post(good, { origin: 'https://leoprasanna.github.io' }))[0], 200); // a page opened before the move
for (const origin of ['https://evil.example', 'http://findablesaves.com', 'https://findablesaves.com.evil.example', '']) { assert.equal((await post(good, { origin }))[0], 403); assert.equal(calls.length, 0); }
assert.equal((await post({ ...good, extra: 'x'.repeat(12_000) }))[0], 413);

answers = [[429, { code: 'rate_limited' }, { 'retry-after': '1' }]]; assert.equal((await post(good))[0], 200); assert.equal(calls.length, 3); // waits, looks again, then saves
answers = [[200, { results: [] }], [400, { code: 'validation_error', message: 'asharao@gmail.com is wrong' }]]; [status, body] = await post(good); assert.equal(status, 502); assert.match(body.say, /didn’t save/); assert.ok(!errors.join().includes('asha')); // never a false "you're in", never a detail in the log
token = ''; assert.equal((await post(good))[0], 502); assert.equal(calls.length, 0); token = 'test';
for (let i = 0; i < 20; i++) assert.equal((await post(good, { from: '9.9.9.9' }))[0], 200); assert.equal((await post(good, { from: '9.9.9.9' }))[0], 429);

const rows = (a, b) => Array.from({ length: b - a }, (_, i) => ({ properties: { Email: { email: `P${a + i}@example.com` } } })), get = async () => (await serve(new Request('http://x'))).json();
calls = []; answers = [[200, { results: [...rows(0, 60), { properties: { Email: { email: 'p0@EXAMPLE.com' } } }, { properties: {} }], has_more: true, next_cursor: 'c' }], [200, { results: rows(60, 72), has_more: false }]];
assert.deepEqual(await get(), { n: 72 }); assert.equal(calls[1].body.start_cursor, 'c'); await get(); assert.equal(calls.length, 2); // people, not rows; remembered for a minute
const now = Date.now; Date.now = () => now() + 70_000; answers = [[200, { results: rows(0, 1), has_more: false }]]; assert.deepEqual(await get(), { n: 1 }); // the real number, however small
await post(good); answers = [[200, { results: rows(0, 2), has_more: false }]]; assert.deepEqual(await get(), { n: 2 }); // and right after someone joins

// One row per person. Joining again with another name adds nothing and changes nothing.
const row = (email, more = {}) => ({ id: 'r1', properties: { Name: { type: 'title', title: [{}] }, Email: { type: 'email', email }, 'Came from': { type: 'rich_text', rich_text: [{}] }, 'Would pay': { type: 'select', select: null }, 'Saves most': { type: 'multi_select', multi_select: [] }, 'Wants to test': { type: 'select', select: { name: 'Android' } }, ...more } });
const same = [['asharao@gmail.com', 'AshaRao@Gmail.com'], ['asha.rk@gmail.com', 'ashark@gmail.com'], ['ashark@gmail.com', 'a.s.h.a.r.k+findable@googlemail.com'], ['asharao@outlook.com', 'asharao+2@outlook.com'], ['asharao@yahoo.co.in', 'ASHARAO@yahoo.co.in']];
for (const [first, again] of same) { list = [row('someone@gmail.com'), row(first)]; [status, body] = await post({ name: 'Another Name', email: again }); assert.deepEqual([status, body, calls.length], [200, { ok: true }, 1], again); } // looked, wrote nothing
for (const [first, other] of [['asha.rk@outlook.com', 'ashark@outlook.com'], ['asharao@gmail.com', 'asharao@yahoo.com'], ['asharao@gmail.com', 'asharao1@gmail.com']]) { list = [row(first)]; await post({ ...good, email: other }); assert.equal(added()?.Email.email, other); } // different people
list = [row(good.email)]; await post({ ...good, name: 'New', pro: '₹100', test: 'iPhone', saves: 'Travel' }); // a yes to Pro the second time is kept; the phone they gave first stays
assert.deepEqual([calls.length, calls[1].how, calls[1].url], [2, 'PATCH', 'https://api.notion.com/v1/pages/r1']); assert.deepEqual(calls[1].body, { properties: { 'Saves most': { multi_select: [{ name: 'Travel' }] }, 'Would pay': { select: { name: '₹100' } } } });
const said = name => ({ 'Wants to test': { type: 'select', select: { name } } });
for (const [first, now, saved] of [['No thanks', 'Android', 'Android'], ['No thanks', 'iPhone', 'iPhone'], ['No thanks', 'No thanks'], ['No thanks', ''], ['Android', 'No thanks'], ['Android', 'iPhone']]) { list = [row(good.email, said(first))]; assert.equal((await post({ ...good, test: now }))[0], 200); assert.deepEqual(calls[1]?.body, saved && { properties: { 'Wants to test': { select: { name: saved } } } }, first + ' then ' + now); } // only a no can become a yes
list = [row(good.email)];
answers = [[200, { results: list }], [403, { code: 'restricted_resource' }]]; assert.equal((await post({ ...good, pro: '₹100' }))[0], 502); // not allowed to edit: never a false "you're in" for Pro
answers = [[200, { results: [row('z@gmail.com')], has_more: true, next_cursor: 'c' }], [200, { results: list }]]; await post(good); assert.deepEqual([calls.length, calls[1].body.start_cursor], [2, 'c']); // finds them on a later page too
answers = [[500, { code: 'x' }]]; list = []; assert.equal((await post(good))[0], 200); assert.ok(added()); // can't look: save them anyway
await post({ ...good, email: 'Asha.RK@Gmail.com' }); assert.equal(added().Email.email, 'asha.rk@gmail.com');

// Joined a second ago and Notion's list doesn't show them yet: still one row, and the testing answer lands in it.
list = []; const fresh = { ...good, email: 'fresh.one@gmail.com' }, made = row('fresh.one@gmail.com', said(null)); made.properties['Wants to test'].select = null;
answers = [[200, { results: [] }], [200, made]]; await post(fresh); assert.ok(added());
answers = [[200, { ...made, properties: { ...made.properties, ...said('Android') } }]]; await post({ ...fresh, test: 'Android' }); assert.deepEqual([calls.length, calls[0].how, calls[0].url.slice(-9)], [1, 'PATCH', '/pages/r1']);
await post({ ...fresh, test: 'Android' }); assert.equal(calls.length, 0); // tapped twice: nothing left to change
{ const real = Date.now; Date.now = () => real() + 31_000; list = [made]; await post(fresh); assert.ok(calls[0].url.includes('/query')); Date.now = real; } // half a minute later Notion's list is the truth again

// Any address that gets email: college, work, own domain. Not misspelled, made-up or throwaway ones.
for (const at of ['gmail.com', 'yahoo.co.in', 'hotmail.fr', 'icloud.com', 'privaterelay.appleid.com', 'mail.com', 'ymail.com', 'cloud.com', 'iitb.ac.in', 'vitstudent.ac.in', 'g.harvard.edu', 'ucl.ac.uk', 'tcs.com', 'asharao.dev', 'down.edu']) assert.equal((await post({ ...good, email: 'asharao@' + at }))[0], 200, at);
for (const at of ['gmial.com', 'g.com', 'gmail.co', 'example.com', 'gamil.com', 'outlook.co', 'hotmai.com', 'mailinator.com', 'yopmail.com']) { [status, body] = await post({ ...good, email: 'asharao@' + at }); assert.equal(status, 400, at); assert.match(body.say, /check the spelling/); assert.equal(calls.length, 0); }
assert.ok(!errors.join().includes('down.edu'));
for (const email of ['tes@gmail.com', 'te.st@gmail.com', 'test+12345@gmail.com', 'asha_rao@gmail.com', '+x@gmail.com', '.a@gmail.com', '@gmail.com', 'a@b@gmail.com']) assert.equal((await post({ ...good, email }))[0], 400, email);

// The welcome email. Gmail is a stand-in that answers each line.
gmail = 'abcd efgh ijkl mnop'; list = []; errors.length = 0;
let sent = [], refuse = '', closed = 0;
Deno.connectTls = async where => { assert.deepEqual(where, { hostname: 'smtp.gmail.com', port: 465 }); let tell; const reader = new ReadableStream({ start: c => { tell = s => c.enqueue(new TextEncoder().encode(s)); tell('220 hello\r\n'); } });
  return { close: () => { closed++; }, readable: reader, writable: new WritableStream({ write: b => { const line = new TextDecoder().decode(b); sent.push(line); const does = line.split(/[ :\r]/)[0]; if (does === refuse) return tell('550 no such person asharao@gmail.com\r\n'); if (does === 'EHLO') { tell('250-smtp.gmail.com\r\n250-AU'); return tell('TH PLAIN\r\n250 SMTPUTF8\r\n'); } if (does !== 'QUIT') tell({ AUTH: '235 ok', DATA: '354 go on' }[does] ? { AUTH: '235 ok', DATA: '354 go on' }[does] + '\r\n' : '250 ok\r\n'); } }) }; };
const ID = '44327e47-76e1-8174-ba7a-fc51a0fa0114', un = s => Buffer.from(s, 'base64').toString(), joins = async (fields, from = { id: ID, properties: {} }) => { sent = []; answers = [[200, { results: list }], [200, from]]; return post({ ...good, ...fields }); };
[status, body] = await joins({ email: 'new.one@gmail.com' }); assert.deepEqual([status, body], [200, { ok: true, mail: true }]); // without the password, earlier in this file, it is only { ok: true }
assert.deepEqual(sent.map(l => l.split(/[ :\r]/)[0]), ['EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'From', 'QUIT']); assert.equal(un(sent[1].trim().split(' ')[2]), '\0findable.support.app@gmail.com\0abcdefghijklmnop'); assert.equal(sent[3], 'RCPT TO:<new.one@gmail.com>\r\n');
const note = sent[5], [, plain, html] = note.split('--findable\r\n').map(x => un(x.split('\r\n\r\n')[1] ?? '')); assert.ok(note.endsWith('\r\n--findable--\r\n.\r\n')); assert.ok(note.split('\r\n').every(l => l.length < 200)); assert.ok(/^[\x20-\x7e]*$/.test(note.match(/Subject: (.*)/)[1])); assert.match(note, new RegExp(`List-Unsubscribe: <https://x.supabase.co/functions/v1/waitlist\\?leave=${ID}>`));
for (const body of [plain, html]) { assert.match(body, /Hi Asha,/); assert.ok(body.includes('https://findablesaves.com/join/bye.html?id=' + ID)); assert.ok(!body.includes('—')); }
assert.deepEqual([calls.at(-1).how, calls.at(-1).url.slice(-36), calls.at(-1).body], ['PATCH', ID, { properties: { 'Welcome email sent': { checkbox: true } } }]); assert.ok(closed > 0);
for (const name of ['win.example', '<b>Asha</b>', 'http://x.example hello', '123']) { await joins({ email: `new.two${++ip}@gmail.com`, name }); const t = un(sent[5].split('--findable\r\n')[1].split('\r\n\r\n')[1]); assert.ok(t.startsWith('Hi,'), name); assert.ok(!t.includes('example')); } // a stranger's words never go out in our email
refuse = 'RCPT'; [status] = await joins({ email: 'new.three@gmail.com' }); assert.equal(status, 200); assert.ok(!calls.some(c => c.how === 'PATCH')); assert.match(errors.at(-1), /Gmail said 550/); assert.ok(!errors.join().includes('asharao')); refuse = ''; // refused: still joined, not marked as sent, no address in the log
list = [row('new.four@gmail.com')]; sent = []; await post({ ...good, email: 'new.four@gmail.com' }); assert.equal(sent.length, 0); // joining twice: one email
list = Array.from({ length: 400 }, (_, i) => ({ ...row(`p${i}@example.com`), created_time: new Date().toISOString() })); await joins({ email: 'new.five@gmail.com' }); assert.equal(sent.length, 0); assert.ok(added()); // past the day's limit: saved, no email
list[0].created_time = '2026-12-27T00:00:00.000Z'; await joins({ email: 'new.six@gmail.com' }); assert.equal(sent.length, 7); list = [];
sent = []; answers = [[500, { code: 'x' }], [200, { id: ID, properties: {} }]]; await post({ ...good, email: 'new.seven@gmail.com' }); assert.equal(sent.length, 0); // can't tell if they're new: no email

// Leaving: from our page or from Gmail's button (no origin). Opening the link does nothing. Joining again starts the emails again.
const leave = async (id, method = 'POST') => { calls = []; return (await serve(new Request('http://x/?leave=' + encodeURIComponent(id), { method, headers: { 'x-forwarded-for': `10.1.0.${++ip}` } }))).status; };
assert.equal(await leave(ID), 200); assert.deepEqual([calls.length, calls[0].how, calls[0].url.slice(-36), calls[0].body], [1, 'PATCH', ID, { properties: { Status: { status: { name: 'Stopped' } } } }]);
for (const id of ['', 'r1', '../users', ID + '/x']) { assert.equal(await leave(id), 400, id); assert.equal(calls.length, 0); }
await leave(ID, 'GET'); assert.ok(!calls.some(c => c.how === 'PATCH'));
list = [{ ...row('left@outlook.com', { Status: { type: 'status', status: { name: 'Stopped' } } }), id: ID }]; sent = []; await post({ ...good, email: 'left@outlook.com' }); assert.equal(calls[1].body.properties.Status.status.name, 'New'); assert.equal(sent.length, 7);

// The email failed the first time: joining again sends it, once, to the address on the list. Not while the first is still on its way, and not if it went.
const missed = (went, minutes) => ({ ...row('asha.rk@gmail.com', { 'Welcome email sent': { type: 'checkbox', checkbox: went } }), id: ID, created_time: new Date(Date.now() - minutes * 60_000).toISOString() });
for (const [went, minutes, lines] of [[false, 10, 7], [true, 10, 0], [false, 1, 0]]) { list = [missed(went, minutes)]; sent = []; await post({ name: 'Asha', email: 'ashark@gmail.com' }); assert.equal(sent.length, lines, `${went} ${minutes}`); if (lines) assert.equal(sent[3], 'RCPT TO:<asha.rk@gmail.com>\r\n'); }
list = [missed(false, 10)]; sent = []; await Promise.all([post({ name: 'Asha', email: 'ashark@gmail.com' }), post({ name: 'Asha', email: 'ashark@gmail.com', test: 'iPhone' })]); assert.equal(sent.length, 7); // tapped twice: one email
console.log('waitlist: all passed');
