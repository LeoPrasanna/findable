// Outbound legal / store links. One place, because App Store Connect asks for
// the same Support, Privacy and Terms URLs in app metadata — they must match
// what the app shows, and all three must be live before submission.
//
// The pages are in this repo under `site/` and publish to GitHub Pages via
// .github/workflows/pages.yml, at findablesaves.com (bought 2027-01-01, renews
// every January at Cloudflare: if it lapses, these three die).
//
// ⚠️ Older app versions still open leoprasanna.github.io/findable/. GitHub sends
// those on to the new address only while the repo keeps the name `findable` and
// the custom domain stays set in Settings → Pages.
//
// ⚠️ SUPPORT_EMAIL is NOT here — it lives in `app/support.tsx`, which is the one
// place it is written down. Two copies of a support address is how you end up
// publishing one nobody reads.
//
// Apple's own pages cover ONLY billing (cancel a subscription, request a refund)
// — those two are genuinely Apple's job. Everything about Findable itself has to
// come from us; pointing App Review at apple.com/support is a Guideline 1.5
// rejection.

const SITE = 'https://findablesaves.com';

export const SUPPORT_URL = `${SITE}/support.html`;
export const PRIVACY_URL = `${SITE}/privacy.html`;
export const TERMS_URL = `${SITE}/terms.html`;

/** Apple-hosted. Deep-links to the user's own subscription list. */
export const APPLE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';
/** Apple-hosted. Refunds for IAP go through Apple — we cannot issue them. */
export const APPLE_REFUNDS_URL = 'https://reportaproblem.apple.com';
/** Play-hosted, the Android half of the same two rows. */
export const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';
