import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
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

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('AI endpoint active-account gate', () => {
  it('allows an authenticated user only when their profile is currently verified', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json({ id: 'citizen-1' }))
      .mockResolvedValueOnce(json([{ id: 'citizen-1', verification_status: 'verified' }]))
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('GROQ_API_KEY', 'groq')
    vi.resetModules()
    const { default: handler } = await import('./ai')

    const response = responseCapture()
    await handler({ method: 'GET', headers: { authorization: 'Bearer current-token' } }, response.response)

    expect(response.result).toEqual({ code: 200, body: { available: true } })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1]?.[0]).toContain('/rest/v1/profiles?id=eq.citizen-1')
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({ headers: { Authorization: 'Bearer current-token' } })
  })

  it('rejects a suspended account before checking provider configuration or calling AI', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json({ id: 'citizen-2' }))
      .mockResolvedValueOnce(json([{ id: 'citizen-2', verification_status: 'suspended' }]))
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('GROQ_API_KEY', 'groq')
    vi.resetModules()
    const { default: handler } = await import('./ai')

    const response = responseCapture()
    await handler({ method: 'POST', headers: { authorization: 'Bearer stale-token' }, body: { task: 'summary', payload: {} } }, response.response)

    expect(response.result).toEqual({ code: 401, body: { error: 'authentication required' } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
