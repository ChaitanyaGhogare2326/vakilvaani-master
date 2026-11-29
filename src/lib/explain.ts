// Rule-based document explanation: what it is, who sent it, amounts, and the citizen's own deadline.
// Safety rule (28 Nov reviews 1 and 2): never guess a deadline.
// - A stated date counts only when it is the citizen's own duty ("you are required to reply by 2 December 2026"),
//   never a third party's promise ("the landlord will refund by ...").
// - "Within N days" counts only for the citizen's own duty. If it runs from receipt or service (or does not say), the
//   last date is computed ONLY from the receipt date the citizen enters. Without it the app says how many days and
//   asks for the date. It is computed from the document date only when the text says so explicitly.
// - The countdown ("N days from today") is never stored in the explanation; countdownLine() computes it when shown.
import { findAmounts, findDateOccurrences, findDates, normalize, daysBetween, formatRupees, type Lang } from './text'

export type DeadlineBasis = 'stated' | 'from_receipt' | 'from_doc_date' | null

export interface DocExplanation {
  kind: 'recovery_notice' | 'legal_notice' | 'rent_agreement' | 'court_summons' | 'other'
  sender: string
  amounts: number[]
  deadlineIso: string | null
  deadlineDays: number | null // the "within N days" period, if any
  deadlineBasis: DeadlineBasis
  deadlineConflict: boolean // multiple distinct dates qualify as this person's stated deadline
  needsReceiptDate: boolean // a period from receipt was found but no receipt date was given
  docDateIso: string | null
  lines: string[] // plain-language sentences, without any countdown
}

const KIND: Array<[DocExplanation['kind'], RegExp]> = [
  ['court_summons', /summons|समन्स|समन|हजर राहावे|उपस्थित रहें/],
  ['rent_agreement', /rent agreement|leave and licen[cs]e|tenancy|भाडे करार|भाडेकरार|किरायानामा|किराया अनुबंध/],
  ['recovery_notice', /recovery|outstanding|dues|repay|वसुली|वसूली|थकबाकी|बकाया|परतफेड/],
  ['legal_notice', /legal notice|notice|नोटीस|नोटिस/],
]

const SENDER_RE = [
  /(?:^|\n)\s*(?:from|issued by|on behalf of)\s*:?\s*([^\n,]{3,60})/i,
  /(?:यांच्यातर्फे|यांच्याकडून|प्रेषक)\s*:?\s*([^\n,]{3,60})/,
  /(?:की ओर से|द्वारा|प्रेषक)\s*:?\s*([^\n,]{3,60})/,
]

const WITHIN_DAYS = /within\s+(\d{1,3})\s*days|(\d{1,3})\s*(?:दिवसांच्या आत|दिवसांत|दिवसात|दिनों के भीतर|दिन के अंदर|दिनों में)/
/** The citizen's own duty must come shortly before the period or date. */
const DUTY = /\b(?:reply|respond|repay|pay|comply|appear|file)\b|उत्तर|जवाब|भरणा|भरावे|परतफेड|भुगतान|हजर|उपस्थित/
/** A third party as the subject means it is their promise, not the citizen's deadline. */
const THIRD_PARTY = /\b(?:landlord|owner|licensor|company|bank|society|he|she|they|we|our client|the seller|the builder)\s+(?:will|shall|must|agrees? to|is to|undertakes? to|has undertaken to|has agreed to|promises? to)\b|घरमालक|मालक .*(?:करेल|करतील)|मकान मालिक .*(?:करेगा|करेंगे)/
const FROM_DOC_DATE = /^\s*(?:days?\s*)?(?:of|from)\s+(?:the\s+)?date\s+(?:of\s+)?(?:this notice|hereof|issue)|^\s*(?:days?\s*)?from today|या नोटिशीच्या तारखेपासून|इस नोटिस की तारीख से/
/**
 * The period runs from receipt or service OF THIS NOTICE: counted from the receipt date the citizen gives.
 * "Receipt of the certified copy of the order" is receipt of something else, so it does not match (review 6).
 */
const FROM_RECEIPT_OR_SERVICE = /^\s*(?:days?\s*)?(?:of|from|after)\s+(?:the\s+)?(?:date\s+of\s+)?(?:receipt|service|receiving)(?:\s+(?:of\s+)?(?:this|the|these|present)\s+(?:legal\s+|demand\s+)?(?:notice|letter|summons|demand))?(?:\s+hereof|\s+thereof)?\s*(?:$|[,.;:!?।]|failing|otherwise|else)|मिळाल्यापासून|मिळाल्यानंतर|प्राप्ति|प्राप्त होने|मिलने/
/**
 * No starting point stated: the sentence simply ends, or goes on with "failing which". Anything else after
 * "within N days" (commencing on, following, of this notice, ...) is a starting point the app does not count, so it
 * says "ask your advocate" instead of guessing (review 5: an allow-list, not a list of triggers to catch).
 */
const NO_TRIGGER = /^\s*(?:days?\s*)?(?:$|[,.;:!?।]|failing which|otherwise|else)/
/**
 * Any negation in the sentence cancels a deadline ("you must not reply before ...", "do not pay by ...", "you are not
 * required to ..."). The one exception is the deadline phrase "not later than" / "no later than", removed before the
 * check. Missing a deadline says "ask your advocate"; inventing one is worse (review 5).
 */
const NEGATED = /\b(?:not|no|never|don'?t|doesn'?t|cannot|can'?t|nor|neither)\b|नाही|नये|नको|नहीं|नही|मत\b/
/** Where the citizen's duty clause ends: the sentence end, or the consequence that follows it. */
const CLAUSE_END = /[.।\n]|failing which|failing that|otherwise|else|नाहीतर|अन्यथा|वरना/
function negated(sentence: string): boolean {
  return NEGATED.test(sentence.replace(/\b(?:not|no) later than\b/g, ' '))
}
const BY_BEFORE = /(?:by|before|on or before|not later than|last date[:\s]*)\s*$/
const AFTER_DEADLINE = /^\s*(?:पर्यंत|पूर्वी|च्या आत|तक|से पहले)/

const T = {
  en: {
    kind: {
      recovery_notice: 'This is a recovery notice. Someone says you owe them money.',
      legal_notice: 'This is a legal notice. Someone is making a formal demand.',
      rent_agreement: 'This is a rent agreement between a house owner and a tenant.',
      court_summons: 'This is a court summons. The court is asking you to appear.',
      other: 'This document could not be identified clearly.',
    },
    sender: (s: string) => `It is sent by: ${s}.`,
    noSender: 'The sender is not clear. Not provided.',
    amount: (a: string) => `Amount mentioned: ${a}.`,
    within: (n: number) => `You are given ${n} days to act.`,
    fromReceipt: (n: number) => `The ${n} days count from the day you received it.`,
    needReceipt: 'Enter the date you received it to see your last date.',
    deadline: (d: string) => `Last date: ${d}.`,
    noDeadline: 'No deadline for you was found in this document. Ask your advocate.',
    otherTrigger: 'The document says when these days start, but the app cannot count it. Ask your advocate for the exact last date.',
    deadlineConflict: 'More than one possible deadline date was found. No countdown is shown. Ask your advocate which date applies.',
    left: (n: number) => (n >= 0 ? `That is ${n} days from today.` : 'This date has already passed.'),
  },
  hi: {
    kind: {
      recovery_notice: 'यह वसूली नोटिस है। कोई कह रहा है कि आप पर उनका पैसा बाकी है।',
      legal_notice: 'यह कानूनी नोटिस है। कोई औपचारिक मांग कर रहा है।',
      rent_agreement: 'यह मकान मालिक और किरायेदार के बीच किराया अनुबंध है।',
      court_summons: 'यह अदालत का समन है। अदालत आपको हाज़िर होने को कह रही है।',
      other: 'यह दस्तावेज़ साफ़ पहचाना नहीं जा सका।',
    },
    sender: (s: string) => `भेजने वाला: ${s}।`,
    noSender: 'भेजने वाले का नाम साफ़ नहीं है। जानकारी नहीं दी गई।',
    amount: (a: string) => `रकम: ${a}।`,
    within: (n: number) => `आपको ${n} दिन दिए गए हैं।`,
    fromReceipt: (n: number) => `ये ${n} दिन नोटिस मिलने के दिन से गिने जाते हैं।`,
    needReceipt: 'आख़िरी तारीख देखने के लिए यह मिलने की तारीख डालें।',
    deadline: (d: string) => `आख़िरी तारीख: ${d}।`,
    noDeadline: 'इस दस्तावेज़ में आपके लिए कोई आख़िरी तारीख नहीं मिली। अपने वकील से पूछें।',
    otherTrigger: 'दस्तावेज़ में लिखा है कि ये दिन कब से गिने जाएँ, पर ऐप इसे गिन नहीं सकता। सही आख़िरी तारीख अपने वकील से पूछें।',
    deadlineConflict: 'एक से अधिक आख़िरी तारीखें मिली हैं। कोई उलटी गिनती नहीं दिखाई जाएगी। कौन सी तारीख लागू है, यह अपने वकील से पूछें।',
    left: (n: number) => (n >= 0 ? `आज से ${n} दिन बाकी।` : 'यह तारीख निकल चुकी है।'),
  },
  mr: {
    kind: {
      recovery_notice: 'ही वसुलीची नोटीस आहे. कोणीतरी म्हणत आहे की तुमच्याकडे त्यांचे पैसे बाकी आहेत.',
      legal_notice: 'ही कायदेशीर नोटीस आहे. कोणीतरी औपचारिक मागणी करत आहे.',
      rent_agreement: 'हा घरमालक आणि भाडेकरू यांच्यातील भाडे करार आहे.',
      court_summons: 'हे न्यायालयाचे समन्स आहे. न्यायालय तुम्हाला हजर राहायला सांगत आहे.',
      other: 'हा कागद नीट ओळखता आला नाही.',
    },
    sender: (s: string) => `पाठवणारे: ${s}.`,
    noSender: 'पाठवणाऱ्याचे नाव स्पष्ट नाही. माहिती दिलेली नाही.',
    amount: (a: string) => `रक्कम: ${a}.`,
    within: (n: number) => `तुम्हाला ${n} दिवस दिले आहेत.`,
    fromReceipt: (n: number) => `हे ${n} दिवस नोटीस मिळाल्याच्या दिवसापासून मोजले जातात.`,
    needReceipt: 'तुमची शेवटची तारीख पाहण्यासाठी हा कागद मिळाल्याची तारीख टाका.',
    deadline: (d: string) => `शेवटची तारीख: ${d}.`,
    noDeadline: 'या कागदात तुमच्यासाठी कोणतीही शेवटची तारीख सापडली नाही. तुमच्या वकिलांना विचारा.',
    otherTrigger: 'हे दिवस कधीपासून मोजायचे ते कागदात लिहिले आहे, पण ॲप ते मोजू शकत नाही. नेमकी शेवटची तारीख तुमच्या वकिलांना विचारा.',
    deadlineConflict: 'शेवटच्या तारखेसाठी एकापेक्षा जास्त तारखा सापडल्या. उलटी गणना दाखवली जाणार नाही. कोणती तारीख लागू आहे ते वकिलांना विचारा.',
    left: (n: number) => (n >= 0 ? `आजपासून ${n} दिवस बाकी.` : 'ही तारीख उलटून गेली आहे.'),
  },
} satisfies Record<Lang, unknown>

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function prettyDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number)
  const loc = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN'
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** "That is N days from today." computed at the moment it is shown, never stored. */
export function countdownLine(deadlineIso: string, lang: Lang, today: Date = new Date()): string {
  return T[lang].left(daysBetween(deadlineIso, today))
}

/**
 * The document's own (issue) date, only from a line or sentence that starts "Date:", "Dated", "दिनांक" and is not
 * "Date of hearing". Never the first date anywhere in the text (reviews 4 and 5). Works on the raw text, so line
 * breaks are kept.
 */
function documentDate(text: string, today: Date): string | null {
  for (const seg of text.split(/\n|(?<=\.)\s+/)) {
    const m = seg.match(/^\s*(?:date|dated|दिनांक|दि\.)(?!\s+of\b)\s*[:.-]?\s*(.{0,40})/i)
    if (m) return findDates(m[1], today, 'nearest')[0]?.iso ?? null
  }
  return null
}

/**
 * The sentence before a position (from the last full stop or line break). Full stops inside "Rs.", "No.", "Dr." and
 * decimals like "1,000.50" do not end a sentence (review 3: "You must pay Rs. 500 by 2 December 2026").
 */
function sentenceAround(t: string, at: number): string {
  const s = t.replace(/\b(rs|inr|no|nos|dr|mr|mrs|ms|smt|shri|sh|vs|ltd|pvt|co|st)\./g, (m) => m.slice(0, -1) + ' ').replace(/(\d)\.(\d)/g, '$1 $2')
  const start = Math.max(s.lastIndexOf('.', at - 1), s.lastIndexOf('\n', at - 1), s.lastIndexOf('।', at - 1)) + 1
  return t.slice(start, at)
}

/** A date the citizen is told to act by: "you are required to reply by 2 December 2026", "५ डिसेंबर पर्यंत भरावे". */
function hasMultipleDeadlineCandidates(text: string, today: Date): boolean {
  const t = normalize(text)
  const candidates = findDateOccurrences(text, today, 'future').filter((d) => {
    const before = t.slice(Math.max(0, d.start - 45), d.start)
    const after = t.slice(d.end, d.end + 25)
    return /(?:by|before|तक|पर्यंत|पूर्वी)\s*$/i.test(before) || /^\s*(?:तक|पर्यंत|पूर्वी)/i.test(after)
  })
  return candidates.length > 1 && DUTY.test(t) && !THIRD_PARTY.test(t) && !negated(t)
}

function statedDeadlines(text: string, today: Date): string[] {
  const t = normalize(text)
  const candidates = new Set<string>()
  for (const d of findDateOccurrences(text, today, 'future')) {
    const before = t.slice(Math.max(0, d.start - 40), d.start)
    // only this clause: "No extension will be granted." and ", failing which no further notice ..." are not part of it
    const after = t.slice(d.end, d.end + 25).split(CLAUSE_END)[0]
    const sentence = sentenceAround(t, d.start) + after
    if (!(BY_BEFORE.test(before) || AFTER_DEADLINE.test(after))) continue
    if (!DUTY.test(sentence) || THIRD_PARTY.test(sentence) || negated(sentence)) continue
    candidates.add(d.iso)
  }
  return [...candidates]
}

export function explainDocument(text: string, lang: Lang, today: Date = new Date(), receivedIso: string | null = null): DocExplanation {
  const t = normalize(text)
  const kind = KIND.find(([, re]) => re.test(t))?.[0] ?? 'other'
  let sender = ''
  for (const re of SENDER_RE) {
    const m = text.match(re)
    if (m && m[1]) {
      sender = m[1].trim().replace(/[.!?।]+$/, '')
      break
    }
  }
  const amounts = findAmounts(text).map((a) => a.rupees)
  const docDateIso = documentDate(text, today)

  const statedCandidates = statedDeadlines(text, today)
  const deadlineConflict = statedCandidates.length > 1 || hasMultipleDeadlineCandidates(text, today)
  let deadlineIso: string | null = deadlineConflict ? null : statedCandidates[0] ?? null
  let deadlineBasis: DeadlineBasis = deadlineIso ? 'stated' : null
  let deadlineDays: number | null = null
  let needsReceiptDate = false
  let otherTrigger = false
  if (!deadlineIso && !deadlineConflict) {
    const w = t.match(WITHIN_DAYS)
    if (w && w.index !== undefined) {
      const sentence = sentenceAround(t, w.index) + t.slice(w.index, w.index + w[0].length + 50).split(CLAUSE_END)[0]
      if (DUTY.test(sentence) && !THIRD_PARTY.test(sentence) && !negated(sentence)) {
        deadlineDays = Number(w[1] ?? w[2])
        // what the period counts from: the words right after "within N days" (Marathi/Hindi: right before)
        const after = t.slice(w.index + w[0].length, w.index + w[0].length + 50)
        const before = t.slice(Math.max(0, w.index - 30), w.index)
        if (FROM_DOC_DATE.test(after) || FROM_DOC_DATE.test(before)) {
          // counted from the issue date: only when the document has one, never swapped for the receipt date
          if (docDateIso) {
            deadlineIso = addDays(docDateIso, deadlineDays)
            deadlineBasis = 'from_doc_date'
          } else otherTrigger = true
        } else if (
          FROM_RECEIPT_OR_SERVICE.test(after) ||
          FROM_RECEIPT_OR_SERVICE.test(before) ||
          // Marathi/Hindi put the starting point before "N दिवसांत"; English after "within N days"
          (w[2] ? true : NO_TRIGGER.test(after))
        ) {
          // from receipt or service, or no starting point stated: counted from the receipt date the citizen gives
          if (receivedIso) {
            deadlineIso = addDays(receivedIso, deadlineDays)
            deadlineBasis = 'from_receipt'
          } else needsReceiptDate = true
        } else otherTrigger = true // "of the hearing on ...", "from the order": not something the app can count
      }
    }
  }

  const L = T[lang]
  const lines = [L.kind[kind], sender ? L.sender(sender) : L.noSender]
  for (const a of amounts) lines.push(L.amount(formatRupees(a)))
  if (deadlineConflict) lines.push(L.deadlineConflict)
  if (deadlineDays !== null) lines.push(L.within(deadlineDays))
  if (deadlineDays !== null && (deadlineBasis === 'from_receipt' || needsReceiptDate)) lines.push(L.fromReceipt(deadlineDays))
  if (deadlineIso) lines.push(L.deadline(prettyDate(deadlineIso, lang)))
  else if (needsReceiptDate) lines.push(L.needReceipt)
  else if (otherTrigger) lines.push(L.otherTrigger)
  else lines.push(L.noDeadline)
  return { kind, sender, amounts, deadlineIso, deadlineDays, deadlineBasis, deadlineConflict, needsReceiptDate, docDateIso, lines }
}
