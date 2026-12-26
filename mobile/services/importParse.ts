import { unzipSync } from 'fflate';

/**
 * Reads a platform's own "download your data" file and pulls out the saved posts.
 *
 * ⚠️ RUNS ON THE PHONE, AND THAT IS THE PRIVACY PROMISE THE GUIDE MAKES. These
 * exports can hold messages, searches and contacts. Only the files named in WANTED
 * are even unzipped, and only links, captions and save dates leave this module.
 *
 * Any platform's file works from any guide: the content decides, not the caller.
 *
 * Shapes, and how sure we are of each (checked 2026-12-25 against open-source
 * parsers; none against an export from this app's own users yet):
 *   instagram, threads  two JSON shapes each, both covered by the walker below
 *   youtube             Google Takeout CSV: video id, date. No titles.
 *   tiktok              user_data*.json → FavoriteVideoList [{ Date, Link }]
 *   linkedin            Saved Items.csv: link, date. Date order is a single source.
 *   facebook            your_saved_items.json, walked; many entries carry no link
 */
export type ImportPlatform = 'instagram' | 'youtube' | 'linkedin' | 'tiktok' | 'facebook' | 'threads';

export interface ImportItem {
  url: string;
  text?: string;
  uploader?: string;
  /** Unix seconds. */
  saved_at?: number;
}

export interface ParsedExport {
  /** Newest first, so a nearly-full library keeps the most recent saves. */
  items: ImportItem[];
  counts: Partial<Record<ImportPlatform, number>>;
  problem?: 'wrong-format' | 'nothing-saved' | 'unreadable';
}

const WANTED = /(saved_posts|saved_threads|your_saved_items|user_data)[^/]*\.json$|saved[ _]items[^/]*\.csv$|youtube[^/]*\/.*\.csv$|-videos[^/]*\.csv$/i;
/** The same saves in the format we can't read. HTML is Meta's default, TXT is TikTok's. */
const WRONG_FORMAT = /(saved_posts|saved_threads|your_saved_items|start_here|index)[^/]*\.html$|(favou?rite|user_data)[^/]*\.txt$/i;

const YOUTUBE = /^https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:shorts\/|watch\?(?:\S*&)?v=)|youtu\.be\/)([\w-]{11})/i;
const TIKTOK = /^https?:\/\/(?:[\w-]+\.)?tiktokv?\.com\/\S*?(?:video|photo)\/(\d+)/i;
const POSTS: [ImportPlatform, RegExp][] = [
  ['instagram', /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/[\w-]+/i],
  ['threads', /^https?:\/\/(?:www\.)?threads\.(?:net|com)\/(?:t|@[\w.]+\/post)\/[\w-]+/i],
  ['linkedin', /^https?:\/\/(?:(?:[\w-]+\.)?linkedin\.com\/(?:feed\/update|posts|pulse)\/|lnkd\.in\/)\S+/i],
  ['facebook', /^https?:\/\/(?:fb\.watch\/\S+|(?:[\w-]+\.)?facebook\.com\/(?:\S*\/)?(?:posts|videos|reel|share|watch|photo|story\.php|permalink\.php)\b\S*)/i],
];

/** A link to one POST, in the form the server stores, or null for profiles, jobs, other sites. */
function postLink(raw: string): [ImportPlatform, string] | null {
  const url = raw.trim();
  // Same canonical form normalize_url gives a shared Short, so the two dedupe.
  // YouTube forwards /shorts/<id> to /watch for an ordinary video.
  const yt = YOUTUBE.exec(url);
  if (yt) return ['youtube', `https://www.youtube.com/shorts/${yt[1]}`];
  // Exports link to tiktokv.com, a host the server rightly does not fetch.
  const tt = TIKTOK.exec(url);
  if (tt) return ['tiktok', `https://www.tiktok.com/@/video/${tt[1]}`];
  for (const [platform, pattern] of POSTS) if (pattern.test(url)) return [platform, url];
  return null;
}

/** Meta writes UTF-8 bytes as if each were a character ("cafÃ©"). Undo it, or leave it be. */
function unmangle(s: string): string {
  try { return decodeURIComponent(escape(s)); } catch { return s; }
}

/** "2024-01-05 12:34:56", "2024-01-05T12:34:56+00:00", or day-first "5/1/24, 12:34 PM". */
export function parseDate(s: string): number | undefined {
  const iso = /(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/.exec(s);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0)) / 1000;
  const m = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})(?:,?\s+(\d{1,2}):(\d\d)(?::\d\d)?\s*([AP]M)?)?/i.exec(s);
  if (!m) return undefined;
  let [day, month] = [+m[1], +m[2]];
  if (month > 12) [day, month] = [month, day];
  const year = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  const hour = (+(m[4] ?? 0) % (m[6] ? 12 : 24)) + (/pm/i.test(m[6] ?? '') ? 12 : 0);
  return Date.UTC(year, month - 1, day, hour, +(m[5] ?? 0)) / 1000;
}

type Found = [ImportPlatform, ImportItem];

/**
 * One saved entry from a Meta export, whatever its nesting: the first link to a post,
 * the first timestamp, and the caption and username where the export has them.
 *
 * ⚠️ Walks rather than reading fixed paths because Meta reshapes these files without
 * notice (two Instagram shapes are live at once). "Caption" and "Username" are
 * translated in non-English accounts; those saves simply arrive without them.
 */
function readEntry(entry: any): Found | null {
  let link: [ImportPlatform, string] | null = null;
  const item: ImportItem = { url: '' };
  const visit = (node: any) => {
    if (typeof node === 'string') { link ??= postLink(node); return; }
    if (!node || typeof node !== 'object') return;
    if (!item.saved_at && typeof node.timestamp === 'number' && node.timestamp > 0) item.saved_at = node.timestamp;
    if (typeof node.value === 'string' && node.value) {
      if (node.label === 'Caption') item.text ??= unmangle(node.value);
      if (node.label === 'Username') item.uploader ??= unmangle(node.value);
    }
    if (typeof node.external_context?.name === 'string') item.text ??= unmangle(node.external_context.name);
    Object.values(node).forEach(visit);
  };
  visit(entry);
  // The older shape puts the account name in `title`; Facebook puts a sentence there.
  if (entry?.string_map_data || entry?.string_list_data) item.uploader ??= unmangle(entry.title || '') || undefined;
  if (!link) return null;
  item.url = link[1];
  return [link[0], item];
}

function readJson(json: any): Found[] {
  const favourites = findKey(json, 'FavoriteVideoList');
  const list: any[] = Array.isArray(favourites) ? favourites
    : Array.isArray(json) ? json
    : Object.values(json ?? {}).filter(Array.isArray).flat();
  if (!Array.isArray(favourites)) return list.map(readEntry).filter((f): f is Found => !!f);
  return list.flatMap((v): Found[] => {
    const link = postLink(String(v?.Link ?? v?.link ?? ''));
    return link ? [[link[0], { url: link[1], saved_at: parseDate(String(v.Date ?? v.date ?? '')) }]] : [];
  });
}

function findKey(node: any, key: string): unknown {
  if (!node || typeof node !== 'object') return undefined;
  if (key in node) return node[key];
  for (const child of Object.values(node)) {
    const hit = findKey(child, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** YouTube rows are `id,date`; LinkedIn rows are `link,date`. Headers match neither. */
function readCsv(text: string): Found[] {
  return text.split(/\r?\n/).flatMap((line): Found[] => {
    const yt = /^"?([\w-]{11})"?,\s*"?(\d{4}-\d\d-\d\d[^",]*)/.exec(line);
    if (yt) return [['youtube', { url: `https://www.youtube.com/shorts/${yt[1]}`, saved_at: parseDate(yt[2]) }]];
    const raw = /https?:\/\/[^\s",]+/.exec(line);
    const link = raw && postLink(raw[0]);
    return link ? [[link[0], { url: link[1], saved_at: parseDate(line.replace(raw[0], '')) }]] : [];
  });
}

export function readExport(bytes: Uint8Array): ParsedExport {
  const fail = (problem: ParsedExport['problem']): ParsedExport => ({ items: [], counts: {}, problem });
  let files: Uint8Array[] = [bytes];
  let wrongFormat = false;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {          // "PK": a zip
    try {
      files = Object.values(unzipSync(bytes, {
        filter: f => { wrongFormat ||= WRONG_FORMAT.test(f.name); return WANTED.test(f.name); },
      }));
    } catch { return fail('unreadable'); }
  }

  const found: Found[] = [];
  let unreadable = false;
  for (const file of files) {
    // Judged by content, never by name: Android hands over picked files as "msf:62".
    const text = new TextDecoder().decode(file).replace(/^\uFEFF/, '').trimStart();
    if (text[0] === '<') { wrongFormat = true; continue; }
    if (text[0] !== '{' && text[0] !== '[') { found.push(...readCsv(text)); continue; }
    try { found.push(...readJson(JSON.parse(text))); } catch { unreadable = true; }
  }

  const unique = new Map<string, Found>();
  for (const f of found) if (!unique.has(f[1].url)) unique.set(f[1].url, f);
  if (!unique.size) return fail(wrongFormat ? 'wrong-format' : unreadable ? 'unreadable' : 'nothing-saved');

  const counts: ParsedExport['counts'] = {};
  for (const [platform] of unique.values()) counts[platform] = (counts[platform] ?? 0) + 1;
  const items = [...unique.values()].map(([, i]) => ({
    ...i,
    // The server's caps. One long caption must not fail the other 99 in its batch.
    text: i.text?.slice(0, 5000), uploader: i.uploader?.slice(0, 200),
  })).sort((a, b) => (b.saved_at ?? 0) - (a.saved_at ?? 0));
  return { items, counts };
}

/** How many saves to offer, smallest first, and which one to suggest.
 *  `best` leaves `keepFree` spaces, so the next reel they share still fits. */
export function importChoices(fresh: number, room: number | null, keepFree: number) {
  const space = room ?? Infinity;
  const most = Math.min(fresh, space);
  const best = Math.max(0, Math.min(most, space - keepFree));
  // Smaller steps when space is tight, or the only offer would be to fill the library.
  const steps = most > 50 ? [50, 100] : best < most ? [10, 25] : [];
  const options = [...new Set([...steps, best, most])]
    .filter(n => n > 0 && n <= most).sort((a, b) => a - b);
  // Too little room to keep any free: suggest the smallest amount instead.
  return { options, best: best || options[0] || 0 };
}
