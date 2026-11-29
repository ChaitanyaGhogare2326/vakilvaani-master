import { describe, expect, it } from 'vitest'
import { asksForCaseAdvice } from './adviceIntent'

describe('advice intent safety routing', () => {
  it.each([
    'Will I go to jail?',
    'Is it legal for my landlord to evict me?',
    'Can they take my land?',
    'मला अटक होईल का?',
    'क्या मुझे जेल हो जाएगी?',
    'मी पैसे भरू का?',
    'mi paise bharu ka',
    'kya mujhe jail hogi',
    'Mala atak hoil ka?',
    'The police filed a case against me. What happens now?',
  ])('routes advice question to review: %s', (text) => {
    expect(asksForCaseAdvice(text)).toBe(true)
  })

  it.each([
    'The landlord gave me a notice on 5 Nov.',
    'The form says I should write my address here.',
    'The advocate can explain the filing process.',
    'मकान मालिक ने ५ नवंबर को नोटिस दिया।',
    'फॉर्म में पता लिखना चाहिए।',
    'घरमालकाने ५ नोव्हेंबरला नोटीस दिली.',
    'फॉर्मवर पत्ता लिहावा असे नमूद आहे.',
  ])('does not route a factual description to review: %s', (text) => {
    expect(asksForCaseAdvice(text)).toBe(false)
  })
})
