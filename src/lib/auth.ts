import { createClient } from '@supabase/supabase-js'

export type AccountRole = 'citizen' | 'advocate'
export interface UserProfile {
  id: string
  display_name: string
  requested_role: AccountRole
  role: AccountRole
  verification_status: 'pending' | 'verified' | 'suspended'
}

/** One shared approval rule for login, restored sessions, and active-tab rechecks. */
export function isApprovedProfile(profile: Pick<UserProfile, 'requested_role' | 'role' | 'verification_status'>): boolean {
  return profile.verification_status === 'verified' && !(profile.requested_role === 'advocate' && profile.role !== 'advocate')
}

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
export const authConfigured = !!url && !!key && !url.includes('YOUR_PROJECT') && !key.includes('YOUR_SUPABASE')

/** Production builds require hosted authentication unless the deploy is explicitly a fictional-data demo. */
export const demoModeAllowed = !import.meta.env.PROD || import.meta.env.VITE_ALLOW_DEMO_MODE === 'true'

/** Only the public publishable/anon key belongs in the browser. Never put service-role secrets in VITE_ variables. */
export const supabase = authConfigured
  ? createClient(url!, key!, { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, storageKey: 'vakilvaani:supabase-auth' } })
  : null

export function phoneForAuth(indianTenDigitPhone: string): string {
  return `+91${indianTenDigitPhone.replace(/\D/g, '').slice(-10)}`
}

export async function signUpAccount(input: { name: string; phone: string; password: string; role: AccountRole }) {
  if (!supabase) throw new Error('Auth is not configured')
  const { data, error } = await supabase.auth.signUp({
    phone: phoneForAuth(input.phone),
    password: input.password,
    options: { data: { display_name: input.name.trim(), requested_role: input.role } },
  })
  if (error) throw error
  return { needsPhoneVerification: !data.session }
}

export async function verifyPhoneCode(phone: string, code: string) {
  if (!supabase) throw new Error('Auth is not configured')
  const { error } = await supabase.auth.verifyOtp({ phone: phoneForAuth(phone), token: code.trim(), type: 'sms' })
  if (error) throw error
  return getMyProfile()
}

export async function signInAccount(phone: string, password: string) {
  if (!supabase) throw new Error('Auth is not configured')
  const { error } = await supabase.auth.signInWithPassword({ phone: phoneForAuth(phone), password })
  if (error) throw error
  return getMyProfile()
}

export async function requestPasswordRecovery(phone: string) {
  if (!supabase) throw new Error('Auth is not configured')
  const { error } = await supabase.auth.signInWithOtp({
    phone: phoneForAuth(phone),
    options: { shouldCreateUser: false },
  })
  if (error) throw error
}

export async function setRecoveredPassword(password: string) {
  if (!supabase) throw new Error('Auth is not configured')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

export async function getMyProfile(): Promise<UserProfile> {
  if (!supabase) throw new Error('Auth is not configured')
  const { data, error } = await supabase.from('profiles').select('id,display_name,requested_role,role,verification_status').single()
  if (error) throw error
  return data as UserProfile
}

export async function getAuthSession() {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export async function getAccessToken(): Promise<string | null> {
  const session = await getAuthSession()
  return session?.access_token ?? null
}

export async function signOutAccount() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

/** Clear this browser's Auth session without depending on a still-existing server account. */
export async function clearLocalAuthSession() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw error
}
