import { describe, expect, it } from 'vitest'
import { reminderCandidates } from './reminders'

describe('reminder candidates', () => {
  it('requires an explicitly confirmed, non-conflicting document deadline', () => {
    const items = reminderCandidates([
      { id: 'confirmed', title: 'Notice', deadlineIso: '2026-12-02', dateConfirmed: true },
      { id: 'legacy', title: 'Older notice', deadlineIso: '2026-12-02' },
      { id: 'unconfirmed', title: 'Draft notice', deadlineIso: '2026-12-02', dateConfirmed: false },
      { id: 'conflict', title: 'Conflicting dates', deadlineIso: '2026-12-02', dateConfirmed: true, deadlineConflict: true },
      { id: 'sample', title: 'Sample notice', deadlineIso: '2026-12-02', dateConfirmed: true, sample: true },
    ], null, [])

    expect(items).toEqual([{ id: 'doc:confirmed', date: '2026-12-02', label: 'Notice', kind: 'deadline' }])
  })

  it('uses stable keys for confirmed spoken dates and excludes sample hearings', () => {
    const items = reminderCandidates([], [
      { iso: '2026-12-02', text: '2 December' },
      { iso: '2026-12-10', text: '10 December' },
    ], [
      { id: 'real', client: 'A', court: 'Pune', date: '2026-12-02' },
      { id: 'sample', client: 'B', court: 'Demo', date: '2026-12-02', sample: true },
    ])

    expect(items.map(({ id }) => id)).toEqual(['matter-date:2026-12-02', 'matter-date:2026-12-10', 'hearing:real'])
  })
})
