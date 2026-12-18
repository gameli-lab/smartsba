import { requireTeacher } from '@/lib/auth-guards'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { saveAttendance } from './actions'

const saveAttendanceAction = async (formData: FormData) => {
  'use server'
  await saveAttendance(formData)
}

interface ClassRow {
  id: string
  name: string
  level: number | null
  stream: string | null
}

interface SessionRow {
  id: string
  academic_year: string
  term: number
  is_current: boolean
}

interface StudentRow {
  id: string
  admission_number: string
  user_profile: {
    full_name: string
  }
}

interface AttendanceRow {
  student_id: string
  present_days: number
  total_days: number
  percentage: number
}

function classLabel(klass: ClassRow) {
  return `${klass.name}${klass.level ? ` • Level ${klass.level}` : ''}${klass.stream ? ` • ${klass.stream}` : ''}`
}

export default async function TeacherAttendancePage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const supabase = createAdminSupabaseClient()
  const { assignments, effectiveRole, profile, teacher } = await requireTeacher()

  // Get class IDs from teacher_assignments
  const assignmentClassIds = Array.from(new Set(assignments.map((a) => a.class_id).filter(Boolean))) as string[]

  // Also get classes where this teacher is the class teacher (via classes.class_teacher_id)
  let classTeacherClassIds: string[] = []
  if (teacher) {
    const { data: ctClasses } = await supabase
      .from('classes')
      .select('id')
      .eq('class_teacher_id', teacher.id)
    classTeacherClassIds = (ctClasses || []).map((c: { id: string }) => c.id)
  }

  // Merge both sets of class IDs
  const classIds = Array.from(new Set([...assignmentClassIds, ...classTeacherClassIds]))

  if (classIds.length === 0) {
    return (
      <div className="space-y-6 text-gray-900 dark:text-gray-100">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Attendance</h1>
            <p className="text-sm text-gray-600 dark:text-gray-300">You have no assigned classes yet.</p>
          </div>
          <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300">
            {effectiveRole === 'class_teacher' ? 'Class Teacher' : 'Subject Teacher'}
          </Badge>
        </div>
        <Card>
          <CardContent className="py-10 text-center text-gray-500 dark:text-gray-400">No class assignments yet.</CardContent>
        </Card>
      </div>
    )
  }

  const [{ data: classesData }, { data: sessionRows }] = await Promise.all([
    supabase.from('classes').select('id, name, level, stream').in('id', classIds),
    supabase
      .from('academic_sessions')
      .select('id, academic_year, term, is_current')
      .eq('school_id', profile.school_id)
      .order('start_date', { ascending: false }),
  ])

  const classes = (classesData || []) as ClassRow[]
  const sessions = (sessionRows || []) as SessionRow[]

  const selectedClassId = (typeof searchParams.classId === 'string' && searchParams.classId) || classIds[0]
  const selectedSessionId = (typeof searchParams.sessionId === 'string' && searchParams.sessionId) || sessions[0]?.id

  if (!selectedSessionId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Attendance</CardTitle>
          <CardDescription>No academic session found.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const [{ data: studentRows }, { data: attendanceRows }] = await Promise.all([
    supabase
      .from('students')
      .select('id, admission_number, user_profile:user_profiles!inner(full_name)')
      .eq('class_id', selectedClassId)
      .eq('school_id', profile.school_id),
    supabase
      .from('attendance')
      .select('student_id, present_days, total_days, percentage')
      .eq('session_id', selectedSessionId),
  ])

  const students = (studentRows || []) as StudentRow[]
  const attendanceEntries = (attendanceRows || []) as AttendanceRow[]
  const attendanceMap = new Map<string, AttendanceRow>()
  attendanceEntries.forEach((row) => {
    attendanceMap.set(row.student_id, row)
  })

  return (
    <div className="space-y-8 text-gray-900 dark:text-gray-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Attendance</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">Capture attendance totals per student for report generation.</p>
        </div>
        <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300">
          {effectiveRole === 'class_teacher' ? 'Class Teacher' : 'Subject Teacher'}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Select class and session</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="get" className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Class</label>
              <select name="classId" defaultValue={selectedClassId} className="w-full rounded-md border px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100">
                {classes.map((klass) => (
                  <option key={klass.id} value={klass.id}>
                    {classLabel(klass)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Session / Term</label>
              <select name="sessionId" defaultValue={selectedSessionId} className="w-full rounded-md border px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100">
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.academic_year} • Term {session.term}{session.is_current ? ' (Current)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <Button type="submit" variant="outline" className="w-full">Apply</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Student Attendance Entries</CardTitle>
          <CardDescription>
            Enter cumulative values for the selected term. Percentage is calculated automatically on save.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {students.length === 0 ? (
            <p className="text-sm text-gray-500">No students found for this class.</p>
          ) : (
            <form
              action={saveAttendanceAction}
              className="space-y-4"
              data-autosave-mode="commit"
              data-autosave-key={`attendance-${selectedClassId}-${selectedSessionId}`}
            >
              <input type="hidden" name="classId" value={selectedClassId} />
              <input type="hidden" name="sessionId" value={selectedSessionId} />
              <div className="grid grid-cols-1 gap-3">
                {students.map((student) => {
                  const existing = attendanceMap.get(student.id)
                  return (
                    <div key={student.id} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-gray-900 dark:text-gray-100">{student.user_profile.full_name}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">{student.admission_number}</p>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          Saved: {existing ? `${existing.percentage}%` : 'N/A'}
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
                        <div>
                          <label className="text-xs text-gray-600 dark:text-gray-300">Present Days</label>
                          <Input
                            type="number"
                            min={0}
                            step="1"
                            name={`present_${student.id}`}
                            defaultValue={existing?.present_days ?? ''}
                          />
                        </div>
                        <div>
                          <label className="text-xs text-gray-600 dark:text-gray-300">Total Days</label>
                          <Input
                            type="number"
                            min={0}
                            step="1"
                            name={`total_${student.id}`}
                            defaultValue={existing?.total_days ?? ''}
                          />
                        </div>
                        <div className="md:col-span-2 text-xs text-gray-500 dark:text-gray-400">
                          If present days exceed total days, values are auto-adjusted on save.
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="pt-2">
                <Button type="submit">Save Attendance</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
