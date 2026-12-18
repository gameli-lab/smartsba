import type { SupabaseClient } from '@supabase/supabase-js'

type AuditInput = {
  actorUserId: string
  actorRole: 'super_admin' | 'school_admin' | 'teacher' | 'student' | 'parent'
  actionType: string
  entityType: string
  entityId?: string | null
  schoolId?: string | null
  metadata?: Record<string, unknown>
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function writeAuditLog(supabaseAdmin: SupabaseClient, input: AuditInput): Promise<void> {
  try {
    const metadataSchoolId =
      typeof input.metadata?.schoolId === 'string' && UUID_REGEX.test(input.metadata.schoolId)
        ? input.metadata.schoolId
        : typeof input.metadata?.school_id === 'string' && UUID_REGEX.test(input.metadata.school_id)
          ? input.metadata.school_id
          : null

    await (supabaseAdmin as any)
      .from('audit_logs')
      .insert({
        actor_user_id: input.actorUserId,
        actor_role: input.actorRole,
        action_type: input.actionType,
        entity_type: input.entityType,
        entity_id: input.entityId ?? null,
        school_id: input.schoolId ?? metadataSchoolId,
        metadata: input.metadata ?? {},
      })
  } catch (error) {
    console.error('Failed to write audit log entry:', error)
  }
}
