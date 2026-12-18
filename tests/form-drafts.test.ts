import { describe, expect, it } from '@jest/globals'
import { isValidFormKey, sanitizeFormDraftData } from '@/lib/form-drafts'

describe('form draft validation', () => {
  it('accepts stable keys for authenticated application routes only', () => {
    expect(isValidFormKey('/school-admin/students:create-student')).toBe(true)
    expect(isValidFormKey('/teacher/attendance:attendance-class-session')).toBe(true)
    expect(isValidFormKey('/dashboard/super-admin/schools:create-school')).toBe(true)
    expect(isValidFormKey('/school-admin/announcements:create-announcement')).toBe(true)
    expect(isValidFormKey('/student/profile:profile-update-request')).toBe(true)
    expect(isValidFormKey('/school-admin/classes/123:assign-class-teacher-456')).toBe(true)
    expect(isValidFormKey('/school-admin/parents:link-existing-parent')).toBe(true)
    expect(isValidFormKey('/school-admin/settings:school-settings')).toBe(true)
    expect(isValidFormKey('/parent:meeting-request-456')).toBe(true)
    expect(isValidFormKey('/dashboard/super-admin/users:edit-super-admin-456')).toBe(true)
    expect(isValidFormKey('/login:login-form')).toBe(false)
    expect(isValidFormKey('/api/health:health')).toBe(false)
    expect(isValidFormKey('/teacher/attendance:')).toBe(false)
  })

  it('removes credential fields and rejects malformed or oversized draft values', () => {
    expect(
      sanitizeFormDraftData({
        full_name: [{ type: 'text', value: 'Ada' }],
        password: [{ type: 'text', value: 'not persisted' }],
        access_token: [{ type: 'text', value: 'not persisted' }],
      })
    ).toEqual({
      full_name: [{ type: 'text', value: 'Ada' }],
    })

    expect(sanitizeFormDraftData({ email: [{ type: 'unsupported', value: 'x' }] })).toBeNull()
    expect(sanitizeFormDraftData({ note: [{ type: 'text', value: 'x'.repeat(10_001) }] })).toBeNull()
  })
})
