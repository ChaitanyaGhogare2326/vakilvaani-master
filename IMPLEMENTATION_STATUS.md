# VakilVaani implementation status

This file tracks the requirements in the supplied Complete Project and Design Document. It separates implemented prototype behavior from work that needs provider credentials, advocate review, or real pilot data.

## Implemented in this work cycle

- Fixed a hosted-workspace autosave race: account writes are serialized, each account edit increments a revision, and the app only marks the workspace saved when the latest revision is persisted. Personal-data deletion now waits for an already-running save before writing its deletion tombstone and removing cloud data, preventing a late in-flight upsert from recreating the workspace. Added regression tests for overlapping writes and delete ordering.
- Added a localized retry action for failed hosted workspace sync. A retry reuses the in-memory account state and saves its latest revision instead of reloading or discarding it; failed initial reads retry hydration. Regression coverage checks failed-save recovery preserves edits.

- Older saved document analyses are normalized before rendering, preventing a blank document screen after an app update. Repeated fictional sample documents are consolidated by stable sample ID.
- Route changes return to the top of the screen. A localized error boundary keeps a screen rendering failure from blanking the app shell.
- Manually checked the citizen home, document, checklist, share, and advocate inbox screens at 320 px and 390 px viewport widths, and the document form at 1024 px. The sample notice date check and explanation rendered without new runtime errors. This is a browser preview check, not a native-device usability study.
- Production builds now block unconfigured local-demo access by default; `VITE_ALLOW_DEMO_MODE=true` explicitly opts into fictional-data demos. Added a localized setup notice and documented the deployment flag.
- Date-based advocate hearings no longer require a time; the unit expectation and diary display now match that behavior.
- OCR dates that create a deadline now require an explicit source check before the document can be saved. The UI shows date text and on-device crops from matching OCR lines; it stores the crop with the local document. The gate also applies to dates in manually entered text.
- PDF uploads are rendered page-by-page and sent through the same Marathi/Hindi/English OCR/date-crop flow. Files over 20 MB and PDFs over 10 pages are rejected with localized guidance; the lowest readable-page confidence is used for the low-confidence gate.
- File OCR now lazily creates one Tesseract worker and reuses it for every page in a PDF; the worker is terminated on success, OCR failure, quality-warning early return, or cancellation. Added regression tests for lazy creation, reuse, single termination, and close-during-initialization. Runtime improvement still needs measurement on older Android devices.
- OCR now explicitly requests Tesseract `blocks` output for images and PDF pages because date-source crops depend on line bounding boxes; text-only output is the library default. Added a regression check for the required layout output option.
- OCR now reports model preparation separately from page recognition, shows the current PDF page out of the file total, and displays the worker's per-page progress. Status and progress labels are localized in English, Hindi, and Marathi; the status is announced politely to assistive technology.
- Reopened the Marathi document screen at a 320 px viewport after the progress UI change; controls stayed within the visible column. A real OCR run was not triggered, so the active progress state still needs browser/device verification.
- Confirmed deadline dates drive urgency, checklist dates, and shared brief deadlines. Dates that have not been confirmed are excluded from those outputs.
- Added opt-in device notifications for confirmed document deadlines, confirmed spoken matter dates, and non-sample advocate hearings. The checks run while the app is open or when it regains focus and use the 7-day, 1-day, and same-day offsets. Sample hearings are excluded.
- Tightened reminder eligibility so document deadlines require `dateConfirmed === true` and are excluded when marked conflicted; legacy records with no confirmation state no longer alert. Spoken-date reminder keys now use the date rather than its mutable list position. Added regression tests for unconfirmed, conflicting, sample, and stable-key cases.
- Advocate briefs are limited to 150 words; full structured details remain in the matter record.
- Same-day diary warnings now show matter/court counts and a count-based severity. The message explicitly says that route distance and listing times are not verified.
- Added a local JSON export and clear-my-data control. Clearing removes the demo session and user-entered state from this browser, then restores fictional sample records.
- Upgraded React Router and Vitest; the current full dependency audit reports zero known vulnerabilities.
- Production TypeScript/Vite build succeeds after these changes.
- Updated the service-worker privacy note to distinguish fictional demo storage from hosted account workspaces, which remain outside Cache Storage and browser persistent case-data storage.
- Added a Supabase phone/password auth adapter, phone OTP flow, account-scoped in-memory workspace state, cloud sync, and a SQL migration with RLS policies for profiles, workspaces, advocate directory, consented briefs, and private file storage.
- Hosted account workspace edits are now kept in memory and synced to Supabase instead of being persisted as plaintext case data in `localStorage`; fictional demo state remains device-persistent. A legacy-cache migration removes an old account cache only after confirmed upload and an unchanged snapshot. Differing cloud/cache records are preserved for review and trigger an explicit unencrypted-cache warning; the user export includes both copies as `legacyDeviceCopy`, followed by explicit, snapshot-checked cleanup. Failed cloud reads disable autosave to avoid overwriting the cloud copy; edits made before recovery stay in memory until the user exports/reviews and explicitly discards them or chooses another recovery path. Regression tests cover demo persistence, legacy export/cleanup, and hosted-account non-persistence.
- Account hydration and cloud deletion callbacks are ignored for UI state if the active account changed while a request was pending. Privacy deletion now retains the browser account copy until remote workspace/share/file cleanup succeeds; failures remain visible and preserve the local copy. A user-scoped server tombstone prevents a stale browser cache from silently re-uploading after workspace deletion. Storage cleanup treats an empty folder as success and paginates/batches large folders. Clearing an advocate workspace also removes briefs assigned to that advocate through a recipient-scoped RLS policy. This clears workspace/share/file data; it does not delete the authentication account or retained profile/phone.
- Added a separate permanent account-closure action for configured hosted accounts. The server route validates the caller's bearer token, requires an explicit confirmation value, deletes owned private files before hard-deleting the Auth user, and relies on database foreign-key cascades for account rows. The current tab's account workspace is dropped from memory and the UI warns that other devices may retain access until their JWTs expire. Requires `SUPABASE_SERVICE_ROLE_KEY` on the server and staging validation; closure is not available in local demo mode.
- Added migration `202611290003_active_profile_storage_policies.sql` so private Storage upload/read/delete also require an active verified profile. This closes the stale-JWT Storage path after suspension or account closure; the migration still needs staging application and old-token verification.
- Added migration `202611290004_active_profile_data_policies.sql` after a static review found that stale authenticated sessions could still reach workspace and shared-brief rows after profile suspension. It gates workspace, deletion-tombstone, and share policies on active verification, limits citizen sharing to citizen profiles, and prevents phone metadata updates from automatically changing a suspended profile back to verified. The migration requires staging application and RLS testing.
- The optional AI endpoint now checks the caller's current own-profile status after validating the Supabase JWT, and rejects suspended or pending accounts before quota/provider use. Added API regression coverage for active access and suspended-account rejection.
- Hosted app tabs now recheck the account profile on focus/visibility and every two minutes while active. The workspace is hidden while access is checked; a suspended/pending profile is signed out, and temporary profile-check failures keep the workspace hidden with retry/sign-out controls. The approval rule is shared between login, restored sessions, and these checks. Unit tests cover its role and status cases; the live Supabase recheck still needs verification.
- Replaced inaccurate phone-only privacy assurances with separate browser-demo and signed-in-account explanations, and disclosed browser speech processing and optional AI text transmission. Privacy controls now explain that signed-in account deletion includes the cloud copy.
- Demo signup no longer writes the entered phone number into local session metadata.
- Added an on-device, non-blocking image quality advisory before OCR for low resolution, very dark/bright appearance, and low edge detail. Photo checks now sample directly into a maximum 384 px canvas instead of allocating a full-resolution duplicate; the original photo is still sent to OCR unchanged. It checks rendered PDF pages too; PDF warnings identify the first flagged page. Users can choose a clearer file or continue. Thresholds remain uncalibrated. File-request guards prevent older OCR work or stale quality prompts overwriting a newer file or user edit. Added bounded-sample regression coverage.
- Citizens can append separate photo pages one at a time, up to 10 pages. OCR text is joined in page order, date evidence is combined, and the existing 10-page PDF path remains. The date confirmation gate applies to dates across the combined text.
- AI privacy copy now matches the actual opt-in calls: spoken matter description completion and advocate client-update translation. It no longer says document text is sent for document explanations, which remain rules-based; disconnected demo AI is labeled.
- Optional AI helper functions now apply browser-side masking for common email, Aadhaar-like, mobile, and CNR-like identifiers; advocate client updates also mask the known client name. Summary completion additionally masks the party and location already identified by local rules. Placeholders are restored only in the browser after the response. The current UI calls summary completion and translation; document explanations remain rules-based. Unknown names and phrases can still escape this heuristic; provider terms and adversarial redaction review remain launch gates.
- Added `docs/BLUEPRINT_GAP_MATRIX.md`, which maps the Technical Build Blueprint to implementation evidence, partial gaps, and external pilot gates.
- Added `docs/STAGING_RELEASE_CHECKLIST.md` with staging setup, RLS and deletion scenarios, AI-secret checks, recovery tests, and pilot go/no-go gates. No live project is configured yet.
- Localized the advocate inbox, voice calendar, matter list, and key matter actions using the existing Marathi/Hindi/English selector. Calendar dictation now requests speech in the selected UI language; inbox summaries use the citizen's language for speech. Date/time formatting follows the selected locale. Native-speaker review remains required.
- Manually checked the localized advocate inbox, calendar, unsaved hearing form and matter page in the running browser at its desktop viewport. A synthetic Marathi hearing phrase populated the expected name/date/court fields and showed the existing same-day clash warning; the form was cancelled without saving. This does not verify mobile widths, native devices, speech recognition or language quality.
- Corrected advocate matter-view copy so the missing-document label follows the selected language and saved updates are accurately described as app timeline drafts that are never sent as real messages (for both demo and hosted workflows).
- If more than one distinct date qualifies as a stated deadline, the document review now warns before save, suppresses the countdown, marks a deadline conflict, and tells the citizen to ask an advocate which date applies. The source dates still pass through the existing date-review gate; a regression test checks that no first-date guess is stored. A desktop browser walkthrough confirmed the Marathi multi-date warning, both candidate dates, unchecked confirmation, and disabled Explain action. The final plural confirmation and missing-image wording was then tightened in all three languages and covered by the passing local checks; that exact final checkbox copy was not separately browser-inspected.
- After the hosted sync recovery change, all 95 tests pass with `npx vitest run --configLoader native`, and `npm run lint` passes. The normal `npm run build` could not write TypeScript build-info files under `node_modules` because this sandbox blocks those writes. Re-running both TypeScript project checks with build-info redirected to `/private/tmp`, plus `vite build --configLoader native --outDir /private/tmp/vakilvaani-dist`, succeeded; API routes are included in the node TypeScript check. Vitest still prints a non-failing warning that `--localstorage-file` has no valid path. The OCR progress UI and active-session gate still need browser/device walkthroughs with configured Supabase. Migrations 003 and 004 have not been applied or verified against staging.
- Added a phone-based password recovery flow: request an SMS OTP without creating a new account, verify the code, set a new password, then resume normal profile verification.
- Connected citizen brief sending and the advocate inbox to the RLS-protected share table and verified-advocate directory in configured Supabase mode; demo mode remains local.
- Protected optional AI requests with Supabase bearer-token validation and a shared per-user minute quota through a server-only RPC. Added required server variables to `.env.example`.
- Added a multilingual, offline candidate extractor for document type, 16-digit CNRs, common case-number forms, court-name lines, party lines, sections/acts, and date mentions. Each candidate is displayed with its source line; explanation sentences also show heuristic source-line candidates. The UI clearly labels these as unverified and asks the user to check the original.
- Added source-linked candidate fields for hearing-purpose and action wording. Documents with an unrecognized class now explicitly ask the citizen to seek advocate review and link toward the consent-based advocate-sharing flow.
- Added simple English/Hindi/Marathi advice-intent detection in the spoken flow. It warns that the app will not decide case-specific questions, offers the 15100 legal-aid line, provides a direct advocate-share step after summary confirmation, and marks the request in the advocate brief when the citizen chooses to share the summary.
- Rechecked production dependencies: zero known vulnerabilities. Vite still warns that the lazy PDF chunk is just over 500 kB and the PDF worker is large.

## Already present in the prototype

- Three-language citizen flow, speech input with editable transcript, limited follow-up questions, confirmation of a structured summary, rules-based document explanation, checklists, legal-aid contact, consent-filtered local brief flow, advocate inbox, voice diary, matter timeline, and advocate-approved client-update drafts.
- Responsive layouts, reduced-motion support, route transitions, splash screen, and PWA shell.
- Low-confidence OCR rejection, cautious rule-based deadlines, date-only hearing clash detection, and sample-data labels.

## Still required for a production-ready implementation

### Backend, accounts, and data protection

- Provision the Supabase project, configure its SMS provider, apply and review the migration, set browser/server environment values, and verify advocate credentials. No project credentials/account were supplied, so hosted auth, sync, brief sharing, RLS, or the database quota have not been exercised against a live service.
- Set and verify an explicit session lifetime policy, define retention/deletion, backups, and incident procedures. New hosted case workspace data is memory-only until cloud sync; offline use for hosted accounts is unavailable. Conflicting legacy account caches remain plaintext until compared and removed. Supabase Auth persists its session in browser storage; the app now removes its duplicate hosted role/name record on startup and retrieves profile data from Supabase. Review the remaining shared-device behavior.
- Verify the recovery OTP flow with the configured SMS provider, including expired/reused codes, provider errors, and accounts that are pending advocate verification.
- Have a security reviewer inspect the migration and deployed policies. Code and SQL are scaffolding until applied and exercised in a configured Supabase project.

### Document understanding and safety

- Add OCR deskew/denoise, broader Marathi/Hindi/English evaluation, and measured character error rate.
- Improve classifier/extractor coverage across document formats and test whether unknown/low-confidence documents reliably reach human review. Current matching is heuristic and has no measured macro-F1/extraction accuracy.
- Validate explanation-to-source matching as a faithful pointer (current source lines are token-overlap candidates) and add a legal glossary that preserves each original legal term beside its plain-language meaning.
- Curate document checklists with practicing advocates and record version/source metadata.
- Review all Marathi/Hindi copy, legal explanations, and urgency behavior with native speakers and qualified Maharashtra advocates.
- Evaluate the advice-intent detector on labeled, multilingual questions and review its false-negative/false-positive behavior with advocates; its current keyword rules are not a complete intent classifier.

### Voice and reminders

- Browser speech recognition and speech synthesis remain device/browser dependent. Neural Indic speech, reliable word error rate, speech quality/comprehension scores, date-by-date readback, and noise testing need model/provider selection and evaluation.
- Notifications are best-effort while this browser app is running or reopened. Reliable background reminders when the app is closed need a push server, service worker push subscription, job scheduler, and provider credentials. SMS/WhatsApp delivery also needs an approved provider and consent workflow.
- Same-day diary severity uses matter and court counts only. Distance and travel-time ranking need verified court locations and a routing/geocoding source, then advocate review.

### Sources, evaluation, and hackathon evidence

- Verify direct official judgment sources and have an advocate confirm each short summary and whether later law changed its effect.
- Run the four-week pilot described in the design document with participating advocates and citizens. Record consent, anonymized baselines, OCR CER, classifier macro-F1, extraction accuracy, explanation faithfulness, ASR WER, TTS comprehension, and clash recall. No pilot data or results have been collected; none should be inferred or invented.
- Write the impact section from measured pilot results. A results-based impact claim cannot be completed before the pilot.
- Complete provider-specific deployment, secrets, backup/restore, deletion, and incident procedures after the live stack is provisioned.

## Current prototype caveats

- New hosted account workspace edits are not written to `localStorage`; they remain in memory until cloud sync. A differing legacy account cache can still be plaintext in this browser and is called out in the UI. Fictional demo data and its non-document session metadata remain device-persistent. Do not use real client documents in this prototype until the remaining security and live-backend checks pass.
- Development runs can use the labeled local demo flow without Supabase; production builds block it unless `VITE_ALLOW_DEMO_MODE=true` is set for a fictional-data showcase. Configured Supabase paths exist but have not been exercised against a live project.
- Approving a client update creates an app record/draft; it does not deliver a message to a real client.
- OCR runs in the browser; automatic page framing and image preprocessing are not included. Photo pages can be added sequentially up to 10; PDF support is limited to 10 pages and 20 MB.
- Device reminders cannot guarantee delivery while the app is closed.
## Evaluation results

Synthetic, author-written, not advocate-validated development data.
Advice intent (24 examples per group): precision/recall 100% for en, hi, mr, hi-rom, and mr-rom.
Notice set (30 cases): kind, sender, amount, and deadline outcome accuracy 100% each.
Confident-wrong deadlines: 0; ask-advocate/no-computed-date rate: 70%.
OCR synthetic set (12 rendered images): English CER 0.00% across four degradation groups; Hindi CER 0.00% clean, blur, and rotation, 1.28% low-light; Marathi CER 0.00% clean and blur, 1.28% rotation, 2.56% low-light. Synthetic, not advocate-validated; real notice photos are pending.
