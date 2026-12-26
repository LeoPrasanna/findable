import { categoryMeta, colors, themed } from './theme';

export type Feature = { icon: string; color: string; title: string; desc: string; detail: string };

// Everything Findable can do — shown on the landing FAQ and the "What you can do"
// tab. themed(): every `color` resolves through the token layer, which inverts
// between schemes.
//
// ⚠️ `color` is now vestigial — the design system is achromatic and these are
// all the same ink tone. It stays as a key because a few call sites read it;
// the two entries that used to hardcode a hex (#5FC9BD, #FF8A5B) now go through
// the tokens, or they would have stayed teal and orange forever.
export const FEATURES: Feature[] = themed(() => [
  {
    icon: 'fitness',
    color: categoryMeta.fitness.color,
    title: 'Save a workout reel',
    desc: 'Recreate it as a guided plan.',
    detail: 'Save any gym or fitness reel, then tap "Build Workout". Findable turns it into a structured plan — exercises with sets, reps and rest timers. Tweak the numbers, then hit Start for a hands-free, step-by-step session with countdowns.',
  },
  {
    icon: 'cooking',
    color: categoryMeta.cooking.color,
    title: 'Save a cooking reel',
    desc: 'Turn it into a step-by-step recipe.',
    detail: 'Save a recipe reel and tap "Get Recipe". We pull out the ingredients and lay out numbered, cook-along steps you can tick off. If the video can’t be read, jot the gist into Notes and we’ll structure it into a recipe for you.',
  },
  {
    icon: 'education',
    color: categoryMeta.education.color,
    title: 'Save a how-to or lesson',
    desc: 'Get an actionable checklist.',
    detail: 'Save a tutorial, course clip or how-to. Tap "Get Action Steps" and we break it into an ordered, tickable checklist — so you actually do what the video teaches instead of just watching it.',
  },
  {
    icon: 'download',
    color: colors.textTertiary,
    title: 'Bring in your Instagram saves',
    desc: 'Import what you saved before Findable.',
    detail: 'Instagram can send you a file of everything you’ve saved. Open Menu → Import your saves for the steps, then give Findable the file. You choose how many come in, newest first. Part of the free trial and Pro.',
  },
  {
    icon: 'search',
    color: colors.textTertiary,
    title: 'Find anything fast',
    desc: 'Search titles, summaries, tags & notes.',
    detail: 'The search bar matches your titles, AI summaries, tags AND your own notes — so you can find that one thing you saved even if you only remember a small detail from it.',
  },
  {
    icon: 'ask',
    color: colors.accent,
    title: 'Ask your library',
    desc: 'Get answers from your own saves.',
    detail: 'Ask a question like "what was that high-protein recipe?" and Findable answers using ONLY your saved items — then shows you which ones it used. Your personal, searchable second brain.',
  },
  {
    icon: 'rediscover',
    color: colors.textTertiary,
    title: 'Rediscover old saves',
    desc: 'Resurface things worth a second look.',
    detail: 'Saved-and-forgotten is the enemy. Rediscover surfaces a few past saves so they don’t rot in a pile — revisit them, act on them, or clear them out.',
  },
  {
    icon: 'sparkles',
    color: colors.accentLight,
    title: 'Save anything else',
    desc: 'AI summary, tags & your notes.',
    detail: 'Every save gets a concise AI summary of the key points, smart tags for filtering, and a Notes field for your own thoughts. Not happy with a summary? Re-summarize or edit it anytime — you’re always in control.',
  },
]);
