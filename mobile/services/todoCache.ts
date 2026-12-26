import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, todoWrites, Todo, TodoListResponse, TodoStats } from './api';
import { HeldSlate, reopenSlate } from './todoMerge';
import { todayISO } from './todoDates';

/**
 * The Slate, kept on the phone, so opening it never waits for the server.
 *
 * Even awake the server takes about half a second to answer, and close to a minute when
 * it has gone to sleep. The screen paints this copy at once and refreshes behind it.
 *
 * ⚠️ ON DISK, unlike libraryIndex and usageCache. This is a short list of the person's
 * own words that they are opening to act on, so a copy that is a day old still beats a
 * loader, and the refresh corrects it moments later. Cleared at sign-out.
 */
const KEY = 'savehere.slate.v1';

let user: string | null = null;
let held: HeldSlate | null = null;
let reading: Promise<void> = Promise.resolve();

/** Called as soon as we know who is signed in, long before anyone can tap Slate. */
export function openSlate(id: string): void {
  if (user === id) return;
  user = id;
  held = null;
  reading = AsyncStorage.getItem(KEY)
    .then(raw => {
      const h: HeldSlate | null = raw ? JSON.parse(raw) : null;
      if (user !== id || held || h?.user !== id || !Array.isArray(h.items) || !h.stats) return;
      // A draft is a task the server never confirmed. After a restart nobody is waiting on it.
      held = { ...h, items: h.items.filter(t => !t.id.startsWith('draft-')) };
    })
    .catch(() => {});
}

/** The copy to paint now, or null if this phone has never had one. */
export const heldSlate = () => (held ? reopenSlate(held, todayISO()) : null);

/** Resolves once the disk has been read. Only matters when a reminder opens the app on Slate. */
export const slateRead = () => reading;

export function holdSlate(all: boolean, items: Todo[], stats: TodoStats): void {
  if (!user) return;
  held = { user, day: todayISO(), all, items, stats };
  AsyncStorage.setItem(KEY, JSON.stringify(held)).catch(() => {});
}

/** The list from the server, never one that a write has already overtaken. */
export async function fetchSlate(all: boolean): Promise<TodoListResponse> {
  for (;;) {
    await todoWrites.settled();
    const mark = todoWrites.mark();
    // The device's own date decides what "today" means for the goal.
    const d = await api.listTodos(all, todayISO());
    if (todoWrites.fresh(mark)) return d;
  }
}

/** Home asks for the same list for its counters, so keep it: Slate is then ready before it is tapped. */
export async function warmSlate(): Promise<TodoStats> {
  const mine = user;
  const d = await fetchSlate(false);
  // Someone who shows finished tasks would see them vanish and come back.
  if (mine === user && !held?.all) holdSlate(false, d.items, d.stats);
  return d.stats;
}

/** Sign-out: the next person on this phone must not see this list. */
export function clearSlate(): void {
  user = null;
  held = null;
  AsyncStorage.removeItem(KEY).catch(() => {});
}
