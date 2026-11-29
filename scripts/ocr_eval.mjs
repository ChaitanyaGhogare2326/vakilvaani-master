import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdir } from 'node:fs/promises'
import { createWorker } from 'tesseract.js'
const root = resolve(new URL('../eval/ocr/', import.meta.url).pathname)
function distance(a, b) {
  const x = Array.from(a.normalize('NFC'))
  const y = Array.from(b.normalize('NFC'))
  let previous = Array.from({ length: y.length + 1 }, (_, i) => i)
  for (let i = 1; i <= x.length; i++) {
    const current = [i]
    for (let j = 1; j <= y.length; j++) current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    previous = current
  }
  return previous[y.length]
}
const files = await readdir(root)
const images = files.filter((file) => file.endsWith('.png'))
if (!images.length) throw new Error('No images found. Add image/.txt pairs in eval/ocr/')
const cachePath = resolve(tmpdir(), 'vakilvaani-tesseract-cache')
await mkdir(cachePath, { recursive: true })
const worker = await createWorker(['mar', 'hin', 'eng'], undefined, { cachePath })
const groups = new Map()
try {
  for (const image of images) {
    const truthFile = image.replace(/\.png$/, '.txt')
    if (!files.includes(truthFile)) { console.error(`Skipping ${image}: no matching ground-truth .txt`); continue }
    const [, lang, degradation] = image.match(/^(eng|hin|mar)_([^_]+)_/) ?? []
    if (!lang) { console.error(`Skipping ${image}: name must start with eng|hin|mar_<degradation>_`); continue }
    const truth = await readFile(`${root}/${truthFile}`, 'utf8')
    const result = await worker.recognize(`${root}/${image}`)
    const recognized = result.data.text ?? ''
    const key = `${lang}/${degradation}`
    const group = groups.get(key) ?? { errors: 0, chars: 0, count: 0 }
    group.errors += distance(recognized, truth)
    group.chars += Array.from(truth.normalize('NFC')).length
    group.count++
    groups.set(key, group)
  }
} finally { await worker.terminate() }
for (const [key, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) console.log(`${key}: CER ${(group.errors / Math.max(group.chars, 1) * 100).toFixed(2)}% (${group.errors}/${group.chars} edits/chars; ${group.count} images)`)
