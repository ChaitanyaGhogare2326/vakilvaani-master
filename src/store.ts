// Demo state is local. Hosted account workspaces stay in memory and sync to an RLS-protected row.
// The auth SDK still persists its own session token; case workspace data is never written to localStorage.
import { useSyncExternalStore } from 'react'
import type { Summary } from './lib/extract'
import type { Hearing } from './lib/calendar'
import type { Lang } from './lib/text'
import { normalizeDocumentAnalysis, type DocumentAnalysis } from './lib/documentAnalysis'
import { SAMPLE_CLIENTS, SAMPLE_DOCS, SAMPLE_HEARINGS } from './sampleData'
import { supabase } from './lib/auth'

export interface CitizenDoc {
  id: string
  title: string
  text: string
  lines: string[] // rule-based explanation (always shown)
  analysis?: DocumentAnalysis // candidate extraction linked to source lines; never treated as verified fact
  needsReceiptDate?: boolean // a period runs from receipt and the citizen has not given that date yet
  deadlineIso: string | null
  deadlineConflict?: boolean
  deadlineBasis?: string | null
  receivedIso?: string | null
  /** A parsed date is usable only after the citizen confirms it against the source document. */
  dateConfirmed?: boolean
  dateEvidenceImages?: Array<{ image: string | null; text: string }>
  amounts: number[]
  sample?: boolean
}

/** Days left until a deadline, computed now (never stored, so it cannot go stale). */
export function daysLeftNow(iso: string | null | undefined, today: Date = new Date()): number | null {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000)
}

export interface TimelineItem {
  at: string // ISO timestamp
  kind: 'brief' | 'note' | 'client_update' | 'hearing' | 'task'
  text: string
}

export interface Matter {
  id: string
  client: string
  lang: Lang
  title: string
  summary: Summary | null
  docs: Array<{ title: string; lines: string[] }>
  missingDocs: string[]
  timeline: TimelineItem[]
  feeType: 'consultation' | 'per_hearing' | 'fixed' | ''
  sample?: boolean
}

export interface Brief {
  id: string // matter id
  createdAt: string
  citizenName: string
  lang: Lang
  advocateId: string
  slot: string
  text: string // the 60-second brief, English for the advocate
  summary: Summary
  sharedDocs: Array<{ title: string; lines: string[] }>
  missingDocs: string[]
  read: boolean
}

export interface State {
  version: 1
  lang: Lang
  aiOptIn: boolean // AI assist sends text to an online service; off unless the user turns it on
  remindersEnabled: boolean
  reminderSent: string[]
  citizenName: string
  draft: { summary: Summary | null; confirmed: boolean; docs: CitizenDoc[]; ticks: Record<string, boolean> }
  briefs: Brief[]
  matters: Matter[]
  hearings: Hearing[]
}

const KEY = 'vakilvaani:v1'
let storageKey = KEY
let activeUserId: string | null = null
let cloudReady = false
let syncStatus: 'device-only' | 'syncing' | 'saved' | 'error' | 'review-cache' | 'review-session' = 'device-only'
let cloudTimer: ReturnType<typeof setTimeout> | undefined
const cloudSaveQueues = new Map<string, Promise<void>>()
const accountRevisions = new Map<string, number>()
const accountStates = new Map<string, State>()
const pendingAccountEdits = new Set<string>()
let legacySnapshot: string | null = null
let legacyReviewRequired = false
const syncListeners = new Set<() => void>()

function setSyncStatus(status: typeof syncStatus) {
  syncStatus = status
  for (const listener of syncListeners) listener()
}

export function subscribeSyncStatus(listener: () => void) {
  syncListeners.add(listener)
  return () => syncListeners.delete(listener)
}

export function getSyncStatus() {
  return syncStatus
}

/** Retry a failed hosted workspace read or save without discarding the in-memory copy. */
export async function retryCloudSync() {
  const userId = activeUserId
  if (!userId || !supabase) return
  if (cloudReady && pendingAccountEdits.has(userId)) {
    scheduleCloudSave()
    return
  }
  await hydrateUserWorkspace(userId)
}

function initial(): State {
  return {
    version: 1,
    lang: 'mr',
    aiOptIn: false,
    remindersEnabled: false,
    reminderSent: [],
    citizenName: '',
    draft: { summary: null, confirmed: false, docs: [], ticks: {} },
    briefs: [],
    matters: SAMPLE_CLIENTS.map((c) => ({
      id: c.id,
      client: c.name,
      lang: c.lang,
      title: c.matter,
      summary: null,
      docs: [],
      missingDocs: [],
      timeline: [{ at: '2026-11-20T10:00:00.000Z', kind: 'note', text: 'SAMPLE matter created for the demo.' }],
      feeType: '',
      sample: true,
    })),
    hearings: SAMPLE_HEARINGS,
  }
}

/** Countdown sentences that older builds stored inside explanations; they go stale, so they are dropped on load. */
const OLD_COUNTDOWN = /days from today|already passed|estimated|आजपासून .*बाकी|उलटून गेली|आज से .*बाकी|निकल चुकी|अंदाज/i

function migrate(s: State): State {
  const clean = <T extends { lines: string[] }>(d: T): T => ({ ...d, lines: (Array.isArray(d.lines) ? d.lines : []).filter((l) => !OLD_COUNTDOWN.test(l)) })
  const cleanCitizenDoc = (d: CitizenDoc): CitizenDoc => {
    const sample = SAMPLE_DOCS.find((item) => item.text === d.text)
    return { ...clean(d), ...(sample ? { id: sample.id, title: sample.title, sample: true as const } : {}), analysis: d.analysis ? normalizeDocumentAnalysis(d.analysis) : undefined, deadlineConflict: d.deadlineConflict === true, dateEvidenceImages: Array.isArray(d.dateEvidenceImages) ? d.dateEvidenceImages : [] }
  }
  const cleanCitizenDocs = (docs: CitizenDoc[]) => {
    const seenSamples = new Set<string>()
    return docs.map(cleanCitizenDoc).filter((doc) => {
      if (!doc.sample) return true
      if (seenSamples.has(doc.id)) return false
      seenSamples.add(doc.id)
      return true
    })
  }
  return {
    ...s,
    remindersEnabled: s.remindersEnabled ?? false,
    reminderSent: s.reminderSent ?? [],
    draft: { ...s.draft, docs: cleanCitizenDocs(Array.isArray(s.draft?.docs) ? s.draft.docs : []).map((d) => ({ ...d, aiLines: undefined }) as typeof d) },
    matters: (Array.isArray(s.matters) ? s.matters : initial().matters).map((m) => ({ ...m, docs: (Array.isArray(m.docs) ? m.docs : []).map(clean) })),
    briefs: (Array.isArray(s.briefs) ? s.briefs : []).map((b) => ({ ...b, sharedDocs: (Array.isArray(b.sharedDocs) ? b.sharedDocs : []).map(clean) })),
  }
}

function load(key = storageKey): State {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const s = JSON.parse(raw)
      if (s && s.version === 1) return migrate(s as State)
    }
  } catch {
    /* storage blocked or corrupt: start fresh */
  }
  return initial()
}

let state: State = load()
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function getState(): State {
  return state
}

/** Return a parsed legacy browser copy only for the user's explicit privacy export. */
export function getLegacyCacheForExport(): State | null {
  refreshLegacySnapshot()
  if (!legacySnapshot) return null
  try {
    const parsed = JSON.parse(legacySnapshot) as State
    return parsed?.version === 1 ? migrate(parsed) : null
  } catch {
    return null
  }
}

/** Remove only the exact legacy snapshot the user reviewed/exported; preserve later changes for review. */
export function removeReviewedLegacyCache(): boolean {
  if (!activeUserId || !legacySnapshot) return false
  try {
    if (localStorage.getItem(storageKey) !== legacySnapshot) {
      refreshLegacySnapshot()
      legacyReviewRequired = true
      setSyncStatus('review-cache')
      return false
    }
    localStorage.removeItem(storageKey)
    legacySnapshot = null
    legacyReviewRequired = false
    setSyncStatus(pendingAccountEdits.has(activeUserId) ? 'syncing' : 'saved')
    return true
  } catch {
    return false
  }
}

export function setState(update: (s: State) => State) {
  state = update(state)
  if (activeUserId) {
    accountStates.set(activeUserId, state)
    pendingAccountEdits.add(activeUserId)
    accountRevisions.set(activeUserId, (accountRevisions.get(activeUserId) ?? 0) + 1)
  }
  else persistDemoState()
  scheduleCloudSave()
  emit()
}

function persistDemoState() {
  if (activeUserId) return
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* quota or private mode: keep working in memory */ }
}

/** Refresh the review snapshot if another tab or an older app version changed the cache. */
function refreshLegacySnapshot() {
  if (!activeUserId || !legacySnapshot) return
  try {
    const current = localStorage.getItem(storageKey)
    if (current !== legacySnapshot) {
      legacySnapshot = current
      legacyReviewRequired = !!current
    }
  } catch {
    legacyReviewRequired = true
  }
}

function remotePayload(s: State) {
  return {
    version: s.version,
    lang: s.lang,
    aiOptIn: s.aiOptIn,
    remindersEnabled: s.remindersEnabled,
    reminderSent: s.reminderSent,
    citizenName: s.citizenName,
    draft: s.draft,
    briefs: s.briefs,
    matters: s.matters.filter((matter) => !matter.sample),
    hearings: s.hearings.filter((hearing) => !hearing.sample),
  }
}

function scheduleCloudSave() {
  if (!supabase || !activeUserId || !cloudReady) return
  const client = supabase
  if (cloudTimer) clearTimeout(cloudTimer)
  const userId = activeUserId
  setSyncStatus('syncing')
  cloudTimer = setTimeout(() => {
    const previousSave = cloudSaveQueues.get(userId) ?? Promise.resolve()
    const save = previousSave.catch(() => {}).then(async () => {
      // Read the newest account snapshot only after earlier writes finish. This keeps
      // requests serialized and prevents an older in-flight write from winning last.
      if (activeUserId !== userId || !cloudReady) return
      const revision = accountRevisions.get(userId) ?? 0
      const latestState = accountStates.get(userId) ?? state
      const latestPayload = remotePayload(latestState)
      const { error } = await client.from('user_workspaces').upsert({ user_id: userId, data: latestPayload, schema_version: 1, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      if (activeUserId !== userId) return
      if (error) setSyncStatus('error')
      else {
        refreshLegacySnapshot()
        if (legacySnapshot && !legacyReviewRequired) {
          try {
            if (localStorage.getItem(storageKey) === legacySnapshot) localStorage.removeItem(storageKey)
            else { refreshLegacySnapshot(); legacyReviewRequired = true }
          } catch { legacyReviewRequired = true }
        }
        if ((accountRevisions.get(userId) ?? 0) === revision) {
          pendingAccountEdits.delete(userId)
          setSyncStatus(legacyReviewRequired ? 'review-cache' : 'saved')
        } else {
          setSyncStatus('syncing')
        }
      }
      })
    const tracked = save.catch(() => { if (activeUserId === userId) setSyncStatus('error') })
    cloudSaveQueues.set(userId, tracked)
    void tracked.then(() => {
      if (cloudSaveQueues.get(userId) === tracked) cloudSaveQueues.delete(userId)
    })
  }, 700)
}

export function resetDemo() {
  state = initial()
  if (activeUserId) {
    accountStates.set(activeUserId, state)
    accountRevisions.set(activeUserId, (accountRevisions.get(activeUserId) ?? 0) + 1)
    pendingAccountEdits.add(activeUserId)
  }
  else persistDemoState()
  scheduleCloudSave()
  emit()
}

/** Clear user-entered information while restoring the fictional demo records. */
export async function clearPersonalData(): Promise<boolean> {
  const lang = state.lang
  const userId = activeUserId
  if (userId && supabase) {
    if (cloudTimer) clearTimeout(cloudTimer)
    cloudReady = false
    setSyncStatus('syncing')
    try {
      // Let any already-started workspace write settle before marking and deleting
      // account data; otherwise an old in-flight upsert could recreate the row.
      await cloudSaveQueues.get(userId)?.catch(() => {})
      const marker = await supabase.from('account_data_tombstones').upsert(
        { user_id: userId, deleted_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
      if (marker.error) throw marker.error
      const workspace = await supabase.from('user_workspaces').delete().eq('user_id', userId)
      const profile = await supabase.from('profiles').select('role').eq('id', userId).single()
      const shareResult = profile.data?.role === 'citizen'
        ? await supabase.from('brief_shares').delete().eq('citizen_user_id', userId)
        : profile.data?.role === 'advocate'
          ? await supabase.from('brief_shares').delete().eq('advocate_user_id', userId)
          : { error: profile.error ?? new Error('Account profile is unavailable') }
      const fileResult = await deleteAccountFiles(userId)
      const failed = workspace.error || profile.error || shareResult.error || !fileResult
      if (failed) throw new Error('Remote data deletion failed')
    } catch {
      if (activeUserId === userId) {
        cloudReady = true
        setSyncStatus('error')
      }
      emit()
      return false
    }
    try {
      localStorage.removeItem(`${KEY}:account:${userId}`)
      if (localStorage.getItem(`${KEY}:account:${userId}`) !== null) throw new Error('Local account cache remains')
    } catch {
      // Remote cleanup may have succeeded, but keep the in-memory copy until the legacy browser cache is gone.
      if (activeUserId === userId) setSyncStatus('error')
      emit()
      return false
    }
    pendingAccountEdits.delete(userId)
    accountStates.delete(userId)
    if (activeUserId === userId) {
      state = { ...initial(), lang }
      accountStates.set(userId, state)
      legacySnapshot = null
      legacyReviewRequired = false
      setSyncStatus('saved')
    }
    emit()
    return true
  }
  state = { ...initial(), lang }
  if (activeUserId) accountStates.set(activeUserId, state)
  else persistDemoState()
  emit()
  return true
}

async function deleteAccountFiles(userId: string): Promise<boolean> {
  if (!supabase) return false
  const storage = supabase.storage.from('legal-documents')
  const collect = async (prefix: string): Promise<string[]> => {
    const files: string[] = []
    let offset = 0
    while (true) {
      const { data, error } = await storage.list(prefix, { limit: 1000, offset })
      if (error) throw error
      const entries = data ?? []
      for (const entry of entries) {
        const path = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.id === null) files.push(...await collect(path))
        else files.push(path)
      }
      if (entries.length < 1000) break
      offset += entries.length
    }
    return files
  }
  const paths = await collect(userId)
  for (let i = 0; i < paths.length; i += 1000) {
    const { error } = await storage.remove(paths.slice(i, i + 1000))
    if (error) return false
  }
  return true
}

/** Keep prototype caches isolated per Supabase user on a shared browser. */
export function switchLocalAccount(userId: string | null) {
  if (cloudTimer) clearTimeout(cloudTimer)
  if (activeUserId) accountStates.set(activeUserId, state)
  activeUserId = userId
  storageKey = userId ? `${KEY}:account:${userId}` : KEY
  legacySnapshot = null
  legacyReviewRequired = false
  if (userId) {
    const memoryState = accountStates.get(userId)
    try { legacySnapshot = localStorage.getItem(storageKey) } catch { /* storage unavailable; cloud remains usable */ }
    state = memoryState ?? load(storageKey)
    accountStates.set(userId, state)
  } else state = load(KEY)
  cloudReady = !userId
  setSyncStatus(userId && supabase ? 'syncing' : 'device-only')
  emit()
}

/** Drop all in-memory account state after the server has permanently deleted that account. */
export function forgetClosedAccount() {
  const userId = activeUserId
  if (!userId) return
  if (cloudTimer) clearTimeout(cloudTimer)
  cloudTimer = undefined
  pendingAccountEdits.delete(userId)
  accountStates.delete(userId)
  try { localStorage.removeItem(`${KEY}:account:${userId}`) } catch { /* server tombstone prevents stale-cache migration */ }
  activeUserId = null
  storageKey = KEY
  legacySnapshot = null
  legacyReviewRequired = false
  state = load(KEY)
  cloudReady = true
  setSyncStatus('device-only')
  emit()
}

/** Load the signed-in account's own workspace, then resume autosaving to its RLS-protected row. */
export async function hydrateUserWorkspace(userId: string) {
  if (!supabase || userId !== activeUserId) return
  if (pendingAccountEdits.has(userId)) {
    cloudReady = false
    setSyncStatus('review-session')
    emit()
    return
  }
  try {
    const { data, error } = await supabase.from('user_workspaces').select('data').eq('user_id', userId).maybeSingle()
    if (userId !== activeUserId) return
    if (error) throw error
    if (!data?.data) {
      const { data: deletionMarker, error: markerError } = await supabase
        .from('account_data_tombstones')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle()
      if (userId !== activeUserId) return
      if (markerError) throw markerError
      if (deletionMarker) {
        // Never migrate a pre-clear browser cache back into a workspace after the user deleted it.
        state = { ...initial(), lang: state.lang }
        accountStates.set(userId, state)
        legacyReviewRequired = !!legacySnapshot
        cloudReady = true
        setSyncStatus(legacyReviewRequired ? 'review-cache' : 'saved')
        scheduleCloudSave()
        emit()
        return
      }
    }
    if (data?.data && typeof data.data === 'object') {
      const base = initial()
      const remote = data.data as Partial<State>
      state = {
        ...base,
        ...remote,
        version: 1,
        draft: { ...base.draft, ...(remote.draft ?? {}) },
        briefs: remote.briefs ?? [],
        matters: [...base.matters, ...(remote.matters ?? []).filter((matter) => !matter.sample)],
        hearings: [...base.hearings, ...(remote.hearings ?? []).filter((hearing) => !hearing.sample)],
      }
      accountStates.set(userId, state)
      if (legacySnapshot) {
        refreshLegacySnapshot()
      }
      if (legacySnapshot) {
        let differs = true
        try {
          const parsed = JSON.parse(legacySnapshot) as State
          if (parsed?.version === 1) differs = JSON.stringify(remotePayload(migrate(parsed))) !== JSON.stringify(remotePayload(state))
        } catch { /* malformed legacy data is retained for review */ }
        if (differs) legacyReviewRequired = true
        else {
          try {
            if (localStorage.getItem(storageKey) === legacySnapshot) {
              localStorage.removeItem(storageKey)
              legacySnapshot = null
              legacyReviewRequired = false
            } else {
              refreshLegacySnapshot()
              legacyReviewRequired = !!legacySnapshot
            }
          } catch { legacyReviewRequired = true }
        }
      }
    }
    cloudReady = true
    if (data?.data) setSyncStatus(legacyReviewRequired ? 'review-cache' : 'saved')
    else scheduleCloudSave()
    emit()
  } catch {
    if (userId !== activeUserId) return
    // Never autosave a local fallback after a failed read; it could overwrite a cloud workspace.
    cloudReady = false
    setSyncStatus('error')
    emit()
  }
}

/** Discard unsynced in-memory account edits only after the user has exported/reviewed them. */
export async function discardUnsyncedAccountEditsAndReload() {
  const userId = activeUserId
  if (!userId || !supabase) return
  if (cloudTimer) clearTimeout(cloudTimer)
  pendingAccountEdits.delete(userId)
  accountStates.delete(userId)
  state = initial()
  cloudReady = false
  setSyncStatus('syncing')
  emit()
  await hydrateUserWorkspace(userId)
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (!activeUserId) { scheduleCloudSave(); return }
    if (cloudReady) {
      if (pendingAccountEdits.has(activeUserId)) scheduleCloudSave()
      return
    }
    void hydrateUserWorkspace(activeUserId)
  })
  window.addEventListener('storage', (e) => {
    if (!activeUserId && e.key === KEY) {
      state = load(KEY)
      emit()
    }
  })
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}

export function newMatterId(now: Date = new Date()): string {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '')
  return `VV-${d}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}
