import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const fixture = new URL('../eval/notices/cases.jsonl', import.meta.url)
const sourcePath = resolve(new URL('../src/lib/explain.ts', import.meta.url).pathname)
const textPath = pathToFileURL(resolve(new URL('../src/lib/text.ts', import.meta.url).pathname)).href
const tempDir = await mkdtemp(`${tmpdir()}/vakilvaani-explain-`)
const tempModule = `${tempDir}/explain.ts`
const source = (await readFile(sourcePath, 'utf8')).replace("from './text'", `from '${textPath}'`)
await writeFile(tempModule, source)
const { explainDocument } = await import(pathToFileURL(tempModule).href)
const rows = (await readFile(fixture, 'utf8')).split(/\r?\n/).filter(Boolean).map(JSON.parse)
const counts = { kind: [0, 0], sender: [0, 0], amounts: [0, 0], deadline: [0, 0] }
let askAdvocate = 0
let confidentWrong = 0
const failures = []
for (const row of rows) {
  if (!row.synthetic) throw new Error(`${row.id} is not marked synthetic`)
  const actual = explainDocument(row.text, row.lang, new Date(2026, 10, 28), row.receivedIso ?? null)
  const expected = row.expected
  const fields = {
    kind: actual.kind === expected.kind,
    sender: actual.sender === expected.sender,
    amounts: JSON.stringify([...actual.amounts].sort((a,b)=>a-b)) === JSON.stringify([...expected.amounts].sort((a,b)=>a-b)),
    deadline: expected.deadline.outcome === 'deadline'
      ? actual.deadlineIso === expected.deadline.iso && actual.deadlineBasis === expected.deadline.basis
      : actual.deadlineIso === null && actual.deadlineDays === expected.deadline.days,
  }
  if (!actual.deadlineIso) askAdvocate++
  const deadlineConfidentWrong = expected.deadline.outcome === 'ask_advocate' ? Boolean(actual.deadlineIso) : Boolean(actual.deadlineIso && actual.deadlineIso !== expected.deadline.iso)
  if (deadlineConfidentWrong) confidentWrong++
  for (const key of Object.keys(fields)) {
    counts[key][1]++
    if (fields[key]) counts[key][0]++
    else failures.push(`${row.id} ${key}: expected ${JSON.stringify(expected[key] ?? expected.deadline)}, got ${key === 'deadline' ? JSON.stringify({ iso: actual.deadlineIso, days: actual.deadlineDays, basis: actual.deadlineBasis, lines: actual.lines }) : JSON.stringify(actual[key])}`)
  }
}
for (const [field, [correct, total]] of Object.entries(counts)) console.log(`${field} accuracy: ${correct}/${total} (${(100*correct/total).toFixed(1)}%)`)
console.log(`CONFIDENT-WRONG DEADLINE: ${confidentWrong}`)
console.log(`Ask-advocate rate (no computed last date): ${askAdvocate}/${rows.length} (${(100*askAdvocate/rows.length).toFixed(1)}%)`)
console.log(`Failures: ${failures.length}`)
for (const failure of failures) console.log(`  ${failure}`)
await rm(tempDir, { recursive: true, force: true })
