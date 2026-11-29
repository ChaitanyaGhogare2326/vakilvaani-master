// Server-side proxy for the optional Wispr Flow transcription API. Never log audio or transcripts.
interface ApiRequest {
  method?: string
  headers?: Record<string, string | string[] | undefined>
  body?: unknown
  socket?: { remoteAddress?: string }
}
interface ApiResponse {
  status(code: number): ApiResponse
  json(data: unknown): ApiResponse
}

const MAX_BODY_BYTES = 4 * 1024 * 1024
const MAX_AUDIO_BYTES = 2_900_000
const UPSTREAM_TIMEOUT_MS = 15_000
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 8
const requests = new Map<string, { count: number; startedAt: number }>()

function clientIp(req: ApiRequest): string {
  const forwarded = req.headers?.['x-forwarded-for']
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]
  return (value?.trim() || req.socket?.remoteAddress || 'unknown').slice(0, 100)
}

function validWav(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 44) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (start: number, end: number) => new TextDecoder().decode(bytes.subarray(start, end))
  return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE' &&
    view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === 16000 && view.getUint16(34, true) === 16
}

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'GET') return res.status(200).json({ available: Boolean(process.env.WISPR_API_KEY) })
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const key = process.env.WISPR_API_KEY
  if (!key) return res.status(503).json({ error: 'Wispr is not configured' })

  const now = Date.now()
  const ip = clientIp(req)
  const record = requests.get(ip)
  if (record && now - record.startedAt < RATE_WINDOW_MS && record.count >= RATE_LIMIT) {
    return res.status(429).json({ error: 'Too many recordings. Try again shortly.' })
  }
  if (!record || now - record.startedAt >= RATE_WINDOW_MS) requests.set(ip, { count: 1, startedAt: now })
  else requests.set(ip, { ...record, count: record.count + 1 })
  if (requests.size > 2000) {
    for (const [address, value] of requests) if (now - value.startedAt >= RATE_WINDOW_MS) requests.delete(address)
  }

  let body: { audio?: unknown; language?: unknown }
  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return res.status(413).json({ error: 'Recording exceeds the 4 MB limit.' })
    const parsed: unknown = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return res.status(400).json({ error: 'Request body must be an object.' })
    body = parsed as { audio?: unknown; language?: unknown }
  } catch {
    return res.status(400).json({ error: 'Invalid request body.' })
  }
  if (typeof body.audio !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.audio)) return res.status(400).json({ error: 'A base64 WAV recording is required.' })
  let audio: Uint8Array
  try {
    const decoded = atob(body.audio)
    audio = Uint8Array.from(decoded, (character) => character.charCodeAt(0))
  } catch {
    return res.status(400).json({ error: 'A base64 WAV recording is required.' })
  }
  if (audio.byteLength > MAX_AUDIO_BYTES) return res.status(413).json({ error: 'Recording is too large. Record a shorter clip.' })
  if (!validWav(audio)) return res.status(400).json({ error: 'Recording must be mono 16 kHz, 16-bit PCM WAV.' })
  const language = body.language
  if (language !== undefined && (!Array.isArray(language) || language.length !== 1 || !['en', 'hi', 'mr'].includes(String(language[0])))) {
    return res.status(400).json({ error: 'Language must be one supported ISO 639-1 code.' })
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
  try {
    const upstream = await fetch('https://platform-api.wisprflow.ai/api/v1/dash/api', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ audio: body.audio, ...(language ? { language } : {}) }),
    })
    if (!upstream.ok) {
      console.error(upstream.status)
      if (upstream.status === 401) return res.status(503).json({ error: 'Wispr key rejected' })
      if (upstream.status === 413) return res.status(413).json({ error: 'Recording is too large for Wispr.' })
      return res.status(502).json({ error: 'Wispr transcription failed.' })
    }
    const result: unknown = await upstream.json()
    const text = result && typeof result === 'object' && 'text' in result ? (result as { text?: unknown }).text : undefined
    if (typeof text !== 'string') return res.status(502).json({ error: 'Wispr returned no transcript.' })
    return res.status(200).json({ text })
  } catch {
    return res.status(502).json({ error: 'Wispr timed out or is unavailable.' })
  } finally {
    clearTimeout(timeout)
  }
}
