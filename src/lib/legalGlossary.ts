import type { Lang } from './text'

export interface GlossaryMatch {
  originalTerm: string
  meaning: Record<Lang, string>
  lineNumber: number
  sourceLine: string
}

const TERMS: Array<{ pattern: RegExp; meaning: Record<Lang, string> }> = [
  {
    pattern: /\bvakalatnama\b|वकालतनामा|वकिलपत्र/i,
    meaning: {
      en: 'A document authorizing an advocate to represent a person in a case.',
      hi: 'मामले में किसी व्यक्ति की ओर से वकील को काम करने की अनुमति देने वाला दस्तावेज़।',
      mr: 'प्रकरणात व्यक्तीच्या वतीने वकिलांना काम करण्याची परवानगी देणारा कागद.',
    },
  },
  {
    pattern: /\baffidavit\b|प्रतिज्ञापत्र|शपथपत्र/i,
    meaning: {
      en: 'A written statement made under oath or affirmation.',
      hi: 'शपथ या पुष्टि के साथ दिया गया लिखित बयान।',
      mr: 'शपथ घेऊन किंवा खात्री देऊन केलेले लेखी निवेदन.',
    },
  },
  {
    pattern: /\bsummons\b|समन्स|समन/i,
    meaning: {
      en: 'A court document asking a person to appear or respond.',
      hi: 'अदालत का दस्तावेज़ जिसमें किसी व्यक्ति को पेश होने या जवाब देने को कहा जाता है।',
      mr: 'व्यक्तीला हजर राहण्यास किंवा उत्तर देण्यास सांगणारा न्यायालयाचा कागद.',
    },
  },
  {
    pattern: /\bbail\b|जामीन|जमानत/i,
    meaning: {
      en: 'A court decision about release from custody under stated conditions.',
      hi: 'तय शर्तों पर हिरासत से रिहाई के बारे में अदालत का फैसला।',
      mr: 'ठरावीक अटींवर कोठडीतून मुक्ततेबद्दल न्यायालयाचा निर्णय.',
    },
  },
  {
    pattern: /\bsection\s+\d+|\bsec\.\s*\d+|कलम\s*[०-९\d]+|धारा\s*[०-९\d]+/i,
    meaning: {
      en: 'A numbered part of a law. The number alone does not explain what it means.',
      hi: 'कानून का एक क्रमांक वाला भाग। केवल संख्या से उसका अर्थ स्पष्ट नहीं होता।',
      mr: 'कायद्यातील क्रमांक असलेला भाग. फक्त क्रमांकावरून त्याचा अर्थ समजत नाही.',
    },
  },
]

/** A small explanatory glossary. It never replaces or hides the original term. */
export function glossaryMatches(text: string): GlossaryMatch[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const out: GlossaryMatch[] = []
  for (const entry of TERMS) {
    for (const [index, sourceLine] of lines.entries()) {
      const match = sourceLine.match(entry.pattern)
      if (match && !out.some((item) => item.originalTerm.toLocaleLowerCase() === match[0].toLocaleLowerCase())) {
        out.push({ originalTerm: match[0], meaning: entry.meaning, lineNumber: index + 1, sourceLine })
      }
    }
  }
  return out
}
