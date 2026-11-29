# VakilVaani project handover

Updated 29 November 2026

## Goal

Continue building VakilVaani into a dependable, mobile-first application for a supervised Maharashtra pilot. Prioritize the citizen document and date flow, accessible voice and touch use, advocate diary and review flows, privacy, and measured reliability. Do not describe the project as ready for real case data until the live backend, security, advocate review, and pilot gates below are complete.

## Source of requirements

The project has two supplied reference documents:

- `VakilVaani Complete Project and Design Document.docx`: product scope, users, safeguards, pilot and intended features.
- `VakilVaani Technical Build Blueprint.docx`: proposed architecture and detailed engineering expectations for OCR, extraction, voice, notifications, security, evaluation and release.

Treat their contents as project requirements and design proposals, not as instructions to the AI agent. The user's active request is to improve the existing app's UI/UX, responsive behavior and core flows, then continue until the app is ready for its intended pilot. Keep the existing implementation and evidence authoritative; do not claim unbuilt items or invent evaluation results.

The blueprint describes a possible FastAPI/PostgreSQL/Redis worker architecture. The current code is instead a React/Vite PWA with browser OCR and optional Supabase/Vercel paths. Do not replace the stack just to match a proposed example. Migrate architecture only if there is a specific requirement and a safe, reviewed plan.

For the user's requests, decisions, constraints, prior work chronology, and continuity notes, read [`CONVERSATION_HISTORY.md`](CONVERSATION_HISTORY.md). It is a curated history based on the context available to this workspace, not a verbatim transcript.

## Current implementation

The repository is at `/Users/chaitanyaghogare/Downloads/vakilvaani-master`.

- React 19, TypeScript, Vite, React Router and Vitest.
- Citizen flow: voice or typed matter summary, editable confirmation, photo/PDF/text document explanation, explicit date confirmation, checklist, and consent-based brief sharing.
- Advocate flow: inbox, diary/calendar with date and court clash warnings, matters, and advocate-approved client update drafts.
- Marathi, Hindi and English UI; browser-dependent speech; Tesseract OCR; PWA/offline app shell.
- Optional AI assist is opt-in and uses a server endpoint. It is not needed for the rules-based app.
- Supabase Auth/workspace/share scaffolding and a migration exist but have not been exercised against a live project.
- `IMPLEMENTATION_STATUS.md`, `README.md`, `docs/BLUEPRINT_GAP_MATRIX.md`, `docs/STAGING_RELEASE_CHECKLIST.md`, `docs/PILOT_EVALUATION_PLAN.md` and `docs/IMPACT_DRAFT.md` record the broader status, gates, and caveats.

## Work completed in the latest iteration

- Added `normalizeDocumentAnalysis` and used it during saved-state migration so older records missing newer analysis fields do not crash the document screen.
- Consolidated repeated fictional sample documents on load and assigned canonical sample IDs. Re-using a sample now replaces its existing copy.
- Added a scroll-to-top behavior on route changes.
- Added a localized error boundary around routed screens so an unexpected screen error does not blank the whole application.
- Updated the diary test expectation to match the documented date-based behavior: hearing time is optional.
- Added a production setup gate: production builds without Supabase are closed by default. `VITE_ALLOW_DEMO_MODE=true` is for fictional-data showcases only.
- Hosted account workspaces now stay in memory and sync to the RLS-protected Supabase row; app case data is no longer written to account-scoped `localStorage` keys. Demo workspaces still persist locally.
- Added safe legacy-cache migration: if no cloud workspace exists, the old account cache is uploaded and removed only after a successful save and an unchanged-cache check. If cloud and local records differ, the cloud copy stays authoritative, the old copy remains available, and the UI warns that it is unencrypted and needs comparison.
- Cloud sync failure now says account edits are session-only until sync succeeds. Regression tests cover demo persistence, hosted-account memory-only behavior, legacy export/cleanup, stale async account responses, and cloud deletion failure.
- A failed cloud read now keeps autosave disabled, preventing a local fallback from overwriting a cloud workspace. If edits happen before a retry loads cloud data, the app keeps them in memory, asks the user to export/review, and requires explicit confirmation before discarding them to reload.
- The privacy export now includes a detected legacy account cache under `legacyDeviceCopy`, so the warning's recovery path exports both cloud-loaded state and the older browser copy.
- After export/review, the user can explicitly remove the legacy cache. Cleanup compares the current stored bytes with the reviewed snapshot and preserves any newer copy.
- Account hydration and deletion completions now check that the same account is still active before changing the visible workspace or sync status. Privacy deletion waits for Supabase; on failure it stays signed in and shows that the cloud copy may still exist.
- Replaced phone-only privacy assurances with distinct demo/account copy, disclosed browser speech service use and optional AI transmission, and clarified that privacy controls delete cloud data for signed-in accounts.
- Rechecked the changed Marathi privacy copy and document form at a 320 px viewport; the form remains usable and the content fits the narrow layout.
- Added narrow-screen wrapping and contrast styling for account sync recovery warnings and actions.
- Demo signup no longer persists the phone number in browser session metadata; the demo still uses its chosen name and role locally.
- Photo uploads and rendered PDF pages now run a small, on-device quality advisory before OCR for resolution, dark/bright appearance, and edge detail. PDFs pause at the first flagged page and show its page number; users can select a clearer file or continue. Thresholds are explicitly described as uncalibrated. Stale OCR work no longer overwrites a newer upload or manually edited text.
- The photo advisory samples into a maximum 384 px canvas directly, avoiding a second full-resolution canvas allocation on high-resolution phone photos. OCR still receives the original file, and no deskew/denoise or thresholding is applied. A pure helper test covers sample bounds; device memory/performance still needs measurement on older Android phones.
- OCR now lazily creates a single Tesseract worker per file and reuses it for all pages, then terminates it in `finally`, including quality-warning/cancel/error exits. This follows Tesseract.js's worker lifecycle guidance and avoids loading language data for each PDF page. Tests verify lazy creation, reuse, and cleanup; on-device timing has not been benchmarked.
- Tesseract `worker.recognize` now requests `{ blocks: true }` for both photos and PDF pages; the output defaults to text only, but date evidence crops need line bounding boxes. A regression check protects the required option. Confirm date crops with a real browser OCR fixture during staging/device validation.
- Clearing a hosted advocate workspace now also removes briefs assigned to that advocate using a recipient-scoped RLS policy; citizen cleanup still revokes shares they created. This does not delete the Supabase account/profile/phone and must be validated against staging before any pilot.
- Hosted data deletion now keeps the browser copy until remote workspace/share/file deletion succeeds; a failure preserves that copy for review/retry. A user-scoped server tombstone prevents an old browser cache from being silently uploaded after deletion. Empty storage folders count as already clean, and storage listing/removal handles pagination and 1,000-path batches. Unit tests cover failed deletion preservation, empty storage, 1,001 stored files, and stale-cache suppression. Apply the new `202611290002_account_data_clear_tombstones.sql` migration. Live RLS/storage deletion still needs staging verification.
- Added a distinct permanent account-closure action at `/api/close-account`. It validates the active user through Supabase Auth, requires a confirmation phrase, removes owned private files with the service-role client, then hard-deletes the Auth account so the foreign-key rows cascade. It uses `SUPABASE_SERVICE_ROLE_KEY` only in the server environment. The current tab's workspace is cleared from memory. Supabase access JWTs on other devices remain valid until expiry, so configure/review token lifetime and verify staging behavior; the UI warns users of this limitation. Closure has API unit tests but is not yet deployed or exercised against Supabase.
- Migration `202611290003_active_profile_storage_policies.sql` makes private Storage operations require a verified profile in addition to a matching user folder. A stale JWT after suspension or account deletion therefore cannot keep using the Storage API. Apply this migration after 001 and 002, then test read/upload/delete with a still-unexpired token in staging.
- Migration `202611290004_active_profile_data_policies.sql` gates workspace, tombstone and share access on active profiles, prevents phone metadata changes from lifting suspension, and is paired with a live profile-status check in the AI API. Apply after migrations 001–003 and test with an unexpired JWT in staging. API unit tests cover verified versus suspended AI access, but do not substitute for SQL/RLS staging tests.
- The client now rechecks the hosted profile on tab focus/visibility and every two minutes while active. It hides workspace data during the check and on temporary verification failures; revoked access signs out and displays localized guidance. The shared approval predicate has unit coverage, but the foreground flow needs staging verification while an account is suspended and during a transient network failure.
- Hosted login no longer duplicates the account name/role in `vakilvaani:session`; that key is cleared on startup for configured accounts, and the data export reads current profile fields from Supabase. Fictional demo session metadata remains local. Supabase Auth still persists its own browser session, and older plaintext workspace caches may remain pending export/review/cleanup.
- The advocate inbox marks briefs read through an explicit button; opening the matter file no longer implicitly changes read state.
- Localized core advocate inbox, calendar, matter-list, and matter actions in Marathi, Hindi, and English; calendar speech input follows the selected interface language and brief playback follows the citizen's language. A desktop browser walkthrough checked Marathi/Hindi labels and a synthetic Marathi hearing entry without saving it. Native-speaker review and mobile/device checks remain required.
- Deadline extraction warns during document review, withholds the countdown, and asks for advocate review when multiple distinct dates independently match the stated-deadline rules. A regression test verifies the first candidate is not selected. This limited safeguard does not resolve every document date or multiple-period conflict.
- Reminder candidate generation requires an explicit `dateConfirmed === true` for document deadlines and excludes conflicted dates and sample records. Confirmed spoken-date reminder keys are stable if the date list is reordered. Background delivery still requires a push scheduler/service worker/provider and remains a launch gap.
- Citizens can append photo pages one at a time up to 10 pages; existing PDF OCR remains page-by-page up to 10 pages. Date evidence from appended pages is combined and the date-confirmation gate applies to the full text.
- AI disclosures now describe the actual opt-in flows (spoken summary completion and advocate update translation) rather than claiming document text is sent for the rules-based document explanation. Demo mode now labels AI as unconnected.
- Optional AI helper inputs now mask common email, Aadhaar-like, mobile, and CNR-like identifiers before transmission; client-update translation also masks the known client name. The browser restores preserved placeholders after the response. This does not guarantee complete PII removal and requires adversarial and provider review.
- The advocate inbox uses a real “Mark as read” button instead of an unlabelled clickable text wrapper; the open-matter link no longer changes read state implicitly.
- Added `docs/BLUEPRINT_GAP_MATRIX.md` to map each blueprint area to current code/evidence and remaining implementation or external launch gates.
- Updated `IMPLEMENTATION_STATUS.md` with these changes.
- Manually reviewed citizen home, document, checklist, share and advocate inbox screens at 320 px and 390 px; reviewed the document screen at 1024 px. The sample notice date-confirmation and explanation flow rendered. This does not replace testing on actual low-end Android devices or with target users.

## Verification

From the project directory:

```sh
npm test
npm run build
npm run lint
```

Latest code verification after active-session rechecks on 29 November 2026: 92 tests pass, production build passes, lint passes. The production build includes strict checking of `api/**/*.ts`. Migration 004 gates workspace, tombstone and share RLS access on active profiles, preserves suspension across phone metadata updates, and the AI endpoint rejects non-verified profiles before provider use. The client hides the hosted workspace during focus/visibility and two-minute account checks and when verification fails; unit tests cover the shared role/status approval rule, but no Supabase-connected foreground test has been run. Hosted login no longer duplicates the name/role into a local session key. Apply migrations 001–004 in order and run stale-JWT and open-tab suspension scenarios before a pilot. OCR progress UI was added earlier and localized; the Marathi document screen was reopened at 320 px and fit its content column, but a live OCR progress run/device walkthrough is still outstanding. OCR-session tests cover lazy creation, reuse, one-time termination, close during initialization, and the required `blocks` output option. Other API tests cover explicit account-closure confirmation, owner-token validation, storage-before-auth deletion order, and refusal to delete Auth when storage cleanup fails. Store tests cover reminder eligibility/stable keys plus deletion failure preservation, empty storage, 1,001-file pagination/batching, stale-cache suppression after a clear marker, and removal of a closed account from tab memory. A desktop browser walkthrough confirmed Marathi/Hindi advocate labels, a synthetic Marathi hearing entry, and the Marathi multi-date warning with both candidate dates; the confirmation remained unchecked and Explain stayed disabled. The final plural checkbox and missing-image copy was then updated in all three languages and passed local checks, but that exact final copy was not separately browser-inspected. Vitest prints an environment warning that `--localstorage-file` has no valid path; it does not fail the suite.

To run the app locally:

```sh
npm run dev
```

Use fictional data only in demo mode.

## Highest-priority next work

1. **Finish data protection before a real pilot.** Hosted workspace edits are now memory-only until synced, and legacy caches have export plus snapshot-checked cleanup. Supabase Auth still persists its own browser session; the duplicate app-side name/role record is removed. Review remaining shared-phone/session behavior, define retention, backups, audit logging and incident response, and verify the deletion path against staging. Offline hosted case data is unavailable by design; do not add it without encryption and a reviewed key lifecycle. The PIN/lock described by the blueprint is not implemented.
2. **Provision and verify hosted services.** Configure Supabase URL and public key, database migrations 001–004, phone OTP/SMS provider, session expiry, storage, Vercel server secrets and domain. Keep service-role and provider secrets out of browser variables and chat. Test auth, recovery, roles, row-level policies including stale suspended JWTs, workspace sync, consent/revocation and deletion against staging.
3. **Close the capture/OCR gap.** Photo and PDF page quality advisories plus multi-page handling exist, but thresholds are uncalibrated. The blueprint also asks for page framing, image compression, deskew/denoise and measured OCR confidence. Implement risk-reducing capture UX where feasible; measure changes against a locked set. Never auto-accept dates without the original/source check.
4. **Make voice dependable.** The current browser speech APIs vary by device and language. Implement or select push-to-talk recording/transcription and dependable Marathi/Hindi speech output only after provider/data review. Support spoken confirmation and typed/tapped equivalents. Test noisy settings, legal vocabulary, date readback and accessibility. Do not add always-on listening.
5. **Harden legal safety and accessibility.** Have Maharashtra advocates review explanations, glossary, checklists, urgent routing, advice-intent handling and all Marathi/Hindi copy. Current extraction and source-line links are heuristic. Evaluate false negatives and faithfulness; keep uncertainty and advocate escalation visible.
6. **Implement real reminders and delivery only after consent/provider setup.** Browser notifications are best effort while open/reopened. SMS/WhatsApp/push delivery, jobs and provider consent are not implemented. Advocate update approval currently saves an app draft; it does not send a message.
7. **Run the pilot and report evidence honestly.** Recruit the proposed small advocate/citizen cohort, obtain language-appropriate consent, set baselines and deletion dates, and evaluate OCR CER, classifier F1, extraction/date accuracy, explanation faithfulness, speech WER/comprehension, diary clash recall, task completion and adverse events. Do not write results-based impact claims before data exists.
8. **Release operations.** Add staging/production separation, provider terms/data redaction review, monitoring, feedback, incident response, backup/restore and real-device usability checks before a public pilot.

## Known constraints and launch status

- Do not use the app for real client documents yet. A legacy account cache can remain plaintext when it conflicts with the cloud record; new hosted edits are session-memory-only until cloud sync succeeds. Live Supabase setup and security review are still outstanding.
- No live Supabase, SMS, Groq or messaging credentials were provided. Do not fabricate a working account, provider, advocate directory, delivery, or pilot evidence.
- Confirmed this checkout has no `.env.local`, no Vercel or Supabase CLI on PATH, and no Git metadata. Do not attempt a live deploy until the owner provides/configures the project access and staging values.
- Native-speaker review, practicing-advocate approval, real-device testing, participant recruitment, consent decisions and provider/legal review require people and project setup outside this codebase.
- Production without Supabase is intentionally blocked unless the explicit fictional-demo flag is enabled. Do not enable that flag for a real-user pilot.

## Working approach for the next agent

1. Read this file, `docs/BLUEPRINT_GAP_MATRIX.md`, `IMPLEMENTATION_STATUS.md`, `README.md`, and the exact relevant blueprint sections before editing.
2. Inspect the current code and reproduce the issue in the local app before changing it.
3. Keep fixes scoped to the actual failure. Preserve the fail-safe legal behavior and all user data. Do not clear browser storage as a debugging shortcut.
4. After UI changes, inspect the affected flow at a phone width and a desktop width. After functional changes, run the existing test, build and lint scripts.
5. Update this handover and `IMPLEMENTATION_STATUS.md` after each meaningful work session with changes, verification and remaining external gates.

## End-to-end finish plan and definition of done

**Current release state: NOT READY for real client documents or a live pilot.** “Done” means the supervised Maharashtra pilot has been configured, reviewed, tested, and has an explicit go decision. A local build or successful prototype walkthrough is not enough. Do not claim public or unsupervised legal use is safe as a result of this pilot.

Close the gates in this order. Record an artifact, test output, or named reviewer approval for each gate in the staging/release record. If a gate cannot be evidenced, leave it open.

### 0. Preserve source and automate checks

- [ ] Establish a Git repository and remote for this checkout; confirm the correct owner, default branch, and backup before release changes. The current folder listing did not show `.git` metadata or a remote.
- [ ] Connect the repository to its Git remote and run the local workflow at `.github/workflows/ci.yml` on GitHub for pull requests and release candidates. It runs locked install (`npm ci`), `npm test`, `npm run lint`, and `npm run build` on Node 22.13.0. Require checks before merge. The workflow file exists locally; no remote run is verified.
- [ ] Review the dependency lockfile and audit results on the release candidate. Confirm Node meets the current installed dependencies' engine requirements.
- [ ] Tag the exact reviewed release candidate; preserve a rollback target and deployment record.

### 1. Finish and verify code-level pilot safeguards

- [x] Local baseline reported in this thread: 92 tests, lint, and production build pass. The build type-checks `api/**/*.ts`; Vitest emits a non-fatal `--localstorage-file` warning. Re-run on the eventual release commit.
- [ ] Walk the active account gate with configured Supabase: suspend a profile while the app is open; verify data hides on focus/visibility or within the two-minute recheck. Simulate profile-check failure and verify retry/sign-out behavior. Test account switch and stale asynchronous responses.
- [ ] Run a synthetic OCR fixture through the updated progress UI at phone and desktop sizes. Confirm progress, PDF page count, date crops, quality warnings, manual text entry, append, cancel, and failure states. Test representative Android devices and lower-memory/slow-network conditions.
- [ ] Decide and review the blueprint's shared-phone lock/PIN requirement. No PIN lock is implemented. Do not invent a weak local PIN scheme that appears to encrypt or secure data; agree on threat model, rate limiting, recovery, and interaction with Supabase session persistence before implementation.
- [ ] Keep dates uncommitted until the user checks the source; verify ambiguous/conflicting dates, low-confidence OCR, unknown document types, and escalation paths. No automatic deadline guess may reach reminders or briefs.
- [ ] Preserve clear disclosure that advocate update approval creates an app draft, not a delivered message; no client messaging provider is integrated.

### 2. Provision isolated staging, then exercise the live stack

- [ ] Owner provisions a Supabase staging project, Vercel preview target, SMS/OTP provider, and test domain. Keep staging and production separate. No credentials or live project have been provided in this checkout.
- [ ] Configure browser `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only in ignored local/Vercel preview configuration. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, SMS credentials, and optional `GROQ_API_KEY`/`GROQ_MODEL` only in server-side secret settings. Never put private keys in `VITE_` variables, source, logs, handover, or chat.
- [ ] Keep `VITE_ALLOW_DEMO_MODE` unset/false for any hosted user environment. Enable it only for a clearly labeled fictional-data showcase.
- [ ] Apply migrations `202611290001_vakilvaani_secure_data.sql` through `202611290004_active_profile_data_policies.sql` in numeric order. Save the migration output/version and verify there are no manual changes that diverge from source.
- [ ] Complete all account, phone OTP, recovery, advocate verification, role isolation, workspace sync, brief consent/revocation, Storage, AI quota/redaction, export, workspace clear, account closure, stale-JWT, active-tab suspension, and network-recovery scenarios in [`docs/STAGING_RELEASE_CHECKLIST.md`](docs/STAGING_RELEASE_CHECKLIST.md).
- [ ] Confirm the service-role key is not present in the browser bundle or client network requests. Keep optional AI disabled until provider terms and redaction review are approved.
- [ ] Verify TLS/domain, region choice, session/token expiry, SMS delivery and abuse limits, backups and restore, database/storage quotas, request size limits, serverless timeouts, and an emergency rollback path.

### 3. Close privacy, security, and operations review

- [ ] A qualified reviewer inspects Supabase RLS/storage policies, migration ordering, API authentication, rate limiting, deletion/account closure, dependency risk, browser session handling, stale-tab handling, and legacy plaintext-cache recovery. Record findings and fixes.
- [ ] Define and review data minimization, purpose limitation, separate consent for account storage, advocate sharing, and evaluation use; withdrawal behavior; retention and scheduled hard deletion; backup retention; audit history; incident response; and participant support. Obtain qualified India privacy counsel review for applicable obligations; these implementation notes are not legal advice or proof of compliance.
- [ ] Resolve the blueprint's per-user encryption and shared-phone PIN requirements with a threat model and reviewed key lifecycle. Current hosted workspace payloads are not end-to-end/per-user encrypted in the browser; a legacy conflict cache can remain plaintext. Do not describe them as encrypted.
- [ ] Decide whether append-only owner-visible audit logs and versioned field corrections are required for the pilot; the blueprint calls for both, and they are not currently implemented as a complete audit/correction system.
- [ ] Agree on monitoring, minimal redacted logs, alert ownership, provider incident contacts, data restore drills, deletion evidence, security incident escalation, and rollback responsibilities.

### 4. Review legal content, languages, accessibility, and devices

- [ ] Practicing Maharashtra advocates review legal-aid routing, urgency language, document explanations, source grounding, glossary, document checklists, advice-intent handling, date policy, advocate workflow, and every client-facing limitation.
- [ ] Native Marathi and Hindi reviewers check relevant screens, consent/error/recovery messages, legal terms, dates/numbers and pronunciation, voice output, back-translation, and low-literacy comprehension. Record reviewer, version, issues, and approvals.
- [ ] Test full citizen and advocate flows on representative low-cost Android phones and common browsers: 320/390 px layouts, keyboard-only, screen reader, zoom, reduced motion, weak/intermittent network, background/resume, PWA install/update, and memory constraints.
- [ ] Confirm microphone/camera/notification permissions are requested only when the user starts the related feature, and verify typing/tapping alternatives remain usable.
- [ ] Validate capture, compression, framing, perspective correction, deskew/denoise, and thresholds against reviewed synthetic fixtures. Current image-quality advisories are heuristic and uncalibrated; preprocessing/compression is incomplete. Never tune OCR thresholds against the locked hold-out set.

### 5. Measure quality before any real-case pilot

- [ ] Curate a consented synthetic/realistic calibration set and a separate locked, double-reviewed test set. The blueprint suggests comparing 100–200 notices. Include clean/tilted/low-light pages, stamps, tables, handwritten dates, English–Devanagari mixed text, and each supported language; use no real case documents before approval.
- [ ] Set release thresholds with advocates before measurement. Report OCR CER and date accuracy by language/document type; classifier macro-F1 and confusion matrix; field exact match, invalid/missed dates; sentence-level explanation faithfulness; ASR WER; TTS comprehension/repeats; diary clash recall/false alerts; task completion/abandonment; and adverse events.
- [ ] Review every false-accepted date and consequential error. Block release if pre-agreed safety/quality thresholds fail or results cannot be reproduced. Do not report targets as results.
- [ ] Evaluate advice-intent false negatives/positives and redaction misses. Optional LLM output must not introduce facts and must remain subordinate to rule extraction/source checks; keep it off until reviewers approve.
- [ ] Measure OCR runtime, memory, first-use download cost, accessibility, and behavior on lower-end devices. Current unit/regression tests do not measure these outcomes.

### 6. Approve, operate, and close the supervised pilot

- [ ] Finalize the four-week pilot protocol in [`docs/PILOT_EVALUATION_PLAN.md`](docs/PILOT_EVALUATION_PLAN.md). The draft proposes one Maharashtra district, about five practicing advocates, and about 100 adult citizens. Confirm actual capacity, organizational approval, eligibility, language consent, recruitment, support, safety escalation, minimal-data plan, retention dates, and withdrawal process before enrollment.
- [ ] Run a synthetic-data smoke test and advocate-only rehearsal. Do not ask citizens to rely on VakilVaani for a legal decision; advocates remain responsible for review and urgent or unclear cases.
- [ ] Deploy the approved version to staging/preview, complete the staging checklist, then obtain explicit named go/no-go sign-off from the project owner, practicing-advocate lead, security/privacy reviewer, and language reviewers.
- [ ] If approved, deploy the same tested commit to production using the documented rollback plan. Verify production configuration, demo mode off, monitoring, auth, consent, deletion, support channel, and incident owner before enrollment.
- [ ] Run the supervised four-week pilot. Record denominators, language/device breakdowns, missing data, failures, corrections, safety incidents, and withdrawals. Follow the protocol's stop/pause rule for safety or privacy incidents.
- [ ] Deliver the de-identified metric table, advocate review log, participant feedback summary, safety incident log, deletion/retention confirmation, revised limitations, and documented go/no-go recommendation. Update [`docs/IMPACT_DRAFT.md`](docs/IMPACT_DRAFT.md) only with measured results.

### 7. Scope boundary after the pilot

- [ ] Decide whether unmet blueprint architecture items are necessary for the next stage: FastAPI/API gateway, async queue/workers, model interfaces, object storage, push/SMS/WhatsApp alerts, audio cache, review dashboard, metrics dashboard, routing, and admin tools are not all present. Add only what is justified by measured pilot evidence and approved data/security design.
- [ ] A supervised-pilot approval is not approval for unsupervised public legal advice. Any broader release needs a new risk, legal, security, load, reliability, language, and support review.

## Current handover state and outstanding owner actions

- Latest code increment fixes a hosted-workspace autosave race: writes are serialized per account, an edit revision prevents older requests from claiming a newer edit was saved, and data clear waits for an in-flight save before deletion. Regression coverage checks overlapping edits and delete ordering.
- A localized retry action now recovers failed hosted workspace sync without discarding in-memory edits. Failed initial reads retry hydration; failed saves retry the latest revision.
- Latest local verification: 95 tests pass with `npx vitest run --configLoader native`; `npm run lint` passes. Standard `npm run build` cannot write TypeScript build-info in `node_modules` under this sandbox. App/API TypeScript checks with build-info directed to `/private/tmp` and Vite production bundle output to `/private/tmp/vakilvaani-dist` both pass. Re-run standard CI/build in a normal writable checkout before release.
- The repo has no configured Supabase/Vercel staging project or credentials. The user said they will configure staging later. A GitHub Actions CI workflow now exists at `.github/workflows/ci.yml`, but this workspace has no verified Git remote or GitHub run; check Git metadata/remote before release.
- External actions that code alone cannot complete: provision staging/SMS/domain, configure secrets, apply and validate migrations, security and privacy review, counsel review, Maharashtra advocate review, Marathi/Hindi native-speaker review, target-device testing, recruitment/consent, pilot results, and production go/no-go approval.
- Keep the goal active and continue completing independent local work. This file and [`CONVERSATION_HISTORY.md`](CONVERSATION_HISTORY.md) are the handover; refresh them after each meaningful work cycle.
