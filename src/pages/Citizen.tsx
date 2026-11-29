import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MATTER_LABEL, useT, type Key } from '../i18n'
import { Disclaimer, MicPanel, Speakable, UrgentBanner } from '../components'
import { applyAnswer, missingItems, refreshUrgency, summarize, type FollowUp, type Summary } from '../lib/extract'
import { countdownLine, explainDocument, prettyDate } from '../lib/explain'
import { analyzeDocument, DOCUMENT_CLASS_LABEL, unresolvedDateMentions, type SourceMatch } from '../lib/documentAnalysis'
import { buildBrief, withDocUrgency, type BriefDoc } from '../lib/brief'
import { checklistFor, LEGAL_AID } from '../lib/checklist'
import { aiFillSummary } from '../lib/ai'
import { authConfigured } from '../lib/auth'
import { listVerifiedAdvocates, shareBriefWithAdvocate, type AdvocateChoice } from '../lib/briefSharing'
import { findAmounts, findDates, formatRupees, yesNoSkip, type Lang } from '../lib/text'
import { assessImageQuality, qualitySampleSize, type ImageQualityIssue } from '../lib/imageQuality'
import { createOcrSession, OCR_OUTPUT_WITH_BLOCKS } from '../lib/ocrSession'
import { daysLeftNow, newMatterId, resetDemo, setState, useStore, type Brief, type CitizenDoc } from '../store'
import { ADVOCATES, SAMPLE_DOCS } from '../sampleData'

const ASK: Record<FollowUp, Key> = { parties: 'askParties', location: 'askLocation', dates: 'askDates' }
const IMAGE_QUALITY_LABEL: Record<ImageQualityIssue, Key> = { lowResolution: 'imageQualityResolution', dark: 'imageQualityDark', bright: 'imageQualityBright', possibleBlur: 'imageQualityBlur' }
const LANG_NAME: Record<Lang, string> = { mr: 'Marathi', hi: 'Hindi', en: 'English' }

function summarySentence(s: Summary, lang: Lang, t: (k: Key) => string): string {
  const parts = [
    `${t('fieldType')}: ${MATTER_LABEL[s.matterType][lang]}.`,
    `${t('fieldParties')}: ${s.parties || t('notProvided')}.`,
    `${t('fieldLocation')}: ${s.location || t('notProvided')}.`,
    `${t('fieldDates')}: ${s.dates.length ? s.dates.map((d) => prettyDate(d.iso, lang)).join(', ') : t('notProvided')}.`,
    `${t('fieldAmounts')}: ${s.amounts.length ? s.amounts.map((a) => formatRupees(a.rupees)).join(', ') : t('notProvided')}.`,
    `${t('fieldWants')}: ${s.wants || t('notProvided')}.`,
    `${t('fieldUrgency')}: ${s.urgent ? t('urgent') : t('notUrgent')}.`,
  ]
  return parts.join(' ')
}

type FieldKey = 'parties' | 'location' | 'dates' | 'amounts' | 'wants'
const FIELD_LABEL: Record<FieldKey, Key> = { parties: 'fieldParties', location: 'fieldLocation', dates: 'fieldDates', amounts: 'fieldAmounts', wants: 'fieldWants' }

// ---------------------------------------------------------------- Screen 1: Speak your matter
export function SpeakScreen() {
  const { t, lang } = useT()
  const draft = useStore((s) => s.draft)
  const nav = useNavigate()
  const [stage, setStage] = useState<'speak' | 'follow' | 'confirm' | 'fix' | 'done'>(draft.summary ? (draft.confirmed ? 'done' : 'confirm') : 'speak')
  const [queue, setQueue] = useState<FollowUp[]>([])
  const [fixing, setFixing] = useState<FieldKey | null>(null)
  const summary = draft.summary

  const save = (s: Summary, confirmed = false) => setState((st) => ({ ...st, draft: { ...st.draft, summary: s, confirmed } }))

  const onSpoken = async (text: string) => {
    let s = summarize(text)
    save(s)
    s = await aiFillSummary(s) // optional; keeps the rule-based result if AI is unavailable
    save(s)
    const q = missingItems(s)
    setQueue(q)
    setStage(q.length ? 'follow' : 'confirm')
  }

  const onAnswer = (ans: string) => {
    if (!summary) return
    const [item, ...rest] = queue
    if (yesNoSkip(ans) !== 'skip') save(applyAnswer(summary, item, ans))
    setQueue(rest)
    if (!rest.length) setStage('confirm')
  }

  const onFix = (text: string) => {
    if (!summary || !fixing) return
    const next: Summary = { ...summary }
    if (fixing === 'dates') next.dates = findDates(text, new Date(), 'nearest')
    else if (fixing === 'amounts') next.amounts = findAmounts(text)
    else next[fixing] = text
    save(refreshUrgency(next))
    setFixing(null)
    setStage('confirm')
  }

  const onYesNo = (ans: string) => {
    const r = yesNoSkip(ans)
    if (r === 'yes') confirm()
    else if (r === 'no') setStage('fix')
  }

  const confirm = () => {
    if (!summary) return
    save(summary, true)
    setStage('done')
  }

  return (
    <section>
      {stage !== 'speak' && <h1>{t('navSpeak')}</h1>}
      {summary?.urgent && <UrgentBanner />}
      {summary?.needsAdvocateReview && stage !== 'speak' && <div className="card warn" role="status"><p>{t('adviceRouteNotice')}</p><a className="btn" href="tel:15100">📞 15100</a></div>}

      {stage === 'speak' && (
        <div className="hero">
          <h1 className="hero-title">{t('tagline')}</h1>
          <MicPanel big lang={lang} prompt={t('tellProblem')} onDone={onSpoken} />
          <div className="chips">
            <span className="chip">🔒 {t(authConfigured ? 'trustAccount' : 'trustPrivate')}</span>
            <span className="chip">🗣️ मराठी · हिंदी · English</span>
            <span className="chip">⚖️ {t('trustAid')}</span>
          </div>
        </div>
      )}

      {stage === 'follow' && queue[0] && (
        <>
          <Speakable key={queue[0]} text={t(ASK[queue[0]])} lang={lang} autoplay />
          <MicPanel key={'m' + queue[0]} lang={lang} prompt={t(ASK[queue[0]])} onDone={onAnswer} minWords={1} />
          <button className="btn ghost" onClick={() => onAnswer('skip')}>{t('skip')} →</button>
        </>
      )}

      {(stage === 'confirm' || stage === 'fix' || stage === 'done') && summary && (
        <div className="card">
          <h2>{stage === 'done' ? '✓ ' : ''}{t('summaryTitle')}</h2>
          <Speakable text={summarySentence(summary, lang, t)} lang={lang} autoplay={stage === 'confirm'} prominent>
            <dl className="summary">
              <dt>{t('fieldType')}</dt><dd>{MATTER_LABEL[summary.matterType][lang]}</dd>
              {(['parties', 'location', 'wants'] as const).map((f) => (
                <FieldRow key={f} label={t(f === 'parties' ? 'fieldParties' : f === 'location' ? 'fieldLocation' : 'fieldWants')}
                  value={summary[f] || t('notProvided')} active={stage === 'fix'} onClick={() => setFixing(f)} />
              ))}
              <FieldRow label={t('fieldDates')} active={stage === 'fix'} onClick={() => setFixing('dates')}
                value={summary.dates.length ? summary.dates.map((d) => prettyDate(d.iso, lang)).join(', ') : t('notProvided')} />
              <FieldRow label={t('fieldAmounts')} active={stage === 'fix'} onClick={() => setFixing('amounts')}
                value={summary.amounts.length ? summary.amounts.map((a) => formatRupees(a.rupees)).join(', ') : t('notProvided')} />
              <dt>{t('fieldUrgency')}</dt><dd className={summary.urgent ? 'red' : ''}>{summary.urgent ? t('urgent') : t('notUrgent')}</dd>
            </dl>
          </Speakable>
          {stage === 'confirm' && (
            <>
              <p className="muted">{t('sayYesNo')}</p>
              <div className="row">
                <button className="btn primary" onClick={confirm}>✓ {t('yes')}</button>
                <button className="btn" onClick={() => setStage('fix')}>✗ {t('no')}</button>
              </div>
              <MicPanel lang={lang} prompt="" onDone={onYesNo} minWords={1} />
            </>
          )}
          {stage === 'fix' && fixing && <MicPanel key={fixing} lang={lang} prompt={'✎ ' + t(FIELD_LABEL[fixing])} onDone={onFix} minWords={1} />}
          {stage === 'fix' && !fixing && <p className="hint">{t('sayYesNo')}</p>}
          {stage === 'done' && (
            <div className="row">
              {summary.needsAdvocateReview && <button className="btn primary" onClick={() => nav('/citizen/send')}>{t('sendToAdvocate')} →</button>}
              <button className="btn primary" onClick={() => nav('/citizen/document')}>{t('navDoc')} →</button>
              <button className="btn ghost" onClick={() => { setState((st) => ({ ...st, draft: { ...st.draft, summary: null, confirmed: false } })); setStage('speak') }}>↻ {t('retry')}</button>
            </div>
          )}
          <Disclaimer />
        </div>
      )}
    </section>
  )
}

function FieldRow({ label, value, active, onClick }: { label: string; value: string; active: boolean; onClick: () => void }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{active ? <button className="linkish" onClick={onClick}>✎ {value}</button> : value}</dd>
    </>
  )
}

// ---------------------------------------------------------------- Screen 2: Explain my document
export function DocumentScreen() {
  const { t, lang } = useT()
  const docs = useStore((s) => s.draft.docs)
  // re-render every minute so the countdown shown AND read aloud follows the real date if the screen stays open (review 4)
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState<'' | 'ocr' | 'explain'>('')
  const [ocrProgress, setOcrProgress] = useState<{ phase: 'preparing' | 'reading'; page: number; total: number; percent: number | null }>({ phase: 'preparing', page: 1, total: 1, percent: null })
  const [ocrIssue, setOcrIssue] = useState<'' | 'read' | 'confidence' | 'large' | 'pdfPages' | 'pdfAppend'>('')
  const [received, setReceived] = useState('')
  const [dateConfirmed, setDateConfirmed] = useState(false)
  const [dateEvidence, setDateEvidence] = useState<Array<{ image: string | null; text: string }> | null>(null)
  const [qualityFile, setQualityFile] = useState<File | null>(null)
  const [qualityIssues, setQualityIssues] = useState<ImageQualityIssue[]>([])
  const [qualityAppend, setQualityAppend] = useState(false)
  const [qualityPageNumber, setQualityPageNumber] = useState(0)
  const [scannedPageCount, setScannedPageCount] = useState(0)
  const skipQualityOnce = useRef<File | null>(null)
  const imageInput = useRef<HTMLInputElement | null>(null)
  const fileRequest = useRef(0)
  const appendNextPage = useRef(false)
  const aiOn = useStore((s) => s.aiOptIn)

  const cropDateEvidence = async (file: File | HTMLCanvasElement, blocks: Array<{ paragraphs: Array<{ lines: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> }> }> | null): Promise<Array<{ image: string | null; text: string }> | null> => {
    const lines = (blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
    const hits = lines.filter((line) => findDates(line.text).length > 0).slice(0, 4)
    if (!hits.length) return null
    try {
      const bitmap = await createImageBitmap(file)
      const evidence = hits.map((hit) => {
        const pad = Math.max(12, Math.round((hit.bbox.y1 - hit.bbox.y0) * 0.65))
        const x0 = Math.max(0, Math.floor(hit.bbox.x0 - pad))
        const y0 = Math.max(0, Math.floor(hit.bbox.y0 - pad))
        const x1 = Math.min(bitmap.width, Math.ceil(hit.bbox.x1 + pad))
        const y1 = Math.min(bitmap.height, Math.ceil(hit.bbox.y1 + pad))
        const scale = Math.min(1, 720 / Math.max(x1 - x0, y1 - y0))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round((x1 - x0) * scale))
        canvas.height = Math.max(1, Math.round((y1 - y0) * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) return { image: null, text: hit.text }
        ctx.drawImage(bitmap, x0, y0, x1 - x0, y1 - y0, 0, 0, canvas.width, canvas.height)
        return { image: canvas.toDataURL('image/jpeg', 0.72), text: hit.text }
      })
      bitmap.close()
      return evidence
    } catch {
      return hits.map((hit) => ({ image: null, text: hit.text }))
    }
  }

  const inspectCanvas = (sourceWidth: number, sourceHeight: number, source: HTMLCanvasElement): ImageQualityIssue[] => {
    const sample = qualitySampleSize(sourceWidth, sourceHeight)
    const canvas = document.createElement('canvas')
    canvas.width = sample.width
    canvas.height = sample.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return []
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
    return assessImageQuality(sourceWidth, sourceHeight, imageData.data, canvas.width, canvas.height)
  }

  const inspectPhoto = async (file: File): Promise<ImageQualityIssue[]> => {
    let bitmap: ImageBitmap | null = null
    try {
      bitmap = await createImageBitmap(file)
      const sourceWidth = bitmap.width
      const sourceHeight = bitmap.height
      const sample = qualitySampleSize(sourceWidth, sourceHeight)
      const canvas = document.createElement('canvas')
      canvas.width = sample.width
      canvas.height = sample.height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return []
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
      return assessImageQuality(sourceWidth, sourceHeight, imageData.data, canvas.width, canvas.height)
    } catch {
      return []
    } finally {
      bitmap?.close()
    }
  }

  const readFile = async (f: File, requestId: number, append: boolean) => {
    setQualityFile(null)
    setQualityIssues([])
    setOcrIssue('')
    setDateConfirmed(false)
    if (!append) { setText(''); setDateEvidence(null); setTitle(f.name) }
    if (f.size > 20 * 1024 * 1024) { setOcrIssue('large'); return }
    setBusy('ocr')
    setOcrProgress({ phase: 'preparing', page: 1, total: 1, percent: null })
    let closeOcrSession: (() => Promise<void>) | null = null
    try {
      const { createWorker } = await import('tesseract.js')
      const ocrSession = createOcrSession(() => createWorker(['mar', 'hin', 'eng'], undefined, {
        logger: ({ status, progress }) => {
          if (requestId !== fileRequest.current || !status.includes('recognizing text')) return
          setOcrProgress((current) => ({ ...current, phase: 'reading', percent: Number.isFinite(progress) ? Math.round(Math.max(0, Math.min(1, progress)) * 100) : null }))
        },
      }))
      closeOcrSession = () => ocrSession.close()
      let out = ''
      let confidence = 100
      let filePages = 1
      let evidence: Array<{ image: string | null; text: string }> = []
      if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
        const pdfjs = await import('pdfjs-dist')
        if (requestId !== fileRequest.current) return
        const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        const loadingTask = pdfjs.getDocument({ data: await f.arrayBuffer() })
        const pdf = await loadingTask.promise
        if (requestId !== fileRequest.current) { await loadingTask.destroy(); return }
        if (pdf.numPages > 10) { await loadingTask.destroy(); setOcrIssue('pdfPages'); return }
        filePages = pdf.numPages
        setOcrProgress({ phase: 'preparing', page: 1, total: filePages, percent: null })
        const results: number[] = []
        for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
          if (requestId === fileRequest.current) setOcrProgress({ phase: 'preparing', page: pageNo, total: filePages, percent: null })
          const page = await pdf.getPage(pageNo)
          const base = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(1.75, 1600 / base.width) })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('Could not render PDF page')
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          await page.render({ canvas, canvasContext: ctx, viewport }).promise
          if (skipQualityOnce.current !== f) {
            const pageQualityIssues = inspectCanvas(canvas.width, canvas.height, canvas)
            if (pageQualityIssues.length) {
              page.cleanup()
              await loadingTask.destroy()
              if (requestId === fileRequest.current) {
                setQualityFile(f)
                setQualityIssues(pageQualityIssues)
                setQualityAppend(false)
                setQualityPageNumber(pageNo)
              }
              return
            }
          }
          const worker = await ocrSession.getWorker()
          if (requestId !== fileRequest.current) { page.cleanup(); await loadingTask.destroy(); return }
          setOcrProgress({ phase: 'reading', page: pageNo, total: filePages, percent: 0 })
          const r = await worker.recognize(canvas, {}, OCR_OUTPUT_WITH_BLOCKS)
          if (requestId !== fileRequest.current) { page.cleanup(); await loadingTask.destroy(); return }
          const pageText = (r.data.text || '').trim()
          if (pageText) out += `${out ? '\n\n' : ''}${pageText}`
          if (pageText.split(/\s+/).filter(Boolean).length >= 5 && typeof r.data.confidence === 'number') results.push(r.data.confidence)
          if (evidence.length < 40) evidence.push(...((await cropDateEvidence(canvas, r.data.blocks)) ?? []).slice(0, 40 - evidence.length))
          page.cleanup()
        }
        confidence = results.length ? Math.min(...results) : 0
        await loadingTask.destroy()
      } else {
        const worker = await ocrSession.getWorker()
        if (requestId !== fileRequest.current) return
        setOcrProgress({ phase: 'reading', page: 1, total: 1, percent: 0 })
        const r = await worker.recognize(f, {}, OCR_OUTPUT_WITH_BLOCKS)
        if (requestId !== fileRequest.current) return
        out = (r.data.text || '').trim()
        confidence = typeof r.data.confidence === 'number' ? r.data.confidence : 100
        evidence = (await cropDateEvidence(f, r.data.blocks)) ?? []
      }
      const wordCount = out.split(/\s+/).filter(Boolean).length
      if (requestId !== fileRequest.current) return
      if (wordCount < 5) {
        setOcrIssue('read')
        return
      }
      if (confidence < 50) {
        setOcrIssue('confidence')
        return
      }
      setText((current) => append && current.trim() ? `${current.trim()}\n\n${out}` : out)
      setDateEvidence((current) => append ? [...(current ?? []), ...evidence] : evidence)
      setScannedPageCount((current) => append ? current + filePages : filePages)
    } catch {
      if (requestId === fileRequest.current) setOcrIssue('read')
    } finally {
      await closeOcrSession?.()
      if (requestId === fileRequest.current) {
        setBusy('')
        setOcrProgress({ phase: 'preparing', page: 1, total: 1, percent: null })
      }
    }
  }

  const onFile = async (f: File) => {
    const requestId = ++fileRequest.current
    const append = appendNextPage.current
    appendNextPage.current = false
    setBusy('')
    setOcrProgress({ phase: 'preparing', page: 1, total: 1, percent: null })
    setQualityFile(null)
    setQualityIssues([])
    setQualityAppend(false)
    setQualityPageNumber(0)
    skipQualityOnce.current = null
    setOcrIssue('')
    setDateConfirmed(false)
    if (!append) {
      setText('')
      setDateEvidence(null)
      setScannedPageCount(0)
      setTitle(f.name)
    }
    if (append && (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))) { setOcrIssue('pdfAppend'); return }
    if (f.size > 20 * 1024 * 1024) { setOcrIssue('large'); return }
    if (f.type.startsWith('image/')) {
      const issues = await inspectPhoto(f)
      if (requestId !== fileRequest.current) return
      if (issues.length) {
        setQualityFile(f)
        setQualityIssues(issues)
        setQualityAppend(append)
        setQualityPageNumber(0)
        return
      }
    }
    await readFile(f, requestId, append)
  }

  const explainNow = async () => {
    if (!text.trim()) return
    setBusy('explain')
    // Explanations are rule-based only (review 2): AI wording could state facts the document does not support.
    const e = explainDocument(text, lang, new Date(), received || null)
    const sampleDoc = SAMPLE_DOCS.find((sample) => sample.text === text)
    const doc: CitizenDoc = {
      id: sampleDoc?.id ?? 'DOC-' + Date.now(),
      title: title || 'Document',
      text,
      lines: e.lines,
      analysis: analyzeDocument(text, e.lines),
      needsReceiptDate: e.needsReceiptDate,
      deadlineIso: e.deadlineIso,
      deadlineConflict: e.deadlineConflict,
      deadlineBasis: e.deadlineBasis,
      receivedIso: received || null,
      dateConfirmed: !e.deadlineIso || dateConfirmed,
      dateEvidenceImages: dateEvidence ?? [],
      amounts: e.amounts,
      sample: !!sampleDoc,
    }
    setState((st) => ({ ...st, draft: { ...st.draft, docs: [doc, ...st.draft.docs.filter((saved) => !sampleDoc || saved.id !== sampleDoc.id)] } }))
    setText('')
    setTitle('')
    setReceived('')
    setDateEvidence(null)
    setScannedPageCount(0)
    setBusy('')
  }

  /** The citizen adds the date they received it: re-explain that document with the real starting date. */
  const setReceipt = (id: string, iso: string) => {
    if (!iso) return
    setState((st) => ({
      ...st,
      draft: {
        ...st.draft,
        docs: st.draft.docs.map((d) => {
          if (d.id !== id) return d
          const e = explainDocument(d.text, lang, new Date(), iso)
          return { ...d, lines: e.lines, analysis: analyzeDocument(d.text, e.lines), deadlineIso: e.deadlineIso, deadlineConflict: e.deadlineConflict, deadlineBasis: e.deadlineBasis, needsReceiptDate: e.needsReceiptDate, receivedIso: iso }
        }),
      },
    }))
  }

  const del = (id: string) => {
    if (window.confirm(t('confirmDelete'))) setState((st) => ({ ...st, draft: { ...st.draft, docs: st.draft.docs.filter((d) => d.id !== id) } }))
  }
  const draftExplanation = text.trim() ? explainDocument(text, lang, new Date(), received || null) : null
  const candidateDeadline = draftExplanation?.deadlineIso ?? null
  const sourceDates = text.trim() ? findDates(text) : []
  const multipleDates = sourceDates.length > 1
  const hasDateToConfirm = !!candidateDeadline || sourceDates.length > 0

  return (
    <section>
      <h1>{t('docTitle')}</h1>
      <p className="muted small">🔒 {t(aiOn ? (authConfigured ? 'privacyAiAccount' : 'privacyAi') : (authConfigured ? 'privacyAccount' : 'privacy'))}</p>
      <div className="card">
        {qualityFile && <div className="quality-check" role="status">
          <b>{t('imageQualityTitle')}</b>
          {qualityPageNumber > 0 && <p><b>{t('imageQualityPdfPage')} {qualityPageNumber}</b></p>}
          <p>{t('imageQualityHelp')}</p>
          <ul>{qualityIssues.map((issue) => <li key={issue}>{t(IMAGE_QUALITY_LABEL[issue])}</li>)}</ul>
          <div className="row">
            <button className="btn ghost" onClick={() => { fileRequest.current += 1; setBusy(''); setQualityFile(null); setQualityIssues([]); setQualityPageNumber(0); skipQualityOnce.current = null; appendNextPage.current = qualityAppend; setQualityAppend(false); imageInput.current?.click() }}>{t('imageQualityRetake')}</button>
            <button className="btn primary" onClick={() => { skipQualityOnce.current = qualityFile; void readFile(qualityFile, fileRequest.current, qualityAppend) }}>{t('imageQualityContinue')}</button>
          </div>
        </div>}
        <label className="btn primary file">
          📷 {t('takePhoto')}
          <input ref={imageInput} type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => { const file = e.target.files?.[0]; if (file) void onFile(file); e.currentTarget.value = '' }} hidden />
        </label>
        <div className="row">
          {SAMPLE_DOCS.map((d) => (
            <button key={d.id} className="btn ghost" onClick={() => { fileRequest.current += 1; appendNextPage.current = false; skipQualityOnce.current = null; setBusy(''); setQualityFile(null); setQualityIssues([]); setQualityPageNumber(0); setScannedPageCount(0); setText(d.text); setTitle(d.title); setOcrIssue(''); setDateConfirmed(false); setDateEvidence(null) }}>📄 {d.title}</button>
          ))}
        </div>
        {busy === 'ocr' && <div className="ocr-progress" role="status" aria-live="polite">
          <p className="muted">{ocrProgress.phase === 'preparing' ? t('preparingScan') : t('readingPage').replace('{current}', String(ocrProgress.page)).replace('{total}', String(ocrProgress.total))}</p>
          {ocrProgress.phase === 'reading' && ocrProgress.percent !== null && <progress aria-label={t('ocrProgress')} max={100} value={ocrProgress.percent} />}
        </div>}
        {ocrIssue && <p className="warn" role="alert">{t(ocrIssue === 'confidence' ? 'ocrLowConfidence' : ocrIssue === 'large' ? 'fileTooLarge' : ocrIssue === 'pdfPages' ? 'pdfTooManyPages' : ocrIssue === 'pdfAppend' ? 'pdfAppendPage' : 'readFailed')}</p>}
        <label className="field">
          <span>{t('docText')}</span>
          <textarea value={text} onChange={(e) => { fileRequest.current += 1; appendNextPage.current = false; skipQualityOnce.current = null; setQualityFile(null); setQualityIssues([]); setQualityPageNumber(0); setBusy(''); setText(e.target.value); setDateConfirmed(false); setDateEvidence(null) }} rows={7} />
        </label>
        <label className="field">
          <span>{t('receivedOn')}</span>
          <input type="date" value={received} onChange={(e) => setReceived(e.target.value)} />
        </label>
        {hasDateToConfirm && (
          <div className="card date-evidence" role="group" aria-label={t(multipleDates ? 'dateCheckTitleMultiple' : 'dateCheckTitle')}>
            <h3>{t(multipleDates ? 'dateCheckTitleMultiple' : 'dateCheckTitle')}: <mark>{candidateDeadline ? prettyDate(candidateDeadline, lang) : sourceDates.map((d) => prettyDate(d.iso, lang)).join(', ')}</mark></h3>
            <p className="muted">{t(multipleDates ? 'dateCheckHelpMultiple' : 'dateCheckHelp')}</p>
            {draftExplanation?.deadlineConflict && <p className="warn" role="status">{t('deadlineConflictReview')}</p>}
            {dateEvidence?.length ? dateEvidence.map((item, i) => <div key={`${item.text}-${i}`}>{item.image ? <img className="date-evidence-image" src={item.image} alt={item.text} /> : <p className="warn">{t(multipleDates ? 'dateCheckMissingImages' : 'dateCheckMissingImage')}</p>}<p className="small">{item.text}</p></div>) : <p className="warn">{t(multipleDates ? 'dateCheckMissingImages' : 'dateCheckMissingImage')}</p>}
            <label className="check-row"><input type="checkbox" checked={dateConfirmed} onChange={(e) => setDateConfirmed(e.target.checked)} /> {t(multipleDates ? 'dateCheckConfirmMultiple' : 'dateCheckConfirm')}</label>
          </div>
        )}
        <div className="row">
          {text.trim() && scannedPageCount > 0 && scannedPageCount < 10 && <button className="btn ghost" disabled={busy !== ''} onClick={() => { appendNextPage.current = true; imageInput.current?.click() }}>＋ {t('addAnotherPage')}</button>}
          <button className="btn primary" disabled={!text.trim() || busy !== '' || (hasDateToConfirm && !dateConfirmed)} onClick={explainNow}>💡 {t('explain')}</button>
        </div>
        {text.trim() && scannedPageCount >= 10 && <p className="muted small">{t('pageLimitReached')}</p>}
      </div>

      {docs.map((d) => (
        <div className="card" key={d.id}>
          <h2>{d.title} {d.sample && <span className="tag">{t('sampleTag')}</span>}</h2>
          {(d.dateConfirmed !== false && (daysLeftNow(d.deadlineIso) ?? 99) <= 7) && <UrgentBanner />}
          <Speakable text={[...d.lines, d.deadlineIso && d.dateConfirmed !== false ? countdownLine(d.deadlineIso, lang) : ''].join(' ')} lang={lang} autoplay={d === docs[0]} prominent>
            <ul className="explain">
              {d.lines.map((l, i) => (
                <li key={i} dangerouslySetInnerHTML={{ __html: highlight(l) }} />
              ))}
              {d.deadlineIso && d.dateConfirmed !== false && <li className={(daysLeftNow(d.deadlineIso) ?? 99) <= 7 ? 'red' : ''}>{countdownLine(d.deadlineIso, lang)}</li>}
            </ul>
          </Speakable>
          {unresolvedDateMentions(d.analysis, d.deadlineIso).length > 0 && <div className="card unresolved-dates" role="status">
            <h3>{t('unresolvedDateTitle')}</h3>
            <p>{t('unresolvedDateHelp')}</p>
            <ul>{unresolvedDateMentions(d.analysis, d.deadlineIso).map((item, i) => <li key={`${item.lineNumber}-${i}`}><mark>{item.value}</mark><br /><span className="muted small">{t('sourceLine').replace('{n}', String(item.lineNumber))}: “{item.sourceLine}”</span></li>)}</ul>
            <Link className="btn primary" to="/citizen/send">{t('confirmWithAdvocate')} →</Link>
          </div>}
          {!!d.dateEvidenceImages?.length && <details className="date-source"><summary>{t('dateCheckTitle')}</summary>{d.dateEvidenceImages.map((item, i) => <div key={`${item.text}-${i}`}>{item.image && <img className="date-evidence-image" src={item.image} alt={item.text} />}<p className="small">{item.text}</p></div>)}</details>}
          {d.analysis && <details className="date-source">
            <summary>{t('reviewCandidates')}</summary>
            <p className="muted small">{t('candidateWarning')}</p>
            <p><strong>{t('possibleType')}:</strong> {DOCUMENT_CLASS_LABEL[d.analysis.documentClass][lang]}</p>
            {d.analysis.documentClass === 'unknown' && <><p className="warn">{t('unknownDocRoute')}</p><Link className="btn ghost" to="/citizen/send">{t('sendToAdvocate')} →</Link></>}
            {d.analysis.classSource && <SourceEvidence item={d.analysis.classSource} t={t} />}
            <AnalysisGroup label={t('fieldCnr')} items={d.analysis.cnr} t={t} />
            <AnalysisGroup label={t('fieldCaseNumber')} items={d.analysis.caseNumbers} t={t} />
            <AnalysisGroup label={t('fieldCourt')} items={d.analysis.courts} t={t} />
            <AnalysisGroup label={t('fieldParties')} items={d.analysis.parties} t={t} />
            <AnalysisGroup label={t('fieldSections')} items={d.analysis.sections} t={t} />
            <AnalysisGroup label={t('fieldHearingPurpose')} items={d.analysis.hearingPurpose} t={t} />
            <AnalysisGroup label={t('fieldActions')} items={d.analysis.actions} t={t} />
            <AnalysisGroup label={t('fieldDateMentions')} items={d.analysis.dates} t={t} />
            {d.analysis.glossary.length > 0 && <div className="small"><strong>{t('legalGlossary')}</strong><p className="muted">{t('glossaryCaution')}</p><dl>{d.analysis.glossary.map((item, i) => <div key={`${item.lineNumber}-${i}`}><dt>{item.originalTerm}</dt><dd>{item.meaning[lang]}<br /><span className="muted">{t('sourceLine').replace('{n}', String(item.lineNumber))}: “{item.sourceLine}”</span></dd></div>)}</dl></div>}
            {d.analysis.explanationSources.length > 0 && <div className="small"><strong>{t('explain')}:</strong>{d.analysis.explanationSources.map((entry, i) => <div key={i}>{entry.sentence}{entry.sources.length ? <ul>{entry.sources.map((source) => <li key={source.lineNumber}><span className="muted">{t('sourceLine').replace('{n}', String(source.lineNumber))}:</span> “{source.sourceLine}”</li>)}</ul> : <span className="muted"> {t('notProvided')}</span>}</div>)}</div>}
          </details>}
          {d.needsReceiptDate && (
            <label className="field">
              <span>{t('receivedOn')}</span>
              <input type="date" onChange={(e) => setReceipt(d.id, e.target.value)} />
            </label>
          )}
          <Disclaimer />
          <button className="btn ghost danger" onClick={() => del(d.id)}>🗑 {t('deleteDoc')}</button>
        </div>
      ))}
      {docs.length > 0 && <Link className="btn primary" to="/citizen/checklist">{t('navChecklist')} →</Link>}
    </section>
  )
}

function SourceEvidence({ item, t }: { item: SourceMatch; t: (key: Key) => string }) {
  return <p className="small muted">{t('sourceLine').replace('{n}', String(item.lineNumber))}: “{item.sourceLine}”</p>
}

function AnalysisGroup({ label, items, t }: { label: string; items: SourceMatch[]; t: (key: Key) => string }) {
  if (!items.length) return null
  return <div className="small"><strong>{label}:</strong><ul>{items.map((item, i) => <li key={`${item.lineNumber}-${i}`}>{item.value}<br /><span className="muted">{t('sourceLine').replace('{n}', String(item.lineNumber))}: “{item.sourceLine}”</span></li>)}</ul></div>
}

/** Amounts and dates in red. Input is escaped first, so this is safe to inject. */
function highlight(line: string): string {
  const esc = line.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  return esc
    .replace(/(₹[\d,]+)/g, '<mark>$1</mark>')
    .replace(/(\d{1,2}\s+\S+\s+\d{4})/g, '<mark>$1</mark>')
    .replace(/([०-९\d]{1,2}\s+\S+\s+[०-९\d]{4})/g, '<mark>$1</mark>')
}

// ---------------------------------------------------------------- Screen 3: Checklist and next steps
export function ChecklistScreen() {
  const { t, lang } = useT()
  const draft = useStore((s) => s.draft)
  const type = draft.summary?.matterType
  const list = useMemo(() => (type ? checklistFor(type) : null), [type])
  if (!list) return <section><h1>{t('navChecklist')}</h1><p>{t('speakFirst')}</p><Link className="btn primary" to="/citizen">{t('navSpeak')}</Link></section>
  const tick = (id: string) => setState((st) => ({ ...st, draft: { ...st.draft, ticks: { ...st.draft.ticks, [id]: !st.draft.ticks[id] } } }))
  const deadlines = [
    ...draft.docs.filter((d) => d.deadlineIso && d.dateConfirmed !== false).map((d) => ({ iso: d.deadlineIso!, what: d.title, left: daysLeftNow(d.deadlineIso) })),
    ...(draft.summary?.dates ?? []).map((d) => ({ iso: d.iso, what: t('fieldDates'), left: null })),
  ]
  const spoken = [t('checklistTitle') + ': ' + list.documents.map((d) => d.label[lang]).join(', '), t('nextSteps') + ': ' + list.steps.map((s) => s[lang]).join(' '), list.fee[lang]].join('. ')
  return (
    <section>
      <h1>{t('navChecklist')}</h1>
      <Speakable text={spoken} lang={lang} prominent>
        <div className="card">
          <h2>{t('checklistTitle')}</h2>
          {list.documents.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={!!draft.ticks[d.id]} onChange={() => tick(d.id)} />
              <span>{d.label[lang]}</span>
            </label>
          ))}
        </div>
        <div className="card">
          <h2>{t('nextSteps')}</h2>
          <ol>{list.steps.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol>
        </div>
      </Speakable>
      {deadlines.length > 0 && (
        <div className="card">
          <h2>{t('deadlines')}</h2>
          <ul>{deadlines.map((d, i) => <li key={i} className={d.left !== null && d.left <= 7 ? 'red' : ''}><mark>{prettyDate(d.iso, lang)}</mark> {d.what}</li>)}</ul>
        </div>
      )}
      <div className="card">
        <h2>{t('feeTitle')}</h2>
        <p>{list.fee[lang]}</p>
      </div>
      <div className="card aid">
        <h2>⚖️ {t('legalAid')}</h2>
        <p>{LEGAL_AID[lang]}</p>
        <a className="btn" href="tel:15100">📞 15100</a>
      </div>
      <Disclaimer />
      <Link className="btn primary" to="/citizen/send">{t('navSend')} →</Link>
    </section>
  )
}

// ---------------------------------------------------------------- Screen 4: Send to my advocate

export function SendScreen() {
  const { t, lang } = useT()
  const st = useStore((s) => s)
  const [name, setName] = useState(st.citizenName)
  const [shareSummary, setShareSummary] = useState(true)
  const [shareDocs, setShareDocs] = useState<Record<string, boolean>>({})
  const [adv, setAdv] = useState(ADVOCATES[0].id)
  const [verifiedAdvocates, setVerifiedAdvocates] = useState<AdvocateChoice[]>([])
  const [loadingAdvocates, setLoadingAdvocates] = useState(false)
  const [shareConsent, setShareConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [sentId, setSentId] = useState('')
  const s = st.draft.summary
  useEffect(() => setShareDocs(Object.fromEntries(st.draft.docs.map((d) => [d.id, true]))), [st.draft.docs])
  useEffect(() => {
    if (!authConfigured) return
    let live = true
    setLoadingAdvocates(true)
    listVerifiedAdvocates().then((list) => {
      if (!live) return
      setVerifiedAdvocates(list)
      setAdv(list[0]?.user_id ?? '')
      if (!list.length) setSendError('noAdvocates')
    }).catch(() => { if (live) setSendError('directoryFailed') }).finally(() => { if (live) setLoadingAdvocates(false) })
    return () => { live = false }
  }, [])
  if (!s) return <section><h1>{t('sendTitle')}</h1><p>{t('speakFirst')}</p><Link className="btn primary" to="/citizen">{t('navSpeak')}</Link></section>

  // One consent-filtered summary for the preview, the stored brief and the matter (review fixes #10, #11).
  // Not sharing the summary means nothing derived from it is sent: no matter type (not even in the matter title), no
  // spoken urgency reasons, no type-specific missing-document list. compose() runs at render for the preview and AGAIN
  // when Send is tapped, so days left and urgency use the date of sending, not the date the screen was opened.
  const compose = () => {
    const docs: BriefDoc[] = st.draft.docs.filter((d) => shareDocs[d.id]).map((d) => ({ title: d.title, lines: d.lines, deadlineIso: d.dateConfirmed === false ? null : d.deadlineIso, daysLeft: d.dateConfirmed === false ? null : daysLeftNow(d.deadlineIso), basis: d.deadlineBasis }))
    const shared: Summary = shareSummary
      ? refreshUrgency(s, new Date())
      : { ...s, matterType: 'other', parties: '', location: '', wants: '', amounts: [], dates: [], transcript: '', urgent: false, urgentReasons: [], needsAdvocateReview: false }
    const sUrgent = withDocUrgency(shared, docs)
    const missing = shareSummary ? checklistFor(s.matterType).documents.filter((d) => !st.draft.ticks[d.id]).map((d) => d.label.en) : []
    return { docs, sUrgent, missing, brief: buildBrief(name, sUrgent, docs, missing) }
  }
  const { brief } = compose()
  const selectedVerifiedAdvocate = verifiedAdvocates.find((a) => a.user_id === adv)
  const selectedDemoAdvocate = ADVOCATES.find((a) => a.id === adv)
  const advocateName = authConfigured ? selectedVerifiedAdvocate?.display_name ?? '' : selectedDemoAdvocate?.name ?? ''
  const advocatePlace = authConfigured ? selectedVerifiedAdvocate?.district ?? '' : selectedDemoAdvocate?.court ?? ''
  const advocateSlot = authConfigured ? t('sharedSecurely') : selectedDemoAdvocate?.slot ?? ''

  const send = async () => {
    if (!shareConsent || sending || (authConfigured && !selectedVerifiedAdvocate)) return
    const { docs, sUrgent, missing, brief } = compose() // fresh at the moment of sending
    const id = newMatterId()
    const b: Brief = { id, createdAt: new Date().toISOString(), citizenName: name || 'Citizen', lang, advocateId: adv, slot: advocateSlot, text: brief, summary: sUrgent, sharedDocs: docs, missingDocs: missing, read: false }
    setSending(true)
    setSendError('')
    try {
      const remoteId = authConfigured ? await shareBriefWithAdvocate(b, adv) : id
      setState((x) => ({
        ...x,
        citizenName: name,
        briefs: [b, ...x.briefs],
        matters: [
          { id, client: b.citizenName, lang, title: `${MATTER_LABEL[sUrgent.matterType].en} matter`, summary: sUrgent, docs, missingDocs: missing, timeline: [{ at: b.createdAt, kind: 'brief', text: brief }], feeType: '' },
          ...x.matters,
        ],
      }))
      setSentId(remoteId)
    } catch {
      setSendError('shareFailed')
    } finally {
      setSending(false)
    }
  }

  if (sentId) {
    const msg = `${t('sent')} ${sentId}. ${t('sharedWith')} ${advocateName}, ${advocatePlace}. ${advocateSlot}.`
    return (
      <section>
        <div className="success-hero"><div className="success-check" aria-hidden>✓</div><h1>{t('sendTitle')}</h1></div>
        <div className="card ok"><Speakable text={msg} lang={lang} autoplay><p className="big">{t('sent')} <b>{sentId}</b></p><p>{authConfigured ? t('sharedSecurely') : `${t('slotIs')} ${advocateSlot}`}</p></Speakable></div>
        <p className="muted small">{authConfigured ? t('shareSuccessNote') : t('demoNote')}</p>
        {!authConfigured && <Link className="btn primary" to="/advocate">{t('advocate')} →</Link>}
      </section>
    )
  }

  return (
    <section>
      <h1>{t('sendTitle')}</h1>
      <div className="card">
        <label className="field"><span>{t('yourName')}</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <h2>{t('chooseShare')}</h2>
        <label className="check"><input type="checkbox" checked={shareSummary} onChange={() => setShareSummary(!shareSummary)} /><span>{t('summaryTitle').replace('?', '')}</span></label>
        {st.draft.docs.map((d) => (
          <label key={d.id} className="check"><input type="checkbox" checked={!!shareDocs[d.id]} onChange={() => setShareDocs({ ...shareDocs, [d.id]: !shareDocs[d.id] })} /><span>📄 {d.title}</span></label>
        ))}
        <h2>{t('chooseAdvocate')}</h2>
        {authConfigured ? (loadingAdvocates ? <p className="muted">{t('reading')}</p> : verifiedAdvocates.map((a) => <label key={a.user_id} className="check"><input type="radio" name="adv" checked={adv === a.user_id} onChange={() => setAdv(a.user_id)} /><span>{a.display_name}, {a.district} · {a.languages.map((code) => LANG_NAME[code as Lang] ?? code).join(', ')}</span></label>)) : ADVOCATES.map((a) => (
          <label key={a.id} className="check"><input type="radio" name="adv" checked={adv === a.id} onChange={() => setAdv(a.id)} /><span>{a.name}, {a.court}</span></label>
        ))}
        {sendError && <p className="warn" role="alert">{t(sendError as Key)}</p>}
        <label className="check"><input type="checkbox" checked={shareConsent} onChange={(e) => setShareConsent(e.target.checked)} /><span>{t('shareConsent')}</span></label>
      </div>
      <div className="card">
        <h2>{t('previewBrief')}</h2>
        <Speakable text={brief} lang="en" />
      </div>
      {!authConfigured && <p className="muted small">{t('demoNote')}</p>}
      <button className="btn primary big" disabled={!shareConsent || sending || (authConfigured && (!adv || loadingAdvocates))} onClick={() => void send()}>📨 {sending ? t('sending') : t('send')}</button>
      <ResetLink />
    </section>
  )
}

export function ResetLink() {
  const { t } = useT()
  return (
    <button className="btn ghost small" onClick={() => { if (window.confirm(t('reset') + '?')) resetDemo() }}>↺ {t('reset')}</button>
  )
}

