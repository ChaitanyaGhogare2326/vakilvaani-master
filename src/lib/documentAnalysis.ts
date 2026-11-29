import { findAmounts, findDateOccurrences, findDates, normalize, type Lang } from './text'
import { glossaryMatches, type GlossaryMatch } from './legalGlossary'

export type DocumentClass = 'summons' | 'notice' | 'order' | 'judgment' | 'bail_order' | 'hearing_slip' | 'vakalatnama' | 'affidavit' | 'agreement' | 'unknown'

export interface SourceMatch { value: string; lineNumber: number; sourceLine: string }
export interface DocumentAnalysis {
  documentClass: DocumentClass
  classSource: SourceMatch | null
  cnr: SourceMatch[]
  caseNumbers: SourceMatch[]
  courts: SourceMatch[]
  parties: SourceMatch[]
  sections: SourceMatch[]
  hearingPurpose: SourceMatch[]
  actions: SourceMatch[]
  dates: SourceMatch[]
  glossary: GlossaryMatch[]
  explanationSources: Array<{ sentence: string; sources: Array<{ lineNumber: number; sourceLine: string }> }>
}

/** Fill fields added by newer app versions so older saved records remain renderable. */
export function normalizeDocumentAnalysis(value: Partial<DocumentAnalysis>): DocumentAnalysis {
  const validClasses: DocumentClass[] = ['summons', 'notice', 'order', 'judgment', 'bail_order', 'hearing_slip', 'vakalatnama', 'affidavit', 'agreement', 'unknown']
  const raw = value ?? {}
  return {
    documentClass: validClasses.includes(raw.documentClass as DocumentClass) ? raw.documentClass as DocumentClass : 'unknown',
    classSource: raw.classSource ?? null,
    cnr: Array.isArray(raw.cnr) ? raw.cnr : [],
    caseNumbers: Array.isArray(raw.caseNumbers) ? raw.caseNumbers : [],
    courts: Array.isArray(raw.courts) ? raw.courts : [],
    parties: Array.isArray(raw.parties) ? raw.parties : [],
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    hearingPurpose: Array.isArray(raw.hearingPurpose) ? raw.hearingPurpose : [],
    actions: Array.isArray(raw.actions) ? raw.actions : [],
    dates: Array.isArray(raw.dates) ? raw.dates : [],
    glossary: Array.isArray(raw.glossary) ? raw.glossary : [],
    explanationSources: Array.isArray(raw.explanationSources) ? raw.explanationSources.map((entry) => ({
      sentence: typeof entry?.sentence === 'string' ? entry.sentence : '',
      sources: Array.isArray(entry?.sources) ? entry.sources : [],
    })) : [],
  }
}

const CLASS_RULES: Array<[DocumentClass, RegExp]> = [
  ['bail_order', /\b(bail order|bail granted|anticipatory bail)\b|जामीन आदेश|जमानत आदेश/i],
  ['hearing_slip', /\b(hearing date|next date|cause list|daily board)\b|पुढील तारीख|सुनवाई की तारीख/i],
  ['vakalatnama', /\bvakalatnama\b|वकालतनामा|वकिलपत्र/i],
  ['affidavit', /\baffidavit\b|प्रतिज्ञापत्र|शपथपत्र/i],
  ['judgment', /\b(judgment|judgement)\b|निर्णय|फैसला/i],
  ['summons', /\bsummons\b|समन्स|समन/i],
  ['order', /\border\b|आदेश/i],
  ['agreement', /\b(rent agreement|leave and licence|agreement)\b|भाडे करार|किराया अनुबंध/i],
  ['notice', /\bnotice\b|नोटीस|नोटिस/i],
]

const COURT_LINE = /\b(?:district|sessions|civil|family|consumer|high|supreme)\s+(?:and\s+)?court\b|court of|court at|न्यायालय|कोर्ट|अदालत/i
const PARTY_LINE = /\b(?:versus|vs\.?|v\.?s\.?)\b|\b(?:applicant|petitioner|plaintiff|defendant|respondent)\s*:/i
const SECTION_PART = /\b(?:section|sections|sec\.?|article|act|under)\s+[\w()./-]+|कलम\s*[०-९\d]+|धारा\s*[०-९\d]+/gi
const HEARING_PURPOSE = /\b(?:for|purpose of)\s+(?:the\s+)?(?:hearing|evidence|arguments|cross[- ]examination|compliance|appearance|mediation|orders|filing|reply)\b|\bposted for\s+[\w -]+|पुराव्यासाठी|युक्तिवादासाठी|सुनावणीसाठी|हजर राहण्यासाठी|साक्ष्य के लिए|बहस के लिए|सुनवाई के लिए|पेशी के लिए/i
const ACTION_LINE = /\b(?:required to|directed to|called upon to|shall|must|please)\s+(?:appear|reply|respond|file|submit|produce|bring|pay|repay|attend|furnish)\b|\b(?:bring|submit|file|appear|pay|repay|produce)\b.{0,80}\b(?:by|before|on|with)\b|उत्तर\s*(?:द्या|देणे|दे)|सादर\s*(?:करा|करावे)|हजर\s*(?:राहा|राहावे)|भरावे|घेऊन\s*या|जमा\s*करें|पेश\s*हों|उत्तर\s*दें|लेकर\s*आएँ|भुगतान\s*करें/i

function allMatches(line: string, pattern: RegExp): string[] {
  return [...line.matchAll(pattern)].map((m) => (m[1] ?? m[0]).trim()).filter(Boolean)
}

function makeMatches(lines: string[], getValues: (line: string) => string[]): SourceMatch[] {
  const out: SourceMatch[] = []
  lines.forEach((sourceLine, index) => getValues(sourceLine).forEach((value) => {
    if (value && !out.some((item) => normalize(item.value) === normalize(value))) {
      out.push({ value, lineNumber: index + 1, sourceLine: sourceLine.trim() })
    }
  }))
  return out
}

/** Date mentions stay evidence only when the rule engine did not resolve one safe deadline. */
export function unresolvedDateMentions(analysis: DocumentAnalysis | undefined, deadlineIso: string | null): SourceMatch[] {
  return deadlineIso || !analysis?.dates?.length ? [] : analysis.dates
}

/** Offline candidate extraction; exact source lines are retained so users can check every match. */
export function analyzeDocument(text: string, explanation: string[] = [], today = new Date()): DocumentAnalysis {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const classified = lines.flatMap((line, index) => {
    const rule = CLASS_RULES.find(([, pattern]) => pattern.test(line))
    return rule ? [{ documentClass: rule[0], source: { value: rule[0], lineNumber: index + 1, sourceLine: line } }] : []
  })
  const casePattern = /\b(?:case|c\.?s\.?|r\.?c\.?s\.?|s\.?c\.?|o\.?s\.?|scc)\s*(?:no\.?|number)?\s*[:#-]?\s*([a-z/-]*\d+[a-z/-]*\s*[/.-]\s*\d{2,4})\b/gi
  const explanationSources = explanation.map((sentence, sentenceIndex) => {
    const amounts = findAmounts(sentence).map((amount) => amount.rupees)
    const dates = findDates(sentence, today, 'nearest').map((date) => date.iso.slice(5))
    const duration = sentence.match(/\b(\d{1,3})\s+days?\b|([०-९\d]{1,3})\s*(?:दिवस|दिन)/i)
    let relevant: Array<{ lineNumber: number; sourceLine: string }> = []
    if (amounts.length) {
      relevant = lines.flatMap((line, index) => findAmounts(line).some((amount) => amounts.includes(amount.rupees)) ? [{ lineNumber: index + 1, sourceLine: line }] : [])
    } else if (dates.length) {
      relevant = lines.flatMap((line, index) => findDates(line, today, 'nearest').some((date) => dates.includes(date.iso.slice(5))) ? [{ lineNumber: index + 1, sourceLine: line }] : [])
    } else if (duration) {
      const count = Number(normalize(duration[1] ?? duration[2]))
      relevant = lines.flatMap((line, index) => normalize(line).includes(String(count)) && /day|दिवस|दिन/.test(normalize(line)) ? [{ lineNumber: index + 1, sourceLine: line }] : [])
    } else if (sentenceIndex === 0 && classified.length) {
      relevant = [classified[0].source]
    } else {
      // Sender wording is preserved verbatim by the explainer; require the actual name to be present in source text.
      const sender = sentence.match(/(?:sent by|पाठवणारे:|भेजने वाला:|भेजनेवाला:)[\s:]*([^.!।]+)/i)?.[1]?.trim()
      if (sender && sender.length > 2) relevant = lines.flatMap((line, index) => normalize(line).includes(normalize(sender)) ? [{ lineNumber: index + 1, sourceLine: line }] : [])
    }
    return { sentence, sources: relevant.slice(0, 3) }
  })
  return {
    documentClass: classified[0]?.documentClass ?? 'unknown',
    classSource: classified[0]?.source ?? null,
    cnr: makeMatches(lines, (line) => allMatches(line, /\b\d{16}\b/g)),
    caseNumbers: makeMatches(lines, (line) => allMatches(line, casePattern)),
    courts: makeMatches(lines, (line) => COURT_LINE.test(line) ? [line] : []),
    parties: makeMatches(lines, (line) => PARTY_LINE.test(line) ? [line] : []),
    sections: makeMatches(lines, (line) => allMatches(line, SECTION_PART)),
    hearingPurpose: makeMatches(lines, (line) => HEARING_PURPOSE.test(line) ? [line] : []),
    actions: makeMatches(lines, (line) => ACTION_LINE.test(line) ? [line] : []),
    dates: makeMatches(lines, (line) => findDateOccurrences(line, today, 'nearest').map((date) => normalize(line).slice(date.start, date.end))),
    glossary: glossaryMatches(text),
    explanationSources,
  }
}

export const DOCUMENT_CLASS_LABEL: Record<DocumentClass, Record<Lang, string>> = {
  summons: { en: 'Summons', hi: 'समन', mr: 'समन्स' },
  notice: { en: 'Notice', hi: 'नोटिस', mr: 'नोटीस' },
  order: { en: 'Order', hi: 'आदेश', mr: 'आदेश' },
  judgment: { en: 'Judgment', hi: 'फैसला', mr: 'निर्णय' },
  bail_order: { en: 'Bail order', hi: 'जमानत आदेश', mr: 'जामीन आदेश' },
  hearing_slip: { en: 'Hearing date slip', hi: 'सुनवाई की पर्ची', mr: 'सुनावणीची तारीख पर्ची' },
  vakalatnama: { en: 'Vakalatnama', hi: 'वकालतनामा', mr: 'वकिलपत्र' },
  affidavit: { en: 'Affidavit', hi: 'शपथपत्र', mr: 'प्रतिज्ञापत्र' },
  agreement: { en: 'Agreement', hi: 'अनुबंध', mr: 'करार' },
  unknown: { en: 'Not identified', hi: 'पहचान नहीं हुई', mr: 'ओळख पटली नाही' },
}
