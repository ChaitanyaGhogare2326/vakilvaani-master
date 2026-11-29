export interface RedactedText {
  text: string
  restore(value: string): string
}

/** Replace common identifiers and known private terms before optional third-party model calls. */
export function redactPrivateText(source: string, privateTerms: string[] = []): RedactedText {
  const replacements: Array<{ token: string; value: string }> = []
  let text = source
  const redact = (pattern: RegExp) => {
    text = text.replace(pattern, (value) => {
      const token = `[[VV_PRIVATE_${replacements.length + 1}]]`
      replacements.push({ token, value })
      return token
    })
  }

  for (const term of privateTerms.filter((value) => value.trim()).sort((a, b) => b.length - a.length)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Avoid masking a short name inside an unrelated word (for example, "Ann" in "annexure").
    redact(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'))
  }
  redact(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/giu)
  redact(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/gu)
  redact(/\b(?:\+?91[\s()-]*)?[6-9]\d(?:[\s-]?\d){8}\b/gu)
  redact(/\b[A-Z0-9]{16}\b/giu)

  return {
    text,
    restore(value) {
      return replacements.reduce((result, { token, value: original }) => result.split(token).join(original), value)
    },
  }
}
