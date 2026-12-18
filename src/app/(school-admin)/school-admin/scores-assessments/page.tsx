import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ScoresTable } from './scores-table'
import type { AcademicSession, Score } from '@/types'

interface GroupedStudentSubjectScores {
  student_id: string
  student_name: string
  subject_id: string
  subject_name: string
  scores: Array<Score & { subject_name?: string }>
}

export default async function ScoresPage() {
  const { schoolId, adminSupabase } = await requireSchoolAdminContext()

  const [{ data: sessionsData }, { data: studentsData }, { data: subjectsData }] = await Promise.all([
    adminSupabase
      .from('academic_sessions')
      .select('*')
      .eq('school_id', schoolId)
      .order('academic_year', { ascending: false })
      .order('term', { ascending: false }),
    adminSupabase
      .from('students')
      .select('id, user_id')
      .eq('school_id', schoolId),
    adminSupabase
      .from('subjects')
      .select('id, name')
      .eq('school_id', schoolId),
  ])

  const sessions = (sessionsData || []) as AcademicSession[]
  const currentSession = sessions.find((s) => s.is_current) || sessions[0]
  const students = (studentsData || []) as Array<{ id: string; user_id: string }>
  const subjects = (subjectsData || []) as Array<{ id: string; name: string }>

  const studentIds = students.map((s) => s.id)
  const studentUserIds = students.map((s) => s.user_id).filter(Boolean)

  const [{ data: profilesData }, { data: scoresData }] = await Promise.all([
    studentUserIds.length > 0
      ? adminSupabase
          .from('user_profiles')
          .select('user_id, full_name')
          .in('user_id', studentUserIds)
      : Promise.resolve({ data: [] }),
    currentSession && studentIds.length > 0
      ? adminSupabase
          .from('scores')
          .select('*')
          .eq('session_id', currentSession.id)
          .in('student_id', studentIds)
      : Promise.resolve({ data: [] }),
  ])

  const profileByUserId = new Map<string, string>(
    ((profilesData || []) as Array<{ user_id: string; full_name: string }>).map((p) => [p.user_id, p.full_name])
  )
  const studentNameById = new Map<string, string>(
    students.map((s) => [s.id, profileByUserId.get(s.user_id) || 'Unknown Student'])
  )
  const subjectNameById = new Map<string, string>(
    subjects.map((sub) => [sub.id, sub.name])
  )

  const sessionScores = (scoresData || []) as Score[]

  const grouped = sessionScores.reduce(
    (acc, score) => {
      const key = `${score.student_id}|${score.subject_id}`
      const subjectName = subjectNameById.get(score.subject_id) || score.subject_id
      if (!acc[key]) {
        acc[key] = {
          student_id: score.student_id,
          student_name: studentNameById.get(score.student_id) || 'Unknown Student',
          subject_id: score.subject_id,
          subject_name: subjectName,
          scores: [],
        }
      }
      acc[key].scores.push({ ...score, subject_name: subjectName })
      return acc
    },
    {} as Record<string, GroupedStudentSubjectScores>
  )

  const groupedArray = Object.values(grouped)
  const total = groupedArray.length
  const withGrades = groupedArray.filter((g) => g.scores.some((s: Score) => s.grade)).length

  return (
    <div className="p-8 space-y-8">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Scores & Assessments</h1>
          <p className="text-gray-600 mt-1">Record and view student scores for the current session</p>
        </div>
        {currentSession && (
          <div className="text-right">
            <p className="text-sm text-gray-600">Current Session</p>
            <p className="text-lg font-semibold text-gray-900">
              {currentSession.academic_year} • Term {currentSession.term}
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Entries</p>
                <p className="text-3xl font-bold text-gray-900 mt-2">{total}</p>
              </div>
              <div className="bg-blue-50 p-3 rounded-lg">
                <div className="h-8 w-8 text-blue-600">📊</div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">With Grades</p>
                <p className="text-3xl font-bold text-green-700 mt-2">{withGrades}</p>
              </div>
              <div className="bg-green-50 p-3 rounded-lg">
                <div className="h-8 w-8 text-green-600">✓</div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Pending</p>
                <p className="text-3xl font-bold text-yellow-700 mt-2">{total - withGrades}</p>
              </div>
              <div className="bg-yellow-50 p-3 rounded-lg">
                <div className="h-8 w-8 text-yellow-600">⏳</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Student Scores</CardTitle>
          <CardDescription>
            {currentSession
              ? `${currentSession.academic_year} • Term ${currentSession.term}`
              : 'No sessions available'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {currentSession && groupedArray.length > 0 ? (
            <ScoresTable studentScores={groupedArray} sessionId={currentSession.id} />
          ) : (
            <div className="text-center py-12">
              <p className="text-gray-500">
                {!currentSession
                  ? 'Create an academic session to start entering scores'
                  : 'No scores recorded yet'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
