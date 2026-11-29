# OCR evaluation

The generated files ending in `_synthetic.png` and `.txt` are synthetic, author-written, not advocate-validated. They were rendered with a Devanagari-capable system font and include clean, blur, rotation, and low-light variants. They are a pipeline smoke test, not a proxy for real notice accuracy.

Generate them with `npm run eval:ocr:generate`; run `npm run eval:ocr` to report character error rate (Levenshtein edits over NFC-normalized Unicode code points divided by ground-truth code points), grouped by language and degradation. Filenames must begin `eng|hin|mar_<degradation>_`; every image needs a same-basename UTF-8 `.txt` transcription. Add real fictional printed-notice photos and manually checked ground truth here for a meaningful evaluation. Do not put real case records in this directory.

Tesseract.js may need network access on first run to obtain its language data. If it cannot initialize in the current environment, keep the script and report the limitation instead of substituting guessed scores.
