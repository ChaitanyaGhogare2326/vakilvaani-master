import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.restoreAllMocks()
})

function responseCapture() {
  const result: { code?: number; body?: unknown } = {}
  const response = {
    status(code: number) { result.code = code; return response },
    json(body: unknown) { result.body = body; return response },
  }
  return { result, response }
}
function wav() {
  const value = new ArrayBuffer(44)
  const view = new DataView(value)
  const bytes = new Uint8Array(value)
  const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i) }
  write(0, 'RIFF'); write(8, 'WAVE'); write(12, 'fmt '); write(36, 'data')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('Wispr transcription proxy', () => {
  it('reports availability and accepts demo-mode requests without Supabase', async () => {
    vi.stubEnv('WISPR_API_KEY', 'server-secret')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ text: 'I received a notice.' })))
    const { default: handler } = await import('./wispr')
    const get = responseCapture()
    await handler({ method: 'GET' }, get.response)
    expect(get.result).toEqual({ code: 200, body: { available: true } })

    const post = responseCapture()
    await handler({ method: 'POST', headers: { 'x-forwarded-for': '198.51.100.10' }, body: { audio: wav(), language: ['en'] } }, post.response)
    expect(post.result).toEqual({ code: 200, body: { text: 'I received a notice.' } })
    const [url, options] = vi.mocked(fetch).mock.calls[0]!
    expect(url).toBe('https://platform-api.wisprflow.ai/api/v1/dash/api')
    expect(options).toMatchObject({ headers: { Authorization: 'Bearer server-secret', 'Content-Type': 'application/json' } })
    expect(JSON.parse(String(options?.body))).toEqual({ audio: wav(), language: ['en'] })
  })

  it('falls back clearly when no key is configured', async () => {
    const { default: handler } = await import('./wispr')
    const get = responseCapture()
    await handler({ method: 'GET' }, get.response)
    expect(get.result).toEqual({ code: 200, body: { available: false } })
    const post = responseCapture()
    await handler({ method: 'POST', body: { audio: wav() } }, post.response)
    expect(post.result).toMatchObject({ code: 503 })
  })

  it('rejects non-WAV data, invalid language tags, and oversized bodies before upstream use', async () => {
    vi.stubEnv('WISPR_API_KEY', 'server-secret')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { default: handler } = await import('./wispr')
    for (const body of [
      { audio: btoa('not wav') },
      { audio: wav(), language: ['mr', 'hi'] },
      { audio: 'A'.repeat(4 * 1024 * 1024) },
    ]) {
      const response = responseCapture()
      await handler({ method: 'POST', body }, response.response)
      expect([400, 413]).toContain(response.result.code)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns 400 for malformed base64 without calling upstream', async () => {
    vi.stubEnv('WISPR_API_KEY', 'server-secret')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { default: handler } = await import('./wispr')
    const response = responseCapture()
    await handler({ method: 'POST', body: { audio: 'A' } }, response.response)
    expect(response.result).toEqual({ code: 400, body: { error: 'A base64 WAV recording is required.' } })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    [401, 503, 'Wispr key rejected'],
    [413, 413, 'Recording is too large for Wispr.'],
    [500, 502, 'Wispr transcription failed.'],
  ])('maps upstream status %i safely', async (upstreamStatus, expectedStatus, expectedError) => {
    vi.stubEnv('WISPR_API_KEY', 'server-secret')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('sensitive response body', { status: upstreamStatus })))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { default: handler } = await import('./wispr')
    const response = responseCapture()
    await handler({ method: 'POST', headers: { 'x-forwarded-for': `198.51.100.${upstreamStatus}` }, body: { audio: wav(), language: ['en'] } }, response.response)
    expect(response.result).toEqual({ code: expectedStatus, body: { error: expectedError } })
    expect(log).toHaveBeenCalledOnce()
    expect(log).toHaveBeenCalledWith(upstreamStatus)
  })

  it('rate limits repeated requests from the same IP', async () => {
    vi.stubEnv('WISPR_API_KEY', 'server-secret')
    const fetch = vi.fn().mockResolvedValue(json({ text: 'ok' }))
    vi.stubGlobal('fetch', fetch)
    const { default: handler } = await import('./wispr')
    let last = responseCapture()
    for (let i = 0; i < 9; i++) {
      last = responseCapture()
      await handler({ method: 'POST', headers: { 'x-forwarded-for': '198.51.100.11' }, body: { audio: wav(), language: ['hi'] } }, last.response)
    }
    expect(last.result.code).toBe(429)
    expect(fetch).toHaveBeenCalledTimes(8)
  })
})
