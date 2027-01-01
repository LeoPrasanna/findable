# Waitlist: how it works and what to set up

    site/join (GitHub Pages) ──form──> relay/waitlist (the relay) ──> Notion "Findable waitlist"

People type on our page, press the button, and a row appears in Notion. No logins. The relay exists only
because a public page can't hold the Notion key. It runs on Supabase, not Render, because Render's free
server sleeps and the first person would wait up to a minute.

The page cannot publish while any `SET_…` value is left (`.github/workflows/pages.yml` stops it). Never put
a key in this repo: it is public.

## 1. Notion key (once)

1. Signed in as `findable.support.app@gmail.com`, open https://app.notion.com/developers/connections →
   New connection. Name "Findable website", authentication "API token", Create connection.
2. Configuration → Capabilities: only **Read content**, **Update content** and **Insert content**, and **No user information**.
   Update is for people who join twice: see below.
3. Content access → Edit access → pick the page **Findable**.
4. Copy the API token into Supabase: the staging project → Edge Functions → Secrets → name
   **`NOTION_TOKEN`**. Nowhere else.

Don't rename or delete the table's columns: the relay saves into them by name. "Would pay" holds the early
Pro price someone said yes to (₹100, €5 or $5). "Status" is ours to change.

## 2. The relay

Deploy `relay/waitlist/index.ts` and `mail.ts` together as `waitlist` with JWT checking **off** (visitors have no
account). Its check: `node --experimental-strip-types relay/waitlist/index.test.mjs`.

⚠️ Keep it out of a folder called `supabase/`. The Supabase GitHub integration watches that folder and is
linked to PRODUCTION (docs/ENVIRONMENTS.md), so a merge could deploy it there. Deploy by hand to `savehere-dev`.

**One row per person.** Joining again with the same email, under any name, adds no row. Capitals, `+tags` and
the dots in a Gmail address don't make it a different email. What they said first stays; only empty answers
are filled in, so a later yes to Pro isn't lost. A later yes to testing also replaces a "No thanks". They see
the same "You're in" as everyone else, so nobody can use the page to find out who has joined.

**Any address that can get email** (owner's choice, 31 December 2026): college, work and own-domain addresses are all
welcome. The relay asks the internet's address book (DNS) whether the part after the @ takes email. It refuses made-up
domains, common misspellings such as `gmial.com`, and the best-known throwaway inboxes (`NOT_THEIRS` in the relay).
If that lookup fails, the person is let in. A real-looking address can still be fake: the confirmation email settles it.

It accepts sign-ups only from our site's address (`SITES` in the file: findablesaves.com, and the old github.io one), checks
every answer, and allows 20 tries per network in ten minutes. If Notion doesn't answer, the person sees
"That didn't save" and keeps what they typed. The page shows the real number of people who joined, counted by email address, up to a minute late.

If the Supabase project is paused, nobody can join. `.github/workflows/waitlist-check.yml` wakes it once a day
and fails, which emails you, if the relay can't reach Notion.

## 3. You (left out for now, owner's choice 2026-12-27)

The short page has no place for it yet. When you want it, send a name, a square photo and two lines.

## 4. Links to post

`findablesaves.com/?for=cooks&at=insta`. `for` picks the headline and the example that plays first (`cooks`, `gym`, `trips`, `learners`, or leave it out) and `at`
says where it was posted. Both arrive in Notion as "Came from", for example `cooks-insta`.

## 5. Emails

**The welcome email** goes out from findable.support.app@gmail.com the moment someone new joins (`relay/waitlist/mail.ts`).
Joining twice sends one email. It needs an app password, which needs 2-Step Verification on that Gmail account:
make one at myaccount.google.com/apppasswords and save it in Supabase (`savehere-dev`) → Edge Functions → Secrets as
**`GMAIL_APP_PASSWORD`**. Nowhere else: it opens the whole mailbox. Without it people still join, and no email goes.
Changing that account's Google password removes it, so make a new one then.

- "Welcome email sent" in Notion is ticked only when Gmail accepted it. Empty means it didn't go: the reason is in the
  function's log. Once it's fixed, joining again with the same address sends it.
- At most 400 a day (`A_DAY`): Gmail stops a personal account at about 500.
- The link at the bottom opens `join/bye.html`. Its button, and Gmail's own Unsubscribe button, set Status to "Stopped".
  **Never email anyone whose Status is "Stopped".** Joining again sets it back to "New".

**Three more emails, not built yet** (owner's choice, 1 January 2027, in place of reminders 65, 45 and 30 days before):

1. **To the test group**, when the app is ready to try: "Wants to test" is iPhone or Android. It needs the test links.
2. **To everyone, 7 days before launch**, with a countdown. It needs the launch day. Email can't run a live clock, so
   it says "7 days to go" and links to one on the website.
3. **To everyone, on launch day:** it's out, with the App Store and Play links. Send it only once both links open.

Gmail can carry them while the list is under about 400 people. Past that, use Brevo with findablesaves.com, and name it in `site/privacy.html` again.

The page only says "March or April 2027" (twice in `site/join/index.html`; the welcome email says it too). Until a day
is chosen, plan for 23 March, which puts the 7-day email on 16 March.

## Before money is taken

- **Open testing first, then email the price.** People who offer to test are told they can try the app, and buy if they like it.
- The price is in `site/join/index.html` (₹100 in India, €5 in the EU and the UK, US$5 elsewhere, by the country they pick; Notion shows that one as $5), in `PRO` in the relay,
  and in `site/terms.html`. The page says "the first 258 people who pay": stop at 258.
- Pick the payment company, name it in `site/privacy.html` section 4, and email the link to the list.
- The same Pro must also be on sale inside the app, or Apple won't allow it to be used there.
- Turn Pro on by hand for the account each person names. Someone who used Apple's "Hide My Email" has a
  different address in the app, so ask; don't match by email.
