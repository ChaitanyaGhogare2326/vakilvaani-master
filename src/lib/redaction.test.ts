import { describe, expect, it } from 'vitest'
import { redactPrivateText } from './redaction'

describe('optional model privacy redaction', () => {
  it('masks known client names, phone numbers, email, Aadhaar-like IDs, and CNR-like IDs', () => {
    const original = 'Asha Rao called +91 98765 43210, email asha@example.in, ID 1234 5678 9012, CNR MHAB123456789012.'
    const redacted = redactPrivateText(original, ['Asha Rao'])
    expect(redacted.text).not.toContain('Asha Rao')
    expect(redacted.text).not.toContain('98765')
    expect(redacted.text).not.toContain('asha@example.in')
    expect(redacted.text).not.toContain('1234 5678 9012')
    expect(redacted.text).not.toContain('MHAB123456789012')
    expect(redacted.restore(redacted.text)).toBe(original)
  })

  it('leaves ordinary text unchanged when it has no detected identifiers', () => {
    const text = 'Please bring the order to the hearing.'
    expect(redactPrivateText(text).text).toBe(text)
  })

  it('matches known names as whole words without changing unrelated words', () => {
    const redacted = redactPrivateText('Ann filed an annexure.', ['Ann'])
    expect(redacted.text).toContain('[[VV_PRIVATE_1]] filed')
    expect(redacted.text).toContain('annexure')
    expect(redacted.restore(redacted.text)).toBe('Ann filed an annexure.')
  })

  it('masks known private terms anywhere they appear in the input', () => {
    const redacted = redactPrivateText('My matter is with Ramesh in Nashik.', ['Ramesh', 'Nashik'])
    expect(redacted.text).not.toContain('Ramesh')
    expect(redacted.text).not.toContain('Nashik')
    expect(redacted.restore(redacted.text)).toBe('My matter is with Ramesh in Nashik.')
  })
})
