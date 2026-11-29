import { supabase } from './auth'
import type { Brief } from '../store'

export interface AdvocateChoice {
  user_id: string
  display_name: string
  district: string
  languages: string[]
}

export async function listVerifiedAdvocates(): Promise<AdvocateChoice[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('advocate_directory')
    .select('user_id,display_name,district,languages')
    .eq('accepting_clients', true)
    .order('district')
  if (error) throw error
  return (data ?? []) as AdvocateChoice[]
}

export async function shareBriefWithAdvocate(brief: Brief, advocateUserId: string): Promise<string> {
  if (!supabase || !advocateUserId) throw new Error('A verified advocate is required')
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) throw authError ?? new Error('Sign in required')
  const { data, error } = await supabase.from('brief_shares').insert({
    citizen_user_id: authData.user.id,
    advocate_user_id: advocateUserId,
    body: { brief },
    consent_at: new Date().toISOString(),
  }).select('id').single()
  if (error) throw error
  return data.id
}

export async function listReceivedBriefs(): Promise<Brief[]> {
  if (!supabase) return []
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) throw authError ?? new Error('Sign in required')
  const { data, error } = await supabase
    .from('brief_shares')
    .select('id,body,created_at,read_at')
    .eq('advocate_user_id', authData.user.id)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).flatMap((row) => {
    const body = row.body as { brief?: Brief } | null
    if (!body?.brief) return []
    return [{ ...body.brief, id: row.id, createdAt: row.created_at, read: !!row.read_at }]
  })
}

export async function setBriefRead(id: string) {
  if (!supabase) return
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) throw authError ?? new Error('Sign in required')
  const { error } = await supabase.from('brief_shares')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('advocate_user_id', authData.user.id)
  if (error) throw error
}

