# VakilVaani

Voice-first legal help for India. A citizen **speaks** their legal problem in Marathi, Hindi, English or a mix, and
gets it understood, explained and sent to an advocate as a 60-second brief. The advocate works hands-free: voice
calendar with clash warnings, and post-hearing notes turned into simple messages in the client's language.

Built for the Scaler x Wispr "India Runs on Voice" hackathon, Round 2. Prototype with fictional sample data.

## Run it (no keys needed)

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for the language logic
docker compose up --build
### Run with Docker (one command)
docker compose up --build   # then open http://localhost:8080
git add Dockerfile .dockerignore docker-compose.yml README.md
git commit -m "chore: add one-command Docker setup"
git push

```

Use Chrome (desktop or Android) for voice input. Everything works without any API key: speech uses the browser's
Web Speech API, understanding uses built-in Marathi/Hindi/English rules, and every voice step also accepts typing
(or a dictation tool such as Wispr Flow).

### Install it like an app (no Play Store)

VakilVaani is an installable web app (PWA). Open the live link in Chrome on Android and choose "Install app" (or
"Add to Home screen"): it gets its own icon and opens full screen. After the first visit it opens with no signal:
every screen, the Marathi/Hindi/English understanding, document explanation of typed or sample text, the checklist and
the calendar work offline. Voice input needs the internet (Chrome's speech service), so with no signal the app says so
and opens the typing box. Photo and PDF OCR downloads its language data on first use. PDFs are limited to 10 pages and 20 MB. The service worker
(`public/sw.js`) caches only the app shell and its built files, never `/api` or user data. Icons are drawn by `tools/make_icons.py`.

### Optional AI assist

Deployed on Vercel, the app can call a small server function (`api/ai.ts`) that uses Groq for optional summary-field
completion and translation. AI assist is off until the user opts in. The endpoint requires a valid Supabase session,
checks a shared per-user quota, and keeps provider secrets on the server. Configure `GROQ_API_KEY`, `SUPABASE_URL`,
`SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` as server environment variables; never expose the service-role
key in a `VITE_` variable. Document explanations remain rule-based. Without these services, the app uses its offline
rules floor. Optional AI helper inputs are masked in the browser for common identifier patterns and known party/location values where local rules found them; this does not guarantee full anonymization. Review provider data terms and redaction behavior before enabling AI for a pilot.

### Supabase account and workspace mode

The project includes a Supabase Auth adapter and a database migration for phone/password accounts, profile roles,
per-account workspace sync, a verified-advocate directory, consented brief shares, and a private document bucket.
To enable it:

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and the project's public publishable/anon key. Never put a service-role key in a `VITE_` variable.
3. Apply `supabase/migrations/202611290001_vakilvaani_secure_data.sql` through `supabase/migrations/202611290004_active_profile_data_policies.sql` in numeric order.
4. Enable Supabase phone authentication and configure an SMS provider and OTP template. Signup and phone-based password recovery require a verified SMS code.
5. Review advocate Bar registration, then promote the profile and add it to `advocate_directory` using an administrator account. Self-requested role metadata never grants advocate access.

With Supabase configured, signup, phone-based password recovery, account-scoped workspace sync, verified advocate selection, and consented brief sharing use hosted paths with RLS policies. The advocate inbox reads assigned briefs. Active-profile policies block workspace, share, tombstone, and private-storage access after suspension even while an old JWT remains valid; the AI endpoint also checks current profile status. Open tabs recheck access on focus/visibility and every two minutes while active, hiding the workspace if profile verification is unavailable. These hosted paths and migrations have not been exercised against a live project. A browser-local legacy cache may still exist and is not encrypted at rest. Do not use real client records until credentials, migration review, cache protection, and security review are complete.

For staging setup and verification scenarios, follow [`docs/STAGING_RELEASE_CHECKLIST.md`](docs/STAGING_RELEASE_CHECKLIST.md). It is a checklist, not evidence that a release gate has passed.

A production build with no Supabase configuration is closed by default and shows a setup notice instead of opening local demo storage. For a public showcase that uses fictional data only, set `VITE_ALLOW_DEMO_MODE=true` at build time. Do not enable this flag for a real-user pilot.

## The demo flow

Citizen: speak the matter → answer up to 3 follow-up questions → hear and confirm the summary ("yes" or "no", fix one
field) → photograph or pick a notice and hear it explained (possible type, CNR/case number, court, parties, sections,
hearing-purpose, action wording, and date mentions are shown with their source lines for review; amounts and confirmed deadlines are highlighted,
urgent banner within
7 days) → tick the document checklist, see free legal aid (helpline 15100) → send the brief to an advocate.
Advocate: inbox with urgency and missing documents → play the brief → dictate a hearing (clash warning) → matter file →
dictate a post-hearing note → approve the client update in the client's language.

## Safeguards

- Explains, never advises. Every explanation ends with "general information, not legal advice".
- Basic advice-seeking phrases in English, Hindi, or Marathi trigger a human-review notice. The app does not answer the question; after confirming their summary, the citizen can share it with an advocate. The 15100 legal-aid contact is shown. This keyword detector is not comprehensive and needs evaluation.
- Nothing invented: unclear fields show "Not provided"; judgments come only from an included list with source links.
- Arrest, violence, eviction or a deadline within 7 days shows an urgent banner with the legal aid helpline.
- Names, dates and amounts are read back for confirmation. Half-heard speech is shown for checking, never accepted.
- Deadlines are never guessed: a stated date or the citizen's own "within N days" duty only, counted from the receipt
  date the citizen gives. Client updates state an outcome only when the advocate's note clearly affirms it.
- A deadline date must be checked against the source document before it is used; OCR crops date lines on-device when possible.
- Optional reminders cover 7 days before, 1 day before and the date itself while the app is running or reopened. No real messages are sent.

## Known limitations

The language rules are deliberately cautious: when a sentence is unusual, the app says less ("ask your advocate",
"Not provided", a neutral client update) rather than guess. That is the design, and it has limits:

- Unusual phrasing is not understood. A deadline is calculated only from receipt or service of the notice itself or
  the notice's own "Date:" line; any other starting point (an order, a hearing) shows "ask your advocate". Any negation
  in the duty sentence means no deadline is shown, except the deadline phrase "not later than" / "no later than".
- Amounts are only added up when written as one phrase ("2 lakh 50 thousand"). Parts joined by "and", or in a sentence
  that calls them separate, show as separate amounts. Missing times and dates are entered by hand.
- These are rules, not understanding. Six review rounds found and fixed wording that made the app state something the
  text did not say; more such wording surely exists. The citizen confirms every summary, the advocate approves every
  client message, and every explanation says it is general information, not legal advice.
- Document class and field extraction are heuristic candidates, not verified case metadata. They may miss or misread
  OCR text. The shown source lines are for manual checking and have not been validated against a labeled dataset.
- Speech, reading photos/PDFs (OCR) and AI assist need the internet on first use. If the speech service fails repeatedly, reopening the
  screen restarts the microphone.
- Photo uploads and rendered PDF pages get a non-blocking, uncalibrated resolution/brightness/edge-detail warning before OCR. PDF warnings identify the first flagged page. This is not a measured OCR quality gate and has not been tuned on legal notices.
- Photo pages can be added one at a time up to 10; OCR text and date evidence are combined. PDF OCR supports up to 10 pages and 20 MB.
- An open app does not announce a new version; it updates on the next load.
- AI requires an active, verified Supabase profile plus the server-side quota RPC. Do not enable it until migrations 001–004 and server
  environment variables are configured in the deployment.
- Advocate briefs record days left as a dated snapshot ("8 days left as of 28 November 2026").
- Without Supabase environment variables, signup/login and brief sharing are local demo flows; passwords are not
  authenticated or stored. No real message is sent to an advocate or client.
- Fictional demo state and demo session metadata use browser storage. Hosted case workspaces stay in memory until Supabase confirms sync, and the app no longer duplicates the hosted name/role in its own session key. Supabase Auth still persists its own browser session. A conflicting legacy account cache can remain plaintext and is flagged for export/review. Do not enter real client records until the live backend and security review are complete.
- Browser notifications cannot guarantee delivery while the app is closed. Reliable background alerts need a push backend.
- Prototype with fictional sample data, not tested with real users or on many Android phones.

## Structure

- `src/lib/` language logic (dates, amounts, matter type, urgency, document explanation, calendar, client update), tested
- `src/pages/` four citizen screens and three advocate screens
- `src/store.ts` demo state (`localStorage`, synced across demo tabs) and hosted workspace state (memory plus Supabase sync)
- `api/ai.ts` optional server-side AI (Groq); the browser never sees a key
- `IMPLEMENTATION_STATUS.md` requirements tracker; `PROJECT_HANDOVER.md` end-to-end handover and release plan; `CONVERSATION_HISTORY.md` continuity log; `docs/PILOT_EVALUATION_PLAN.md` pilot protocol; and `docs/IMPACT_DRAFT.md` pre-pilot impact narrative

Marathi and Hindi interface text should be checked by a native speaker before production use.
