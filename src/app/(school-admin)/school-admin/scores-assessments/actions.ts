'use server'

import { revalidatePath } from 'next/cache'
import ExcelJS from 'exceljs'
import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { logAssumptionAwareAudit } from '@/lib/audit'
import { calculateGrade } from '@/lib/utils'

interface ScoreInput {
  student_id: string
  subject_id: string
  session_id: string
  ca_score?: number
  exam_score?: number
  subject_remark?: string
}

interface UpdateScoreInput extends Partial<ScoreInput> {
  id: string
}

interface ImportFailure {
  row: number
  reason: string
}

interface ImportResult {
  imported: number
  failed: ImportFailure[]
}

interface ScoreWeights {
  caWeight: number
  examWeight: number
}

function normalizeScore(value: unknown, maxScore: number): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const num = Number(value)
  if (Number.isNaN(num) || num < 0 || num > maxScore) return undefined
  return num
}

function normalizeString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  const text = String(value).trim()
  return text.length ? text : undefined
}

async function getSchoolScoreWeights(
  client: Awaited<ReturnType<typeof requireSchoolAdminContext>>['adminSupabase'],
  schoolId: string
): Promise<ScoreWeights> {
  const { data } = await client
    .from('school_settings')
    .select('ca_weight, exam_weight')
    .eq('school_id', schoolId)
    .maybeSingle()

  const row = data as { ca_weight?: number; exam_weight?: number } | null
  const caWeight = typeof row?.ca_weight === 'number' ? row.ca_weight : 40
  const examWeight = typeof row?.exam_weight === 'number' ? row.exam_weight : 60
  return { caWeight, examWeight }
}

async function isClassResultsLocked(
  client: Awaited<ReturnType<typeof requireSchoolAdminContext>>['adminSupabase'],
  schoolId: string,
  sessionId: string,
  classId: string | null | undefined
): Promise<string | null> {
  if (!classId) return null
  const { data } = await client
    .from('results_publication_status')
    .select('status')
    .eq('school_id', schoolId)
    .eq('session_id', sessionId)
    .eq('class_id', classId)
    .maybeSingle()

  const status = (data as { status?: string } | null)?.status
  if (status === 'locked' || status === 'published') {
    return `Results for this class are ${status} and cannot be modified.`
  }
  return null
}

async function buildTemplateWorkbook(weights: ScoreWeights) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Scores')

  sheet.columns = [
    { header: 'Student Admission*', key: 'student_admission', width: 20 },
    { header: 'Subject Name*', key: 'subject_name', width: 25 },
    { header: `CA Score (0-${weights.caWeight})`, key: 'ca_score', width: 15 },
    { header: `Exam Score (0-${weights.examWeight})`, key: 'exam_score', width: 15 },
    { header: 'Remark', key: 'subject_remark', width: 30 },
  ]

  sheet.addRow({
    student_admission: 'ADM-001',
    subject_name: 'Mathematics',
    ca_score: Math.min(35, weights.caWeight),
    exam_score: Math.min(55, weights.examWeight),
    subject_remark: 'Excellent performance',
  })

  sheet.getRow(1).font = { bold: true }
  sheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' }

  return workbook
}

export async function getScoresTemplate() {
  const { schoolId, adminSupabase } = await requireSchoolAdminContext()
  const weights = await getSchoolScoreWeights(adminSupabase, schoolId)
  const workbook = await buildTemplateWorkbook(weights)
  const buffer = await workbook.xlsx.writeBuffer()
  const base64 = Buffer.from(buffer).toString('base64')
  return { success: true, filename: 'scores_template.xlsx', base64 }
}

export async function createScore(input: ScoreInput) {
  try {
    const { actorUser, profile, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!input.student_id || !input.subject_id || !input.session_id) {
      return { success: false, error: 'Student, subject, and session are required' }
    }

    const weights = await getSchoolScoreWeights(adminSupabase, schoolId)
    if (input.ca_score !== undefined && (Number.isNaN(input.ca_score) || input.ca_score < 0 || input.ca_score > weights.caWeight)) {
      return { success: false, error: `CA score must be between 0 and ${weights.caWeight}` }
    }
    if (input.exam_score !== undefined && (Number.isNaN(input.exam_score) || input.exam_score < 0 || input.exam_score > weights.examWeight)) {
      return { success: false, error: `Exam score must be between 0 and ${weights.examWeight}` }
    }

    // Verify student belongs to school
    const { data: studentRow } = await supabase
      .from('students')
      .select('id, school_id, class_id')
      .eq('id', input.student_id)
      .single()

    const student = studentRow as { id: string; school_id: string; class_id: string | null } | null
    if (!student || student.school_id !== schoolId) {
      return { success: false, error: 'Student not found' }
    }

    const lockError = await isClassResultsLocked(adminSupabase, schoolId, input.session_id, student.class_id)
    if (lockError) {
      return { success: false, error: lockError }
    }

    // Verify subject belongs to school
    const { data: subjectRow } = await supabase
      .from('subjects')
      .select('id, school_id')
      .eq('id', input.subject_id)
      .single()

    const subject = subjectRow as { id: string; school_id: string } | null
    if (!subject || subject.school_id !== schoolId) {
      return { success: false, error: 'Subject not found' }
    }

    // Verify session belongs to school
    const { data: sessionRow } = await supabase
      .from('academic_sessions')
      .select('id, school_id')
      .eq('id', input.session_id)
      .single()

    const session = sessionRow as { id: string; school_id: string } | null
    if (!session || session.school_id !== schoolId) {
      return { success: false, error: 'Session not found' }
    }

    // Check for duplicate score (student, subject, session)
    const { data: existing } = await supabase
      .from('scores')
      .select('id')
      .eq('student_id', input.student_id)
      .eq('subject_id', input.subject_id)
      .eq('session_id', input.session_id)
      .maybeSingle()

    if (existing) {
      return { success: false, error: 'Score already exists for this student/subject/session combination' }
    }

    const caVal = input.ca_score ?? null
    const examVal = input.exam_score ?? null
    const hasScore = caVal !== null || examVal !== null
    const computedTotal = (caVal ?? 0) + (examVal ?? 0)
    const grade = hasScore ? calculateGrade(computedTotal) : null

    // Note: total_score is GENERATED ALWAYS AS (COALESCE(ca_score, 0) + COALESCE(exam_score, 0)) STORED
    const { data: inserted, error } = await (supabase as any)
      .from('scores')
      .insert({
        student_id: input.student_id,
        subject_id: input.subject_id,
        session_id: input.session_id,
        ca_score: caVal,
        exam_score: examVal,
        grade,
        subject_remark: input.subject_remark || null,
        entered_by: profile.id,
      })
      .select('id')
      .single()

    if (error) {
      console.error('Error creating score:', error)
      return { success: false, error: 'Failed to create score' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'score_created', 'score', inserted?.id, {
      schoolId,
      studentId: input.student_id,
      subjectId: input.subject_id,
      sessionId: input.session_id,
    })

    revalidatePath('/school-admin/scores-assessments')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in createScore:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function updateScore(input: UpdateScoreInput) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!input.id) return { success: false, error: 'Score ID is required' }

    const weights = await getSchoolScoreWeights(adminSupabase, schoolId)
    if (input.ca_score !== undefined && (Number.isNaN(input.ca_score) || input.ca_score < 0 || input.ca_score > weights.caWeight)) {
      return { success: false, error: `CA score must be between 0 and ${weights.caWeight}` }
    }
    if (input.exam_score !== undefined && (Number.isNaN(input.exam_score) || input.exam_score < 0 || input.exam_score > weights.examWeight)) {
      return { success: false, error: `Exam score must be between 0 and ${weights.examWeight}` }
    }

    const { data: scoreRow } = await supabase
      .from('scores')
      .select('id, student_id, session_id, ca_score, exam_score')
      .eq('id', input.id)
      .single()

    const score = scoreRow as {
      id: string
      student_id: string
      session_id: string
      ca_score: number | null
      exam_score: number | null
    } | null
    if (!score) return { success: false, error: 'Score not found' }

    // Verify student ownership
    const { data: studentRow } = await supabase
      .from('students')
      .select('id, school_id, class_id')
      .eq('id', score.student_id)
      .single()

    const student = studentRow as { id: string; school_id: string; class_id: string | null } | null
    if (!student || student.school_id !== schoolId) {
      return { success: false, error: 'Student not found' }
    }

    const lockError = await isClassResultsLocked(adminSupabase, schoolId, score.session_id, student.class_id)
    if (lockError) {
      return { success: false, error: lockError }
    }

    const nextCa = input.ca_score !== undefined ? input.ca_score : score.ca_score
    const nextExam = input.exam_score !== undefined ? input.exam_score : score.exam_score
    const hasScore = nextCa !== null || nextExam !== null
    const computedTotal = (nextCa ?? 0) + (nextExam ?? 0)
    const grade = hasScore ? calculateGrade(computedTotal) : null

    const { error } = await (supabase as any)
      .from('scores')
      .update({
        ...(input.ca_score !== undefined && { ca_score: input.ca_score }),
        ...(input.exam_score !== undefined && { exam_score: input.exam_score }),
        grade,
        ...(input.subject_remark !== undefined && { subject_remark: input.subject_remark || null }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)

    if (error) {
      console.error('Error updating score:', error)
      return { success: false, error: 'Failed to update score' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'score_updated', 'score', input.id, {
      schoolId,
      studentId: score.student_id,
      sessionId: score.session_id,
    })

    revalidatePath('/school-admin/scores-assessments')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in updateScore:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function deleteScore(id: string) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    if (!id) return { success: false, error: 'Score ID is required' }

    const { data: scoreRow } = await supabase
      .from('scores')
      .select('id, student_id, session_id')
      .eq('id', id)
      .single()

    const score = scoreRow as { id: string; student_id: string; session_id: string } | null
    if (!score) return { success: false, error: 'Score not found' }

    const { data: studentRow } = await supabase
      .from('students')
      .select('id, school_id, class_id')
      .eq('id', score.student_id)
      .single()

    const student = studentRow as { id: string; school_id: string; class_id: string | null } | null
    if (!student || student.school_id !== schoolId) {
      return { success: false, error: 'Student not found' }
    }

    const lockError = await isClassResultsLocked(adminSupabase, schoolId, score.session_id, student.class_id)
    if (lockError) {
      return { success: false, error: lockError }
    }

    const { error } = await supabase.from('scores').delete().eq('id', id)

    if (error) {
      console.error('Error deleting score:', error)
      return { success: false, error: 'Failed to delete score' }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'score_deleted', 'score', id, {
      schoolId,
      studentId: score.student_id,
      sessionId: score.session_id,
    })

    revalidatePath('/school-admin/scores-assessments')
    revalidatePath('/school-admin')
    return { success: true }
  } catch (error) {
    console.error('Error in deleteScore:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function importScores(formData: FormData, sessionId: string): Promise<{ success: boolean; result?: ImportResult; error?: string }> {
  try {
    const { actorUser, profile, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    const file = formData.get('file') as File | null
    if (!file) return { success: false, error: 'Please select an Excel file to import' }
    if (file.size > 5 * 1024 * 1024) return { success: false, error: 'File size exceeds 5MB limit' }

    const allowedTypes = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel']
    if (!allowedTypes.includes(file.type)) return { success: false, error: 'Only Excel .xlsx files are supported' }

    // Verify session belongs to school
    const { data: sessionRow } = await supabase
      .from('academic_sessions')
      .select('id, school_id')
      .eq('id', sessionId)
      .single()

    const session = sessionRow as { id: string; school_id: string } | null
    if (!session || session.school_id !== schoolId) {
      return { success: false, error: 'Session not found' }
    }

    const weights = await getSchoolScoreWeights(adminSupabase, schoolId)

    const arrayBuffer = await file.arrayBuffer()
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(arrayBuffer)
    const sheet = workbook.worksheets[0]
    if (!sheet) return { success: false, error: 'Excel file is empty or invalid' }

    // Fetch students, subjects, and locked classes in parallel
    const [{ data: studentsData }, { data: subjectsData }, { data: lockRows }] = await Promise.all([
      supabase
        .from('students')
        .select('id, admission_number, class_id, school_id')
        .eq('school_id', schoolId),
      supabase
        .from('subjects')
        .select('id, name, school_id')
        .eq('school_id', schoolId),
      adminSupabase
        .from('results_publication_status')
        .select('class_id, status')
        .eq('school_id', schoolId)
        .eq('session_id', sessionId),
    ])

    const studentMap = new Map<string, { id: string; class_id: string | null }>()
    ;(studentsData || []).forEach((s: { id: string; admission_number: string; class_id: string | null }) => {
      studentMap.set(s.admission_number.trim().toLowerCase(), { id: s.id, class_id: s.class_id })
    })

    const subjectMap = new Map<string, string>()
    ;(subjectsData || []).forEach((s: { id: string; name: string }) => {
      subjectMap.set(s.name.trim().toLowerCase(), s.id)
    })

    const lockedClasses = new Map<string, string>()
    ;((lockRows || []) as Array<{ class_id: string; status: string }>).forEach((r) => {
      if (r.status === 'locked' || r.status === 'published') {
        lockedClasses.set(r.class_id, r.status)
      }
    })

    const failures: ImportFailure[] = []
    let successCount = 0

    for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
      const row = sheet.getRow(rowIndex)
      const studentAdmission = normalizeString(row.getCell(1).value)
      const subjectName = normalizeString(row.getCell(2).value)
      const rawCa = row.getCell(3).value
      const rawExam = row.getCell(4).value
      const caScore = normalizeScore(rawCa, weights.caWeight)
      const examScore = normalizeScore(rawExam, weights.examWeight)
      const remark = normalizeString(row.getCell(5).value)

      if (!studentAdmission && !subjectName) continue

      if (!studentAdmission || !subjectName) {
        failures.push({ row: rowIndex, reason: 'Missing student admission or subject name' })
        continue
      }

      if (rawCa !== null && rawCa !== undefined && rawCa !== '' && caScore === undefined) {
        failures.push({ row: rowIndex, reason: `CA score must be between 0 and ${weights.caWeight}` })
        continue
      }

      if (rawExam !== null && rawExam !== undefined && rawExam !== '' && examScore === undefined) {
        failures.push({ row: rowIndex, reason: `Exam score must be between 0 and ${weights.examWeight}` })
        continue
      }

      const studentInfo = studentMap.get(studentAdmission.trim().toLowerCase())
      if (!studentInfo) {
        failures.push({ row: rowIndex, reason: `Student not found: ${studentAdmission}` })
        continue
      }

      if (studentInfo.class_id && lockedClasses.has(studentInfo.class_id)) {
        failures.push({ row: rowIndex, reason: `Class results are ${lockedClasses.get(studentInfo.class_id)}` })
        continue
      }

      const subjectId = subjectMap.get(subjectName.trim().toLowerCase())
      if (!subjectId) {
        failures.push({ row: rowIndex, reason: `Subject not found: ${subjectName}` })
        continue
      }

      // Check for existing score
      const { data: existing } = await supabase
        .from('scores')
        .select('id')
        .eq('student_id', studentInfo.id)
        .eq('subject_id', subjectId)
        .eq('session_id', sessionId)
        .maybeSingle()

      if (existing) {
        failures.push({ row: rowIndex, reason: 'Score already exists for this student/subject/session' })
        continue
      }

      const hasScore = caScore !== undefined || examScore !== undefined
      const computedTotal = (caScore ?? 0) + (examScore ?? 0)
      const grade = hasScore ? calculateGrade(computedTotal) : null

      const { error } = await (supabase as any)
        .from('scores')
        .insert({
          student_id: studentInfo.id,
          subject_id: subjectId,
          session_id: sessionId,
          ca_score: caScore ?? null,
          exam_score: examScore ?? null,
          grade,
          subject_remark: remark || null,
          entered_by: profile.id,
        })

      if (error) {
        failures.push({ row: rowIndex, reason: error.message })
        continue
      }

      successCount += 1
    }

    if (successCount > 0) {
      await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'scores_bulk_imported', 'score', undefined, {
        schoolId,
        sessionId,
        importedCount: successCount,
        failedCount: failures.length,
      })

      revalidatePath('/school-admin/scores-assessments')
      revalidatePath('/school-admin')
    }

    return { success: true, result: { imported: successCount, failed: failures } }
  } catch (error) {
    console.error('Error in importScores:', error)
    return { success: false, error: 'Failed to import scores' }
  }
}
