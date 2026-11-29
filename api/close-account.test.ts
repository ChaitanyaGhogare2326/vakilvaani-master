import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.doUnmock('@supabase/supabase-js')
  vi.resetModules()
})

function responseCapture() {
  const result: { code?: number; body?: unknown } = {}
  const response = {
    status(code: number) { result.code = code; return response },
    json(body: unknown) { result.body = body; return response },
  }
  return { result, response }
}

describe('permanent account closure endpoint', () => {
  it('requires POST and a separate explicit confirmation phrase', async () => {
    const createClient = vi.fn()
    vi.doMock('@supabase/supabase-js', () => ({ createClient }))
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.resetModules()
    const { default: handler } = await import('./close-account')

    const method = responseCapture()
    await handler({ method: 'GET' }, method.response)
    expect(method.result.code).toBe(405)
    const confirmation = responseCapture()
    await handler({ method: 'POST', headers: { authorization: 'Bearer token' }, body: { confirmation: 'yes' } }, confirmation.response)
    expect(confirmation.result.code).toBe(400)
    expect(createClient).not.toHaveBeenCalled()
  })

  it('deletes only the authenticated user after removing their files', async () => {
    const getUser = vi.fn().mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null })
    const list = vi.fn(async (prefix: string) => ({
      data: prefix === 'owner-1'
        ? [{ id: null, name: 'nested' }, { id: 'root-file', name: 'notice.pdf' }]
        : [{ id: 'nested-file', name: 'page.png' }],
      error: null,
    }))
    const remove = vi.fn().mockResolvedValue({ error: null })
    const deleteUser = vi.fn().mockResolvedValue({ error: null })
    const authClient = { auth: { getUser } }
    const admin = {
      storage: { from: vi.fn(() => ({ list, remove })) },
      auth: { admin: { deleteUser } },
    }
    const createClient = vi.fn((_url: string, key: string) => key === 'anon' ? authClient : admin)
    vi.doMock('@supabase/supabase-js', () => ({ createClient }))
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.resetModules()
    const { default: handler } = await import('./close-account')
    const response = responseCapture()
    await handler({
      method: 'POST',
      headers: { authorization: 'Bearer valid-user-token' },
      body: { confirmation: 'DELETE_MY_ACCOUNT' },
    }, response.response)

    expect(response.result.code).toBe(200)
    expect(getUser).toHaveBeenCalledWith('valid-user-token')
    expect(remove).toHaveBeenCalledWith(['owner-1/nested/page.png', 'owner-1/notice.pdf'])
    expect(deleteUser).toHaveBeenCalledWith('owner-1', false)
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0])
  })

  it('does not delete the Auth user if Storage cleanup fails', async () => {
    const getUser = vi.fn().mockResolvedValue({ data: { user: { id: 'owner-2' } }, error: null })
    const deleteUser = vi.fn()
    const admin = {
      storage: { from: vi.fn(() => ({ list: async () => ({ data: [{ id: 'file', name: 'notice.pdf' }], error: null }), remove: async () => ({ error: new Error('storage unavailable') }) })) },
      auth: { admin: { deleteUser } },
    }
    vi.doMock('@supabase/supabase-js', () => ({ createClient: (_url: string, key: string) => key === 'anon' ? { auth: { getUser } } : admin }))
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.resetModules()
    const { default: handler } = await import('./close-account')
    const response = responseCapture()
    await handler({ method: 'POST', headers: { authorization: 'Bearer valid' }, body: { confirmation: 'DELETE_MY_ACCOUNT' } }, response.response)

    expect(response.result.code).toBe(500)
    expect(deleteUser).not.toHaveBeenCalled()
  })
})
