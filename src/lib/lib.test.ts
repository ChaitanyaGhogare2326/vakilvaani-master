import { unresolvedDateMentions, analyzeDocument } from './documentAnalysis'
import { describe, it, expect } from 'vitest'
import { findDates, findAmounts, normalize, yesNoSkip, wordCount } from './text'
import { summarize, missingItems, applyAnswer, matterType } from './extract'
import { explainDocument } from './explain'
import { parseHearing, parseTime, findClashes, validTime, type Hearing } from './calendar'
import { clientUpdate, outcomeOf } from './clientUpdate'
import { checklistFor } from './checklist'
import { normalizeDocumentAnalysis } from './documentAnalysis'
import { SAMPLE_DOCS } from '../sampleData'

const TODAY = new Date(2026, 10, 28) // 28 Nov 2026

describe('saved document compatibility', () => {
  it('fills analysis fields missing from older saved records', () => {
    const analysis = normalizeDocumentAnalysis({ documentClass: 'summons' })
    expect(analysis.documentClass).toBe('summons')
    expect(analysis.glossary).toEqual([])
    expect(analysis.explanationSources).toEqual([])
    expect(analysis.cnr).toEqual([])
  })
})

describe('text', () => {
  it('converts Devanagari digits', () => expect(normalize('२० नोव्हेंबर')).toBe('20 नोव्हेंबर'))
  it('finds English, Marathi and Hindi dates, rolling past dates to next year', () => {
    expect(findDates('hearing on 20 November', TODAY)[0].iso).toBe('2027-11-20')
    expect(findDates('१० डिसेंबर रोजी', TODAY)[0].iso).toBe('2026-12-10')
    expect(findDates('5 जनवरी 2027 को', TODAY)[0].iso).toBe('2027-01-05')
    expect(findDates('dated 12/11/2026', TODAY)[0].iso).toBe('2026-11-12')
  })
  it('reads a described past event as the nearest date, not next year', () => {
    expect(findDates('२० नोव्हेंबर ला नोटीस आली', TODAY, 'nearest')[0].iso).toBe('2026-11-20')
    expect(findDates('hearing on 20 November', TODAY, 'future')[0].iso).toBe('2027-11-20')
  })
  it('reads amounts said in words', () => {
    expect(findAmounts('अडीच लाख रुपये')[0].rupees).toBe(250000)
    expect(findAmounts('डेढ़ लाख का कर्ज')[0].rupees).toBe(150000)
    expect(findAmounts('दोन हजार दिले')[0].rupees).toBe(2000)
    expect(findAmounts('पंचवीस हजार').map((a) => a.rupees)).not.toContain(20000)
  })
  it('rejects impossible dates', () => expect(findDates('31/02/2026', TODAY)).toHaveLength(0))
  it('finds rupee amounts in several forms', () => {
    expect(findAmounts('Rs. 2,50,000 due').map((a) => a.rupees)).toEqual([250000])
    expect(findAmounts('अडीच नाही, 2.5 लाख रुपये')[0].rupees).toBe(250000)
    expect(findAmounts('५० हजार दिले')[0].rupees).toBe(50000)
    expect(findAmounts('₹15000 deposit')[0].rupees).toBe(15000)
  })
  it('understands yes, no and skip in three languages', () => {
    expect(yesNoSkip('हो बरोबर')).toBe('yes')
    expect(yesNoSkip('होय')).toBe('yes')
    expect(yesNoSkip('हाँ')).toBe('yes')
    expect(yesNoSkip('नाही')).toBe('no')
    expect(yesNoSkip('नहीं')).toBe('no')
    expect(yesNoSkip('skip')).toBe('skip')
    expect(yesNoSkip('वगळा')).toBe('skip')
    expect(yesNoSkip('banana')).toBeNull()
  })
  it('counts words', () => expect(wordCount('  माझी जमीन  ')).toBe(2))
})

describe('extract', () => {
  it('classifies the Marathi land dispute', () => {
    const s = summarize('माझ्या भावाने शेताच्या बांधावर अतिक्रमण केले आहे, शिरूर गावात, मला माझी जमीन परत पाहिजे', TODAY)
    expect(matterType('my land boundary was taken by the neighbour')).toBe('land')
    expect(s.matterType).toBe('land')
    expect(s.parties).toBe('भावाने')
    expect(s.location).toBe('शिरूर')
    expect(s.wants).toContain('जमीन')
  })
  it('classifies Hinglish rent and Hindi property', () => {
    expect(matterType('mera landlord deposit wapas nahi de raha')).toBe('rent')
    expect(matterType('मेरे मकान पर नोटिस आया है')).toBe('property')
  })
  it('flags arrest and violence as urgent', () => {
    expect(summarize('police arrest karne ki dhamki de rahe hain', TODAY).urgentReasons).toContain('arrest')
    expect(summarize('शेजाऱ्याने मारहाण केली', TODAY).urgentReasons).toContain('violence')
  })
  it('flags a deadline within 7 days as urgent', () => {
    expect(summarize('notice says reply by 2 December', TODAY).urgentReasons).toContain('deadline_7_days')
    expect(summarize('notice says reply by 25 December', TODAY).urgent).toBe(false)
  })
  it('asks only for missing items, at most 3', () => {
    const s = summarize('माझ्या जमिनीचा वाद आहे', TODAY)
    expect(missingItems(s).length).toBeLessThanOrEqual(3)
    expect(missingItems(s)).toContain('dates')
    const full = applyAnswer(s, 'dates', '१० डिसेंबर ला नोटीस आली', TODAY)
    expect(full.dates[0].iso).toBe('2026-12-10')
  })
})

describe('explain sender extraction', () => {
  it.each([
    'Mr. Shinde', 'Mrs. Shinde', 'Ms. Shinde', 'Dr. Shinde', 'Adv. Shinde',
    'Shri. Shinde', 'Smt. Shinde', 'M/s. Shinde Associates', 'Shinde Pvt. Ltd.',
    'श्री. शिंदे', 'श्रीमती. शिंदे', 'सुश्री. शिंदे', 'अॅड. शिंदे',
  ])('keeps abbreviation periods in sender name: %s', (name) => {
    expect(explainDocument(`From: ${name}`, 'en', TODAY).sender).toBe(name.replace(/[.!?।]+$/, ''))
  })
  it('keeps a full stop in a courtesy abbreviation before the name', () => {
    expect(explainDocument('From: Patil & Associates on behalf of Mr. Shinde', 'en', TODAY).sender)
      .toBe('Patil & Associates on behalf of Mr. Shinde')
  })
})

describe('explain', () => {
  it('explains the sample recovery notice with a 15-day deadline', () => {
    const notice = SAMPLE_DOCS[0]
    const e = explainDocument(notice.text, 'mr', TODAY)
    expect(e.kind).toBe('recovery_notice')
    expect(e.amounts).toContain(250000)
    expect(e.deadlineDays).toBe(15)
    // review 2: no receipt date, no computed deadline; the citizen is asked for the date instead
    expect(e.deadlineIso).toBeNull()
    expect(e.needsReceiptDate).toBe(true)
    expect(e.lines.join(' ')).toContain('₹2,50,000')
  })
  it('sends multiple candidate dates to advocate review in Hindi and Marathi', () => {
    for (const [text, lang] of [
      ['आपको २ दिसंबर २०२६ तक या ५ दिसंबर २०२६ तक जवाब देना है।', 'hi'],
      ['तुम्ही २ डिसेंबर २०२६ पर्यंत किंवा ५ डिसेंबर २०२६ पर्यंत उत्तर द्या.', 'mr'],
    ] as const) {
      const e = explainDocument(text, lang, TODAY)
      expect(e.deadlineIso).toBeNull()
      expect(e.deadlineConflict).toBe(true)
      expect(e.lines.join(' ')).toMatch(/वकील|वकिलांना/)
    }
  })
  it('never invents a sender or a deadline', () => {
    const e = explainDocument('some unclear paper', 'en', TODAY)
    expect(e.sender).toBe('')
    expect(e.deadlineIso).toBeNull()
    expect(e.lines.join(' ')).toContain('Not provided')
  })
})

describe('calendar', () => {
  it('parses times in English, Marathi and Hindi', () => {
    expect(parseTime('at 11 AM')).toBe('11:00')
    expect(parseTime('3:30 pm')).toBe('15:30')
    expect(parseTime('दुपारी 2 वाजता')).toBe('14:00')
    expect(parseTime('सुबह 10 बजे')).toBe('10:00')
  })
  it('parses the demo dictation', () => {
    const h = parseHearing('Add hearing for Ramesh Patil on 20 December at 11 AM at Pune District Court', TODAY)
    expect(h).toMatchObject({ client: 'Ramesh Patil', date: '2026-12-20', time: '11:00', court: 'Pune District Court', missing: [] })
  })
  it('reports missing required date-based hearing fields while keeping time optional', () => expect(parseHearing('add hearing on 20 December', TODAY).missing).toEqual(['client', 'court']))
  it('detects a clash within an hour on the same day', () => {
    const all: Hearing[] = [{ id: 'a', client: 'X', date: '2026-12-20', time: '11:30', court: 'Baramati Court' }]
    expect(findClashes({ date: '2026-12-20', time: '11:00' }, all)).toHaveLength(1)
    expect(findClashes({ date: '2026-12-20', time: '14:00' }, all)).toHaveLength(0)
  })
})

describe('client update and checklist', () => {
  it('turns a post-hearing note into a Marathi message with the next date', () => {
    const msg = clientUpdate('Matter adjourned, next date 15 January 2027, bring the 7/12 extract', 'Ramesh Patil', 'mr', TODAY)
    expect(outcomeOf('matter adjourned')).toBe('adjourned')
    expect(msg).toContain('Ramesh Patil')
    expect(msg).toContain('पुढची तारीख')
    expect(msg).toContain('कागद घेऊन या')
  })
  it('gives land matters the 7/12 extract and never a price', () => {
    const c = checklistFor('land')
    expect(c.documents.map((d) => d.id)).toContain('712')
    expect(JSON.stringify(c)).not.toMatch(/₹|\d{3,}\s*(rs|rupees)/i)
  })
})

describe('review fixes (ChatGPT review 1, 28 Nov)', () => {
  it('#1 a year is never read as a second day', () => {
    expect(findDates('2 December 2026', TODAY).map((d) => d.iso)).toEqual(['2026-12-02'])
    expect(findDates('२ डिसेंबर २०२६', TODAY).map((d) => d.iso)).toEqual(['2026-12-02'])
    expect(findDates('November 20 and then 5/12/2026', TODAY).map((d) => d.iso)).toEqual(['2027-11-20', '2026-12-05'])
  })
  it('#8 amounts are whole phrases', () => {
    expect(findAmounts('सव्वा दोन लाख').map((a) => a.rupees)).toEqual([225000])
    expect(findAmounts('साढ़े दो लाख').map((a) => a.rupees)).toEqual([250000])
    expect(findAmounts('Rs 2 crore').map((a) => a.rupees)).toEqual([20000000])
    expect(findAmounts('50 rupees').map((a) => a.rupees)).toEqual([50])
    expect(findAmounts('सव्वा लाख').map((a) => a.rupees)).toEqual([125000])
    expect(findAmounts('notice dated 20/11/2026 for Rs 5000').map((a) => a.rupees)).toEqual([5000])
  })
})

describe('review fix #2: deadlines are never guessed', () => {
  it('uses the receipt date when the period runs from receipt', () => {
    const e = explainDocument(SAMPLE_DOCS[0].text, 'en', TODAY, '2026-11-25')
    expect(e.deadlineIso).toBe('2026-12-10')
    expect(e.deadlineBasis).toBe('from_receipt')
  })
  it('reads a stated "reply by" date, with its year', () => {
    const e = explainDocument('Legal notice. Reply by 2 December 2026.', 'en', TODAY)
    expect(e.deadlineIso).toBe('2026-12-02')
    expect(e.deadlineBasis).toBe('stated')
    expect(e.deadlineConflict).toBe(false)
  })
  it('suppresses countdowns when two distinct dates qualify as stated deadlines', () => {
    const e = explainDocument('Legal notice. You must reply by 2 December 2026 and pay by 5 December 2026.', 'en', TODAY)
    expect(e.deadlineIso).toBeNull()
    expect(e.deadlineConflict).toBe(true)
    expect(e.lines.join(' ')).toContain('More than one possible deadline date was found')
  })
  it('does not turn a refund period in a rent agreement into the citizen deadline', () => {
    const e = explainDocument(SAMPLE_DOCS[1].text, 'en', TODAY)
    expect(e.kind).toBe('rent_agreement')
    expect(e.deadlineIso).toBeNull()
  })
  it('does not use the last date in the text as a deadline', () => {
    const e = explainDocument('Agreement dated 01/04/2026, renewed 01/03/2027.', 'en', TODAY)
    expect(e.deadlineIso).toBeNull()
  })
})

describe('review fix #3: client updates never invent outcomes', () => {
  it('respects negation', () => {
    expect(outcomeOf('Not settled, adjourned')).toBe('adjourned')
    expect(outcomeOf('matter settled today')).toBe('settled')
  })
  it('adds no reassurance the note did not give', () => {
    const msg = clientUpdate('Costs imposed and adjourned', 'Sushila Devi', 'en', TODAY)
    expect(msg).not.toMatch(/nothing was decided/i)
    expect(msg).toContain('not stated in my note')
  })
  it('uses only the date introduced as the next date', () => {
    const msg = clientUpdate('Hearing on 28 November went well, next date 15 January 2027', 'X', 'en', TODAY)
    expect(msg).toContain('15 January 2027')
    expect(msg).not.toContain('28 November')
  })
})

describe('review fix #9: times never come from dates, and are valid', () => {
  it('does not read a numeric date as a time', () => {
    expect(parseHearing('Hearing on 20.12.2026', TODAY).time).toBe('')
    expect(parseHearing('Hearing on 20.12.2026 at 11:30 am', TODAY).time).toBe('11:30')
  })
  it('rejects impossible times', () => {
    expect(parseTime('11:99 AM')).toBe('')
    expect(parseTime('25:00')).toBe('')
    expect(validTime('11:30')).toBe(true)
    expect(validTime('20:75')).toBe(false)
  })
})

describe('review fixes #4 and #10', () => {
  it('#4 rejects AI wording with an amount or date that is not in the document, or with advice', async () => {
    const { validateAgainst } = await import('./ai')
    const doc = SAMPLE_DOCS[0].text
    expect(validateAgainst(doc, ['This is a recovery notice for ₹2,50,000.'])).toBe(true)
    expect(validateAgainst(doc, ['You owe ₹3,00,000.'])).toBe(false)
    expect(validateAgainst(doc, ['Pay by 1 January 2027.'])).toBe(false)
    expect(validateAgainst(doc, ['You should ignore this notice.'])).toBe(false)
  })
  it('#10 recomputes urgency after a correction', async () => {
    const { refreshUrgency } = await import('./extract')
    const s = summarize('my land dispute, notice came', TODAY)
    expect(s.urgent).toBe(false)
    const fixed = refreshUrgency({ ...s, dates: findDates('1 December 2026', TODAY) }, TODAY)
    expect(fixed.urgent).toBe(true)
  })
})

describe('review 2 fixes', () => {
  it('#2 "within N days of service" needs the real date; a third party promise is not a deadline', () => {
    expect(explainDocument('Date: 20 November 2026. Reply within 15 days of service.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('Date: 20 November 2026. Reply within 15 days of service.', 'en', TODAY, '2026-11-26').deadlineIso).toBe('2026-12-11')
    expect(explainDocument('The landlord will refund the deposit by 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('You are required to reply by 2 December 2026.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
    expect(explainDocument('Date: 20 November 2026. Pay within 10 days from the date of this notice.', 'en', TODAY).deadlineIso).toBe('2026-11-30')
  })
  it('#10 the explanation lines never contain a countdown', () => {
    const e = explainDocument('You are required to reply by 2 December 2026.', 'en', TODAY)
    expect(e.lines.join(' ')).not.toMatch(/days from today|already passed/)
  })
  it('#8 compound amounts and paise', () => {
    expect(findAmounts('Rs 2 lakhs 50 thousand').map((a) => a.rupees)).toEqual([250000])
    expect(findAmounts('दोन लाख पन्नास हजार').map((a) => a.rupees)).toEqual([250000])
    expect(findAmounts('Rs 1,000.50').map((a) => a.rupees)).toEqual([1000.5])
  })
})

describe('review 2 fixes: client updates', () => {
  it('#3 a failed or negated outcome is never asserted', () => {
    expect(outcomeOf('Settlement failed. Adjourned.')).toBe('adjourned')
    expect(outcomeOf('No hearing took place today')).toBe('no_hearing')
    expect(clientUpdate('Hearing got over quickly', 'X', 'en', TODAY)).not.toMatch(/took place|settled|adjourned/i)
  })
  it('#B next hearing dates in ordinary wording are kept', () => {
    expect(clientUpdate('Next hearing is on 15/01/2027.', 'X', 'en', TODAY)).toContain('15 January 2027')
    expect(clientUpdate('Order mentions 15/01/2027. Next date 15/01/2027.', 'X', 'en', TODAY)).toContain('15 January 2027')
  })
})

describe('review 2 fix #9: hour ranges checked before conversion', () => {
  it('rejects 0 AM and 25 o clock', () => {
    expect(parseTime('0 AM')).toBe('')
    expect(parseTime('सुबह 25 बजे')).toBe('')
    expect(parseTime('13 pm')).toBe('')
    expect(parseTime('12 pm')).toBe('12:00')
    expect(parseTime('12 am')).toBe('00:00')
  })
})

describe('review 3 fixes', () => {
  it('deadlines: other triggers, negation, Rs. punctuation, missing issue date', () => {
    const hearing = explainDocument('Date: 20 November 2026. Reply within 15 days of the hearing on 10 December 2026.', 'en', TODAY, '2026-11-26')
    expect(hearing.deadlineIso).toBeNull()
    expect(hearing.lines.join(' ')).toContain('Ask your advocate for the exact last date')
    expect(explainDocument('You are not required to reply by 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('You must pay Rs. 500 by 2 December 2026.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
    const issue = explainDocument('You must reply within 15 days from the date of issue.', 'en', TODAY, '2026-11-26')
    expect(issue.deadlineIso).toBeNull()
    expect(issue.lines.join(' ')).not.toContain('count from the day you received')
    // the sample notice still works
    expect(explainDocument('Date: 20 November 2026. Please repay within 15 days of receipt of this notice.', 'en', TODAY, '2026-11-21').deadlineIso).toBe('2026-12-06')
  })
  it('client updates: no invented settlement, no false "no hearing"', () => {
    expect(outcomeOf('Disposed of as dismissed.')).not.toBe('settled')
    expect(outcomeOf('The matter may be settled next month.')).toBe('other')
    expect(outcomeOf('No hearing was cancelled; evidence recorded today.')).toBe('evidence')
    expect(outcomeOf('Matter adjourned to next date 15/01/2027.')).toBe('adjourned')
    expect(outcomeOf('No hearing took place today')).toBe('no_hearing')
  })
  it('amounts: compound with a trailing number, separate claims stay separate', () => {
    expect(findAmounts('Rs 2 lakhs 50 thousand 500 rupees').map((a) => a.rupees)).toEqual([250500])
    expect(findAmounts('The two claims are Rs 2 lakh and Rs 50 thousand.').map((a) => a.rupees)).toEqual([200000, 50000])
  })
  it('times: no partial hour matches', () => {
    expect(parseTime('सुबह 125 बजे')).toBe('')
    expect(parseTime('112 oclock')).toBe('')
    expect(parseTime('सुबह 11 बजे')).toBe('11:00')
  })
})

describe('review 4 fixes', () => {
  it('deadlines: "not later than" and a following "No extension" keep the deadline; other triggers; no fake issue date', () => {
    expect(explainDocument('You must reply not later than 2 December 2026.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
    expect(explainDocument('You must reply by 2 December 2026. No extension will be granted.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
    expect(explainDocument('You must reply within 15 days following the hearing on 10 December 2026.', 'en', TODAY, '2026-11-26').deadlineIso).toBeNull()
    expect(explainDocument('Hearing on 10 December 2026. You must reply within 15 days from the date of issue.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('Date: 20 November 2026. Pay within 10 days from the date of this notice.', 'en', TODAY).deadlineIso).toBe('2026-11-30')
    expect(explainDocument('You are not required to reply by 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
  })
  it('client updates: future and earlier-hearing outcomes are not today', () => {
    expect(outcomeOf('The matter is going to be settled next month.')).toBe('other')
    expect(outcomeOf('No hearing today. Evidence recorded at the previous hearing.')).toBe('no_hearing')
  })
  it('amounts and times', () => {
    expect(findAmounts('I owe Rs 2 lakh and 50 thousand.').map((a) => a.rupees)).toEqual([200000, 50000]) // review 6: never add up across "and"
    expect(findAmounts('The two claims are Rs 2 lakh and Rs 50 thousand.').map((a) => a.rupees)).toEqual([200000, 50000])
    expect(parseTime('सुबह 11:300 बजे')).toBe('')
    expect(parseTime('11:30 am')).toBe('11:30')
  })
})

describe('review 5: when in doubt, say less', () => {
  it('deadlines: prohibitions, unknown starting points and "Date of hearing" never give a date', () => {
    expect(explainDocument('You must not reply before 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('Do not pay by 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
    expect(explainDocument('You must reply within 15 days commencing on 10 December 2026.', 'en', TODAY, '2026-11-26').deadlineIso).toBeNull()
    expect(explainDocument('Date of hearing: 10 December 2026. You must reply within 15 days from the date of issue.', 'en', TODAY).deadlineIso).toBeNull()
  })
  it('deadlines: ordinary notices still work', () => {
    expect(explainDocument('LEGAL NOTICE\nDate: 20 November 2026\nPay within 10 days from the date of this notice.', 'en', TODAY).deadlineIso).toBe('2026-11-30')
    expect(explainDocument('You must pay by 2 December 2026, failing which no further notice will be given.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
    expect(explainDocument('Please repay within 15 days, failing which legal action will follow.', 'en', TODAY, '2026-11-21').deadlineIso).toBe('2026-12-06')
    expect(explainDocument('You must reply not later than 2 December 2026.', 'en', TODAY).deadlineIso).toBe('2026-12-02')
  })
  it('client updates: future, past and contradictory notes stay neutral', () => {
    expect(outcomeOf('The matter is to be settled next month.')).toBe('other')
    expect(outcomeOf('No hearing today. Evidence recorded yesterday.')).toBe('no_hearing')
    expect(outcomeOf('No hearing at the previous listing. Evidence recorded earlier today.')).toBe('evidence')
    expect(outcomeOf('No hearing today, evidence recorded.')).toBe('other')
    expect(outcomeOf('We filed our reply today, matter adjourned.')).toBe('reply_filed')
  })
  it('amounts and times', () => {
    expect(findAmounts('The two claims are 2 lakh and 50 thousand respectively.').map((a) => a.rupees)).toEqual([200000, 50000])
    expect(findAmounts('I owe Rs 2 lakh and 50 thousand.').map((a) => a.rupees)).toEqual([200000, 50000]) // review 6: never add up across "and"
    expect(parseTime('11:3 AM')).toBe('')
    expect(parseTime('Hearing at 11:30 am, claim Rs 1.500 lakh.')).toBe('11:30')
  })
})

describe('review 6: no invented facts in realistic wording', () => {
  it('receipt of something else is not receipt of the notice', () => {
    expect(explainDocument('You must reply within 15 days from receipt of the certified copy of the order.', 'en', TODAY, '2026-11-26').deadlineIso).toBeNull()
    expect(explainDocument('Please repay within 15 days of receipt of this notice.', 'en', TODAY, '2026-11-21').deadlineIso).toBe('2026-12-06')
    expect(explainDocument('Reply within 15 days of service of this notice, failing which suit will be filed.', 'en', TODAY, '2026-11-21').deadlineIso).toBe('2026-12-06')
  })
  it('"issues settled" is not a settlement', () => {
    expect(outcomeOf('Issues settled earlier today. Matter posted for evidence.')).not.toBe('settled')
    expect(outcomeOf('Matter settled today.')).toBe('settled')
    expect(outcomeOf('The case has been amicably settled.')).toBe('settled')
  })
  it('amounts joined by "and" are never added up', () => {
    expect(findAmounts('The principal and interest are 2 lakh and 50 thousand.').map((a) => a.rupees)).toEqual([200000, 50000])
    expect(findAmounts('Rs 2 lakhs 50 thousand').map((a) => a.rupees)).toEqual([250000])
  })
})

describe('review 7: whose action, and done or only listed', () => {
  it('the other side undertaking is not the citizen deadline', () => {
    expect(explainDocument('Our client undertakes to pay Rs. 50,000 by 2 December 2026.', 'en', TODAY).deadlineIso).toBeNull()
  })
  it('the other side reply and a listing for evidence are not our outcomes', () => {
    expect(outcomeOf('Reply filed by the respondent today. Matter posted for arguments.')).not.toBe('reply_filed')
    expect(outcomeOf('Matter posted for cross-examination of PW-1.')).not.toBe('evidence')
    expect(outcomeOf('Cross-examination of PW-1 completed today.')).toBe('evidence')
  })
})


describe('unresolved date evidence', () => {
  it('shows source date mentions without upgrading them to a computed deadline', () => {
    const text = 'Date: 20 November 2026\nHearing on 10 December 2026.\nReply within 15 days of service.'
    const analysis = analyzeDocument(text, [], TODAY)
    expect(unresolvedDateMentions(analysis, null)).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: '20 november 2026', lineNumber: 1, sourceLine: 'Date: 20 November 2026' }),
      expect.objectContaining({ value: '10 december 2026', lineNumber: 2, sourceLine: 'Hearing on 10 December 2026.' }),
    ]))
    expect(explainDocument(text, 'en', TODAY).deadlineIso).toBeNull()
  })
  it('does not show unresolved-date evidence after a deadline has been resolved', () => {
    const analysis = analyzeDocument('You must reply by 10 December 2026.', [], TODAY)
    expect(unresolvedDateMentions(analysis, '2026-12-10')).toEqual([])
  })
})
