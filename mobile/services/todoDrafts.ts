/**
 * A new task is on screen before the server has answered, under an id made up on the phone.
 *
 * ⚠️ THE SERVER NEVER HEARS THAT ID. Ticking a task in its first seconds used to send it, so
 * the answer was "To-do not found", and putting a failed edit back left the made-up copy
 * beside the real one (owner report, 2027-01-01). Now whatever is done to a new task waits
 * here for its real id, and both ids count as the same row.
 */
const waiting = new Map<string, Promise<string>>();
const real = new Map<string, string>();
const draft = new Map<string, string>();

/** The task shown as `id` is being created. Call it before awaiting `created` yourself. */
export function landsAs(id: string, created: Promise<{ id: string }>): void {
  const landed = created.then(t => {
    real.set(id, t.id);
    draft.set(t.id, id);
    return t.id;
  });
  landed.catch(() => {});   // whoever created it reports the failure
  waiting.set(id, landed);
}

/** The id to send. Fails if the task could not be created, and then there is nothing to change. */
export const serverId = async (id: string): Promise<string> => waiting.get(id) ?? id;
/** The real id if it is known by now. */
export const idNow = (id: string): string => real.get(id) ?? id;
/** The same for a task before and after the server answered, so its row is never rebuilt. */
export const rowOf = (id: string): string => draft.get(id) ?? id;
