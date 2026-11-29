const QUESTION_START = /^(?:will|would|can|could|should|shall|may|might|is|are|am|was|were|do|does|did|what|who|where|when|which|how|whether)\b/i
const EXPLICIT_ADVICE = /\b(?:what should i do|what do i do|should i|do i have to|am i required to|what are my rights|give me (?:legal )?advice|advise me|tell me what to do|is it legal|is this legal|can they|will i|could i|would i|should i|must i)\b/i
const DEVANAGARI_QUESTION = /(?:कानूनी सलाह|मुझे क्या करना|मेरे अधिकार|माझे हक्क|कायदेशीर सल्ला)/u
const DEVANAGARI_OUTCOME = /(?:जेल|गिरफ्तार|गिरफ़्तार|अटक|बेदखल|निकाल|जमीन|ज़मीन|कानूनी|अधिकार|भरना|भुगतान|पैसे|दंड|सजा|सज़ा|होगा|होगी|होईल|करू|करावे|भरू|घ्यावे|घेऊ|बाहेर)/u
const DEVANAGARI_FIRST_PERSON_OUTCOME = /(?:मुझे|मुझपर|मुझको|मला|मी|माझे|माझी|माझा|माझ्यावर|हमको|हमें).{0,40}(?:जेल|अटक|गिरफ्तार|गिरफ़्तार|हो जाएगा|हो जाएगी|होगा|होगी|काढतील|घेतील|भरू|करू|करावे|होईल)/u
const ROMAN_FIRST_PERSON_OUTCOME = /\b(?:mujhe|mujhko|main|mai|mi|mala|majha|majhi)\b.{0,45}\b(?:jail|arrest|atak|legal|lawful|evict|land|zameen|jameen|paise|paisa|pay|bharu|bharu|ghya|ghyu|hoil|hogi|hoga|jaegi|jaayegi|sakte|sakti)\b/i
const LATIN_LEGAL_CONTEXT = /\b(?:legal|lawful|rights?|jail|prison|arrest|evict|eviction|landlord|tenant|land|property|pay|repay|sign|leave|appeal|sue|file|police|notice|court|case|money|rent|deposit|punish|sentence|custody|deport|dismiss|liable|guilty|fine|charge)\b/i

/**
 * Routes questions to a human by default. This is deliberately conservative:
 * if speech punctuation is missing, recognizable question openings and personal
 * legal-outcome questions still route to review. It never gives legal advice.
 */
export function asksForCaseAdvice(input: string): boolean {
  const text = input.normalize('NFC').trim()
  if (!text) return false
  if (text.includes('?') || /[؟]/u.test(text)) return true

  const tokens = text.toLocaleLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
  const startsWithQuestion = QUESTION_START.test(text) || /^(?:क्या|क्यों|कैसे|कब|कहाँ|कहां|कौन|मी|मला|मुझे|मुझको|mala|mi|mujhe|kya)\s/u.test(text)
  const hasQuestionParticle = tokens.some((token) => ['का', 'কি'].includes(token)) || /(?:^|\s)(?:ka|kya)\s*$/i.test(text)
  const hasExplicitAdvice = EXPLICIT_ADVICE.test(text) || DEVANAGARI_QUESTION.test(text)
  const personalOutcome = DEVANAGARI_FIRST_PERSON_OUTCOME.test(text) || ROMAN_FIRST_PERSON_OUTCOME.test(text)

  if (hasExplicitAdvice || personalOutcome) return true
  if (startsWithQuestion && (LATIN_LEGAL_CONTEXT.test(text) || DEVANAGARI_OUTCOME.test(text) || ROMAN_FIRST_PERSON_OUTCOME.test(text))) return true
  return hasQuestionParticle && (LATIN_LEGAL_CONTEXT.test(text) || DEVANAGARI_OUTCOME.test(text) || ROMAN_FIRST_PERSON_OUTCOME.test(text))
}
