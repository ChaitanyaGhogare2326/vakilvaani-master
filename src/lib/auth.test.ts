import { describe, expect, it } from 'vitest'
import { isApprovedProfile, type UserProfile } from './auth'

const citizen: UserProfile = {
  id: 'citizen', display_name: 'Citizen', requested_role: 'citizen', role: 'citizen', verification_status: 'verified',
}

describe('hosted account access approval', () => {
  it('allows a verified citizen', () => {
    expect(isApprovedProfile(citizen)).toBe(true)
  })

  it('allows an advocate only after role promotion and verification', () => {
    expect(isApprovedProfile({ ...citizen, requested_role: 'advocate', role: 'advocate' })).toBe(true)
    expect(isApprovedProfile({ ...citizen, requested_role: 'advocate', role: 'citizen' })).toBe(false)
  })

  it('rejects pending and suspended profiles even when the role is citizen', () => {
    expect(isApprovedProfile({ ...citizen, verification_status: 'pending' })).toBe(false)
    expect(isApprovedProfile({ ...citizen, verification_status: 'suspended' })).toBe(false)
  })
})
