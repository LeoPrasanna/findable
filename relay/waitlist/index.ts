// Saves one waitlist sign-up as a row in Notion, and says how many people are waiting.
// It exists because site/join is a public page and cannot hold the Notion key.
// Deployed to Supabase, not with the site. Setup: docs/WAITLIST_SETUP.md
const SITE = 'https://leoprasanna.github.io';
const TABLE = '44327e47-76e1-8119-9663-000b6d332109'; // useless without the key
const SAVES = ['Recipes', 'Workouts', 'Travel', 'Work and learning', 'Something else']; // the last one left the page for a box to type in; a page opened before that can still send it
const TEST = ['iPhone', 'Android', 'No thanks']; // the page no longer asks for this, a phone, a place or a wish; they still work if it does again
const PRO = ['₹100', '$5'];

const reply = (status: number, body: unknown, more = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': SITE, vary: 'origin', ...more } });

async function notion(path: string, body: unknown): Promise<any> {
  for (let again = true; ; again = false) {
    const r = await fetch('https://api.notion.com/v1/' + path, {
      method: 'POST',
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

// ponytail: reads the whole list once a minute at most. Past a few thousand people, remember it for longer.
let counted = { n: 0, at: 0 };
async function count() {
  if (Date.now() - counted.at < 60_000) return counted.n;
  const emails = new Set<string>();
  for (let cursor: string | undefined, page = 0; page < 100; page++) {
    const r = await notion(`data_sources/${TABLE}/query?filter_properties=Email`, { page_size: 100, ...(cursor && { start_cursor: cursor }) });
    for (const row of r.results) { const e = row.properties?.Email?.email; if (e) emails.add(e.toLowerCase()); }
    if (!r.has_more) break;
    cursor = r.next_cursor;
  }
  counted = { n: emails.size, at: Date.now() };
  return counted.n;
}

async function join(raw: string) {
  const form = new URLSearchParams(raw), get = (k: string) => (form.get(k) ?? '').trim();
  if (get('website')) return reply(200, { ok: true }); // only a bot fills in the hidden field
  const name = get('name'), email = get('email'), phone = get('phone'), test = get('test'), pro = get('pro'), want = get('want'), other = get('other'), place = get('place');
  const saves = [...new Set(form.getAll('saves'))].filter(Boolean); // as many as they like
  if (!name || name.length > 60) return reply(400, { say: 'Please check your first name.' });
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { say: 'Please check your email address.' });
  if (phone && !/^\+?[\d\s().-]{6,24}$/.test(phone)) return reply(400, { say: 'Please check your phone number, or leave it empty.' });
  if (want.length > 1000 || place.length > 100 || other.length > 60) return reply(400, { say: 'One of your answers is too long.' });
  if (saves.some(s => !SAVES.includes(s)) || (test && !TEST.includes(test)) || (pro && !PRO.includes(pro))) return reply(400, { say: 'Please pick one of the choices shown.' });
  const from = /^[a-z]{1,20}(-[a-z]{1,20})?$/.test(get('from')) ? get('from') : 'general';
  const text = (s: string) => [{ text: { content: s } }];
  await notion('pages', {
    parent: { type: 'data_source_id', data_source_id: TABLE },
    properties: {
      Name: { title: text(name) }, Email: { email }, 'Came from': { rich_text: text(from) },
      ...(saves.length > 0 && { 'Saves most': { multi_select: saves.map(name => ({ name })) } }),
      ...(other && { 'Also saves': { rich_text: text(other) } }),
      ...(want && { 'Wants from the app': { rich_text: text(want) } }),
      ...(place && { 'City and country': { rich_text: text(place) } }),
      ...(test && { 'Wants to test': { select: { name: test } } }),
      ...(pro && { 'Would pay': { select: { name: pro } } }),
      ...(phone && { Phone: { phone_number: phone } }),
    },
  });
  counted.at = 0; // so the person who just joined is in the number they see next
  return reply(200, { ok: true });
}

Deno.serve(async req => {
  try {
    if (!Deno.env.get('NOTION_TOKEN')) throw new Error('NOTION_TOKEN is not set');
    if (req.method === 'GET') return reply(200, { n: await count() }, { 'cache-control': 'public, max-age=60' });
    if (req.method !== 'POST') return reply(405, { say: 'Not allowed.' }, { allow: 'GET, POST' });
    if (req.headers.get('origin') !== SITE) return reply(403, { say: 'Please join from our website.' });
    if (tooMany((req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim())) return reply(429, { say: 'Too many tries from your network. Please wait ten minutes.' });
    const raw = await req.text();
    return raw.length > 12_000 ? reply(413, { say: 'One of your answers is too long.' }) : await join(raw);
  } catch (e) {
    console.error('waitlist:', (e as Error).message);
    return reply(502, { say: 'That didn’t save. Please try again in a minute.' });
  }
});
