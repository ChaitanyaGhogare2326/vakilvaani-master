import { createClient, type SupabaseClient } from '@supabase/supabase-js'

interface ApiRequest {
  method?: string
  headers?: Record<string, string | string[] | undefined>
  body?: unknown
}
interface ApiResponse {
  status(code: number): ApiResponse
  json(data: unknown): ApiResponse
}

const BUCKET = 'legal-documents'
const PAGE_SIZE = 1000
const MAX_FILES = 200_000

function bearerToken(req: ApiRequest): string | null {
  const value = req.headers?.authorization ?? req.headers?.Authorization
  const header = Array.isArray(value) ? value[0] : value
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() || null : null
}

function confirmed(req: ApiRequest): boolean {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body
    return !!body && typeof body === 'object' && !Array.isArray(body) && (body as { confirmation?: unknown }).confirmation === 'DELETE_MY_ACCOUNT'
  } catch {
    return false
  }
}

async function userFiles(admin: SupabaseClient, userId: string): Promise<string[]> {
  const bucket = admin.storage.from(BUCKET)
  const listPath = async (prefix: string): Promise<string[]> => {
    const paths: string[] = []
    let offset = 0
    while (true) {
      const { data, error } = await bucket.list(prefix, { limit: PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw error
      const entries = data ?? []
      for (const entry of entries) {
        const path = `${prefix}/${entry.name}`
        if (entry.id === null) paths.push(...await listPath(path))
        else paths.push(path)
        if (paths.length > MAX_FILES) throw new Error('Account storage exceeds the deletion safety limit')
      }
      if (entries.length < PAGE_SIZE) break
      offset += entries.length
    }
    return paths
  }
  return listPath(userId)
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  if (!confirmed(req)) return res.status(400).json({ error: 'explicit confirmation required' })

  const url = process.env.SUPABASE_URL
  const anonKey = process.env.SUPABASE_ANON_KEY
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const token = bearerToken(req)
  if (!url || !anonKey || !serviceKey) return res.status(503).json({ error: 'account closure is not configured' })
  if (!token) return res.status(401).json({ error: 'authentication required' })

  const clientOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } }
  const authClient = createClient(url, anonKey, clientOptions)
  const admin = createClient(url, serviceKey, clientOptions)
  let userId: string | undefined
  try {
    const { data: authData, error: authError } = await authClient.auth.getUser(token)
    if (authError) return res.status(401).json({ error: 'authentication required' })
    userId = authData.user?.id
  } catch {
    return res.status(503).json({ error: 'account service is unavailable' })
  }
  if (!userId) return res.status(401).json({ error: 'authentication required' })

  try {
    const paths = await userFiles(admin, userId)
    for (let i = 0; i < paths.length; i += PAGE_SIZE) {
      const { error } = await admin.storage.from(BUCKET).remove(paths.slice(i, i + PAGE_SIZE))
      if (error) throw error
    }
    const { error } = await admin.auth.admin.deleteUser(userId, false)
    if (error) throw error
    return res.status(200).json({ deleted: true })
  } catch {
    // Do not log user, document, or provider data. Storage is cleared before Auth so owned objects never block deletion.
    return res.status(500).json({ error: 'account closure could not be completed; contact support before retrying' })
  }
}
