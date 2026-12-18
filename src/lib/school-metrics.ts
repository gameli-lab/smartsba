import { createAdminSupabaseClient } from './supabase'

export interface ResultsCompletion {
  studentCount: number
  completedCount: number
  percent: number
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveSession(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  schoolId: string,
  termOrSessionId?: string
): Promise<{ id: string; term: number } | null> {
  if (termOrSessionId && UUID_REGEX.test(termOrSessionId)) {
    const { data } = await admin
      .from('academic_sessions')
      .select('id, term')
      .eq('school_id', schoolId)
      .eq('id', termOrSessionId)
      .maybeSingle()

    if (data) return data as { id: string; term: number }
  }

  const { data: current } = await admin
    .from('academic_sessions')
    .select('id, term')
    .eq('school_id', schoolId)
    .eq('is_current', true)
    .maybeSingle()

  if (current) return current as { id: string; term: number }

  const numericTerm = termOrSessionId ? Number(String(termOrSessionId).replace(/\D/g, '')) : NaN
  if ([1, 2, 3].includes(numericTerm)) {
    const { data: byTerm } = await admin
      .from('academic_sessions')
      .select('id, term')
      .eq('school_id', schoolId)
      .eq('term', numericTerm)
      .limit(1)
      .maybeSingle()

    if (byTerm) return byTerm as { id: string; term: number }
  }

  return null
}

export async function getResultsCompletion(
  schoolId: string,
  termOrSessionId: string,
  classId?: string
): Promise<ResultsCompletion> {
  const admin = createAdminSupabaseClient()

  let studentQuery = admin
    .from('students')
    .select('id, class_id')
    .eq('school_id', schoolId)
    .eq('is_active', true)

  if (classId) {
    studentQuery = studentQuery.eq('class_id', classId)
  }

  const { data: studentRows, error: studentError } = await studentQuery
  if (studentError) throw studentError

  const students = (studentRows || []) as Array<{ id: string; class_id: string | null }>
  const studentCount = students.length
  if (studentCount === 0) {
    return { studentCount: 0, completedCount: 0, percent: 0 }
  }

  const session = await resolveSession(admin, schoolId, termOrSessionId)
  if (!session) {
    return { studentCount, completedCount: 0, percent: 0 }
  }

  // Count enabled class subjects per class; fall back to school-level active subjects when class_subjects is unpopulated
  let classSubjectsQuery = admin
    .from('class_subjects')
    .select('class_id, subject_id')
    .eq('school_id', schoolId)
    .eq('is_enabled', true)

  if (classId) {
    classSubjectsQuery = classSubjectsQuery.eq('class_id', classId)
  }

  const [{ data: classSubjectRows }, { count: activeSubjectsCount }, { data: scoreRows, error: scoreError }] =
    await Promise.all([
      classSubjectsQuery,
      admin
        .from('subjects')
        .select('id', { count: 'exact', head: true })
        .eq('school_id', schoolId)
        .or('is_active.eq.true,is_active.is.null'),
      admin
        .from('scores')
        .select('student_id, subject_id, ca_score, exam_score, total_score')
        .eq('session_id', session.id)
        .in(
          'student_id',
          students.map((s) => s.id)
        ),
    ])

  if (scoreError) throw scoreError

  const expectedByClass = new Map<string, number>()
  ;((classSubjectRows || []) as Array<{ class_id: string; subject_id: string }>).forEach((row) => {
    expectedByClass.set(row.class_id, (expectedByClass.get(row.class_id) || 0) + 1)
  })

  const fallbackSubjectCount = Number(activeSubjectsCount || 0)
  const perStudentSubjects = new Map<string, Set<string>>()

  ;((scoreRows || []) as Array<{
    student_id: string
    subject_id: string
    ca_score?: number | null
    exam_score?: number | null
    total_score?: number | null
  }>).forEach((row) => {
    if (!row?.student_id || !row?.subject_id) return
    const hasValue = row.ca_score !== null || row.exam_score !== null || row.total_score !== null
    if (!hasValue) return
    if (!perStudentSubjects.has(row.student_id)) {
      perStudentSubjects.set(row.student_id, new Set())
    }
    perStudentSubjects.get(row.student_id)!.add(row.subject_id)
  })

  let completedCount = 0
  for (const student of students) {
    const expected = student.class_id
      ? expectedByClass.get(student.class_id) ?? fallbackSubjectCount
      : fallbackSubjectCount
    if (expected <= 0) continue
    const enteredCount = perStudentSubjects.get(student.id)?.size ?? 0
    if (enteredCount >= expected) {
      completedCount += 1
    }
  }

  const percent = Math.round((completedCount / studentCount) * 100)
  return { studentCount, completedCount, percent }
}

export async function getPendingPromotionsCount(
  schoolId: string,
  termOrSessionId: string
): Promise<number> {
  const admin = createAdminSupabaseClient()
  const session = await resolveSession(admin, schoolId, termOrSessionId)

  if (!session || session.term !== 3) {
    return 0
  }

  const { data: studentRows, error: studentError } = await admin
    .from('students')
    .select('id')
    .eq('school_id', schoolId)
    .eq('is_active', true)

  if (studentError) throw studentError
  const studentIds = ((studentRows || []) as Array<{ id: string }>).map((s) => s.id)
  if (studentIds.length === 0) return 0

  const { data: remarkRows, error: remarkError } = await admin
    .from('class_teacher_remarks')
    .select('student_id, promotion_status')
    .eq('session_id', session.id)
    .in('student_id', studentIds)

  if (remarkError) throw remarkError

  const decidedStudents = new Set<string>()
  ;((remarkRows || []) as Array<{ student_id: string; promotion_status: string | null }>).forEach((r) => {
    if (r.promotion_status && r.promotion_status !== 'pending') {
      decidedStudents.add(r.student_id)
    }
  })

  return Math.max(studentIds.length - decidedStudents.size, 0)
}
