import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class MemoryStorage {
  private values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
  removeItem(key: string) { this.values.delete(key) }
}

describe('workspace persistence', () => {
  let storage: MemoryStorage

  beforeEach(() => {
    vi.resetModules()
    storage = new MemoryStorage()
    vi.stubGlobal('localStorage', storage)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.doUnmock('./lib/auth')
  })

  it('persists fictional demo state on the device', async () => {
    const store = await import('./store')
    store.switchLocalAccount(null)
    store.setState((current) => ({ ...current, citizenName: 'Demo User' }))
    expect(storage.getItem('vakilvaani:v1')).toContain('Demo User')
  })

  it('keeps hosted account workspace edits out of localStorage', async () => {
    const store = await import('./store')
    store.switchLocalAccount('account-123')
    store.setState((current) => ({ ...current, citizenName: 'Private Client' }))
    expect(storage.getItem('vakilvaani:v1')).toBeNull()
    expect(storage.getItem('vakilvaani:v1:account:account-123')).toBeNull()
    expect(store.getState().citizenName).toBe('Private Client')
  })

  it('makes a detected legacy account copy available to the explicit export', async () => {
    const store = await import('./store')
    const oldCopy = { ...store.getState(), citizenName: 'Legacy Client' }
    storage.setItem('vakilvaani:v1:account:account-legacy', JSON.stringify(oldCopy))
    store.switchLocalAccount('account-legacy')
    expect(store.getLegacyCacheForExport()?.citizenName).toBe('Legacy Client')
    expect(store.removeReviewedLegacyCache()).toBe(true)
    expect(storage.getItem('vakilvaani:v1:account:account-legacy')).toBeNull()
  })

  it('retains a legacy copy if it changes after it was read for export', async () => {
    const store = await import('./store')
    const oldCopy = { ...store.getState(), citizenName: 'Legacy Client' }
    const key = 'vakilvaani:v1:account:account-changed'
    storage.setItem(key, JSON.stringify(oldCopy))
    store.switchLocalAccount('account-changed')
    storage.setItem(key, JSON.stringify({ ...oldCopy, citizenName: 'Newer Legacy Client' }))
    expect(store.removeReviewedLegacyCache()).toBe(false)
    expect(storage.getItem(key)).toContain('Newer Legacy Client')
  })

  it('forgets a permanently closed account from memory before leaving its workspace', async () => {
    const store = await import('./store')
    store.switchLocalAccount('deleted-account')
    store.setState((current) => ({ ...current, citizenName: 'Closed account data' }))

    store.forgetClosedAccount()
    expect(store.getState().citizenName).toBe('')
    store.switchLocalAccount('deleted-account')
    expect(store.getState().citizenName).toBe('')
    store.switchLocalAccount(null)
  })

  it('refreshes the export snapshot when a legacy copy changes during cloud hydration', async () => {
    let finishRead: ((result: { data: { data: unknown } | null; error: null }) => void) | undefined
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(() => new Promise<{ data: { data: unknown } | null; error: null }>((resolve) => { finishRead = resolve })),
      upsert: vi.fn(),
    }
    vi.doMock('./lib/auth', () => ({ supabase: { from: vi.fn(() => query) } }))
    const store = await import('./store')
    const oldCopy = { ...store.getState(), citizenName: 'Legacy Client' }
    const key = 'vakilvaani:v1:account:account-race'
    storage.setItem(key, JSON.stringify(oldCopy))
    store.switchLocalAccount('account-race')
    const hydration = store.hydrateUserWorkspace('account-race')
    storage.setItem(key, JSON.stringify({ ...oldCopy, citizenName: 'Newer Legacy Client' }))
    finishRead?.({ data: { data: oldCopy }, error: null })
    await hydration
    expect(store.getLegacyCacheForExport()?.citizenName).toBe('Newer Legacy Client')
    expect(store.getSyncStatus()).toBe('review-cache')
  })

  it('ignores a cloud response if the active account changed while it was loading', async () => {
    let finishRead: ((result: { data: { data: unknown } | null; error: null }) => void) | undefined
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(() => new Promise<{ data: { data: unknown } | null; error: null }>((resolve) => { finishRead = resolve })),
      upsert: vi.fn(),
    }
    vi.doMock('./lib/auth', () => ({ supabase: { from: vi.fn(() => query) } }))
    const store = await import('./store')
    store.switchLocalAccount('account-slow')
    const hydration = store.hydrateUserWorkspace('account-slow')
    store.switchLocalAccount('account-current')
    finishRead?.({ data: { data: { ...store.getState(), citizenName: 'Previous account' } }, error: null })
    await hydration
    expect(store.getState().citizenName).toBe('')
    expect(store.getSyncStatus()).toBe('syncing')
  })

  it('reports cloud deletion failure so the UI can keep the account signed in', async () => {
    const profileQuery = { single: vi.fn().mockResolvedValue({ data: { role: 'citizen' }, error: null }) }
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'account_data_tombstones') return { upsert: () => Promise.resolve({ error: null }) }
        if (table === 'user_workspaces') return { delete: () => ({ eq: () => Promise.resolve({ error: new Error('offline') }) }) }
        if (table === 'profiles') return { select: () => ({ eq: () => profileQuery }) }
        return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
      }),
      storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    const store = await import('./store')
    store.switchLocalAccount('account-delete')
    store.setState((current) => ({ ...current, citizenName: 'Still available' }))
    await expect(store.clearPersonalData()).resolves.toBe(false)
    expect(store.getSyncStatus()).toBe('error')
    expect(store.getState().citizenName).toBe('Still available')
  })

  it('clears hosted local data after successful deletion even when storage has no files', async () => {
    const profileQuery = { single: vi.fn().mockResolvedValue({ data: { role: 'citizen' }, error: null }) }
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'account_data_tombstones') return { upsert: () => Promise.resolve({ error: null }) }
        if (table === 'user_workspaces') return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
        if (table === 'profiles') return { select: () => ({ eq: () => profileQuery }) }
        return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
      }),
      storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: vi.fn() }) },
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    const store = await import('./store')
    store.switchLocalAccount('account-empty-files')
    store.setState((current) => ({ ...current, citizenName: 'Private Client' }))

    await expect(store.clearPersonalData()).resolves.toBe(true)
    expect(store.getState().citizenName).toBe('')
    expect(store.getSyncStatus()).toBe('saved')
  })

  it('preserves the hosted workspace in memory if the browser blocks legacy-cache removal', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => { throw new Error('storage is read-only') },
    })
    const profileQuery = { single: vi.fn().mockResolvedValue({ data: { role: 'citizen' }, error: null }) }
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'account_data_tombstones') return { upsert: () => Promise.resolve({ error: null }) }
        if (table === 'user_workspaces') return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
        if (table === 'profiles') return { select: () => ({ eq: () => profileQuery }) }
        return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
      }),
      storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: vi.fn() }) },
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    const store = await import('./store')
    store.switchLocalAccount('account-cache-blocked')
    store.setState((current) => ({ ...current, citizenName: 'Still available' }))

    await expect(store.clearPersonalData()).resolves.toBe(false)
    expect(store.getState().citizenName).toBe('Still available')
    expect(store.getSyncStatus()).toBe('error')
  })

  it('paginates and batch-deletes more than 1,000 hosted files', async () => {
    const profileQuery = { single: vi.fn().mockResolvedValue({ data: { role: 'citizen' }, error: null }) }
    const listedFiles = Array.from({ length: 1001 }, (_, i) => ({ id: `file-${i}`, name: `file-${i}.pdf` }))
    const offsets: number[] = []
    const remove = vi.fn().mockResolvedValue({ error: null })
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'account_data_tombstones') return { upsert: () => Promise.resolve({ error: null }) }
        if (table === 'user_workspaces') return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
        if (table === 'profiles') return { select: () => ({ eq: () => profileQuery }) }
        return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) }
      }),
      storage: { from: () => ({
        list: async (_prefix: string, options: { limit: number; offset: number }) => {
          offsets.push(options.offset)
          return { data: listedFiles.slice(options.offset, options.offset + options.limit), error: null }
        },
        remove,
      }) },
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    const store = await import('./store')
    store.switchLocalAccount('account-large-files')

    await expect(store.clearPersonalData()).resolves.toBe(true)
    expect(offsets).toEqual([0, 1000])
    expect(remove.mock.calls.map(([paths]) => paths.length)).toEqual([1000, 1])
  })

  it('does not migrate a stale browser cache after an account clear marker exists', async () => {
    vi.useFakeTimers()
    const store = await import('./store')
    const oldCopy = { ...store.getState(), citizenName: 'Deleted client data' }
    const key = 'vakilvaani:v1:account:account-cleared'
    storage.setItem(key, JSON.stringify(oldCopy))
    const cloudUpsert = vi.fn().mockResolvedValue({ error: null })
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'account_data_tombstones') return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { user_id: 'account-cleared' }, error: null }) }) }),
        }
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          upsert: cloudUpsert,
        }
      }),
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    vi.resetModules()
    const isolatedStore = await import('./store')
    isolatedStore.switchLocalAccount('account-cleared')
    await isolatedStore.hydrateUserWorkspace('account-cleared')
    await vi.advanceTimersByTimeAsync(800)

    expect(isolatedStore.getState().citizenName).toBe('')
    expect(isolatedStore.getLegacyCacheForExport()?.citizenName).toBe('Deleted client data')
    expect(isolatedStore.getSyncStatus()).toBe('review-cache')
    expect(cloudUpsert).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ citizenName: '' }) }), { onConflict: 'user_id' })
    isolatedStore.switchLocalAccount(null)
  })

  it('does not autosave a local fallback after a cloud read failure', async () => {
    vi.useFakeTimers()
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new Error('offline') }),
      upsert,
    }
    vi.doMock('./lib/auth', () => ({ supabase: { from: vi.fn(() => query) } }))
    const store = await import('./store')
    store.switchLocalAccount('account-456')
    await store.hydrateUserWorkspace('account-456')
    store.setState((current) => ({ ...current, citizenName: 'Unsynced Client' }))
    await vi.advanceTimersByTimeAsync(800)
    expect(upsert).not.toHaveBeenCalled()
    await store.hydrateUserWorkspace('account-456')
    expect(store.getSyncStatus()).toBe('review-session')
  })

  it('serializes overlapping account saves and only reports saved for the latest edit', async () => {
    const writes: Array<{
      body: { user_id: string; data: { citizenName: string } }
      resolve: (result: { error: null }) => void
    }> = []
    const workspaceQuery = {
      select: vi.fn(() => workspaceQuery),
      eq: vi.fn(() => workspaceQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: { data: { version: 1, citizenName: 'Cloud base' } }, error: null }),
      upsert: vi.fn((body: { user_id: string; data: { citizenName: string } }) => new Promise<{ error: null }>((resolve) => {
        writes.push({ body, resolve })
      })),
    }
    vi.doMock('./lib/auth', () => ({ supabase: { from: vi.fn(() => workspaceQuery) } }))
    const store = await import('./store')
    store.switchLocalAccount('account-save-race')
    await store.hydrateUserWorkspace('account-save-race')

    vi.useFakeTimers()
    store.setState((current) => ({ ...current, citizenName: 'First edit' }))
    await vi.advanceTimersByTimeAsync(700)
    expect(writes).toHaveLength(1)
    expect(writes[0].body.data.citizenName).toBe('First edit')

    store.setState((current) => ({ ...current, citizenName: 'Latest edit' }))
    await vi.advanceTimersByTimeAsync(700)
    expect(writes).toHaveLength(1)
    expect(store.getSyncStatus()).toBe('syncing')

    writes[0].resolve({ error: null })
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(writes).toHaveLength(2)
    expect(writes[1].body.data.citizenName).toBe('Latest edit')
    expect(store.getSyncStatus()).toBe('syncing')

    writes[1].resolve({ error: null })
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(store.getSyncStatus()).toBe('saved')
    store.switchLocalAccount(null)
  })

  it('waits for an in-flight workspace save before clearing cloud account data', async () => {
    let finishSave: ((result: { error: null }) => void) | undefined
    let saveFinished = false
    const markerUpsert = vi.fn(async () => {
      expect(saveFinished).toBe(true)
      return { error: null }
    })
    const workspaceQuery = {
      select: vi.fn(() => workspaceQuery),
      eq: vi.fn(() => workspaceQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: { data: { version: 1, citizenName: 'Cloud base' } }, error: null }),
      upsert: vi.fn(() => new Promise<{ error: null }>((resolve) => {
        finishSave = (result) => { saveFinished = true; resolve(result) }
      })),
      delete: vi.fn(() => ({ eq: async () => ({ error: null }) })),
    }
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'user_workspaces') return workspaceQuery
        if (table === 'account_data_tombstones') return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          upsert: markerUpsert,
        }
        if (table === 'profiles') return { select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'citizen' }, error: null }) }) }) }
        return { delete: () => ({ eq: async () => ({ error: null }) }) }
      }),
      storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    }
    vi.doMock('./lib/auth', () => ({ supabase: fakeSupabase }))
    const store = await import('./store')
    store.switchLocalAccount('account-clear-race')
    await store.hydrateUserWorkspace('account-clear-race')
    vi.useFakeTimers()
    store.setState((current) => ({ ...current, citizenName: 'Unsaved but in-flight' }))
    await vi.advanceTimersByTimeAsync(700)
    expect(workspaceQuery.upsert).toHaveBeenCalledOnce()

    const clearing = store.clearPersonalData()
    for (let i = 0; i < 5; i++) await Promise.resolve()
    expect(markerUpsert).not.toHaveBeenCalled()
    finishSave?.({ error: null })
    await expect(clearing).resolves.toBe(true)
    expect(markerUpsert).toHaveBeenCalledOnce()
    expect(store.getState().citizenName).toBe('')
    store.switchLocalAccount(null)
  })

  it('retries a failed cloud save without replacing unsynced edits', async () => {
    const workspaceQuery = {
      select: vi.fn(() => workspaceQuery),
      eq: vi.fn(() => workspaceQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: { data: { version: 1, citizenName: 'Cloud base' } }, error: null }),
      upsert: vi.fn()
        .mockResolvedValueOnce({ error: new Error('temporary network failure') })
        .mockResolvedValueOnce({ error: null }),
    }
    vi.doMock('./lib/auth', () => ({ supabase: { from: vi.fn(() => workspaceQuery) } }))
    const store = await import('./store')
    store.switchLocalAccount('account-retry')
    await store.hydrateUserWorkspace('account-retry')
    vi.useFakeTimers()
    store.setState((current) => ({ ...current, citizenName: 'Keep this unsynced edit' }))
    await vi.advanceTimersByTimeAsync(700)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(store.getSyncStatus()).toBe('error')

    await store.retryCloudSync()
    await vi.advanceTimersByTimeAsync(700)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(workspaceQuery.upsert).toHaveBeenCalledTimes(2)
    expect(workspaceQuery.upsert.mock.calls[1][0]).toMatchObject({
      data: { citizenName: 'Keep this unsynced edit' },
    })
    expect(store.getSyncStatus()).toBe('saved')
    store.switchLocalAccount(null)
  })
})
