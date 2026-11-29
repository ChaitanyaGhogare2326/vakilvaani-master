import type { CitizenDoc } from '../store'
import type { Hearing } from './calendar'
import type { FoundDate } from './text'

export interface ReminderCandidate {
  id: string
  date: string
  label: string
  kind: 'deadline' | 'hearing'
}

/** Build reminders only from dates that the user explicitly confirmed. */
export function reminderCandidates(
  docs: Array<Pick<CitizenDoc, 'id' | 'title' | 'sample' | 'deadlineIso' | 'deadlineConflict' | 'dateConfirmed'>>,
  confirmedMatterDates: FoundDate[] | null,
  hearings: Array<Pick<Hearing, 'id' | 'client' | 'date' | 'court' | 'sample'>>,
): ReminderCandidate[] {
  return [
    ...docs
      .filter((doc) => !doc.sample && doc.dateConfirmed === true && !doc.deadlineConflict && !!doc.deadlineIso)
      .map((doc) => ({ id: `doc:${doc.id}`, date: doc.deadlineIso!, label: doc.title, kind: 'deadline' as const })),
    ...(confirmedMatterDates ?? []).map((date) => ({
      // A date-based ID is stable even when a citizen reorders or edits other dates.
      id: `matter-date:${date.iso}`,
      date: date.iso,
      label: 'Matter date',
      kind: 'hearing' as const,
    })),
    ...hearings
      .filter((hearing) => !hearing.sample)
      .map((hearing) => ({ id: `hearing:${hearing.id}`, date: hearing.date, label: `${hearing.client} · ${hearing.court}`, kind: 'hearing' as const })),
  ]
}
