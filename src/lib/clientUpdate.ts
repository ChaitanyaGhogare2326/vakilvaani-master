// Turn an advocate's dictated post-hearing note into a short, simple message in the client's language.
// Safety rule (28 Nov reviews 1 and 2): the message states an outcome only when the note clearly affirms it.
// An outcome in a clause that contains any negation ("settlement failed", "not settled", "no hearing") is not used.
// Without a clear outcome the message is neutral. A next date is used only when the note introduces it as the next date.
// The advocate always reviews and approves the draft before it is saved.
import { findDateOccurrences, normalize, type Lang } from './text'
import { prettyDate } from './explain'

export type Outcome = 'no_hearing' | 'adjourned' | 'reply_filed' | 'order_reserved' | 'evidence' | 'settled' | 'other'

const NO_HEARING = /no hearing|hearing did not (?:take place|happen)|court did not sit|सुनावणी झाली नाही|सुनवाई नहीं हुई/

const OUTCOMES: Array<[Outcome, RegExp]> = [
  // "disposed of" is not used: a matter can be disposed of as dismissed, the opposite for the client (review 3)
  // the case itself must be settled: "issues settled" (framing of issues) is a routine step, not a settlement (review 6)
  ['settled', /\b(?:matter|case|suit|dispute|claim|petition)s?\s+(?:(?:has|have|is|was|got|stands?)\s+)?(?:been\s+)?(?:amicably\s+)?settled\b|settlement (?:done|reached|arrived)|compromise (?:done|reached|arrived)|तडजोड झाली|समझौता हो गया/],
  ['order_reserved', /order reserved|reserved for order|judgment reserved|निर्णय राखून|फैसला सुरक्षित/],
  // only OUR side's reply: "reply filed by the respondent" is not ours (review 7)
  ['reply_filed', /\bwe (?:have)?filed (?:our |the )?(?:reply|written statement)|our (?:reply|written statement) (?:was |has been |is )?filed|आम्ही .*उत्तर दाखल|आपले उत्तर दाखल|हमने .*जवाब दाखिल|हमारा जवाब दाखिल/],
  // evidence actually recorded, not a listing for it: "posted for cross-examination" is the next step (review 7)
  ['evidence', /evidence (?:was |has been )?(?:recorded|taken|led)|witness (?:was |has been )?(?:examined|cross-examined)|cross[- ]examination[^.,;]{0,30}?(?:done|completed|concluded|over)|साक्ष नोंद|गवाही हुई/],
  ['adjourned', /adjourned|postponed|पुढे ढकलली|तारीख पडली|स्थगित|आगे बढ़ा/],
]

/** Any of these in the same clause cancels an outcome. */
const NEGATION = /\b(?:not|no|never|failed|unsuccessful|did ?n[o']t|could ?n[o']t|was ?n[o']t)\b|नाही|नहीं|नही|अयशस्वी|असफल/
/** A possible or future outcome is not what happened today ("may be settled next month"). */
const HEDGE = /\b(?:may|might|could|will|would|should|likely|possibly|probably|hope|hopefully|expect(?:ed)?|plan(?:ned)?|if|going to|to be|posted for|fixed for|listed for|kept for|previous|yesterday|earlier(?! today)|last (?:hearing|date|time|week|month))\b|शक्यता|कदाचित|होईल|काल|मागील|शायद|संभव|होगा|कल|पिछली/

const BRING = /bring|carry|घेऊन या|आणा|लेकर आएं|लाना/

const MSG: Record<Lang, { hello: (n: string) => string; outcome: Record<Outcome, string>; next: (d: string) => string; noNext: string; bring: string; close: string }> = {
  en: {
    hello: (n) => `Hello ${n}, an update on your case.`,
    outcome: {
      no_hearing: 'There was no hearing in your case today.',
      adjourned: 'Today the hearing was adjourned (moved to another date).',
      reply_filed: 'Today we filed our reply in court.',
      order_reserved: 'The arguments are over. The court will give its order later.',
      evidence: 'Today the court recorded evidence.',
      settled: 'The matter was settled today.',
      other: 'I will explain what happened when we speak.',
    },
    next: (d) => `Next date: ${d}.`,
    noNext: 'The next date is not stated in my note. I will tell you.',
    bring: 'Please bring the documents I asked for.',
    close: 'Call me if you have any question.',
  },
  hi: {
    hello: (n) => `नमस्ते ${n}, आपके केस की जानकारी।`,
    outcome: {
      no_hearing: 'आज आपके केस में सुनवाई नहीं हुई।',
      adjourned: 'आज सुनवाई आगे बढ़ा दी गई (दूसरी तारीख दी गई)।',
      reply_filed: 'आज हमने अदालत में अपना जवाब दाखिल किया।',
      order_reserved: 'बहस पूरी हो गई। अदालत बाद में आदेश देगी।',
      evidence: 'आज अदालत ने सबूत दर्ज किए।',
      settled: 'आज मामला सुलझ गया।',
      other: 'क्या हुआ, यह मैं बात करते समय समझाऊंगा।',
    },
    next: (d) => `अगली तारीख: ${d}।`,
    noNext: 'अगली तारीख मेरे नोट में नहीं है। मैं आपको बताऊंगा।',
    bring: 'कृपया मैंने जो कागज़ बताए थे, वे लेकर आएं।',
    close: 'कोई सवाल हो तो मुझे फ़ोन करें।',
  },
  mr: {
    hello: (n) => `नमस्कार ${n}, तुमच्या केसची माहिती.`,
    outcome: {
      no_hearing: 'आज तुमच्या केसमध्ये सुनावणी झाली नाही.',
      adjourned: 'आज सुनावणी पुढे ढकलली गेली (पुढची तारीख दिली).',
      reply_filed: 'आज आम्ही न्यायालयात आपले उत्तर दाखल केले.',
      order_reserved: 'युक्तिवाद पूर्ण झाला. न्यायालय नंतर आदेश देईल.',
      evidence: 'आज न्यायालयाने पुरावे नोंदवले.',
      settled: 'आज प्रकरण मिटले.',
      other: 'काय झाले ते मी बोलताना समजावून सांगेन.',
    },
    next: (d) => `पुढची तारीख: ${d}.`,
    noNext: 'पुढची तारीख माझ्या नोंदीत नाही. मी तुम्हाला कळवीन.',
    bring: 'कृपया मी सांगितलेले कागद घेऊन या.',
    close: 'काही प्रश्न असल्यास मला फोन करा.',
  },
}

/** Split into clauses at sentence and clause punctuation, so a negation only cancels its own clause. */
function clauses(t: string): string[] {
  return t.split(/[.;,!?।\n]+|\bbut\b|पण|लेकिन/).map((c) => c.trim()).filter(Boolean)
}

export function outcomeOf(note: string): Outcome {
  const t = normalize(note)
  const cs = clauses(t)
  const affirmed = OUTCOMES.filter(([, re]) => cs.some((c) => re.test(c) && !NEGATION.test(c) && !HEDGE.test(c))).map(([o]) => o)
  const noHearing = cs.some((c) => NO_HEARING.test(c) && !/cancel|रद्द/.test(c) && !HEDGE.test(c))
  // "no hearing today" next to a hearing outcome contradicts itself: say nothing specific, the advocate explains (review 5)
  if (noHearing && affirmed.length) return 'other'
  return affirmed[0] ?? (noHearing ? 'no_hearing' : 'other')
}

/** A date counts as the next date only when introduced as one: "next date 15 January", "next hearing is on 15/01/2027". */
const NEXT_MARK = /(?:next (?:date|hearing)(?:\s+(?:is|will be|fixed))?(?:\s+(?:on|for))?|adjourned (?:to|till|until)|posted (?:to|for|on)|पुढची तारीख|पुढील तारीख|पुढील सुनावणी|अगली तारीख|अगली सुनवाई)\s*:?\s*$/

export function nextDateOf(note: string, today: Date = new Date()): string | null {
  const t = normalize(note)
  for (const d of findDateOccurrences(note, today, 'future')) {
    if (NEXT_MARK.test(t.slice(Math.max(0, d.start - 35), d.start))) return d.iso
  }
  return null
}

export function clientUpdate(note: string, clientName: string, lang: Lang, today: Date = new Date()): string {
  const t = normalize(note)
  const M = MSG[lang]
  const next = nextDateOf(note, today)
  const parts = [M.hello(clientName), M.outcome[outcomeOf(note)], next ? M.next(prettyDate(next, lang)) : M.noNext]
  if (BRING.test(t)) parts.push(M.bring)
  parts.push(M.close)
  return parts.join(' ')
}
