// Type-only: this module must stay importable by plain Node for its test —
// a value import of ./api would drag in React Native and fail to resolve.
import type { Todo, TodoStats } from './api';

/**
 * Reconcile a fresh server list with the two things the client knows and the
 * server doesn't yet.
 *
 * The to-do screen defers deletes for a grace period and lets the user take one
 * back. That leaves two facts the server has no idea about:
 *
 *   dropId    a row the user deleted moments ago. The DELETE has not been sent
 *             (that is the whole point of the grace window), so the server still
 *             returns it — and without this it would flicker back into the list.
 *
 *   restored  rows the user brought back with Undo. `listTodos` is called with
 *             the user's `showCompleted` preference, so a COMPLETED task with
 *             completed items hidden is legitimately absent from the response.
 *             Undo put it on screen; every later refetch took it away again.
 *             That is the bug this exists to close.
 *
 *   shown     what is on screen, passed when the user has already changed something
 *             during this visit. Tasks they just ticked stay (a second tap is the undo)
 *             and nothing moves under their thumb. A pull leaves it out.
 *
 * The first two are mirrors: one holds a row OUT, the other holds a row IN. Keeping
 * them in one pure function is what makes them testable — see todoMerge.test.ts,
 * which encodes the exact reported repro.
 */
export function mergeTodoList(
  serverItems: Todo[],
  opts: { dropId?: string | null; restored?: ReadonlyMap<string, Todo>; shown?: Todo[] } = {},
): Todo[] {
  const { dropId, restored, shown } = opts;

  let items = dropId ? serverItems.filter(t => t.id !== dropId) : serverItems.slice();

  if (restored && restored.size > 0) {
    const present = new Set(items.map(t => t.id));
    for (const [id, todo] of restored) {
      // A restored row that the server DID return needs nothing — the server's
      // copy is fresher than the snapshot we held.
      if (!present.has(id)) items.push(todo);
    }
  }

  if (shown) {
    const present = new Set(items.map(t => t.id));
    items.push(...shown.filter(t => t.completed && !present.has(t.id)));
    const place = new Map(shown.map((t, i) => [t.id, i]));
    const at = (t: Todo) => place.get(t.id) ?? shown.length;   // anything new goes last
    items.sort((a, b) => at(a) - at(b));
  }

  return items;
}

/** The list as this phone last showed it. See services/todoCache.ts. */
export interface HeldSlate {
  user: string;
  /** The local day it was held, "YYYY-MM-DD". */
  day: string;
  /** Whether finished tasks were being shown at the time. */
  all: boolean;
  items: Todo[];
  stats: TodoStats;
}

/**
 * What to paint from a held list, before the server has answered.
 *
 * Two things in it go stale without the server's help: tasks ticked last time stay on
 * screen only until the next open, and "done today" belongs to the day it was counted.
 */
export function reopenSlate(h: HeldSlate, today: string): Pick<HeldSlate, 'items' | 'stats'> {
  return {
    items: h.all ? h.items : h.items.filter(t => !t.completed),
    stats: h.day === today || h.stats.completed_today === null
      ? h.stats
      : { ...h.stats, completed_today: 0 },
  };
}

/**
 * Tells a list request whether a write overtook it.
 *
 * ⚠️ NEEDED ONCE THE LIST SHOWS INSTANTLY. The old full-screen loader also stopped
 * anyone touching the list while a fetch was running. Now a task can be ticked with the
 * fetch still out, and its answer, read before the tick, would untick it.
 */
export function writeGuard() {
  let seq = 0;
  let open = 0;
  let waiting: (() => void)[] = [];
  return {
    begin() { seq++; open++; },
    end() {
      if (--open > 0) return;
      waiting.forEach(go => go());
      waiting = [];
    },
    /** Resolves once no write is on its way. */
    async settled() { while (open) await new Promise<void>(go => { waiting.push(go); }); },
    mark: () => seq,
    /** Take the mark after settled(): true if nothing was written since. */
    fresh: (mark: number) => mark === seq,
  };
}
