'use server'

import { revalidatePath } from 'next/cache'
import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { logAssumptionAwareAudit } from '@/lib/audit'
import { AcademicSession, AcademicTerm } from '@/types'

interface CreateAcademicSessionInput {
  academic_year: string
  term: AcademicTerm
  start_date: string
  end_date: string
  vacation_date?: string
  reopening_date?: string
  isCurrent?: boolean
}

interface UpdateAcademicSessionInput extends CreateAcademicSessionInput {
  id: string
}

/**
 * Create a new academic session
 */
export async function createAcademicSession(input: CreateAcademicSessionInput) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    // Validate inputs
    if (!input.academic_year || !input.term || !input.start_date || !input.end_date) {
      return { success: false, error: 'All required fields must be filled' }
    }

    // Validate term is 1, 2, or 3
    if (![1, 2, 3].includes(input.term)) {
      return { success: false, error: 'Term must be 1, 2, or 3' }
    }

    // Validate dates
    const startDate = new Date(input.start_date)
    const endDate = new Date(input.end_date)

    if (startDate >= endDate) {
      return { success: false, error: 'End date must be after start date' }
    }

    if (input.vacation_date) {
      const vacationDate = new Date(input.vacation_date)
      if (vacationDate < startDate || vacationDate > endDate) {
        return { success: false, error: 'Vacation date must be within term dates' }
      }
    }

    // Check for duplicate session (same year and term)
    const { data: existing } = await supabase
      .from('academic_sessions')
      .select('id')
      .eq('school_id', schoolId)
      .eq('academic_year', input.academic_year)
      .eq('term', input.term)
      .maybeSingle()

    if (existing) {
      return { success: false, error: `Session for ${input.academic_year} Term ${input.term} already exists` }
    }

    // Insert with is_current: false first so a failed insert never leaves the school without an active session
    const { data: created, error } = await (supabase as any)
      .from('academic_sessions')
      .insert({
        school_id: schoolId,
        academic_year: input.academic_year,
        term: input.term,
        start_date: input.start_date,
        end_date: input.end_date,
        vacation_date: input.vacation_date || null,
        reopening_date: input.reopening_date || null,
        is_current: false,
      })
      .select('id')
      .single()

    if (error || !created?.id) {
      console.error('Error creating academic session:', error)
      return { success: false, error: 'Failed to create academic session' }
    }

    if (input.isCurrent) {
      const { error: switchError } = await (supabase as any).rpc('set_current_academic_session', {
        p_school_id: schoolId,
        p_session_id: created.id,
      })

      if (switchError) {
        console.error('Error activating new academic session:', switchError)
        return { success: false, error: 'Session created, but failed to set it as current' }
      }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'academic_session_created', 'session', created.id, {
      schoolId,
      academicYear: input.academic_year,
      term: input.term,
      isCurrent: Boolean(input.isCurrent),
    })

    revalidatePath('/school-admin/academic-sessions')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in createAcademicSession:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

/**
 * Update an existing academic session
 */
export async function updateAcademicSession(input: UpdateAcademicSessionInput) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    // Validate inputs
    if (!input.id || !input.academic_year || !input.term || !input.start_date || !input.end_date) {
      return { success: false, error: 'All required fields must be filled' }
    }

    // Validate dates
    const startDate = new Date(input.start_date)
    const endDate = new Date(input.end_date)

    if (startDate >= endDate) {
      return { success: false, error: 'End date must be after start date' }
    }

    if (input.vacation_date) {
      const vacationDate = new Date(input.vacation_date)
      if (vacationDate < startDate || vacationDate > endDate) {
        return { success: false, error: 'Vacation date must be within term dates' }
      }
    }

    // Verify ownership
    const { data: session } = await supabase
      .from('academic_sessions')
      .select('id, school_id')
      .eq('id', input.id)
      .single()

    const typedSession = session as Pick<AcademicSession, 'id' | 'school_id'> | null

    if (!typedSession || typedSession.school_id !== schoolId) {
      return { success: false, error: 'Session not found' }
    }

    // Update session
    const { error } = await (supabase as any)
      .from('academic_sessions')
      .update({
        academic_year: input.academic_year,
        term: input.term,
        start_date: input.start_date,
        end_date: input.end_date,
        vacation_date: input.vacation_date || null,
        reopening_date: input.reopening_date || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)
      .eq('school_id', schoolId)

    if (error) {
      console.error('Error updating academic session:', error)
      return { success: false, error: 'Failed to update academic session' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'academic_session_updated', 'session', input.id, {
      schoolId,
      academicYear: input.academic_year,
      term: input.term,
    })

    revalidatePath('/school-admin/academic-sessions')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in updateAcademicSession:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

/**
 * Set a session as current (and unset others atomically via RPC)
 */
export async function setCurrentSession(sessionId: string) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    // Verify ownership
    const { data: session } = await supabase
      .from('academic_sessions')
      .select('id, school_id, is_current, academic_year, term')
      .eq('id', sessionId)
      .single()

    const typedSession = session as (Pick<AcademicSession, 'id' | 'school_id' | 'academic_year' | 'term'> & { is_current: boolean }) | null

    if (!typedSession || typedSession.school_id !== schoolId) {
      return { success: false, error: 'Session not found' }
    }

    // If already current, no need to update
    if (typedSession.is_current) {
      return { success: true }
    }

    const { error: rpcError } = await (supabase as any).rpc('set_current_academic_session', {
      p_school_id: schoolId,
      p_session_id: sessionId,
    })

    if (rpcError) {
      console.error('Error switching current session:', rpcError)
      return { success: false, error: `Failed to set current session: ${rpcError.message}` }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'academic_session_activated', 'session', sessionId, {
      schoolId,
      academicYear: typedSession.academic_year,
      term: typedSession.term,
    })

    revalidatePath('/school-admin/academic-sessions')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in setCurrentSession:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

/**
 * Delete an academic session (only if no dependent academic records exist)
 */
export async function deleteAcademicSession(sessionId: string) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    // Verify ownership
    const { data: session } = await supabase
      .from('academic_sessions')
      .select('id, school_id, is_current, academic_year, term')
      .eq('id', sessionId)
      .single()

    const typedSession = session as Pick<AcademicSession, 'id' | 'school_id' | 'is_current' | 'academic_year' | 'term'> | null

    if (!typedSession || typedSession.school_id !== schoolId) {
      return { success: false, error: 'Session not found' }
    }

    // Prevent deletion of current session
    if (typedSession.is_current) {
      return { success: false, error: 'Cannot delete the current active session' }
    }

    // Guard against cascading deletion of historical academic data
    const [{ count: scoreCount }, { count: attendanceCount }, { count: remarkCount }] = await Promise.all([
      adminSupabase.from('scores').select('id', { count: 'exact', head: true }).eq('session_id', sessionId),
      adminSupabase.from('attendance').select('id', { count: 'exact', head: true }).eq('session_id', sessionId),
      adminSupabase.from('class_teacher_remarks').select('id', { count: 'exact', head: true }).eq('session_id', sessionId),
    ])

    if ((scoreCount || 0) > 0 || (attendanceCount || 0) > 0 || (remarkCount || 0) > 0) {
      return {
        success: false,
        error: 'Cannot delete a session that already has recorded scores, attendance, or remarks.',
      }
    }

    const { error } = await supabase
      .from('academic_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('school_id', schoolId)

    if (error) {
      console.error('Error deleting academic session:', error)
      return { success: false, error: 'Failed to delete academic session' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'academic_session_deleted', 'session', sessionId, {
      schoolId,
      academicYear: typedSession.academic_year,
      term: typedSession.term,
    })

    revalidatePath('/school-admin/academic-sessions')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in deleteAcademicSession:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}
