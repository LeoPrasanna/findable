import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

/**
 * Preview pictures, kept on the phone.
 *
 * The server stores only a LINK to each picture, and Instagram's stop working after
 * about five days. The first time a tile shows one, a copy is saved here, so that save
 * keeps its picture without asking anyone again. Nothing is uploaded.
 *
 * ⚠️ THE CACHE FOLDER, NOT DOCUMENTS. Documents is copied into the person's iCloud or
 * Google backup, and up to 1,000 pictures do not belong there. The price is that the
 * phone may clear this folder when it runs short of space; the tile then falls back to
 * the link, and to services/thumbRefresh.ts if the link is dead.
 *
 * Every function here is safe to call blind: a failure means "no copy", never an error.
 *
 * ponytail: a save deleted on another device leaves its picture behind until sign-out.
 * Compare against the library index if that ever adds up to real space.
 */

/** Only links that expire. YouTube's never do, so copying those would just use space. */
const EXPIRES = /^https:\/\/[^/]+\.(cdninstagram\.com|fbcdn\.net|licdn\.com)\//;

/** Reel ids with a picture on disk. Read once, so a grid costs one folder listing. */
let kept: Set<string> | null = null;
const saving = new Set<string>();
/** Bumped on sign-out, so a download still running cannot land in the next account. */
let session = 0;

const folder = () => new Directory(Paths.cache, 'thumbs');
const picture = (id: string) => new File(folder(), `${id}.jpg`);

function onDisk(): Set<string> {
  if (kept) return kept;
  kept = new Set();
  if (Platform.OS === 'web') return kept;
  try {
    folder().create({ idempotent: true, intermediates: true });
    for (const f of folder().list()) {
      if (f.name.endsWith('.jpg')) kept.add(f.name.slice(0, -4));
      else f.delete();                       // a download the app was closed in the middle of
    }
  } catch { /* no folder, no copies */ }
  return kept;
}

/** The copy on this phone, or null. */
export function localThumb(id: string): string | null {
  return onDisk().has(id) ? picture(id).uri : null;
}

/** Save a copy of a picture that has just loaded, so the link is known to work. */
export async function keepThumb(id: string, url: string): Promise<void> {
  if (Platform.OS === 'web' || !EXPIRES.test(url) || onDisk().has(id) || saving.has(id)) return;
  saving.add(id);
  const mine = session;
  // Android writes straight into the target, so a dropped connection leaves half a
  // picture. It only gets its real name once it is whole.
  const part = new File(folder(), `${id}.part`);
  try {
    await File.downloadFileAsync(url, part, { idempotent: true });
    if (mine !== session) throw new Error('signed out');
    part.moveSync(picture(id));
    onDisk().add(id);
  } catch {
    try { part.delete(); } catch { /* never created */ }
  } finally {
    if (mine === session) saving.delete(id);
  }
}

/** The save was deleted, or its copy would not open. */
export function dropThumb(id: string): void {
  if (!onDisk().delete(id)) return;
  try { picture(id).delete(); } catch { /* already gone */ }
}

/** Sign-out: the next person on this phone must not inherit these. */
export function clearThumbs(): void {
  session++;
  kept = null;
  saving.clear();
  if (Platform.OS === 'web') return;
  try { folder().delete(); } catch { /* never created */ }
}
