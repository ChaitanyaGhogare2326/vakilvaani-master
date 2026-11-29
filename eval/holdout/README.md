# Blind advice-intent holdout

Use JSONL with one object per line: `{ "text": "...", "lang": "en|hi|mr|hi-rom|mr-rom", "label": "advice|not_advice" }`.

Write about 40 advice-seeking and 40 non-advice lines in your own words to `advice_holdout.jsonl`. Keep this set blind: do not show it to the agent, inspect it during development, or tune the detector against it. Run `npm run eval:advice -- --file eval/holdout/advice_holdout.jsonl` once after the detector is frozen and save the printed result separately.
