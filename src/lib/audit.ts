import type { SupabaseClient } from '@supabase/supabase-js'
import { getAssumeRoleContextForActor } from './assume-role'

export type AuditMetadata = Record<string, unknown>

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function extractUuid(value: unknown): string | null {
  return typeof value === 'string' && UUID_REGEX.test(value) ? value : null
}

function extractSchoolId(metadata?: AuditMetadata): string | null {
  if (!metadata) return null
  return extractUuid(metadata.schoolId) ?? extractUuid(metadata.school_id)
}

function resolveActorRole(metadata?: AuditMetadata): 'super_admin' | 'school_admin' | 'teacher' | 'student' | 'parent' {
  const candidate = metadata?.actorRole ?? metadata?.actor_role
  if (
    candidate === 'super_admin' ||
    candidate === 'school_admin' ||
    candidate === 'teacher' ||
    candidate === 'student' ||
    candidate === 'parent'
  ) {
    return candidate
  }
  if (metadata?.assumption) {
    return 'super_admin'
  }
  return 'school_admin'
}

export async function logAudit(
  supabaseAdmin: SupabaseClient,
  actorUserId: string,
  action: string,
  targetType?: string,
  targetId?: string,
  metadata?: AuditMetadata
): Promise<void> {
  try {
    const safeEntityId = extractUuid(targetId)
    const schoolId = extractSchoolId(metadata)
    const enrichedMetadata: AuditMetadata =
      targetId && !safeEntityId
        ? { ...(metadata || {}), targetId }
        : { ...(metadata || {}) }

    await (supabaseAdmin as any).from('audit_logs').insert({
      actor_user_id: actorUserId,
      actor_role: resolveActorRole(metadata),
      action_type: action,
      entity_type: targetType || 'system',
      entity_id: safeEntityId,
      school_id: schoolId,
      metadata: enrichedMetadata,
      created_at: new Date().toISOString(),
    })
  } catch (err) {
    // Do not throw — auditing failures shouldn't block main flows
    console.error('Failed to write audit log:', err)
  }
}

export async function logAssumptionAwareAudit(
  supabaseAdmin: SupabaseClient,
  actorUserId: string,
  action: string,
  targetType?: string,
  targetId?: string,
  metadata?: AuditMetadata
): Promise<void> {
  try {
    const assumeContext = await getAssumeRoleContextForActor(actorUserId)
    const baseMetadata: AuditMetadata = { ...(metadata || {}) }

    if (assumeContext) {
      await logAudit(supabaseAdmin, actorUserId, action, targetType, targetId, {
        ...baseMetadata,
        actorRole: 'super_admin',
        assumption: {
          actor_user_id: actorUserId,
          assumed_user_id: assumeContext.assumedUserId,
          assumed_role: assumeContext.assumedRole,
          issued_at: assumeContext.issuedAt,
          expires_at: assumeContext.expiresAt,
        },
      })
      return
    }

    await logAudit(supabaseAdmin, actorUserId, action, targetType, targetId, baseMetadata)
  } catch (err) {
    console.error('Failed to write assumption-aware audit log:', err)
  }
}

export default logAudit
