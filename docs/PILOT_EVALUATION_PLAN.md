# Four-week VakilVaani pilot evaluation plan

**Status:** protocol draft only. No participants have been recruited and no measurements have been collected.

## Pilot shape

- One Maharashtra district, about five practicing advocates and about 100 adult citizens.
- Four weeks: week 1 onboarding and baseline; weeks 2–3 supervised use; week 4 follow-up, interviews, and data review.
- Recruit through participating legal-aid groups or advocate offices. Obtain plain-language consent in the participant's preferred language. Participation must not affect access to legal services.
- Use synthetic documents for initial OCR calibration. Only collect real case material after the secure backend, consent, deletion, and access-control work is complete and the advocate/research lead approves the protocol.

## Measures and definitions

| Area | Measure | Calculation / review | Target to set before recruitment |
|---|---|---|---|
| OCR | Character error rate (CER) | Levenshtein distance between OCR and a double-reviewed transcript, divided by reference characters; report by language and document type | Set after a blinded calibration set; do not pool languages to hide failures |
| Classification | Macro-F1 | Per-class precision/recall/F1 on a held-out, advocate-labelled set | Agree the minimum with advocates before testing |
| Extraction | Field exact match and date validity | Exact match for case number/CNR/court/parties/date/action; separately report impossible dates and missed dates | No unsupported date may be treated as confirmed |
| Explanation | Faithfulness and comprehension | Two advocate reviewers mark each factual claim against its source; citizens answer a short teach-back question | Report disagreement and comprehension by language |
| ASR | Word error rate (WER) | Levenshtein word errors divided by reference words, by language/noise condition | Report unknown-name and date errors separately |
| TTS | Comprehension and repeat rate | Participant correctly repeats the next step/date; count requests to replay or slow down | Set by language and literacy group |
| Diary | Clash recall | Of advocate-labelled same-day different-court conflicts, proportion the app flags; also report false alerts | Review route-distance limitations separately |
| Use and access | Task completion and abandonment | Completion of speak, document, checklist, send, and diary tasks; record assistance required | No performance claim without denominator and confidence interval |

## Safety and analysis

1. Freeze the app version, labels, thresholds, and analysis plan before the held-out evaluation.
2. Double-label the reference set; resolve disagreements with a third advocate. Keep a separate hold-out set by person and document so near-duplicates do not leak across sets.
3. Never test legal outcomes by asking citizens to rely on the app. Advocates review date extraction, explanations, and updates; urgent and unclear cases follow the existing human referral route.
4. Record only the minimum data needed. Use participant codes, keep the identity key separately, set a deletion date, and obtain approval before any real document is uploaded.
5. Report raw counts, denominators, language-specific results, missing data, failures, and adverse events. Do not describe targets as results.

## Deliverables after the pilot

A de-identified metric table, advocate review log, participant feedback summary, safety incident log, revised limitations, and a go/no-go recommendation. The impact narrative should be updated with observed results only after this review.
