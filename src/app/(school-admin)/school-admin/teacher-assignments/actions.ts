'use server'

import { revalidatePath } from 'next/cache'
import ExcelJS, { type DataValidation } from 'exceljs'
import { requireSchoolAdmin } from '@/lib/auth-guards'
import { createAdminSupabaseClient } from '@/lib/supabase'

interface CreateAssignmentInput {
  class_id: string
  subject_id: string
  teacher_id: string
  academic_year?: string
}

interface UpdateAssignmentInput {
  id: string
  teacher_id?: string
  academic_year?: string
}

interface AssignmentImportFailure {
  row: number
  reason: string
}

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    const cell = value as { text?: unknown; richText?: Array<{ text?: unknown }> }
    if (typeof cell.text === 'string') return cell.text.trim()
    if (Array.isArray(cell.richText)) return cell.richText.map((part) => String(part.text ?? '')).join('').trim()
  }
  return String(value).trim()
}

function normalizeImportKey(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}

function formatAssignmentClassLabel(cls: { name: string; level: number; stream?: string | null }): string {
  return `${cls.name} (Level ${cls.level}${cls.stream ? ` - ${cls.stream}` : ''})`
}

function formatAssignmentSubjectLabel(subject: { name: string; code?: string | null; level_group?: string | null }): string {
  const qualifier = subject.code || subject.level_group || 'General'
  return `${subject.name} (${qualifier})`
}

function normalizeHeader(value: unknown): string {
  return normalizeImportKey(normalizeCell(value).replace(/\*/g, '').replace(/[^a-z0-9 ]/gi, ' '))
}

function normalizeAcademicYear(value: string): string | null {
  if (!value) return currentAcademicYear()
  const match = value.trim().match(/^(\d{4})\s*[-/]\s*(\d{4})$/)
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return null
  return `${match[1]}-${match[2]}`
}

function currentAcademicYear() {
  const now = new Date()
  const year = now.getFullYear()
  return `${year}-${year + 1}`
}

async function ensureSameSchool<T extends { school_id: string }>(entity: T | null, schoolId: string, notFoundMessage: string) {
  if (!entity || entity.school_id !== schoolId) {
    return { error: notFoundMessage }
  }
  return null
}

export async function createAssignment(input: CreateAssignmentInput) {
  try {
    const { profile } = await requireSchoolAdmin()
    const schoolId = profile.school_id
    const supabase = createAdminSupabaseClient()

    if (!input.class_id || !input.subject_id || !input.teacher_id) {
      return { success: false, error: 'Class, subject, and teacher are required' }
    }

    const academicYear = normalizeAcademicYear(input.academic_year?.trim() || '')
    if (!academicYear) {
      return { success: false, error: 'Academic year must use consecutive years, for example 2026-2027' }
    }

    // Verify class
    const { data: klass } = await supabase
      .from('classes')
      .select('id, school_id, level')
      .eq('id', input.class_id)
      .single()

    const classCheck = await ensureSameSchool(klass, schoolId, 'Class not found')
    if (classCheck) return { success: false, error: classCheck.error }

    // Verify subject
    const { data: subject } = await supabase
      .from('subjects')
      .select('id, school_id, name, level_group')
      .eq('id', input.subject_id)
      .single()

    const subjectCheck = await ensureSameSchool(subject, schoolId, 'Subject not found')
    if (subjectCheck) return { success: false, error: subjectCheck.error }

    const classLevel = (klass as { level?: number } | null)?.level
    const subjectName = ((subject as { name?: string } | null)?.name || '').trim().toLowerCase()

    if (subjectName === 'science' && (typeof classLevel !== 'number' || classLevel < 4 || classLevel > 6)) {
      return { success: false, error: 'Science can only be assigned to Basic 4-6 classes' }
    }

    const { data: classSubjectLink } = await supabase
      .from('class_subjects')
      .select('is_enabled')
      .eq('class_id', input.class_id)
      .eq('subject_id', input.subject_id)
      .maybeSingle()

    if (classSubjectLink && classSubjectLink.is_enabled === false) {
      return { success: false, error: 'Subject is disabled for this class' }
    }

    // Verify teacher
    const { data: teacherRow } = await supabase
      .from('teachers')
      .select('id, school_id, is_active')
      .eq('id', input.teacher_id)
      .single()

    const teacher = teacherRow as { id: string; school_id: string; is_active: boolean } | null

    const teacherCheck = await ensureSameSchool(teacher, schoolId, 'Teacher not found')
    if (teacherCheck) return { success: false, error: teacherCheck.error }

    if (!teacher?.is_active) {
      return { success: false, error: 'Teacher must be active to assign' }
    }

    // A class can have many subject assignments in an academic year. Only the
    // same class + subject + year tuple is a duplicate.
    const { data: existing, error: lookupError } = await supabase
      .from('teacher_assignments')
      .select('id')
      .eq('class_id', input.class_id)
      .eq('subject_id', input.subject_id)
      .eq('academic_year', academicYear)
      .maybeSingle()

    if (lookupError) {
      console.error('Error checking for an existing subject assignment:', lookupError)
      return { success: false, error: 'Unable to check whether this subject is already assigned' }
    }

    if (existing) {
      return { success: false, error: `This subject already has a teacher for ${academicYear}` }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('teacher_assignments')
      .insert({
        class_id: input.class_id,
        subject_id: input.subject_id,
        teacher_id: input.teacher_id,
        is_class_teacher: false,
        academic_year: academicYear,
      })

    if (error) {
      console.error('Error creating assignment:', error)
      if (error.code === '23505' && error.message.includes('unique_class_teacher_per_class')) {
        return {
          success: false,
          error: 'The database has an outdated teacher-assignment constraint. Apply migration 047_teacher_assignments_per_class_subject_year.sql, then try again.',
        }
      }
      if (error.code === '23505') {
        return { success: false, error: `This class already has a teacher assigned to this subject for ${academicYear}` }
      }
      return { success: false, error: 'Failed to create assignment' }
    }

    try {
      revalidatePath('/school-admin/teacher-assignments')
    } catch (e) {
      console.error('Revalidation error:', e)
    }
    return { success: true }
  } catch (error) {
    console.error('Error in createAssignment:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function getTeacherAssignmentsTemplate() {
  try {
    const { profile } = await requireSchoolAdmin()
    const supabase = createAdminSupabaseClient()
    const [{ data: classes, error: classesError }, { data: subjects, error: subjectsError }, { data: teachers, error: teachersError }] = await Promise.all([
      supabase.from('classes').select('id, name, level, stream').eq('school_id', profile.school_id).order('level'),
      supabase.from('subjects').select('id, name, code, level_group').eq('school_id', profile.school_id).order('name'),
      supabase.from('teachers').select('id, staff_id, is_active').eq('school_id', profile.school_id).eq('is_active', true).order('staff_id'),
    ])

    if (classesError || subjectsError || teachersError) {
      console.error('Unable to load teacher-assignment template options:', classesError || subjectsError || teachersError)
      return { success: false, error: 'Unable to load this school’s assignment options' }
    }

    const classOptions = (classes || []).map(formatAssignmentClassLabel)
    const subjectOptions = (subjects || []).map(formatAssignmentSubjectLabel)
    const teacherOptions = (teachers || []).map((teacher) => teacher.staff_id)

    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Assignments')
    sheet.columns = [
      { header: 'Class Name*', key: 'class_name', width: 38 },
      { header: 'Subject*', key: 'subject', width: 38 },
      { header: 'Teacher Staff ID*', key: 'teacher_staff_id', width: 24 },
      { header: 'Academic Year', key: 'academic_year', width: 20 },
    ]
    sheet.getRow(1).font = { bold: true }
    sheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' }

    const instructions = workbook.addWorksheet('Instructions')
    instructions.addRows([
      ['Teacher subject-assignment import'],
      ['Required columns: Class Name, Subject, Teacher Staff ID. Academic Year is optional and defaults to the current academic year.'],
      ['Enter one subject-teacher assignment per row. A class can have multiple different subjects in the same year.'],
      ['Choose class, subject, and staff ID values from the dropdowns or copy them exactly from the reference sheets.'],
      ['A class/subject pair can only have one teacher in an academic year. Duplicate rows are reported and skipped.'],
      ['Only active teachers and classes/subjects belonging to this school can be assigned.'],
      ['Rows are processed independently; successful rows are kept when other rows fail.'],
    ])
    instructions.getColumn(1).width = 120
    instructions.getRow(1).font = { bold: true, size: 14 }

    const addOptionsSheet = (name: string, header: string, values: string[], rangeName: string) => {
      const optionsSheet = workbook.addWorksheet(name)
      optionsSheet.columns = [{ header, key: 'value', width: 52 }]
      optionsSheet.getRow(1).font = { bold: true }
      optionsSheet.addRows(values.map((value) => ({ value })))
      if (values.length) {
        workbook.definedNames.add(`'${name}'!$A$2:$A$${values.length + 1}`, rangeName)
      }
    }

    addOptionsSheet('Available Classes', 'Class Name', classOptions, 'AssignmentClasses')
    addOptionsSheet('Available Subjects', 'Subject', subjectOptions, 'AssignmentSubjects')
    addOptionsSheet('Available Teachers', 'Active Teacher Staff ID', teacherOptions, 'AssignmentTeachers')

    const validations: Array<[number, string, string]> = [
      [1, 'AssignmentClasses', 'Choose a class from Available Classes.'],
      [2, 'AssignmentSubjects', 'Choose a subject from Available Subjects.'],
      [3, 'AssignmentTeachers', 'Choose an active teacher staff ID from Available Teachers.'],
    ]
    for (const [column, rangeName, message] of validations) {
      if ((column === 1 && !classOptions.length) || (column === 2 && !subjectOptions.length) || (column === 3 && !teacherOptions.length)) continue
      const validation: DataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: [rangeName],
        showErrorMessage: true,
        errorTitle: 'Choose a listed value',
        error: message,
      }
      for (let row = 2; row <= 1001; row += 1) sheet.getCell(row, column).dataValidation = validation
    }

    const buffer = await workbook.xlsx.writeBuffer()
    return {
      success: true,
      filename: 'teacher_subject_assignments_template.xlsx',
      base64: Buffer.from(buffer).toString('base64'),
    }
  } catch (error) {
    console.error('Unable to create teacher-assignment template:', error)
    return { success: false, error: 'Failed to create the assignment template' }
  }
}

export async function importTeacherAssignments(formData: FormData): Promise<{
  success: boolean
  result?: { imported: number; failed: AssignmentImportFailure[] }
  error?: string
}> {
  try {
    const { profile } = await requireSchoolAdmin()
    const schoolId = profile.school_id
    const supabase = createAdminSupabaseClient()
    const file = formData.get('file')

    if (!(file instanceof File)) return { success: false, error: 'Please choose an Excel file' }
    if (file.size > 5 * 1024 * 1024) return { success: false, error: 'File size exceeds the 5 MB limit' }
    if (!file.name.toLowerCase().endsWith('.xlsx')) return { success: false, error: 'Only .xlsx Excel files are supported' }

    const workbook = new ExcelJS.Workbook()
    const buffer = Buffer.from(new Uint8Array(await file.arrayBuffer()))
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0])
    const sheet = workbook.getWorksheet('Assignments') || workbook.worksheets[0]
    if (!sheet || sheet.rowCount < 2) return { success: false, error: 'The workbook has no assignment rows' }
    if (sheet.rowCount > 1001) return { success: false, error: 'The template supports up to 1,000 assignment rows per upload' }

    const headers = new Map<string, number>()
    sheet.getRow(1).eachCell((cell, column) => headers.set(normalizeHeader(cell.value), column))
    const findHeader = (...names: string[]) => names.map(normalizeHeader).map((name) => headers.get(name)).find(Boolean)
    const classColumn = findHeader('Class Name', 'Class')
    const subjectColumn = findHeader('Subject', 'Subject Name')
    const teacherColumn = findHeader('Teacher Staff ID', 'Staff ID')
    const yearColumn = findHeader('Academic Year')
    if (!classColumn || !subjectColumn || !teacherColumn) {
      return { success: false, error: 'Required headers are Class Name, Subject, and Teacher Staff ID' }
    }

    const [{ data: classes, error: classesError }, { data: subjects, error: subjectsError }, { data: teachers, error: teachersError }] = await Promise.all([
      supabase.from('classes').select('id, school_id, name, level, stream').eq('school_id', schoolId),
      supabase.from('subjects').select('id, school_id, name, code, level_group').eq('school_id', schoolId),
      supabase.from('teachers').select('id, school_id, staff_id, is_active').eq('school_id', schoolId),
    ])
    if (classesError || subjectsError || teachersError) {
      console.error('Unable to load teacher-assignment import options:', classesError || subjectsError || teachersError)
      return { success: false, error: 'Unable to load this school’s classes, subjects, and teachers' }
    }

    const classRows = classes || []
    const subjectRows = subjects || []
    const teacherRows = teachers || []
    const classByLabel = new Map(classRows.map((row) => [normalizeImportKey(formatAssignmentClassLabel(row)), row]))
    const classByName = new Map<string, typeof classRows[number] | null>()
    for (const row of classRows) {
      const key = normalizeImportKey(row.name)
      classByName.set(key, classByName.has(key) ? null : row)
    }
    const subjectByLabel = new Map(subjectRows.map((row) => [normalizeImportKey(formatAssignmentSubjectLabel(row)), row]))
    const subjectByCode = new Map<string, typeof subjectRows[number] | null>()
    const subjectByName = new Map<string, typeof subjectRows[number] | null>()
    for (const row of subjectRows) {
      if (row.code) {
        const key = normalizeImportKey(row.code)
        subjectByCode.set(key, subjectByCode.has(key) ? null : row)
      }
      const key = normalizeImportKey(row.name)
      subjectByName.set(key, subjectByName.has(key) ? null : row)
    }
    const teacherByStaffId = new Map(teacherRows.map((row) => [normalizeImportKey(row.staff_id), row]))

    const classIds = classRows.map((row) => row.id)
    const [{ data: currentAssignments, error: assignmentsError }, { data: classSubjectRows, error: classSubjectsError }] = await Promise.all([
      supabase.from('teacher_assignments').select('class_id, subject_id, academic_year').in('class_id', classIds.length ? classIds : ['00000000-0000-0000-0000-000000000000']),
      supabase.from('class_subjects').select('class_id, subject_id, is_enabled').in('class_id', classIds.length ? classIds : ['00000000-0000-0000-0000-000000000000']),
    ])
    if (assignmentsError || classSubjectsError) {
      console.error('Unable to load existing teacher assignments:', assignmentsError || classSubjectsError)
      return { success: false, error: 'Unable to check existing class subject assignments' }
    }

    const assignmentKeys = new Set((currentAssignments || []).map((row) => `${row.class_id}|${row.subject_id}|${row.academic_year}`))
    const classSubjectEnabled = new Map((classSubjectRows || []).map((row) => [`${row.class_id}|${row.subject_id}`, row.is_enabled]))
    const failed: AssignmentImportFailure[] = []
    const seenRows = new Set<string>()
    let imported = 0

    for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
      const row = sheet.getRow(rowIndex)
      const classValue = normalizeCell(row.getCell(classColumn).value)
      const subjectValue = normalizeCell(row.getCell(subjectColumn).value)
      const teacherValue = normalizeCell(row.getCell(teacherColumn).value)
      const academicYear = normalizeAcademicYear(yearColumn ? normalizeCell(row.getCell(yearColumn).value) : '')
      if (!classValue && !subjectValue && !teacherValue && (!yearColumn || !normalizeCell(row.getCell(yearColumn).value))) continue
      if (!classValue || !subjectValue || !teacherValue) {
        failed.push({ row: rowIndex, reason: 'Class Name, Subject, and Teacher Staff ID are required' })
        continue
      }
      if (!academicYear) {
        failed.push({ row: rowIndex, reason: 'Academic Year must use consecutive years, for example 2026-2027' })
        continue
      }

      const normalizedClass = normalizeImportKey(classValue)
      const classRow = classByLabel.get(normalizedClass) || classByName.get(normalizedClass)
      if (!classRow) {
        failed.push({ row: rowIndex, reason: 'Class was not found or its name is ambiguous; use the value from Available Classes' })
        continue
      }

      const normalizedSubject = normalizeImportKey(subjectValue)
      const bracketCode = subjectValue.match(/\(([^()]*)\)\s*$/)?.[1]
      const subjectRow = subjectByLabel.get(normalizedSubject) ||
        (bracketCode ? subjectByCode.get(normalizeImportKey(bracketCode)) : undefined) ||
        subjectByCode.get(normalizedSubject) ||
        subjectByName.get(normalizedSubject)
      if (!subjectRow) {
        failed.push({ row: rowIndex, reason: 'Subject was not found or its name is ambiguous; use the value from Available Subjects' })
        continue
      }

      const teacherRow = teacherByStaffId.get(normalizeImportKey(teacherValue))
      if (!teacherRow || teacherRow.is_active !== true) {
        failed.push({ row: rowIndex, reason: 'Active teacher was not found for this Staff ID' })
        continue
      }
      const subjectName = subjectRow.name.trim().toLowerCase()
      if (subjectName === 'science' && (classRow.level < 4 || classRow.level > 6)) {
        failed.push({ row: rowIndex, reason: 'Science can only be assigned to Basic 4-6 classes' })
        continue
      }
      if (classSubjectEnabled.get(`${classRow.id}|${subjectRow.id}`) === false) {
        failed.push({ row: rowIndex, reason: 'This subject is disabled for the selected class' })
        continue
      }

      const assignmentKey = `${classRow.id}|${subjectRow.id}|${academicYear}`
      if (assignmentKeys.has(assignmentKey) || seenRows.has(assignmentKey)) {
        failed.push({ row: rowIndex, reason: `This class already has a teacher for this subject in ${academicYear}` })
        continue
      }
      seenRows.add(assignmentKey)

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: insertError } = await (supabase as any)
        .from('teacher_assignments')
        .insert({
          class_id: classRow.id,
          subject_id: subjectRow.id,
          teacher_id: teacherRow.id,
          is_class_teacher: false,
          academic_year: academicYear,
        })

      if (insertError) {
        console.error(`Failed assignment import row ${rowIndex}:`, insertError)
        failed.push({
          row: rowIndex,
          reason: insertError.code === '23505' && insertError.message.includes('unique_class_teacher_per_class')
            ? 'The database uses an outdated assignment constraint; apply migration 047_teacher_assignments_per_class_subject_year.sql and retry this row.'
            : insertError.code === '23505'
              ? `This class already has a teacher for this subject in ${academicYear}`
            : 'The assignment could not be saved',
        })
        continue
      }
      assignmentKeys.add(assignmentKey)
      imported += 1
    }

    if (imported > 0) {
      revalidatePath('/school-admin/teacher-assignments')
      revalidatePath('/school-admin/teachers')
      revalidatePath('/teacher')
    }

    return { success: true, result: { imported, failed } }
  } catch (error) {
    console.error('Unable to import teacher subject assignments:', error)
    return { success: false, error: 'Unable to import this assignment workbook' }
  }
}

export async function updateAssignment(input: UpdateAssignmentInput) {
  try {
    const { profile } = await requireSchoolAdmin()
    const schoolId = profile.school_id
    const supabase = createAdminSupabaseClient()

    if (!input.id) return { success: false, error: 'Assignment ID is required' }

    // Fetch assignment with relations to verify ownership
    const { data: assignmentRow } = await supabase
      .from('teacher_assignments')
      .select('id, class_id, subject_id, teacher_id')
      .eq('id', input.id)
      .single()

    const assignment = assignmentRow as { id: string; class_id: string; subject_id: string; teacher_id: string } | null

    if (!assignment) return { success: false, error: 'Assignment not found' }

    // Verify class belongs to school
    const { data: klass } = await supabase
      .from('classes')
      .select('id, school_id')
      .eq('id', assignment.class_id)
      .single()

    const classCheck = await ensureSameSchool(klass, schoolId, 'Class not found')
    if (classCheck) return { success: false, error: classCheck.error }

    // If changing teacher, verify teacher
    if (input.teacher_id) {
      const { data: teacherRow } = await supabase
        .from('teachers')
        .select('id, school_id, is_active')
        .eq('id', input.teacher_id)
        .single()

      const teacher = teacherRow as { id: string; school_id: string; is_active: boolean } | null

      const teacherCheck = await ensureSameSchool(teacher, schoolId, 'Teacher not found')
      if (teacherCheck) return { success: false, error: teacherCheck.error }
      if (!teacher?.is_active) return { success: false, error: 'Teacher must be active to assign' }
    }

    const academicYear = input.academic_year || currentAcademicYear()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('teacher_assignments')
      .update({
        ...(input.teacher_id && { teacher_id: input.teacher_id }),
        academic_year: academicYear,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)

    if (error) {
      console.error('Error updating assignment:', error)
      return { success: false, error: 'Failed to update assignment' }
    }

    try {
      revalidatePath('/school-admin/teacher-assignments')
    } catch (e) {
      console.error('Revalidation error:', e)
    }
    return { success: true }
  } catch (error) {
    console.error('Error in updateAssignment:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function deleteAssignment(id: string) {
  try {
    const { profile } = await requireSchoolAdmin()
    const schoolId = profile.school_id
    const supabase = createAdminSupabaseClient()

    if (!id) return { success: false, error: 'Assignment ID is required' }

    // Fetch assignment and verify class ownership
    const { data: assignmentRow } = await supabase
      .from('teacher_assignments')
      .select('id, class_id')
      .eq('id', id)
      .single()

    const assignment = assignmentRow as { id: string; class_id: string } | null

    if (!assignment) return { success: false, error: 'Assignment not found' }

    const { data: klass } = await supabase
      .from('classes')
      .select('id, school_id')
      .eq('id', assignment.class_id)
      .single()

    const classCheck = await ensureSameSchool(klass, schoolId, 'Class not found')
    if (classCheck) return { success: false, error: classCheck.error }

    const { error } = await supabase
      .from('teacher_assignments')
      .delete()
      .eq('id', id)

    if (error) {
      console.error('Error deleting assignment:', error)
      return { success: false, error: 'Failed to delete assignment' }
    }

    try {
      revalidatePath('/school-admin/teacher-assignments')
    } catch (e) {
      console.error('Revalidation error:', e)
    }
    return { success: true }
  } catch (error) {
    console.error('Error in deleteAssignment:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}

export async function setClassTeacher(classId: string, teacherId: string) {
  try {
    const { profile } = await requireSchoolAdmin()
    const schoolId = profile.school_id
    const supabase = createAdminSupabaseClient()

    if (!classId || !teacherId) return { success: false, error: 'Class and teacher are required' }

    const { data: klass } = await supabase
      .from('classes')
      .select('id, school_id')
      .eq('id', classId)
      .single()

    const classCheck = await ensureSameSchool(klass, schoolId, 'Class not found')
    if (classCheck) return { success: false, error: classCheck.error }

    const { data: teacherRow } = await supabase
      .from('teachers')
      .select('id, school_id, is_active')
      .eq('id', teacherId)
      .single()

    const teacher = teacherRow as { id: string; school_id: string; is_active: boolean } | null

    const teacherCheck = await ensureSameSchool(teacher, schoolId, 'Teacher not found')
    if (teacherCheck) return { success: false, error: teacherCheck.error }
    if (!teacher?.is_active) return { success: false, error: 'Teacher must be active to assign' }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('classes')
      .update({ class_teacher_id: teacherId, updated_at: new Date().toISOString() })
      .eq('id', classId)

    if (error) {
      console.error('Error setting class teacher:', error)
      return { success: false, error: 'Failed to set class teacher' }
    }

    try {
      revalidatePath('/school-admin/teacher-assignments')
    } catch (e) {
      console.error('Revalidation error:', e)
    }
    return { success: true }
  } catch (error) {
    console.error('Error in setClassTeacher:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}
