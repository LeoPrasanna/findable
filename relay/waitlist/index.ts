// Saves one waitlist sign-up as a row in Notion, and says how many people are waiting.
// It exists because site/join is a public page and cannot hold the Notion key.
// Also sends each new person one welcome email from our Gmail (mail.ts), and takes people off the list.
// Deployed to Supabase, not with the site. Setup: docs/WAITLIST_SETUP.md
import { letter, send } from './mail.ts';
const SITES = ['https://findablesaves.com', 'https://leoprasanna.github.io']; // the old one sends people on to the new one
const TABLE = '44327e47-76e1-8119-9663-000b6d332109'; // useless without the key
const SAVES = ['Recipes', 'Workouts', 'Travel', 'Work and learning', 'Something else']; // the last one left the page for a box to type in; a page opened before that can still send it
const TEST = ['iPhone', 'Android', 'No thanks'];
const PRO = ['₹100', '€5', '$5'];
const A_DAY = 400; // welcome emails. Gmail stops a personal account at about 500 a day, and the rest is for writing to people ourselves
// Any address that can get email is welcome: college, work, own domain (owner's choice, 2026-12-31). These two kinds also get email, but never reach the person.
const MISSPELLED = 'bmail fmail gail gamil ggmail gmaail gmai gmaiil gmaol gmil gmmail gmqil gmsil gmzil gnail gimail hmail hotmai hotmali hotmil htmail ciloud iccloud iclod iclou icluod iicloud iloud ooutlook oulook oultook outloko outloo outlookk outloook outolok outook outtlook ouutlook uotlook utlook'.split(' ').map(n => n + '.com');
// ponytail: only the best-known throwaway inboxes. New ones appear every week; the confirmation email is what catches those.
const NOT_THEIRS = new Set([...MISSPELLED, ...'gmail.net outlook.co outlook.cm outlook.net icloud.co icloud.cm mailinator.com yopmail.com guerrillamail.com sharklasers.com grr.la maildrop.cc getnada.com dispostable.com mail.tm temp-mail.org tempmail.com trashmail.com 10minutemail.com'.split(' ')]);

// Any page may read an answer: the most it says is how many have joined. Only our own pages may send a sign-up, checked at the bottom.
const reply = (status: number, body: unknown, more = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', ...more } });

async function notion(path: string, body: unknown, method = 'POST'): Promise<any> {
  for (let again = true; ; again = false) {
    const r = await fetch('https://api.notion.com/v1/' + path, {
      method,
      headers: { authorization: `Bearer ${Deno.env.get('NOTION_TOKEN')}`, 'notion-version': '2026-03-11', 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return r.json();
    const { code } = await r.json().catch(() => ({ code: 'unreadable' }));
    // Never log the message or the row: they can hold someone's details.
    if (again && (r.status === 429 || r.status === 529)) { await new Promise(go => setTimeout(go, Math.min(Number(r.headers.get('retry-after')) || 1, 3) * 1000)); continue; }
    throw new Error(`Notion ${r.status} ${code}`);
  }
}

// ponytail: per-copy memory, so a determined flood gets past it. If one ever comes, add a captcha.
const recent = new Map<string, number[]>();
function tooMany(who: string) {
  const now = Date.now(), times = (recent.get(who) ?? []).filter(t => now - t < 600_000);
  if (recent.size > 5000) recent.clear();
  recent.set(who, [...times, now]);
  return times.length >= 20; // one mobile network can put many people behind one address
}

// The same inbox however it is typed: capitals and +tags, and the dots Gmail ignores. Same rule as normalize_email in backend/app/entitlements.py.
function inbox(email: string) {
  let [name, at] = email.toLowerCase().split('@');
  name = name.split('+')[0];
  if (at === 'gmail.com' || at === 'googlemail.com') { name = name.replaceAll('.', ''); at = 'gmail.com'; }
  return `${name}@${at}`;
}

async function getsMail(at: string) {
  if (NOT_THEIRS.has(at)) return false;
  try { return (await Deno.resolveDns(at, 'MX', { signal: AbortSignal.timeout(3000) })).some(m => m.exchange.length > 1); } // "." means "we take no email"
  catch (e) {
    if (e instanceof Deno.errors.NotFound) return false;
    console.error('waitlist: could not check an email domain:', (e as Error).name); // our problem, not theirs: let them in
    return true;
  }
}

async function* rows(which = '') {
  for (let cursor: string | undefined, page = 0; page < 100; page++) {
    const r = await notion(`data_sources/${TABLE}/query${which}`, { page_size: 100, ...(cursor && { start_cursor: cursor }) });
    yield* r.results.filter((row: any) => row.properties?.Email?.email);
    if (!r.has_more) return;
    cursor = r.next_cursor;
  }
}

// ponytail: reads the whole list once a minute at most. Past a few thousand people, remember it for longer.
let counted = { n: 0, at: 0 };
async function count() {
  if (Date.now() - counted.at < 60_000) return counted.n;
  const people = new Set<string>();
  for await (const row of rows('?filter_properties=Email')) people.add(inbox(row.properties.Email.email));
  counted = { n: people.size, at: Date.now() };
  return counted.n;
}

// ponytail: reads the list on every sign-up, one request per 100 people. Past a thousand, look for a filter (Notion doesn't document one for emails).
// Two sign-ups in the same instant could both get through; the number still counts them once.
// A new row can take a moment to show up in Notion's list, and the page's testing buttons come right after joining. So remember who just joined.
const just = new Map<string, { row: any; at: number }>();
function remember(who: string, row: any) {
  if (just.size > 500) just.clear();
  if (row.properties) just.set(who, { row, at: Date.now() });
}
async function already(who: string) {
  const seen = just.get(who);
  if (seen && Date.now() - seen.at < 30_000) return { row: seen.row, today: 0 };
  let today = 0;
  for await (const row of rows()) {
    if (inbox(row.properties.Email.email) === who) return { row, today: 0 };
    if (Date.now() - Date.parse(row.created_time) < 86_400_000) today++;
  }
  return { row: undefined, today };
}

// After they have their answer: a slow or refused email never holds up or loses a sign-up. "Welcome email sent" stays empty in Notion if it didn't go.
if (!Deno.env.get('GMAIL_APP_PASSWORD')) console.error('waitlist: GMAIL_APP_PASSWORD is not set, so no welcome emails go out');
const busy = new Set<string>(); // the page's testing buttons send the form again while the email is still on its way
async function welcome(id: string, name: string, email: string) {
  const pass = Deno.env.get('GMAIL_APP_PASSWORD');
  if (!pass || !id || busy.has(id)) return;
  busy.add(id);
  const sending = send(email, letter(name, id), `${Deno.env.get('SUPABASE_URL')}/functions/v1/waitlist?leave=${id}`, pass)
    .then(() => notion(`pages/${id}`, { properties: { 'Welcome email sent': { checkbox: true } } }, 'PATCH'))
    .catch(e => { console.error('waitlist: welcome email:', e.message); })
    .finally(() => busy.delete(id));
  const later = (globalThis as any).EdgeRuntime;
  later ? later.waitUntil(sending) : await sending;
}

// From the link in the email, or from Gmail's own Unsubscribe button, which comes from Google's computers and not from our page.
async function stop(id: string) {
  if (!/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/.test(id)) return reply(400, { say: 'That link is broken. Please write to us.' });
  await notion(`pages/${id}`, { properties: { Status: { status: { name: 'Stopped' } } } }, 'PATCH');
  return reply(200, { ok: true });
}

// `mail` tells the page whether to say "check your inbox". It says nothing about the person, so it gives away nobody.
const youreIn = () => reply(200, { ok: true, mail: !!Deno.env.get('GMAIL_APP_PASSWORD') || undefined });

async function join(raw: string) {
  // The page doesn't ask for a phone or a wish now; they still work if it does again.
  const form = new URLSearchParams(raw), get = (k: string) => (form.get(k) ?? '').trim();
  if (get('website')) return reply(200, { ok: true }); // only a bot fills in the hidden field
  const name = get('name'), email = get('email').toLowerCase(), phone = get('phone'), test = get('test'), pro = get('pro'), want = get('want'), other = get('other'), place = get('place');
  const saves = [...new Set(form.getAll('saves'))].filter(Boolean); // as many as they like
  if (!name || name.length > 60) return reply(400, { say: 'Please check your first name.' });
  if (email.length > 200 || !/^[a-z0-9_][^\s@]*@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { say: 'Please check your email address.' });
  const who = inbox(email);
  if (who.endsWith('@gmail.com') && !/^[a-z0-9]{6,30}@/.test(who)) return reply(400, { say: 'Please check your email address.' }); // Gmail gives out nothing shorter
  if (!await getsMail(email.split('@')[1])) return reply(400, { say: 'We can’t email that address. Please check the spelling, or use your everyday email.' });
  if (phone && !/^\+?[\d\s().-]{6,24}$/.test(phone)) return reply(400, { say: 'Please check your phone number, or leave it empty.' });
  if (want.length > 1000 || place.length > 100 || other.length > 60) return reply(400, { say: 'One of your answers is too long.' });
  if (saves.some(s => !SAVES.includes(s)) || (test && !TEST.includes(test)) || (pro && !PRO.includes(pro))) return reply(400, { say: 'Please pick one of the choices shown.' });
  const from = /^[a-z]{1,20}(-[a-z]{1,20})?$/.test(get('from')) ? get('from') : 'general';
  const text = (s: string) => [{ text: { content: s } }];
  const properties = {
    Name: { title: text(name) }, Email: { email }, 'Came from': { rich_text: text(from) },
    ...(saves.length > 0 && { 'Saves most': { multi_select: saves.map(name => ({ name })) } }),
    ...(other && { 'Also saves': { rich_text: text(other) } }),
    ...(want && { 'Wants from the app': { rich_text: text(want) } }),
    ...(place && { 'City and country': { rich_text: text(place) } }),
    ...(test && { 'Wants to test': { select: { name: test } } }),
    ...(pro && { 'Would pay': { select: { name: pro } } }),
    ...(phone && { Phone: { phone_number: phone } }),
  };
  // One row per person. Joining again keeps what they said first and only fills in what was empty, such as a yes to Pro. A yes to testing also replaces a "No thanks".
  // They see the same "You're in" as everyone, so nobody can use this page to find out who has joined.
  const { row, today } = await already(who).catch(e => { console.error('waitlist: could not look for a repeat:', e.message); return { row: undefined, today: Infinity }; }); // a repeat is better than losing someone, but they don't get a second email
  if (row) {
    const empty = Object.entries(properties).filter(([k]) => { const p = row.properties[k], v = p?.[p.type]; return !v || v.length === 0 || (v.name === 'No thanks' && test !== v.name); });
    const back = row.properties.Status?.status?.name === 'Stopped'; // they left, and joined again
    if (back) empty.push(['Status', { status: { name: 'New' } } as any]);
    if (empty.length) remember(who, await notion(`pages/${row.id}`, { properties: Object.fromEntries(empty) }, 'PATCH'));
    const missed = row.properties['Welcome email sent']?.checkbox === false && Date.now() - Date.parse(row.created_time) > 120_000; // it failed the first time. Two minutes: not one that is still on its way
    if (back || missed) await welcome(row.id, name, row.properties.Email.email);
    return youreIn();
  }
  const made = await notion('pages', { parent: { type: 'data_source_id', data_source_id: TABLE }, properties });
  remember(who, made);
  counted.at = 0; // so the person who just joined is in the number they see next
  if (today < A_DAY) await welcome(made.id, name, email); else console.error('waitlist: no welcome email, too many today or the list was unreadable');
  return youreIn();
}

Deno.serve(async req => {
  try {
    if (!Deno.env.get('NOTION_TOKEN')) throw new Error('NOTION_TOKEN is not set');
    if (req.method === 'GET') return reply(200, { n: await count() }, { 'cache-control': 'public, max-age=60' });
    if (req.method !== 'POST') return reply(405, { say: 'Not allowed.' }, { allow: 'GET, POST' });
    const leave = new URL(req.url).searchParams.get('leave');
    if (leave === null && !SITES.includes(req.headers.get('origin') ?? '')) return reply(403, { say: 'Please join from our website.' });
    if (tooMany((req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim())) return reply(429, { say: 'Too many tries from your network. Please wait ten minutes.' });
    if (leave !== null) return await stop(leave);
    const raw = await req.text();
    return raw.length > 12_000 ? reply(413, { say: 'One of your answers is too long.' }) : await join(raw);
  } catch (e) {
    console.error('waitlist:', (e as Error).message);
    return reply(502, { say: 'That didn’t save. Please try again in a minute.' });
  }
});
