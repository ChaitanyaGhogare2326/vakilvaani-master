# Human validation tasks

1. **Real-photo OCR set:** Print fictional notices, photograph five to ten different pages, and save each image with a same-basename `.txt` ground-truth transcription under `eval/ocr/`. Include Marathi, Hindi, and English examples and note which language(s) each image contains. Do not use real case records.
2. **Voice sessions:** Run [VOICE_TEST_SCRIPT.md](VOICE_TEST_SCRIPT.md) with three Marathi speakers and three Hindi speakers on an Android phone. Save a copy of its results table with the date and conditions in `docs/voice-results/`. Native speakers should correct any test phrase that sounds unnatural before recording.
3. **Blind advice holdout:** Write about forty advice and forty not-advice lines in your own words to `eval/holdout/advice_holdout.jsonl`. Do not show these lines to the agent or tune against them. Run `npm run eval:advice -- --file eval/holdout/advice_holdout.jsonl` once after freezing the detector; save the unedited output in `eval/holdout/advice_holdout_results.txt`.
4. **Wispr Flow check:** The Wispr recording upload path is not implemented; obtain approval for that external audio transmission before enabling it. Verify the official API details and Marathi language behavior first. Once the path is implemented and credentials are configured, run the manual check and save observations in `docs/voice-results/`.
5. **Advocate review:** Ask a practicing advocate to complete [ADVOCATE_REVIEW_SHEET.md](ADVOCATE_REVIEW_SHEET.md) using fictional examples and return the sheet in `docs/advocate-review/`. Leave every result blank until the review happens.
6. **Native copy review:** Have Marathi and Hindi speakers review all interface, voice-test, and legal-explanation copy. Record corrections in a separate review file; do not silently edit copy before review.

Set WISPR_API_KEY in Vercel and .env.local, then say one sentence each in Marathi, Hindi and English and record the results.
