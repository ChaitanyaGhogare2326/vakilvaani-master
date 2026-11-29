# Notice parser evaluation fixtures

`cases.jsonl` contains 30 synthetic, author-written, not advocate-validated fictional notices in English, Hindi, and Marathi. Each record includes expected kind, sender, amounts, and deadline outcome. It covers receipt-based periods, third-party promises, negations, multiple candidate dates, and missing or ambiguous deadlines.

Run `npm run eval:explain` to print per-field accuracy, the confident-wrong deadline count, the ask-advocate rate, and each failure. These examples are a development check only; advocate review and real notice photos are pending.
