const ADVICE_PATTERNS = [
  /\b(?:what should i do|what do i do|should i|can i (?:plead|sue|pay|ignore|appeal|sign|leave|file)|do i have to|am i required to|what are my rights|give me (?:legal )?advice|advise me)\b/i,
  /क्या (?:करूं|करूँ|करना चाहिए|मुझे करना|मुझे करना चाहिए)|मुझे क्या करना|मेरे अधिकार|कानूनी सलाह|क्या मुझे .* करना चाहिए/i,
  /मी काय करावे|मी काय करू|मला काय करायला हवे|मला काय करावे|माझे हक्क काय|कायदेशीर सल्ला|मी .* करू का|करावे का/i,
]

/** Detects requests for case-specific direction so the app can route them to a human. */
export function asksForCaseAdvice(text: string): boolean {
  return ADVICE_PATTERNS.some((pattern) => pattern.test(text.trim()))
}
