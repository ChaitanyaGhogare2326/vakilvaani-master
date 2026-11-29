// Voice calendar: parse a dictated hearing and detect clashes. Deterministic, offline.
import { dateSpans, findDates, normalize } from './text'

export interface Hearing {
  id: string
  client: string
  date: string // YYYY-MM-DD
  time: string // HH:MM, 24h
  court: string
  sample?: boolean
}

export interface ParsedHearing {
  client: string
  date: string
  time: string
  court: string
  missing: Array<'client' | 'date' | 'time' | 'court'>
}

export function validTime(hhmm: string): boolean {
  const m = hhmm.match(/^(\d{2}):(\d{2})$/)
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60
}

/** "11 AM", "11:30 am", "3 pm", "सकाळी 11", "दोपहर 2 बजे", "14:00". Returns a valid HH:MM or ''. */
export function parseTime(input: string): string {
  // blank out dates first, so "20.12.2026" can never be read as 20:12
  let t = normalize(input)
  for (const s of dateSpans(input)) t = t.slice(0, s.start) + ' '.repeat(s.end - s.start) + t.slice(s.end)
  const ok = (h: number, mm: string) => {
    const v = `${String(h).padStart(2, '0')}:${mm}`
    return validTime(v) ? v : ''
  }
  // a malformed time next to its marker is rejected, not guessed: "11:300 बजे", "11:3 AM" (reviews 4 and 5).
  // Only next to am/pm/बजे/वाजता or after सकाळी/सुबह..., so an amount like "Rs 1.500 lakh" is never involved.
  if (/(?<!\d)\d{1,2}[:.](?:\d|\d{3,})(?!\d)\s*(?:am|pm|a\.m\.|p\.m\.|बजे|वाजता)/.test(t)) return ''
  if (/(?:सकाळी|सुबह|दुपारी|दोपहर|संध्याकाळी|शाम|रात्री|रात)\s*\d{1,2}[:.](?:\d|\d{3,})(?!\d)/.test(t)) return ''
  let m = t.match(/(?<!\d)(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/)
  if (m) {
    if (Number(m[1]) < 1 || Number(m[1]) > 12) return '' // 12-hour clock: 1 to 12 only
    let h = Number(m[1]) % 12
    if (m[3].startsWith('p')) h += 12
    return ok(h, m[2] ?? '00')
  }
  m = t.match(/(सकाळी|सुबह|दुपारी|दोपहर|संध्याकाळी|शाम|रात्री|रात)\s*(\d{1,2})(?!\d)(?:[:.](\d{2}))?/)
  if (!m && /(सकाळी|सुबह|दुपारी|दोपहर|संध्याकाळी|शाम|रात्री|रात)\s*\d{3,}/.test(t)) return ''
  if (m) {
    if (Number(m[2]) < 1 || Number(m[2]) > 12) return '' // "सुबह 25 बजे" is not a time
    let h = Number(m[2]) % 12
    if (/दुपारी|दोपहर|संध्याकाळी|शाम|रात्री|रात/.test(m[1]) && h < 12) h += 12
    if (/दुपारी|दोपहर/.test(m[1]) && Number(m[2]) === 12) h = 12
    return ok(h, m[3] ?? '00')
  }
  m = t.match(/(?<![\d./-])(\d{1,2})[:.](\d{2})(?![\d./-])/)
  if (m) return ok(Number(m[1]), m[2])
  m = t.match(/(?<!\d)(\d{1,2})\s*(?:बजे|वाजता|o'clock|oclock)/)
  if (!m && /\d{3,}\s*(?:बजे|वाजता|o'clock|oclock)/.test(t)) return ''
  if (m) {
    const h = Number(m[1])
    if (h < 1 || h > 12) return ''
    return ok(h <= 7 ? h + 12 : h, '00') // court hours: 1-7 means afternoon
  }
  return ''
}

const COURT_RE = /(?:at|in)\s+([a-z ]+?(?:court|tribunal|forum))|([^\s,.]+\s+(?:district court|civil court|sessions court))|([^\s,.]+\s+(?:जिल्हा न्यायालय|न्यायालय|कोर्ट|कोर्टात|जिला न्यायालय|अदालत))/
const CLIENT_RE = /(?:hearing for|for|client)\s+([a-z]+(?:\s+[a-z]+)?)\s+(?:on|at|in)\b|([^\s,.]+\s+[^\s,.]+)\s+(?:यांची|यांचे|यांच्या|की|का|के)\s+(?:सुनावणी|सुनवाई|तारीख)/

export function parseHearing(input: string, today: Date = new Date()): ParsedHearing {
  const t = normalize(input)
  const dm = findDates(input, today)[0]
  const cm = t.match(CLIENT_RE)
  const km = t.match(COURT_RE)
  const titled = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim()
  const client = cm ? titled(cm[1] ?? cm[2] ?? '') : ''
  const court = km ? titled((km[1] ?? km[2] ?? km[3] ?? '').replace(/कोर्टात$/, 'कोर्ट')) : ''
  const parsed = { client, date: dm?.iso ?? '', time: parseTime(input), court }
  // District-court diary entries are date-based. A time can be recorded when known, but is not required to save.
  const missing = (['client', 'date', 'court'] as const).filter((k) => !parsed[k])
  return { ...parsed, missing: [...missing] }
}

const SLOT_MINUTES = 60

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/**
 * District-court diary clashes are date and venue based: any same-day matter at another court needs travel.
 * The time-only fallback keeps older callers working until they pass the court field.
 */
export function findClashes(h: Pick<Hearing, 'date' | 'time'> & Partial<Pick<Hearing, 'court'>>, all: Hearing[], ignoreId?: string): Hearing[] {
  if (!h.date) return []
  if (h.court) {
    const court = normalize(h.court).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    return all.filter((o) => {
      if (o.id === ignoreId || o.date !== h.date || !o.court) return false
      const otherCourt = normalize(o.court).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      return otherCourt !== court
    })
  }
  if (!h.time) return []
  return all.filter((o) => o.id !== ignoreId && o.date === h.date && o.time && Math.abs(minutes(o.time) - minutes(h.time)) < SLOT_MINUTES)
}

export interface DayLoadAssessment {
  severity: 'none' | 'low' | 'medium' | 'high'
  matterCount: number
  courtCount: number
  travelClash: boolean
}

/** A transparent count-based warning. It never claims a travel duration without verified route data. */
export function assessDayLoad(h: Pick<Hearing, 'date' | 'court'>, all: Hearing[], ignoreId?: string): DayLoadAssessment {
  const sameDay = all.filter((item) => item.id !== ignoreId && item.date === h.date)
  const normalizedCourt = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const courts = new Set([...sameDay.map((item) => normalizedCourt(item.court)).filter(Boolean), normalizedCourt(h.court)].filter(Boolean))
  const travelClash = sameDay.some((item) => normalizedCourt(item.court) && normalizedCourt(h.court) && normalizedCourt(item.court) !== normalizedCourt(h.court))
  const matterCount = sameDay.length + 1
  const courtCount = courts.size
  const severity = courtCount >= 3 || matterCount >= 4 ? 'high' : courtCount >= 2 || matterCount >= 3 ? 'medium' : matterCount >= 2 ? 'low' : 'none'
  return { severity, matterCount, courtCount, travelClash }
}
