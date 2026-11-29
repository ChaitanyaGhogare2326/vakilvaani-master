// Fictional demo data. Every record is marked SAMPLE. Judgments are real Supreme Court cases, linked to an
// Indian Kanoon search (a real public source) rather than to a guessed document id.
import type { Hearing } from './lib/calendar'
import type { Lang } from './lib/text'

export interface SampleDoc {
  id: string
  title: string
  text: string // prewritten text so the demo works even if reading the photo fails
  sample: true
}

export const SAMPLE_DOCS: SampleDoc[] = [
  {
    id: 'D001',
    title: 'Recovery notice (SAMPLE)',
    sample: true,
    text: `LEGAL NOTICE FOR RECOVERY OF DUES (SAMPLE)
Date: 20/11/2026
From: Shree Ganesh Sahakari Patsanstha, Shirur, through Adv. S. K. Deshmukh
To: Shri Ramesh Patil, At post Shirur, Dist. Pune

Our client states that you took a crop loan and that an amount of Rs. 2,50,000 is outstanding.
You are hereby called upon to repay the outstanding dues within 15 days of receipt of this notice,
failing which our client will initiate recovery proceedings against you.`,
  },
  {
    id: 'D002',
    title: 'Rent agreement (SAMPLE)',
    sample: true,
    text: `LEAVE AND LICENCE AGREEMENT (SAMPLE)
Date: 01/04/2026
Between Smt. Kavita Joshi (Owner) and Shri Rahul Sharma (Tenant), Flat 12, Kothrud, Pune.
Monthly rent Rs. 12,000. Security deposit Rs. 36,000, refundable within 30 days of vacating the flat.
Period: 11 months from 01/04/2026.`,
  },
]

export interface Advocate {
  id: string
  name: string
  court: string
  languages: Lang[]
  slot: string
  sample: true
}

export const ADVOCATES: Advocate[] = [
  { id: 'A1', name: 'Adv. Priya Kulkarni (SAMPLE)', court: 'Pune District Court', languages: ['mr', 'hi', 'en'], slot: 'Mon 30 Nov, 11:00', sample: true },
  { id: 'A2', name: 'Adv. Imran Shaikh (SAMPLE)', court: 'Baramati Court', languages: ['hi', 'en'], slot: 'Tue 1 Dec, 16:00', sample: true },
]

export const SAMPLE_HEARINGS: Hearing[] = [
  { id: 'H1', client: 'Sushila Devi', date: '2026-12-01', time: '11:00', court: 'Pune District Court', sample: true },
  { id: 'H2', client: 'Rahul Sharma', date: '2026-12-01', time: '15:00', court: 'Pune District Court', sample: true },
  { id: 'H3', client: 'Anil Jadhav', date: '2026-12-03', time: '12:00', court: 'Baramati Court', sample: true },
  { id: 'H4', client: 'Meena Pawar', date: '2026-12-10', time: '11:30', court: 'Baramati Court', sample: true },
  { id: 'H5', client: 'Sushila Devi', date: '2026-12-15', time: '10:30', court: 'Pune District Court', sample: true },
  // intentional clash with H4: same day, 30 minutes apart, different court
  { id: 'H6', client: 'Ganesh More', date: '2026-12-10', time: '12:00', court: 'Pune District Court', sample: true },
]

export interface Judgment {
  title: string
  court: string
  year: number
  about: string
  link: string
}

const kanoon = (q: string) => `https://indiankanoon.org/search/?formInput=${encodeURIComponent(q)}`

export const SAMPLE_JUDGMENTS: Judgment[] = [
  {
    title: 'Suraj Lamp & Industries Pvt. Ltd. v. State of Haryana',
    court: 'Supreme Court of India',
    year: 2011,
    about: 'Transfer of immovable property needs a registered sale deed.',
    link: kanoon('Suraj Lamp Industries v State of Haryana 2011'),
  },
  {
    title: 'Vineeta Sharma v. Rakesh Sharma',
    court: 'Supreme Court of India',
    year: 2020,
    about: 'Daughters have equal coparcenary rights in Hindu joint family property.',
    link: kanoon('Vineeta Sharma v Rakesh Sharma 2020'),
  },
  {
    title: 'Dashrath Rupsingh Rathod v. State of Maharashtra',
    court: 'Supreme Court of India',
    year: 2014,
    about: 'Where a cheque bounce complaint can be filed.',
    link: kanoon('Dashrath Rupsingh Rathod v State of Maharashtra 2014'),
  },
]

/** The three fictional citizens from the brief, used for the advocate side before any real brief arrives. */
export const SAMPLE_CLIENTS: Array<{ id: string; name: string; lang: Lang; matter: string }> = [
  { id: 'M001', name: 'Ramesh Patil', lang: 'mr', matter: 'Agricultural land boundary dispute (SAMPLE)' },
  { id: 'M002', name: 'Sushila Devi', lang: 'hi', matter: 'Property legal notice (SAMPLE)' },
  { id: 'M003', name: 'Rahul Sharma', lang: 'en', matter: 'Rental deposit refund (SAMPLE)' },
]
