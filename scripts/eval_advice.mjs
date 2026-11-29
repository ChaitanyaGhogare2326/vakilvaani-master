import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const defaultFile = new URL('../eval/advice_intent.jsonl', import.meta.url)
const fileIndex = process.argv.indexOf('--file')
const file = fileIndex === -1 ? defaultFile : resolve(process.argv[fileIndex + 1] ?? '')
if (fileIndex !== -1 && !process.argv[fileIndex + 1]) throw new Error('Usage: npm run eval:advice -- --file <path>')
const detectorUrl = new URL('../src/lib/adviceIntent.ts', import.meta.url)
const { asksForCaseAdvice } = await import(pathToFileURL(resolve(new URL(detectorUrl).pathname)).href)
const rows = (await readFile(file, 'utf8')).split(/\r?\n/).filter(Boolean).map((line, i) => {
  const row = JSON.parse(line)
  if (typeof row.text !== 'string' || !['en', 'hi', 'mr', 'hi-rom', 'mr-rom'].includes(row.lang) || !['advice', 'not_advice'].includes(row.label)) throw new Error(`Invalid row ${i + 1}`)
  return row
})
const metrics = new Map()
const falseNegatives = []
const falsePositives = []
for (const row of rows) {
  const m = metrics.get(row.lang) ?? { tp: 0, fp: 0, fn: 0, tn: 0 }
  const predicted = asksForCaseAdvice(row.text)
  const actual = row.label === 'advice'
  if (predicted && actual) m.tp++
  else if (predicted && !actual) { m.fp++; falsePositives.push(row) }
  else if (!predicted && actual) { m.fn++; falseNegatives.push(row) }
  else m.tn++
  metrics.set(row.lang, m)
}
for (const [lang, m] of metrics) {
  const precision = m.tp + m.fp ? m.tp / (m.tp + m.fp) : 0
  const recall = m.tp + m.fn ? m.tp / (m.tp + m.fn) : 0
  console.log(`${lang}: precision ${(precision * 100).toFixed(1)}% (${m.tp}/${m.tp + m.fp}), recall ${(recall * 100).toFixed(1)}% (${m.tp}/${m.tp + m.fn}), n=${m.tp + m.fp + m.fn + m.tn}`)
}
console.log(`False positives: ${falsePositives.length}`)
for (const row of falsePositives) console.log(`  [${row.lang}] ${row.text}`)
console.log(`False negatives: ${falseNegatives.length}`)
for (const row of falseNegatives) console.log(`  [${row.lang}] ${row.text}`)
