import { mkdir, writeFile } from 'node:fs/promises'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { resolve } from 'node:path'
const root = resolve(new URL('../eval/ocr/', import.meta.url).pathname)
await mkdir(root, { recursive: true })
const fontPath = process.env.DEVANAGARI_FONT || '/System/Library/Fonts/Supplemental/DevanagariMT.ttc'
try { GlobalFonts.registerFromPath(fontPath, 'NoticeDevanagari') } catch { /* system may already have the font registered */ }
const rows = [
  ['eng', 'Recovery Notice', 'Please reply to this notice. The sender states an amount is due.'],
  ['hin', 'वसूली नोटिस', 'कृपया इस नोटिस का जवाब दें। भेजने वाले का कहना है कि रकम बाकी है।'],
  ['mar', 'वसुली नोटीस', 'कृपया या नोटिशीला उत्तर द्या. पाठवणारे म्हणतात की रक्कम बाकी आहे.'],
]
const variants = ['clean', 'blur', 'rotation', 'lowlight']
for (const [lang, heading, body] of rows) for (const degradation of variants) {
  const canvas = createCanvas(1280, 480)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  if (degradation === 'rotation') { ctx.translate(640, 240); ctx.rotate(0.035); ctx.translate(-640, -240) }
  ctx.filter = degradation === 'blur' ? 'blur(1.4px)' : 'none'
  ctx.fillStyle = '#111'; ctx.textBaseline = 'top'
  const family = lang === 'eng' ? 'Arial' : 'NoticeDevanagari'
  ctx.font = `bold 46px "${family}"`; ctx.fillText(heading, 70, 70)
  ctx.font = `32px "${family}"`
  const words = body.split(/\s+/); let line = ''; let y = 160
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (ctx.measureText(candidate).width > 1080 && line) { ctx.fillText(line, 70, y); y += 58; line = word }
    else line = candidate
  }
  if (line) ctx.fillText(line, 70, y)
  ctx.restore()
  if (degradation === 'lowlight') { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(0, 0, canvas.width, canvas.height) }
  const name = `${lang}_${degradation}_synthetic`
  await writeFile(`${root}/${name}.png`, canvas.toBuffer('image/png'))
  await writeFile(`${root}/${name}.txt`, `${heading}\n${body}\n`)
}
console.log(`Generated ${rows.length * variants.length} synthetic image/transcription pairs in eval/ocr`)
