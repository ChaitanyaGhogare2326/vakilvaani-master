// Rule-based understanding of a spoken legal matter. Works offline in Marathi, Hindi, English and mixed speech.
// The optional AI path (lib/ai.ts) can replace it; this is the floor the demo always has.
import { findAmounts, findDates, normalize, daysBetween, type FoundAmount, type FoundDate } from './text'
import { asksForCaseAdvice } from './adviceIntent'

export type MatterType = 'land' | 'property' | 'family' | 'money_recovery' | 'consumer' | 'rent' | 'other'

export interface Summary {
  matterType: MatterType
  parties: string // the other side, as said
  location: string // village, town or court
  dates: FoundDate[]
  amounts: FoundAmount[]
  wants: string // what the citizen wants
  urgent: boolean
  urgentReasons: string[]
  needsAdvocateReview?: boolean
  transcript: string
}

const TYPE_WORDS: Array<[MatterType, RegExp]> = [
  ['land', /\bland\b|\bfarm|\bfield|boundary|\bbandh|saat ?baara|7\/12|जमीन|ज़मीन|शेत|शेती|बांध|बांधावर|सातबारा|७\/१२|खेत|मेड़|मेढ|सीमा/],
  ['rent', /rent|tenant|landlord|deposit|kiraya|bhada|भाडे|भाडेकरू|घरमालक|डिपॉझिट|डिपॉजिट|किराया|किरायेदार|मकान मालिक|जमा राशि/],
  ['money_recovery', /recovery|loan|repay|debt|owe|cheque bounce|vasuli|karz|वसुली|वसूली|कर्ज|कर्ज़|उधार|चेक बाउंस|परतफेड|बकाया/],
  ['property', /property|house|flat|plot|notice.*property|malmatta|sampatti|मालमत्ता|संपत्ती|संपत्ति|घर|फ्लॅट|फ्लैट|प्लॉट|मकान/],
  ['family', /divorce|maintenance|custody|marriage|husband|wife|dowry|talaq|ghatasphot|घटस्फोट|तलाक|पोटगी|गुजारा|पती|पत्नी|पति|हुंडा|दहेज|मुलांचा ताबा/],
  ['consumer', /consumer|refund|defective|warranty|shop|company|online order|ग्राहक|परतावा|रिफंड|खराब|दुकान|कंपनी/],
]

const URGENT: Array<[string, RegExp]> = [
  ['arrest', /arrest|police|fir|custody of police|atak|अटक|पोलीस|पुलिस|गिरफ्तार|गिरफ़्तार|एफआयआर|एफआईआर/],
  ['violence', /violence|beat|hit me|threat|maar|danger|मारहाण|मारपीट|धमकी|हिंसा|मारलं|मारा/],
  ['eviction', /evict|eviction|throw.*out|vacate|nikal|ghar khali|बेदखल|घर खाली|हाकलून|बाहेर काढ|निकाल देंगे|घर से निकाल/],
]

/** The matter type with the most keyword hits; ties go to the earlier (more specific) type. */
export function matterType(text: string): MatterType {
  const t = normalize(text)
  let best: MatterType = 'other'
  let bestHits = 0
  for (const [type, re] of TYPE_WORDS) {
    const hits = t.match(new RegExp(re.source, 'g'))?.length ?? 0
    if (hits > bestHits) {
      best = type
      bestHits = hits
    }
  }
  return best
}

/** Words that introduce the other party ("against my brother", "माझ्या भावाशी", "पड़ोसी से"). */
const PARTY_RE = [
  /(?:against|with|from|by)\s+(?:my\s+)?([a-z]+(?:\s+[a-z]+)?)/,
  /(?:माझ्या|माझा|माझी|आमच्या)\s+([^\s,.]+)/,
  /(?:मेरे|मेरी|मेरा|हमारे)\s+([^\s,.]+)/,
  /([^\s,.]+)\s+(?:शी|सोबत|विरुद्ध|से|के खिलाफ|के ख़िलाफ़)(?=$|[\s,.])/,
]

const PLACE_RE = [
  /(?:in|at|near|from)\s+([a-z]+(?:\s+(?:district|court|village|taluka))?)/,
  /([^\s,.]+)\s+(?:गावात|गावी|गाव|तालुक्यात|जिल्ह्यात|कोर्टात|न्यायालयात)(?=$|[\s,.])/,
  /([^\s,.]+)\s+(?:गांव|गाँव|जिले|ज़िले|कोर्ट|अदालत)\s*(?:में|का|की)?(?=$|[\s,.])/,
]

const WANT_RE = [
  /(?:i want|i need|please help|help me)\s+(.{3,80})/,
  /(?:मला|आम्हाला)\s+(.{3,60}?)\s+(?:पाहिजे|हवे|हवा|हवी)/,
  /(?:मुझे|हमें)\s+(.{3,60}?)\s+(?:चाहिए|चाहिये)/,
]

function firstMatch(text: string, res: RegExp[]): string {
  for (const re of res) {
    const m = text.match(re)
    if (m && m[1] && m[1].trim().length > 1) return m[1].trim()
  }
  return ''
}

function locationMatch(text: string): string {
  const place = firstMatch(text, PLACE_RE)
  return /^(?:my|our|the|this|that|your|his|her|case|matter|court|here|there|legal|issue)$/i.test(place) ? '' : place
}

/** Urgency from the words spoken and the dates as they stand now (recomputed after every correction). */
export function urgencyOf(transcript: string, dates: FoundDate[], today: Date = new Date()): string[] {
  const t = normalize(transcript)
  const reasons = URGENT.filter(([, re]) => re.test(t)).map(([k]) => k)
  if (dates.some((d) => daysBetween(d.iso, today) >= 0 && daysBetween(d.iso, today) <= 7)) reasons.push('deadline_7_days')
  return reasons
}

/** Re-derive urgency for an edited summary. */
export function refreshUrgency(s: Summary, today: Date = new Date()): Summary {
  const urgentReasons = urgencyOf(s.transcript, s.dates, today)
  return { ...s, urgent: urgentReasons.length > 0, urgentReasons, needsAdvocateReview: asksForCaseAdvice(s.transcript) }
}

export function summarize(transcript: string, today: Date = new Date()): Summary {
  const t = normalize(transcript)
  const dates = findDates(transcript, today, 'nearest')
  const amounts = findAmounts(transcript)
  const urgentReasons = urgencyOf(transcript, dates, today)
  return {
    matterType: matterType(transcript),
    parties: firstMatch(t, PARTY_RE),
    location: locationMatch(t),
    dates,
    amounts,
    wants: firstMatch(t, WANT_RE),
    urgent: urgentReasons.length > 0,
    urgentReasons,
    needsAdvocateReview: asksForCaseAdvice(transcript),
    transcript,
  }
}

export type FollowUp = 'parties' | 'location' | 'dates'

/** Up to 3 follow-up questions, only for items that are missing. */
export function missingItems(s: Summary): FollowUp[] {
  const out: FollowUp[] = []
  if (!s.parties) out.push('parties')
  if (!s.location) out.push('location')
  if (s.dates.length === 0) out.push('dates')
  return out.slice(0, 3)
}

/** Merge a spoken follow-up answer into the summary for the field that was asked. */
export function applyAnswer(s: Summary, item: FollowUp, answer: string, today: Date = new Date()): Summary {
  const clean = answer.trim()
  if (!clean) return s
  const next = { ...s, transcript: s.transcript + ' ' + clean }
  if (item === 'parties') next.parties = clean
  if (item === 'location') next.location = clean
  if (item === 'dates') {
    const ds = findDates(clean, today, 'nearest')
    next.dates = ds.length ? ds : s.dates
    const am = findAmounts(clean)
    if (am.length) next.amounts = [...s.amounts, ...am]
  }
  const re = summarize(next.transcript, today)
  return { ...next, urgent: re.urgent, urgentReasons: re.urgentReasons, needsAdvocateReview: asksForCaseAdvice(next.transcript) }
}
