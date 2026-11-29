// Text helpers shared by the rule-based parsers. Everything here is deterministic and works offline.

export type Lang = 'mr' | 'hi' | 'en'

const DEVANAGARI_DIGITS = '०१२३४५६७८९'

/** Convert Devanagari digits to ASCII digits and lower-case Latin text. */
export function normalize(input: string): string {
  let out = ''
  for (const ch of input) {
    const i = DEVANAGARI_DIGITS.indexOf(ch)
    out += i >= 0 ? String(i) : ch
  }
  return out.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Month names in English, Hindi and Marathi (and common spoken variants), mapped to 1..12. */
const MONTHS: Array<[RegExp, number]> = [
  [/\b(january|jan)\b|जनवरी|जानेवारी/, 1],
  [/\b(february|feb)\b|फरवरी|फ़रवरी|फेब्रुवारी/, 2],
  [/\b(march|mar)\b|मार्च/, 3],
  [/\b(april|apr)\b|अप्रैल|एप्रिल/, 4],
  [/\bmay\b|मई|मे(?=$|[\s.,])/, 5],
  [/\b(june|jun)\b|जून/, 6],
  [/\b(july|jul)\b|जुलाई|जुलै/, 7],
  [/\b(august|aug)\b|अगस्त|ऑगस्ट|ऑगस्ट/, 8],
  [/\b(september|sept|sep)\b|सितंबर|सितम्बर|सप्टेंबर/, 9],
  [/\b(october|oct)\b|अक्टूबर|अक्तूबर|ऑक्टोबर/, 10],
  [/\b(november|nov)\b|नवंबर|नवम्बर|नोव्हेंबर/, 11],
  [/\b(december|dec)\b|दिसंबर|दिसम्बर|डिसेंबर/, 12],
]

export function monthOf(word: string): number | null {
  for (const [re, m] of MONTHS) if (re.test(word)) return m
  return null
}

const MONTH_WORD =
  '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|' +
  'जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर|' +
  'जानेवारी|फेब्रुवारी|एप्रिल|मे|जुलै|ऑगस्ट|सप्टेंबर|ऑक्टोबर|नोव्हेंबर|डिसेंबर)'

export interface FoundDate {
  iso: string // YYYY-MM-DD
  text: string // the words it came from
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export type YearRule = 'future' | 'nearest'

function guessYear(mon: number, d: number, today: Date, prefer: YearRule): number {
  const y = today.getFullYear()
  const start = new Date(y, today.getMonth(), today.getDate()).getTime()
  if (prefer === 'future') return new Date(y, mon - 1, d).getTime() < start ? y + 1 : y
  let best = y
  for (const cand of [y - 1, y, y + 1]) {
    if (Math.abs(new Date(cand, mon - 1, d).getTime() - start) < Math.abs(new Date(best, mon - 1, d).getTime() - start)) best = cand
  }
  return best
}

interface Span {
  start: number
  end: number
}

function overlaps(a: Span, taken: Span[]): boolean {
  return taken.some((b) => a.start < b.end && b.start < a.end)
}

/**
 * Find calendar dates in free text, in source order, without overlapping matches:
 * "20 November", "20 नोव्हेंबर 2026", "20/11/2026", "20-11-26", "November 20".
 * A day number never runs into a year ("December 2026" is not "December 20").
 */
export interface DateOccurrence {
  iso: string
  start: number // position in normalize(input)
  end: number
}

/** Every date occurrence with its position in the normalized text (not de-duplicated), in source order. */
export function findDateOccurrences(input: string, today: Date = new Date(), prefer: YearRule = 'future'): DateOccurrence[] {
  return scanDates(input, today, prefer).map(({ iso, start, end }) => ({ iso, start, end }))
}

export function findDates(input: string, today: Date = new Date(), prefer: YearRule = 'future'): FoundDate[] {
  const seen = new Set<string>()
  return scanDates(input, today, prefer)
    .filter((h) => !seen.has(h.iso) && seen.add(h.iso))
    .map(({ iso, text }) => ({ iso, text }))
}

function scanDates(input: string, today: Date, prefer: YearRule): Array<Span & { iso: string; text: string }> {
  const t = normalize(input)
  const hits: Array<Span & { iso: string; text: string }> = []
  const taken: Span[] = []
  const add = (start: number, len: number, y: number, m: number, d: number) => {
    const span = { start, end: start + len }
    if (!validDate(y, m, d) || overlaps(span, taken)) return
    taken.push(span)
    hits.push({ ...span, iso: `${y}-${pad(m)}-${pad(d)}`, text: t.slice(span.start, span.end) })
  }
  // most specific first: numeric dates, then day-month, then month-day
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g)) {
    let y = Number(m[3])
    if (y < 100) y += 2000
    add(m.index!, m[0].length, y, Number(m[2]), Number(m[1]))
  }
  const re = new RegExp(`(?<!\\d)(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s*(?:तारीख|तारखेला|तारीख़)?\\s*${MONTH_WORD}(?:\\s*,?\\s*(\\d{4})(?!\\d))?`, 'g')
  for (const m of t.matchAll(re)) {
    const mon = monthOf(m[2])
    if (!mon) continue
    const d = Number(m[1])
    add(m.index!, m[0].length, m[3] ? Number(m[3]) : guessYear(mon, d, today, prefer), mon, d)
  }
  const re2 = new RegExp(`${MONTH_WORD}\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4})(?!\\d))?`, 'g')
  for (const m of t.matchAll(re2)) {
    const mon = monthOf(m[1])
    if (!mon) continue
    const d = Number(m[2])
    add(m.index!, m[0].length, m[3] ? Number(m[3]) : guessYear(mon, d, today, prefer), mon, d)
  }
  hits.sort((a, b) => a.start - b.start)
  return hits
}

/** Spans of every date in the text, so other parsers (times, amounts) can skip them. */
export function dateSpans(input: string): Span[] {
  const t = normalize(input)
  const spans: Span[] = []
  const res = [
    /(?<!\d)\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)/g,
    new RegExp(`(?<!\\d)\\d{1,2}(?!\\d)(?:st|nd|rd|th)?\\s*${MONTH_WORD}(?:\\s*,?\\s*\\d{4}(?!\\d))?`, 'g'),
    new RegExp(`${MONTH_WORD}\\s+\\d{1,2}(?!\\d)(?:\\s*,?\\s*\\d{4}(?!\\d))?`, 'g'),
  ]
  for (const re of res) for (const m of t.matchAll(re)) spans.push({ start: m.index!, end: m.index! + m[0].length })
  return spans
}

/** Spoken number words that come before lakh / hazar in Marathi, Hindi and Hinglish. */
const NUM_WORDS: Record<string, number> = {
  'दीड': 1.5, 'डेढ़': 1.5, 'डेढ': 1.5, 'अडीच': 2.5, 'ढाई': 2.5, 'adhai': 2.5, 'dhai': 2.5, 'dedh': 1.5,
  'एक': 1, 'दोन': 2, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाच': 5, 'पांच': 5, 'पाँच': 5, 'सहा': 6, 'छह': 6, 'सात': 7, 'आठ': 8,
  'नऊ': 9, 'नौ': 9, 'दहा': 10, 'दस': 10, 'वीस': 20, 'बीस': 20, 'पन्नास': 50, 'पचास': 50,
  one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, ek: 1, do: 2, teen: 3, paanch: 5, das: 10,
}
/** Modifiers before a number: सव्वा (plus a quarter), साडे / साढ़े (plus a half), पावणे / पौने (minus a quarter). */
const MODIFIERS: Record<string, number> = { 'सव्वा': 0.25, 'savva': 0.25, 'साडे': 0.5, 'साढ़े': 0.5, 'साढे': 0.5, 'sadhe': 0.5, 'पावणे': -0.25, 'पौने': -0.25 }
const UNIT = '(lakhs|lakh|lac|लाख|crores|crore|करोड़|करोड|कोटी|hazar|hazaar|thousand|हजार|हज़ार)'

function unitValue(u: string): number {
  return /lakh|lac|लाख/.test(u) ? 1e5 : /crore|करोड़|करोड|कोटी/.test(u) ? 1e7 : 1e3
}

export interface FoundAmount {
  rupees: number
  text: string
}

/**
 * Find rupee amounts as whole phrases, in source order: "Rs 2,50,000", "₹50000", "2.5 lakh", "अडीच लाख",
 * "सव्वा दोन लाख" (2.25 lakh), "साढ़े दो लाख" (2.5 lakh), "Rs 2 crore", "50 rupees". A phrase is consumed once, so
 * "Rs 2 crore" is one amount, never also "₹2". Numbers inside dates are ignored.
 */
export function findAmounts(input: string): FoundAmount[] {
  const t = normalize(input)
  const taken: Span[] = dateSpans(input)
  const hits: Array<Span & FoundAmount> = []
  const add = (start: number, text: string, v: number) => {
    const span = { start, end: start + text.length }
    if (!(v > 0) || overlaps(span, taken)) return
    taken.push(span)
    hits.push({ ...span, rupees: Math.round(v * 100) / 100, text: text.trim() })
  }
  const words = Object.keys(NUM_WORDS).sort((a, b) => b.length - a.length).join('|')
  const mods = Object.keys(MODIFIERS).join('|')
  // 1. modifier + (word or digits) + unit, optional currency prefix: "सव्वा दोन लाख", "साढ़े 2 lakh"
  const phrase = new RegExp(`(?:(?:rs\\.?|₹|inr)\\s*)?(?<![\\p{L}\\p{M}])(?:(${mods})\\s+)?(${words}|\\d+(?:\\.\\d+)?)\\s*${UNIT}`, 'gu')
  for (const m of t.matchAll(phrase)) {
    const base = NUM_WORDS[m[2]] ?? Number(m[2])
    const mod = m[1] ? MODIFIERS[m[1]] : 0
    add(m.index!, m[0], (base + mod) * unitValue(m[3]))
  }
  // 2. a modifier alone before a unit: "सव्वा लाख" = 1.25 lakh
  for (const m of t.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])(${mods})\\s*${UNIT}`, 'gu'))) {
    add(m.index!, m[0], (1 + MODIFIERS[m[1]]) * unitValue(m[2]))
  }
  // 3. currency marker before or after a plain number
  const cur = /(?:rs\.?|inr|₹|रु\.?)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:rs\.?(?![a-z])|rupees?|रुपये|रुपए|रुपया|\/-)/g
  for (const m of t.matchAll(cur)) {
    const raw = (m[1] ?? m[2] ?? '').replace(/,/g, '')
    if (raw) add(m.index!, m[0], Number(raw))
  }
  hits.sort((a, b) => a.start - b.start)
  // join compound phrases: "2 lakhs 50 thousand", "दोन लाख पन्नास हजार", "2 lakh 50 thousand 500 rupees" are one amount
  // when only spaces sit between the parts, each part is smaller than the last unit, and the next part does not start
  // with its own currency marker. Parts joined by "and" are NEVER added up (review 6: "principal and interest are 2 lakh
  // and 50 thousand"): showing two amounts that are both in the text is safe, inventing a total is not.
  // "two claims of 2 lakh 50 thousand respectively" also stays separate (review 5).
  const separate = /respectively|each|separate|claims|both|प्रत्येकी|वेगवेगळ|अलग|दोनों/.test(t)
  const merged: Array<Span & FoundAmount & { unit: number }> = []
  for (const h of hits) {
    const unit = /lakh|lac|लाख/.test(h.text) ? 1e5 : /crore|करोड|कोटी/.test(h.text) ? 1e7 : /hazar|hazaar|thousand|हजार|हज़ार/.test(h.text) ? 1e3 : 0
    const prev = merged[merged.length - 1]
    const gap = prev ? t.slice(prev.end, h.start) : ''
    const ownCurrency = /^(?:rs|inr|₹|रु)/.test(h.text)
    const smaller = unit ? unit < prev?.unit : h.rupees < (prev?.unit ?? 0)
    if (prev && prev.unit && smaller && !ownCurrency && !separate && /^\s+$/.test(gap)) {
      prev.rupees = Math.round((prev.rupees + h.rupees) * 100) / 100
      prev.text = t.slice(prev.start, h.end)
      prev.end = h.end
      prev.unit = unit
    } else merged.push({ ...h, unit })
  }
  const seen = new Set<number>()
  return merged.filter((h) => !seen.has(h.rupees) && seen.add(h.rupees)).map(({ rupees, text }) => ({ rupees, text }))
}

export function formatRupees(n: number): string {
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

export function daysBetween(fromIso: string, to: Date): number {
  const [y, m, d] = fromIso.split('-').map(Number)
  const a = Date.UTC(y, m - 1, d)
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((a - b) / 86400000)
}

/** Words count, used instead of the (often missing) recognition confidence score. */
export function wordCount(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0
}

const YES = /^(yes|yeah|yep|correct|right|ho|hoy|हो|होय|हाँ|हां|हा|जी|बरोबर|सही|ठीक|हो बरोबर)(?=$|[\s.,!?])/
const NO = /^(no|nope|wrong|nahi|nahin|नाही|नहीं|नही|ना|चूक|गलत|चुकीचे)(?=$|[\s.,!?])/
const SKIP = /^(skip|pass|वगळा|सोडा|छोड़ो|छोड़ें|छोडो|आगे|पुढे|माहित नाही|पता नहीं|don't know|dont know)(?=$|[\s.,!?])/

export function yesNoSkip(answer: string): 'yes' | 'no' | 'skip' | null {
  const t = normalize(answer)
  if (SKIP.test(t)) return 'skip'
  if (YES.test(t)) return 'yes'
  if (NO.test(t)) return 'no'
  return null
}
