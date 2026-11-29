# VakilVaani staging and release checklist

Updated 29 November 2026. This is a preparation checklist, not evidence that a staging or production release has passed.

## 1. Create an isolated staging environment

- [ ] Create a Supabase project used only for staging and a separate Vercel preview/deployment target.
- [ ] Enable phone authentication and configure the SMS provider and OTP template.
- [ ] Apply migrations `202611290001_vakilvaani_secure_data.sql` through `202611290004_active_profile_data_policies.sql` in numeric order; save all migration results in the deployment record.
- [ ] Set browser variables in the local ignored `.env.local` and Vercel preview environment: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- [ ] Set server-only variables in the Vercel preview environment: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `GROQ_API_KEY` / `GROQ_MODEL`.
- [ ] Confirm the service-role key and model key are never included in any `VITE_` variable, client bundle, logs, or chat.
- [ ] Keep `VITE_ALLOW_DEMO_MODE` unset/false for staging auth tests; only set it to `true` for an isolated fictional-data showcase.
- [ ] Use fake test accounts and synthetic documents only. Do not upload real legal documents during setup.

## 2. Verify account and access controls

- [ ] Create a citizen account, complete SMS verification, sign out, and sign back in.
- [ ] Request password recovery, use an OTP, set a new password, and verify expired/reused/invalid codes fail safely.
- [ ] Confirm self-requested advocate role metadata does not grant advocate access or directory listing.
- [ ] Promote a staging-only advocate through an administrator path and confirm only verified, accepting advocates appear in the citizen directory.
- [ ] With two citizen accounts, verify neither can read, update, or delete the other's workspace.
- [ ] Verify a citizen can create a share only for a verified advocate and only after the UI consent step.
- [ ] Verify a different citizen and an unassigned advocate cannot read or mark that share as read.
- [ ] Verify the assigned advocate can read the share and update only its `read_at` field.
- [ ] Verify the citizen can revoke their own share and an advocate can delete only a share assigned to their own account during workspace cleanup.
- [ ] Verify private storage blocks cross-account paths and allows only the owner path.
- [ ] Verify storage access also fails for a suspended profile and for an old, still-unexpired JWT after permanent account closure; neither can list/read/upload/delete private objects.
- [ ] Verify workspace, tombstone, and brief reads/writes/deletes fail with a still-unexpired JWT after profile suspension; verify phone metadata updates do not reactivate a suspended profile.
- [ ] Verify the optional AI endpoint rejects suspended and pending profiles before quota consumption or upstream-provider calls.
- [ ] After hosted sign-in, verify there is no duplicate `vakilvaani:session` name/role record in browser storage; confirm the data export still includes current profile fields.
- [ ] Leave the app open, suspend the staging profile, and verify access is hidden on tab focus or within the two-minute active-session recheck. Simulate a profile-check network failure and confirm the workspace stays hidden until retry succeeds or the user signs out.
- [ ] Verify `consume_vakilvaani_ai_limit` is unavailable to browser roles and callable by the configured service role only.

## 3. Verify app behavior and recovery

- [ ] Test cloud save, reload, account switch, slow/stale responses, network loss, retry, and recovery without overwriting cloud state.
- [ ] Test workspace export and deletion for both citizen and advocate test accounts; confirm assigned briefs/files are handled, a stale legacy cache is not re-uploaded after deletion, and account profile retention is understood.
- [ ] Permanently close a disposable staging account; verify owned storage objects are removed before Auth deletion, foreign-key rows cascade, the client session clears, and existing JWTs on another device behave according to the configured expiry policy.
- [ ] Verify `account_data_tombstones` is readable/writable only by its owner, cannot be deleted by a browser role, and does not reveal another user's deletion status.
- [ ] Test all date confirmation and OCR quality gates with synthetic Marathi, Hindi, English, low-light, overexposed, low-resolution, and multipage files.
- [ ] Confirm PDF warnings identify the page and that the user can continue without losing the upload.
- [ ] Confirm optional AI is off by default, only enabled after explicit opt-in, rejects unauthenticated requests, obeys quota, and does not expose secrets. Review redaction misses and provider retention/processing terms before enabling it.
- [ ] Confirm no real message, SMS reminder, or advocate update is implied by a local draft or browser notification.
- [ ] Run `npm test`, `npm run build`, and `npm run lint` against the exact release commit.

## 4. Pilot go/no-go gates

- [ ] Review migration, RLS, storage policy, auth/session behavior, backup/restore, deletion, retention, incident response, and provider terms with a security reviewer.
- [ ] Have practicing Maharashtra advocates approve the legal content, urgency behavior, referral wording, consent flow, and checklists.
- [ ] Have Marathi and Hindi native speakers review UI, speech, explanations, warnings, date reading, and back-translations.
- [ ] Test with representative Android devices, slow/intermittent networks, keyboard-only use, screen readers, and 320 px layouts.
- [ ] Freeze a synthetic, double-reviewed evaluation set and thresholds before running OCR, classification, extraction, faithfulness, ASR/TTS, and diary measurements.
- [ ] Obtain pilot protocol approval, recruitment, participant consent, minimal-data plan, retention/deletion dates, and adverse-event process before any real case material is used.
- [ ] Publish a go/no-go decision with measured results and remaining limitations. Do not call the app ready for unsupervised public legal use based on a successful build alone.

## 5. Release and deployment operations

- [ ] Establish the source Git repository/remote and protect the release branch. Preserve the reviewed commit and a known rollback target.
- [ ] Connect the repository to its Git remote and confirm `.github/workflows/ci.yml` runs `npm ci`, `npm test`, `npm run lint`, and `npm run build` for pull requests and release commits. The workflow is present locally but has no verified GitHub run. Use Node 22.13.0 or newer in the 22.x line (PDF.js requirement).
- [ ] Keep separate Vercel preview/staging and production projects/environments. Verify preview deployments do not inherit production secrets or data.
- [ ] Deploy the release candidate to preview from the exact CI-passing commit. Check TLS, domain, PWA install/update, routing, API routes, Supabase connection, and the production demo-mode guard.
- [ ] Verify server secrets are configured in the correct environment and are absent from browser bundles, static assets, client logs, source maps, and repository history. Rotate immediately if exposed.
- [ ] Verify monitoring and alert ownership for API failures, auth/SMS errors, quota exhaustion, database/storage capacity, and deletion/backup failures. Keep logs minimal and redacted; do not log case content or credentials.
- [ ] Run a backup restore drill and document RPO/RTO, retention, restore owner, rollback, and emergency shutdown contacts before a real-user release.
- [ ] Promote only the same reviewed commit to production after all go/no-go sign-offs. Verify demo mode is off, correct service endpoints are selected, and a rollback can be executed.

## 6. Supervised pilot operations and closeout

- [ ] Confirm the actual pilot scope, district, participating advocates, adult participant count, onboarding and support coverage, protocol approvals, consent materials, and safety contact. The draft plan proposes about five advocates and 100 citizens over four weeks; this is not confirmed recruitment.
- [ ] Start with synthetic data and an advocate-only rehearsal. Record version and configuration before any pilot participant is onboarded.
- [ ] For each pilot event, record only the agreed minimal, de-identified metrics and incident data. Keep identity keys separate; honor withdrawal, consent revocation, retention, and deletion dates.
- [ ] Have an advocate review uncertain/high-risk documents and every safety incident. Pause use for any serious privacy incident or repeated harmful extraction error according to the approved protocol.
- [ ] At closeout, confirm scheduled data deletion, review the measured metric table and adverse events, obtain the go/no-go decision, and update the impact narrative only with observed results.

## Current status

Not started against a live project. Supabase and Vercel configuration, account credentials, SMS setup, provider review, a Git remote, a GitHub CI run, and pilot participants are not available in the local workspace. The CI workflow exists locally at `.github/workflows/ci.yml`. The implementation status and blueprint matrix remain the source of truth for current code evidence. Completion path and conversation decisions are recorded in `PROJECT_HANDOVER.md` and `CONVERSATION_HISTORY.md`.
