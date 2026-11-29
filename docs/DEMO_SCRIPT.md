# Three-minute showcase script

Use fictional data only. The deployed showcase build must set `VITE_ALLOW_DEMO_MODE=true`. The README already documents this build-time setting. Do not enter real client information.

## Walkthrough

1. **Start with the citizen voice flow.** Choose Marathi, Hindi, or English. Say: “My landlord gave me a notice about my deposit. I received it yesterday, and I want to understand what it says.” If the microphone is unavailable, paste the same sentence into the typing box or use the keyboard microphone.
2. **Show the review step.** Point out the extracted details and correct one field. Confirm only after checking the summary.
3. **Ask the safety question.** Enter: “Will I go to jail?” Show that the app routes the case-specific question to human review rather than answering it. Mention that this is a prototype rule, not a validated safety guarantee.
4. **Open the built-in fictional recovery notice.** Show its source text and the explanation. The parser may identify a period, but do not present a last date without the citizen entering the actual receipt date. For a stated date, compare the highlighted date evidence with the original notice and pause at the confirmation gate until it matches.
5. **Finish with the advocate brief.** Show that the citizen chooses what to share and that an advocate can review the structured account.

## If something fails

- **Microphone unavailable or permission denied:** use the visible typing box. Say that the current voice input uses the browser speech service and has not been quality-tested for Marathi.
- **Network unavailable:** continue with typing and the built-in fictional sample. Photo OCR and the optional AI assist may need network access on first use.
- **OCR is unclear:** type or paste the notice text. Do not guess a date or amount from a poor scan; ask an advocate to review it.
- **No receipt date or conflicting dates:** leave the deadline unconfirmed and show the ask-advocate path.
