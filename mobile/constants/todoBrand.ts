/**
 * Names and copy for the to-do feature, in ONE place. Nothing else hardcodes
 * them — renaming anything here changes every surface at once.
 */

/** The home screen calls it one steady thing. A name that rolled on the home
 *  screen too would just read as noise next to the user's actual saves. */
export const TODO_LANDING_TITLE = 'Things on your slate';

/** Reel-detail button copy, kept in the same "slate" language as the home row. */
export const TODO_ADD_LABEL = 'Add to your slate';
export const TODO_ADDED_LABEL = 'On your slate';

/**
 * The list screen's title: one of these a day, standing still. They used to roll
 * past, which the owner found distracting (2026-12-26).
 *
 * Keep them short enough not to wrap on a narrow phone.
 */
export interface TodoRollName {
  name: string;
  emoji: string;
}

export const TODO_ROLL_NAMES: readonly TodoRollName[] = [
  { name: 'Order of the Day', emoji: '🗓️' },
  { name: 'Checklist', emoji: '✅' },
  { name: 'Docket', emoji: '📜' },
  { name: 'Catalogue', emoji: '📚' },
  { name: 'List of Items', emoji: '🧾' },
  { name: 'Schedule of Operation', emoji: '⚙️' },
  { name: 'Order of Events', emoji: '🎞️' },
  { name: 'Synopsis', emoji: '📝' },
  { name: 'Playbill', emoji: '🎭' },
  { name: 'Listicle', emoji: '🔟' },
  { name: 'Almanac', emoji: '🌙' },
  { name: 'Program of Entertainment', emoji: '🎪' },
  { name: 'Worksheet', emoji: '📄' },
  { name: 'Things as They Happened', emoji: '⏳' },
  { name: 'Own Lexicon', emoji: '📖' },
  { name: 'To-do List', emoji: '📃' },
  { name: 'Digest', emoji: '🍵' },
  { name: 'Planner', emoji: '📆' },
  { name: 'Log Book', emoji: '📔' },
  { name: 'Roadmap', emoji: '🗺️' },
  { name: 'Prospectus', emoji: '📈' },
];

/**
 * One a day, standing still at the foot of the list. Short, famous, attributed —
 * widely circulated aphorisms, quoted in full with the commonly cited credit.
 *
 * Do not shorten an over-long entry by paraphrasing it: a trimmed quote with the
 * original name still attached is a misquote. Pick a shorter one.
 */
export const TODO_QUOTES = [
  '"Well done is better than well said." — Franklin',
  '"Lost time is never found again." — Franklin',
  '"You may delay, but time will not." — Franklin',
  '"It always seems impossible until it\'s done." — Mandela',
  '"A goal without a plan is just a wish." — Saint-Exupéry',
  '"The secret of getting ahead is getting started." — Twain',
  '"Action is the foundational key to all success." — Picasso',
  '"The best way out is always through." — Frost',
  '"Well begun is half done." — Aristotle',
  '"Start where you are." — Arthur Ashe',
];
