'use server'

import { revalidatePath } from 'next/cache'
import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { logAssumptionAwareAudit } from '@/lib/audit'

export async function setUserStatus(userProfileId: string, status: 'active' | 'disabled') {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!userProfileId) return { success: false, error: 'User id is required' }

    const { data: target, error: fetchError } = await supabase
      .from('user_profiles')
      .select('id, user_id, school_id, role')
      .eq('id', userProfileId)
      .single()

    const typedTarget = target as { id: string; user_id: string; school_id: string; role: string } | null
    if (fetchError || !typedTarget || typedTarget.school_id !== schoolId) {
      return { success: false, error: 'User not found' }
    }

    if (status === 'disabled' && typedTarget.user_id === actorUser.id) {
      return { success: false, error: 'You cannot deactivate your own active session account.' }
    }

    const { error: updateError } = await (supabase as any)
      .from('user_profiles')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', userProfileId)
      .eq('school_id', schoolId)

    if (updateError) {
      return { success: false, error: 'Failed to update status' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'user_status_changed', 'user_profile', userProfileId, {
      schoolId,
      targetUserId: typedTarget.user_id,
      targetRole: typedTarget.role,
      status,
    })

    revalidatePath('/school-admin/security')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('setUserStatus error:', error)
    return { success: false, error: 'Unexpected error' }
  }
}

export async function revokeUserSessions(userProfileId: string) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!userProfileId) return { success: false, error: 'User id is required' }

    const { data: target, error: fetchError } = await supabase
      .from('user_profiles')
      .select('id, user_id, school_id, role')
      .eq('id', userProfileId)
      .single()

    const typedTarget = target as { id: string; user_id: string; school_id: string; role: string } | null
    if (fetchError || !typedTarget || typedTarget.school_id !== schoolId) {
      return { success: false, error: 'User not found' }
    }

    // Revoke active refresh tokens/sessions for passwordless OTP/MFA users
    const adminAuth = adminSupabase.auth.admin as unknown as {
      signOut?: (jwtOrUserId: string, scope?: 'global' | 'local' | 'others') => Promise<{ error: { message: string } | null }>
    }

    if (typeof adminAuth.signOut === 'function') {
      const { error: signOutError } = await adminAuth.signOut(typedTarget.user_id, 'global')
      if (signOutError) {
        console.warn('Admin signOut returned error, revoking OTP/MFA trust markers:', signOutError.message)
      }
    }

    // Invalidate privileged MFA cookie trust timestamp & pending OTP challenges if applicable
    await (adminSupabase as any)
      .from('mfa_enrollments')
      .update({ last_used_at: new Date().toISOString() })
      .eq('user_id', typedTarget.user_id)

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'user_sessions_revoked', 'user_profile', userProfileId, {
      schoolId,
      targetUserId: typedTarget.user_id,
      targetRole: typedTarget.role,
    })

    revalidatePath('/school-admin/security')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('revokeUserSessions error:', error)
    return { success: false, error: 'Unexpected error' }
  }
}

export async function fetchLoginActivity(userIds: string[]) {
  if (!userIds.length) return []

  const { schoolId, adminSupabase } = await requireSchoolAdminContext()

  const { data } = await adminSupabase
    .from('audit_logs')
    .select('id, actor_user_id, action_type, entity_type, created_at')
    .eq('school_id', schoolId)
    .in('actor_user_id', userIds)
    .order('created_at', { ascending: false })
    .limit(20)

  return (
    (data as Array<{
      id: string
      actor_user_id: string
      action_type: string
      entity_type: string
      created_at: string
    }> | null) || []
  )
}
