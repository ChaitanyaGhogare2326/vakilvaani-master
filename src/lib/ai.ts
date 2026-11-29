// Optional AI layer. The app works fully without it: every call returns null when the server has no key,
// is offline, times out or returns something unusable, and the caller keeps its rule-based result.
// The key lives only on the server (GROQ_API_KEY in Vercel env), never in the browser or the repo.
import type { MatterType, Summary } from './extract'
import { findAmounts, findDates, type Lang } from './text'
import { getState } from '../store'
import { authConfigured, getAccessToken } from './auth'
import { redactPrivateText } from './redaction'

const MATTER_TYPES: MatterType[] = ['land', 'property', 'family', 'money_recovery', 'consumer', 'rent', 'other']

const TIMEOUT_MS = 12000

async function call<T>(task: string, payload: unknown): Promise<T | null> {
  if (!getState().aiOptIn) return null // nothing leaves the device unless the user turned AI assist on
  if (!authConfigured) return null
  const token = await getAccessToken()
  if (!token) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ task, payload }),
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const data = await res.json()
    return (data && data.result) ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export interface AiSummary {
  matterType?: Summary['matterType']
  parties?: string
  location?: string
  wants?: string
}

/** Ask the AI to fill fields the rules left empty. Never overwrites a field the rules already found. */
export async function aiFillSummary(s: Summary): Promise<Summary> {
  const redacted = redactPrivateText(s.transcript, [s.parties, s.location])
  const r = await call<AiSummary>('summary', { transcript: redacted.text })
  if (!r) return s
  const keep = (v: string, ai?: unknown) => (v ? v : typeof ai === 'string' && ai && ai !== 'unclear' ? ai.slice(0, 80) : '')
  const aiType = MATTER_TYPES.includes(r.matterType as MatterType) ? (r.matterType as MatterType) : null
  return {
    ...s,
    matterType: s.matterType === 'other' && aiType ? aiType : s.matterType,
    parties: keep(s.parties, typeof r.parties === 'string' ? redacted.restore(r.parties) : r.parties),
    location: keep(s.location, typeof r.location === 'string' ? redacted.restore(r.location) : r.location),
    wants: keep(s.wants, typeof r.wants === 'string' ? redacted.restore(r.wants) : r.wants),
  }
}

/**
 * Simpler AI wording, or null. Validated against the document (review fix #4): every amount and date the AI states
 * must appear in the document itself, and imperative advice is rejected. The rule-based explanation stays primary.
 */
export async function aiExplain(text: string, lang: Lang): Promise<string[] | null> {
  const redacted = redactPrivateText(text)
  const r = await call<{ lines: string[] }>('explain', { text: redacted.text, lang })
  if (!r || !Array.isArray(r.lines) || !r.lines.length) return null
  const lines = r.lines.filter((l) => typeof l === 'string').map((l) => redacted.restore(l).slice(0, 300)).slice(0, 8)
  return validateAgainst(text, lines) ? lines : null
}

const ADVICE = /you should|you must|we advise|ignore (?:this|the)|don't pay|do not pay|तुम्ही .*च करा|आपको .* चाहिए|मत करें|करू नका/i

export function validateAgainst(source: string, lines: string[]): boolean {
  const srcAmounts = new Set(findAmounts(source).map((a) => a.rupees))
  // compare day and month only: the AI may drop the year, which is fine; a day or month not in the document is not
  const srcDays = new Set(findDates(source, new Date(), 'nearest').map((d) => d.iso.slice(5)))
  for (const l of lines) {
    if (ADVICE.test(l)) return false
    if (findAmounts(l).some((a) => !srcAmounts.has(a.rupees))) return false
    if (findDates(l, new Date(), 'nearest').some((d) => !srcDays.has(d.iso.slice(5)))) return false
  }
  return true
}

/** Translate a short message into the client's language, or null. */
export async function aiTranslate(text: string, lang: Lang, privateTerms: string[] = []): Promise<string | null> {
  const redacted = redactPrivateText(text, privateTerms)
  const r = await call<{ text: string }>('translate', { text: redacted.text, lang })
  return r && typeof r.text === 'string' && r.text.trim() ? redacted.restore(r.text.trim()) : null
}

export async function aiAvailable(): Promise<boolean> {
  try {
    if (!authConfigured) return false
    const token = await getAccessToken()
    if (!token) return false
    const res = await fetch('/api/ai', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return false
    const d = await res.json()
    return Boolean(d && d.available)
  } catch {
    return false
  }
}
