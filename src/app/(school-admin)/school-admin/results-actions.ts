'use server'

import { revalidatePath } from 'next/cache'
import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { logAssumptionAwareAudit } from '@/lib/audit'
import type { ResultsLifecycleStatus } from '@/types'

export async function updateClassResultsStatus(input: {
  classId: string
  sessionId: string
  status: ResultsLifecycleStatus
}) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!input.classId || !input.sessionId || !['draft', 'locked', 'published'].includes(input.status)) {
      return { success: false, error: 'Invalid class, session, or results status' }
    }

    const [{ data: classRow }, { data: sessionRow }] = await Promise.all([
      supabase
        .from('classes')
        .select('id, name, school_id')
        .eq('id', input.classId)
        .single(),
      supabase
        .from('academic_sessions')
        .select('id, school_id')
        .eq('id', input.sessionId)
        .single(),
    ])

    const klass = classRow as { id: string; name: string; school_id: string } | null
    const session = sessionRow as { id: string; school_id: string } | null

    if (!klass || klass.school_id !== schoolId) {
      return { success: false, error: 'Class not found' }
    }
    if (!session || session.school_id !== schoolId) {
      return { success: false, error: 'Academic session not found' }
    }

    const { error } = await (supabase as any)
      .from('results_publication_status')
      .upsert(
        {
          school_id: schoolId,
          session_id: input.sessionId,
          class_id: input.classId,
          status: input.status,
          updated_by: actorUser.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'session_id,class_id' }
      )

    if (error) {
      console.error('Error updating results_publication_status:', error)
      return { success: false, error: `Failed to update results status: ${error.message}` }
    }

    const actionMap: Record<ResultsLifecycleStatus, string> = {
      draft: 'results_unlocked',
      locked: 'results_locked',
      published: 'results_published',
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, actionMap[input.status], 'class', input.classId, {
      schoolId,
      sessionId: input.sessionId,
      className: klass.name,
      status: input.status,
    })

    revalidatePath('/school-admin')
    revalidatePath('/school-admin/scores-assessments')
    revalidatePath('/school-admin/reports')
    return { success: true }
  } catch (error) {
    console.error('Error in updateClassResultsStatus:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}
