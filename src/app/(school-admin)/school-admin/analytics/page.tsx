import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { calculateGrade } from '@/lib/utils'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Users, GraduationCap, BookOpen, Calendar, AlertTriangle, TrendingUp } from 'lucide-react'
import { AnalyticsCharts } from './analytics-charts'
import type { AcademicSession } from '@/types'

export default async function SchoolAdminAnalyticsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { schoolId, adminSupabase } = await requireSchoolAdminContext()
  const params = (await searchParams) || {}

  const sevenDaysAgo = new Date()
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6)
  sevenDaysAgo.setHours(0, 0, 0, 0)
  const windowStartIso = sevenDaysAgo.toISOString()

  const [
    { data: studentsData },
    { data: teachersData },
    { data: classesData },
    { count: totalSubjects },
    { data: sessionsData },
  ] = await Promise.all([
    adminSupabase
      .from('students')
      .select('id, class_id, gender, is_active, created_at')
      .eq('school_id', schoolId),
    adminSupabase
      .from('user_profiles')
      .select('id, user_id, created_at')
      .eq('school_id', schoolId)
      .eq('role', 'teacher'),
    adminSupabase
      .from('classes')
      .select('id, name, stream, class_teacher_id, level')
      .eq('school_id', schoolId)
      .order('level', { ascending: true }),
    adminSupabase
      .from('subjects')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .or('is_active.eq.true,is_active.is.null'),
    adminSupabase
      .from('academic_sessions')
      .select('id, academic_year, term, is_current')
      .eq('school_id', schoolId)
      .order('academic_year', { ascending: false })
      .order('term', { ascending: false }),
  ])

  const students = (studentsData || []) as Array<{
    id: string
    class_id: string | null
    gender: string
    is_active: boolean
    created_at: string
  }>
  const teachers = (teachersData || []) as Array<{ id: string; user_id: string; created_at: string }>
  const classes = (classesData || []) as Array<{
    id: string
    name: string
    stream: string | null
    class_teacher_id: string | null
    level: number
  }>
  const sessions = (sessionsData || []) as Pick<AcademicSession, 'id' | 'academic_year' | 'term' | 'is_current'>[]

  const totalStudents = students.length
  const activeStudentsList = students.filter((s) => s.is_active)
  const activeStudents = activeStudentsList.length
  const inactiveStudents = totalStudents - activeStudents
  const totalTeachers = teachers.length
  const totalClasses = classes.length
  const totalSessions = sessions.length
  const activeSessions = sessions.filter((s) => s.is_current).length

  const classesWithoutTeacher = classes.filter((c) => !c.class_teacher_id).length
  const studentsWithoutClass = activeStudentsList.filter((s) => !s.class_id).length
  const averageClassSize = totalClasses > 0 ? Math.round(activeStudents / totalClasses) : 0

  const maleCount = activeStudentsList.filter((s) => s.gender === 'male').length
  const femaleCount = activeStudentsList.filter((s) => s.gender === 'female').length
  const genderDistribution = [
    { name: 'Male', value: maleCount },
    { name: 'Female', value: femaleCount },
  ]

  // Compute real 7-day creation counts
  const dayBuckets: Array<{ key: string; label: string; students_added: number; teachers_added: number }> = []
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    const key = date.toISOString().slice(0, 10)
    dayBuckets.push({
      key,
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      students_added: 0,
      teachers_added: 0,
    })
  }
  const bucketByKey = new Map(dayBuckets.map((b) => [b.key, b]))
  students.forEach((s) => {
    if (s.created_at >= windowStartIso) {
      const bucket = bucketByKey.get(s.created_at.slice(0, 10))
      if (bucket) bucket.students_added += 1
    }
  })
  teachers.forEach((t) => {
    if (t.created_at >= windowStartIso) {
      const bucket = bucketByKey.get(t.created_at.slice(0, 10))
      if (bucket) bucket.teachers_added += 1
    }
  })

  const recentActivity = dayBuckets.map((b) => ({
    date: b.label,
    students_added: b.students_added,
    teachers_added: b.teachers_added,
  }))

  // Compute real student count per class
  const studentCountByClass = new Map<string, number>()
  const studentClassMap = new Map<string, string | null>()
  activeStudentsList.forEach((s) => {
    studentClassMap.set(s.id, s.class_id)
    if (s.class_id) {
      studentCountByClass.set(s.class_id, (studentCountByClass.get(s.class_id) || 0) + 1)
    }
  })

  const classDistribution = classes.map((cls) => ({
    name: cls.stream ? `${cls.name} ${cls.stream}` : cls.name,
    students: studentCountByClass.get(cls.id) || 0,
  }))

  // Resolve academic performance metrics for selected or current session
  const requestedSessionId = typeof params.sessionId === 'string' ? params.sessionId : undefined
  const selectedSession =
    sessions.find((s) => s.id === requestedSessionId) ||
    sessions.find((s) => s.is_current) ||
    sessions[0] ||
    null

  const studentIds = students.map((s) => s.id)
  const { data: scoreRows } =
    selectedSession && studentIds.length > 0
      ? await adminSupabase
          .from('scores')
          .select('student_id, total_score, grade')
          .eq('session_id', selectedSession.id)
          .in('student_id', studentIds)
      : { data: [] }

  const scores = (scoreRows || []) as Array<{
    student_id: string
    total_score: number | null
    grade: string | null
  }>

  const classAgg = new Map<string, { total: number; count: number }>()
  const gradeBuckets: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 }
  let totalScoreSum = 0
  let totalScoreCount = 0

  scores.forEach((row) => {
    if (typeof row.total_score !== 'number') return
    totalScoreSum += row.total_score
    totalScoreCount += 1

    const classId = studentClassMap.get(row.student_id)
    if (classId) {
      const curr = classAgg.get(classId) || { total: 0, count: 0 }
      curr.total += row.total_score
      curr.count += 1
      classAgg.set(classId, curr)
    }

    const gradeVal = row.grade || calculateGrade(row.total_score)
    if (gradeBuckets[gradeVal] !== undefined) {
      gradeBuckets[gradeVal] += 1
    } else {
      gradeBuckets.F += 1
    }
  })

  const overallAverage = totalScoreCount > 0 ? Number((totalScoreSum / totalScoreCount).toFixed(1)) : 0
  const classNameMap = new Map(classes.map((c) => [c.id, c.stream ? `${c.name} ${c.stream}` : c.name]))
  const classAverages = Array.from(classAgg.entries()).map(([cid, { total, count }]) => ({
    name: classNameMap.get(cid) || 'Unknown',
    average: Number((total / count).toFixed(1)),
  }))
  const gradeDistribution = Object.entries(gradeBuckets).map(([grade, count]) => ({ grade, count }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">School Analytics</h1>
          <p className="text-muted-foreground mt-2">
            Live school population, academic performance, and staffing metrics
            {selectedSession ? ` (${selectedSession.academic_year} • Term ${selectedSession.term})` : ''}
          </p>
        </div>

        {sessions.length > 0 && (
          <form method="get" className="flex items-center gap-2">
            <select
              name="sessionId"
              defaultValue={selectedSession?.id}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.academic_year} • Term {s.term}
                  {s.is_current ? ' (Current)' : ''}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Apply
            </button>
          </form>
        )}
      </div>

      {/* Key Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-blue-500" />
              Total Students
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalStudents}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeStudents} active, {inactiveStudents} inactive
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Users className="h-4 w-4 text-green-500" />
              Teachers
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalTeachers}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {classesWithoutTeacher} classes without class teacher
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-purple-500" />
              Classes & Subjects
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalClasses}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Avg {averageClassSize} students/class • {totalSubjects || 0} subjects
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-500" />
              Overall Average
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overallAverage}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              Across {totalScoreCount} recorded score{totalScoreCount === 1 ? '' : 's'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Calendar className="h-4 w-4 text-orange-500" />
              Sessions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalSessions}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeSessions} currently active
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Real Recharts Visualizations */}
      <AnalyticsCharts
        data={{
          recentActivity,
          classDistribution,
          genderDistribution,
          classAverages,
          gradeDistribution,
        }}
      />

      {/* Grade Distribution Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Grade Distribution</CardTitle>
          <CardDescription>Breakdown of recorded grades in the selected session</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {gradeDistribution.map((g) => (
              <div key={g.grade} className="rounded-lg border p-3 text-center">
                <p className="text-xs text-muted-foreground">Grade {g.grade}</p>
                <p className="text-xl font-bold mt-1">{g.count}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Alerts for potential issues */}
      {(classesWithoutTeacher > 0 || studentsWithoutClass > 0) && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {classesWithoutTeacher > 0 && `${classesWithoutTeacher} classes have no class teacher assigned. `}
            {studentsWithoutClass > 0 && `${studentsWithoutClass} active students are not assigned to any class.`}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
