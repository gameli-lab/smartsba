import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { Badge } from '@/components/ui/badge'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import {
  Users,
  GraduationCap,
  BookOpen,
  Shapes,
  CheckCircle2,
  ArrowUpCircle,
  AlertCircle,
  AlertTriangle,
  Clock,
  UserCheck,
  ChevronRight,
  Layers,
  Settings,
  BarChart3,
  Lock,
  Unlock,
  FileText,
  Eye,
  Megaphone,
  TrendingUp,
  TrendingDown,
  UserMinus,
  UserPlus,
  Calendar,
  Award,
  Scale,
  Shield,
  History,
} from 'lucide-react'
import { Suspense } from 'react'
import { getResultsCompletion, getPendingPromotionsCount } from '@/lib/school-metrics'
import { getEffectiveSchoolSettings } from './settings/actions'
import { ResultsStatusCard, type ResultsClassStatusItem } from './results-status-card'
import type { ResultsLifecycleStatus } from '@/types'

/**
 * School Command Center - School Admin Dashboard
 * Central operational console for school administrators
 */
export default async function SchoolAdminPage() {
  const { schoolId, adminSupabase } = await requireSchoolAdminContext()

  const [schoolData, currentSession] = await Promise.all([
    adminSupabase
      .from('schools')
      .select('name, status')
      .eq('id', schoolId)
      .single(),
    adminSupabase
      .from('academic_sessions')
      .select('id, academic_year, term, start_date')
      .eq('school_id', schoolId)
      .eq('is_current', true)
      .maybeSingle(),
  ])

  const schoolRow = schoolData.data as { name?: string; status?: string } | null
  const sessionRow = currentSession.data as {
    id: string
    academic_year: string
    term: number
    start_date: string
  } | null

  const schoolName = schoolRow?.name || 'School'
  const schoolStatus = schoolRow?.status || 'active'
  const currentTerm = sessionRow?.term || 1
  const sessionId = sessionRow?.id || null
  const academicYear = sessionRow?.academic_year || null

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Command Center Header */}
      <div className="bg-white dark:bg-gray-950 border-b dark:border-gray-800">
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">School Command Center</h1>
              <p className="text-lg text-gray-600 dark:text-gray-300 mt-1">{schoolName}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              {sessionRow && (
                <Badge variant="outline" className="px-4 py-2 text-sm">
                  {sessionRow.academic_year} – Term {sessionRow.term}
                </Badge>
              )}
              <Badge
                variant={schoolStatus === 'active' ? 'default' : 'secondary'}
                className="px-4 py-2 text-sm"
              >
                {schoolStatus === 'active' ? 'Active School' : schoolStatus}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="space-y-8">
          {/* STAGE 2: Operational KPIs */}
          <Suspense fallback={<KPISkeleton />}>
            <OperationalKPIs schoolId={schoolId} currentTerm={currentTerm} sessionId={sessionId} />
          </Suspense>

          {/* STAGE 3: Action Priority Panel */}
          <Suspense fallback={<ActionPrioritySkeleton />}>
            <ActionPriorityPanel
              schoolId={schoolId}
              currentTerm={currentTerm}
              sessionId={sessionId}
              academicYear={academicYear}
            />
          </Suspense>

          {/* STAGE 4: Academic Operations Hub */}
          <Suspense fallback={<OperationsHubSkeleton />}>
            <AcademicOperationsHub schoolId={schoolId} />
          </Suspense>

          {/* STAGE 5: Reports & Results Control */}
          <Suspense fallback={<ResultsControlSkeleton />}>
            <ResultsControlPanel schoolId={schoolId} sessionId={sessionId} />
          </Suspense>

          {/* STAGE 6: Communication Center */}
          <Suspense fallback={<CommunicationCenterSkeleton />}>
            <CommunicationCenter schoolId={schoolId} />
          </Suspense>

          {/* STAGE 7: Staff & Student Oversight */}
          <Suspense fallback={<OversightSkeleton />}>
            <StaffStudentOversight
              schoolId={schoolId}
              sessionId={sessionId}
              sessionStartDate={sessionRow?.start_date || null}
            />
          </Suspense>

          {/* STAGE 8: Settings & Configuration */}
          <Suspense fallback={<SettingsConfigSkeleton />}>
            <SettingsConfiguration schoolId={schoolId} sessionRow={sessionRow} />
          </Suspense>

          {/* STAGE 9: Activity Log */}
          <Suspense fallback={<ActivityLogSkeleton />}>
            <ActivityLog schoolId={schoolId} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

/**
 * Operational KPIs Component - Server Component
 * Displays key metrics for immediate situational awareness
 */
async function OperationalKPIs({
  schoolId,
  currentTerm,
  sessionId,
}: {
  schoolId: string
  currentTerm: number
  sessionId: string | null
}) {
  const adminSupabase = createAdminSupabaseClient()

  const [studentsCount, teachersCount, classesCount, subjectsCount] = await Promise.all([
    adminSupabase
      .from('students')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('is_active', true),
    adminSupabase
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('role', 'teacher')
      .eq('status', 'active'),
    adminSupabase
      .from('classes')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId),
    adminSupabase
      .from('subjects')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .or('is_active.eq.true,is_active.is.null'),
  ])

  let resultsCompletion = 0
  let pendingPromotions = 0
  const metricScope = sessionId || String(currentTerm)

  try {
    const rc = await getResultsCompletion(schoolId, metricScope)
    resultsCompletion = rc.percent
  } catch (err) {
    console.error('Failed to compute results completion:', err)
    resultsCompletion = 0
  }

  try {
    pendingPromotions = await getPendingPromotionsCount(schoolId, metricScope)
  } catch (err) {
    console.error('Failed to compute pending promotions:', err)
    pendingPromotions = 0
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Operational Overview</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KPICard
          title="Total Students"
          value={studentsCount.count || 0}
          icon={<GraduationCap className="h-6 w-6" />}
          href="/school-admin/students"
          color="blue"
        />

        <KPICard
          title="Total Teachers"
          value={teachersCount.count || 0}
          icon={<Users className="h-6 w-6" />}
          href="/school-admin/teachers"
          color="green"
        />

        <KPICard
          title="Total Classes"
          value={classesCount.count || 0}
          icon={<BookOpen className="h-6 w-6" />}
          href="/school-admin/classes"
          color="purple"
        />

        <KPICard
          title="Subjects Offered"
          value={subjectsCount.count || 0}
          icon={<Shapes className="h-6 w-6" />}
          href="/school-admin/subjects"
          color="orange"
        />

        <KPICard
          title="Results Completion"
          value={`${resultsCompletion}%`}
          icon={<CheckCircle2 className="h-6 w-6" />}
          href="/school-admin/reports"
          color="indigo"
          subtitle={sessionId ? 'Current term score coverage' : 'No active session'}
        />

        {currentTerm === 3 && (
          <KPICard
            title="Pending Promotions"
            value={pendingPromotions}
            icon={<ArrowUpCircle className="h-6 w-6" />}
            href="/school-admin/grading-promotion"
            color="rose"
            subtitle="Term 3 only"
          />
        )}
      </div>
    </div>
  )
}

function KPICard({
  title,
  value,
  icon,
  href,
  color = 'blue',
  subtitle,
}: {
  title: string
  value: string | number
  icon: React.ReactNode
  href: string
  color?: 'blue' | 'green' | 'purple' | 'orange' | 'indigo' | 'rose'
  subtitle?: string
}) {
  const colorClasses = {
    blue: 'text-blue-600 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60',
    green: 'text-green-600 dark:text-green-300 bg-green-50 dark:bg-green-950/40 hover:bg-green-100 dark:hover:bg-green-950/60',
    purple: 'text-purple-600 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60',
    orange: 'text-orange-600 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 hover:bg-orange-100 dark:hover:bg-orange-950/60',
    indigo: 'text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/60',
    rose: 'text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60',
  }

  return (
    <Link href={href}>
      <Card className="hover:shadow-md transition-shadow cursor-pointer h-full">
        <CardContent className="p-4">
          <div className="flex items-start justify-between mb-3">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">{title}</p>
            <div className={`p-2 rounded-lg ${colorClasses[color]}`}>{icon}</div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {typeof value === 'number' ? value.toLocaleString() : value}
          </p>
          {subtitle && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>
          )}
        </CardContent>
      </Card>
    </Link>
  )
}

function KPISkeleton() {
  return (
    <div>
      <div className="h-6 w-48 bg-gray-200 rounded mb-4 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {[...Array(6)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-3">
                <div className="h-4 w-24 bg-gray-200 rounded animate-pulse" />
                <div className="h-10 w-10 bg-gray-200 rounded-lg animate-pulse" />
              </div>
              <div className="h-8 w-16 bg-gray-200 rounded animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Action Priority Panel Component - Server Component
 * Highlights real operational blockers requiring immediate attention
 */
async function ActionPriorityPanel({
  schoolId,
  currentTerm,
  sessionId,
  academicYear,
}: {
  schoolId: string
  currentTerm: number
  sessionId: string | null
  academicYear: string | null
}) {
  const adminSupabase = createAdminSupabaseClient()

  const [
    { data: missingTeacherClasses },
    { count: unassignedStudentsCount },
    { data: allClasses },
    { data: classSubjectsData },
  ] = await Promise.all([
    adminSupabase
      .from('classes')
      .select('id, name')
      .eq('school_id', schoolId)
      .is('class_teacher_id', null),
    adminSupabase
      .from('students')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('is_active', true)
      .is('class_id', null),
    adminSupabase
      .from('classes')
      .select('id')
      .eq('school_id', schoolId),
    adminSupabase
      .from('class_subjects')
      .select('class_id, subject_id')
      .eq('school_id', schoolId)
      .eq('is_enabled', true),
  ])

  const classIds = ((allClasses || []) as Array<{ id: string }>).map((c) => c.id)
  let unassignedSubjectSlots = 0

  if (classIds.length > 0 && (classSubjectsData || []).length > 0) {
    let assignmentsQuery = adminSupabase
      .from('teacher_assignments')
      .select('class_id, subject_id')
      .in('class_id', classIds)

    if (academicYear) {
      assignmentsQuery = assignmentsQuery.eq('academic_year', academicYear)
    }

    const { data: assignmentsData } = await assignmentsQuery
    const assignedPairs = new Set(
      ((assignmentsData || []) as Array<{ class_id: string; subject_id: string }>).map(
        (a) => `${a.class_id}|${a.subject_id}`
      )
    )

    unassignedSubjectSlots = ((classSubjectsData || []) as Array<{ class_id: string; subject_id: string }>).filter(
      (cs) => !assignedPairs.has(`${cs.class_id}|${cs.subject_id}`)
    ).length
  }

  const criticalItems: PriorityAlertItem[] = []

  if (!sessionId) {
    criticalItems.push({
      id: 'missing-session',
      type: 'pending_approvals',
      severity: 'high',
      title: 'No Active Academic Session',
      description: 'Set a current academic session and term so teachers can record scores and generate reports.',
      href: '/school-admin/academic-sessions',
    })
  }

  const missingTeacherList = (missingTeacherClasses || []) as Array<{ id: string; name: string }>
  if (missingTeacherList.length > 0) {
    criticalItems.push({
      id: 'missing-class-teacher',
      type: 'missing_class_teacher',
      severity: 'high',
      title: `${missingTeacherList.length} ${missingTeacherList.length === 1 ? 'Class Missing' : 'Classes Missing'} Class Teacher`,
      description: `Unassigned: ${missingTeacherList
        .slice(0, 3)
        .map((c) => c.name)
        .join(', ')}${missingTeacherList.length > 3 ? ` +${missingTeacherList.length - 3} more` : ''}`,
      href: '/school-admin/teacher-assignments',
    })
  }

  if ((unassignedStudentsCount || 0) > 0) {
    criticalItems.push({
      id: 'unassigned-students',
      type: 'pending_approvals',
      severity: 'high',
      title: `${unassignedStudentsCount} Active Student${unassignedStudentsCount === 1 ? '' : 's'} Without a Class`,
      description: 'Assign unplaced students to a class so they appear in registers and score sheets.',
      href: '/school-admin/students',
    })
  }

  if (unassignedSubjectSlots > 0) {
    criticalItems.push({
      id: 'unassigned-subject-teachers',
      type: 'overdue_submissions',
      severity: 'medium',
      title: `${unassignedSubjectSlots} Subject Offering${unassignedSubjectSlots === 1 ? '' : 's'} Unassigned`,
      description: 'Some enabled class subjects do not have a subject teacher assigned for the active year.',
      href: '/school-admin/teacher-assignments',
    })
  }

  if (sessionId) {
    try {
      const completion = await getResultsCompletion(schoolId, sessionId)
      if (completion.studentCount > 0 && completion.percent < 100) {
        criticalItems.push({
          id: 'incomplete-scores',
          type: 'unsubmitted_marks',
          severity: 'medium',
          title: `Score Entry at ${completion.percent}% Completion`,
          description: `${completion.completedCount} of ${completion.studentCount} active students have complete subject scores this term.`,
          href: '/school-admin/scores-assessments',
        })
      }

      if (currentTerm === 3) {
        const pendingPromotions = await getPendingPromotionsCount(schoolId, sessionId)
        if (pendingPromotions > 0) {
          criticalItems.push({
            id: 'pending-promotions',
            type: 'pending_promotions',
            severity: 'low',
            title: `${pendingPromotions} Term 3 Promotion Decision${pendingPromotions === 1 ? '' : 's'} Pending`,
            description: 'Review student performance and finalize promotion statuses before term close.',
            href: '/school-admin/grading-promotion',
          })
        }
      }
    } catch (err) {
      console.error('ActionPriorityPanel metrics check failed:', err)
    }
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Action Required</h2>

      {criticalItems.length > 0 ? (
        <div className="space-y-3">
          {criticalItems.map((item) => (
            <PriorityAlert key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <Card className="bg-green-50 border-green-200">
          <CardContent className="p-6">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-green-600 flex-shrink-0" />
              <div>
                <p className="font-medium text-green-900">All clear!</p>
                <p className="text-sm text-green-700">No critical items require immediate attention.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function PriorityAlert({ item }: { item: PriorityAlertItem }) {
  const severityConfig = {
    high: {
      bg: 'bg-red-50',
      border: 'border-red-200',
      icon: AlertTriangle,
      textColor: 'text-red-900',
      badgeBg: 'bg-red-100 text-red-800',
    },
    medium: {
      bg: 'bg-yellow-50',
      border: 'border-yellow-200',
      icon: AlertCircle,
      textColor: 'text-yellow-900',
      badgeBg: 'bg-yellow-100 text-yellow-800',
    },
    low: {
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      icon: Clock,
      textColor: 'text-blue-900',
      badgeBg: 'bg-blue-100 text-blue-800',
    },
  }

  const config = severityConfig[item.severity as keyof typeof severityConfig] || severityConfig.low
  const Icon = config.icon

  return (
    <Link href={item.href}>
      <Card className={`${config.bg} border ${config.border} hover:shadow-md transition-shadow cursor-pointer`}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Icon className={`h-5 w-5 flex-shrink-0 mt-0.5 ${config.textColor}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <p className={`font-medium ${config.textColor}`}>{item.title}</p>
                <Badge className={`text-xs ${config.badgeBg}`}>
                  {item.severity.charAt(0).toUpperCase() + item.severity.slice(1)}
                </Badge>
              </div>
              <p className={`text-sm ${config.textColor} opacity-75`}>{item.description}</p>
            </div>
            <ChevronRight className="h-5 w-5 flex-shrink-0 mt-0.5 opacity-50" />
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function ActionPrioritySkeleton() {
  return (
    <div>
      <div className="h-6 w-48 bg-gray-200 rounded mb-4 animate-pulse" />
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                <div className="h-5 w-5 bg-gray-200 rounded animate-pulse flex-shrink-0" />
                <div className="flex-1">
                  <div className="h-4 w-48 bg-gray-200 rounded animate-pulse mb-2" />
                  <div className="h-3 w-96 bg-gray-200 rounded animate-pulse" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Academic Operations Hub Component - Server Component
 */
async function AcademicOperationsHub({ schoolId }: { schoolId: string }) {
  const adminSupabase = createAdminSupabaseClient()

  const [classesCount, subjectsCount, teachersCount, studentsCount] = await Promise.all([
    adminSupabase
      .from('classes')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId),
    adminSupabase
      .from('subjects')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .or('is_active.eq.true,is_active.is.null'),
    adminSupabase
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('role', 'teacher')
      .eq('status', 'active'),
    adminSupabase
      .from('students')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('is_active', true),
  ])

  const operations = [
    {
      title: 'Classes & Streams',
      description: 'Manage class structures, streams, and class assignments',
      href: '/school-admin/classes',
      icon: <BookOpen className="h-6 w-6" />,
      count: classesCount.count || 0,
      color: 'purple',
    },
    {
      title: 'Subjects Management',
      description: 'Configure subjects, levels, and subject allocations',
      href: '/school-admin/subjects',
      icon: <Shapes className="h-6 w-6" />,
      count: subjectsCount.count || 0,
      color: 'orange',
    },
    {
      title: 'Teacher Management',
      description: 'Add, edit, and manage teacher profiles and details',
      href: '/school-admin/teachers',
      icon: <Users className="h-6 w-6" />,
      count: teachersCount.count || 0,
      color: 'green',
    },
    {
      title: 'Student Management',
      description: 'Enroll students, manage admissions, and view student records',
      href: '/school-admin/students',
      icon: <GraduationCap className="h-6 w-6" />,
      count: studentsCount.count || 0,
      color: 'blue',
    },
    {
      title: 'Class Teacher Assignments',
      description: 'Assign and manage class teachers for each class',
      href: '/school-admin/teacher-assignments',
      icon: <UserCheck className="h-6 w-6" />,
      count: null,
      color: 'cyan',
    },
    {
      title: 'Subject Teacher Assignments',
      description: 'Assign teachers to subjects within classes',
      href: '/school-admin/teacher-assignments',
      icon: <Layers className="h-6 w-6" />,
      count: null,
      color: 'teal',
    },
  ]

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Academic Operations</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {operations.map((op) => (
          <OperationCard key={op.title} operation={op} />
        ))}
      </div>
    </div>
  )
}

function OperationCard({
  operation,
}: {
  operation: {
    title: string
    description: string
    href: string
    icon: React.ReactNode
    count: number | null
    color: string
  }
}) {
  const colorClasses = {
    blue: 'border-blue-200 dark:border-blue-900 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-600 dark:text-blue-300',
    green: 'border-green-200 dark:border-green-900 hover:bg-green-50 dark:hover:bg-green-950/30 text-green-600 dark:text-green-300',
    purple: 'border-purple-200 dark:border-purple-900 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-purple-600 dark:text-purple-300',
    orange: 'border-orange-200 dark:border-orange-900 hover:bg-orange-50 dark:hover:bg-orange-950/30 text-orange-600 dark:text-orange-300',
    cyan: 'border-cyan-200 dark:border-cyan-900 hover:bg-cyan-50 dark:hover:bg-cyan-950/30 text-cyan-600 dark:text-cyan-300',
    teal: 'border-teal-200 dark:border-teal-900 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-teal-600 dark:text-teal-300',
    indigo: 'border-indigo-200 dark:border-indigo-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 text-indigo-600 dark:text-indigo-300',
  }

  const color = colorClasses[operation.color as keyof typeof colorClasses] || colorClasses.blue

  return (
    <Link href={operation.href}>
      <Card className={`border-2 transition-colors cursor-pointer ${color}`}>
        <CardContent className="p-5">
          <div className="flex items-start justify-between mb-3">
            <div className={`p-2 rounded-lg opacity-20 ${color.split(' ')[2]}`}>{operation.icon}</div>
            {operation.count !== null && (
              <div className="text-right">
                <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{operation.count}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Active</p>
              </div>
            )}
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-1">{operation.title}</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-snug">{operation.description}</p>
          <div className="mt-3 flex items-center text-sm opacity-50 hover:opacity-100 transition-opacity">
            <span>Go to {operation.title.split(' ')[0].toLowerCase()}</span>
            <ChevronRight className="h-4 w-4 ml-1" />
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function OperationsHubSkeleton() {
  return (
    <div>
      <div className="h-6 w-64 bg-gray-200 rounded mb-4 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(6)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="h-10 w-10 bg-gray-200 rounded-lg animate-pulse" />
                <div className="h-8 w-8 bg-gray-200 rounded animate-pulse" />
              </div>
              <div className="h-5 w-32 bg-gray-200 rounded animate-pulse mb-2" />
              <div className="h-3 w-48 bg-gray-200 rounded animate-pulse mb-2" />
              <div className="h-3 w-40 bg-gray-200 rounded animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Results Control Panel Component - Server Component
 * Controls results lifecycle (lock/unlock, publish/unpublish)
 */
async function ResultsControlPanel({
  schoolId,
  sessionId,
}: {
  schoolId: string
  sessionId: string | null
}) {
  const adminSupabase = createAdminSupabaseClient()
  let resultsByClass: ResultsClassStatusItem[] = []

  if (sessionId) {
    const [{ data: classesData }, { data: studentsData }, { data: classSubjectsData }, activeSubjectsCountRes, { data: statusRows }] =
      await Promise.all([
        adminSupabase
          .from('classes')
          .select('id, name, stream, level, updated_at')
          .eq('school_id', schoolId)
          .order('level', { ascending: true }),
        adminSupabase
          .from('students')
          .select('id, class_id')
          .eq('school_id', schoolId)
          .eq('is_active', true),
        adminSupabase
          .from('class_subjects')
          .select('class_id, subject_id')
          .eq('school_id', schoolId)
          .eq('is_enabled', true),
        adminSupabase
          .from('subjects')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', schoolId)
          .or('is_active.eq.true,is_active.is.null'),
        adminSupabase
          .from('results_publication_status')
          .select('class_id, status, updated_at')
          .eq('school_id', schoolId)
          .eq('session_id', sessionId),
      ])

    const classes = (classesData || []) as Array<{
      id: string
      name: string
      stream: string | null
      updated_at: string
    }>
    const students = (studentsData || []) as Array<{ id: string; class_id: string | null }>
    const studentIds = students.map((s) => s.id)

    const { data: scoresData } = studentIds.length
      ? await adminSupabase
          .from('scores')
          .select('student_id, subject_id, updated_at')
          .eq('session_id', sessionId)
          .in('student_id', studentIds)
      : { data: [] }

    const studentsByClass = new Map<string, string[]>()
    students.forEach((s) => {
      if (!s.class_id) return
      const arr = studentsByClass.get(s.class_id) || []
      arr.push(s.id)
      studentsByClass.set(s.class_id, arr)
    })

    const subjectsCountByClass = new Map<string, number>()
    ;((classSubjectsData || []) as Array<{ class_id: string; subject_id: string }>).forEach((cs) => {
      subjectsCountByClass.set(cs.class_id, (subjectsCountByClass.get(cs.class_id) || 0) + 1)
    })
    const fallbackSubjects = Number(activeSubjectsCountRes.count || 0)

    const scoreEntriesByStudent = new Map<string, number>()
    const latestScoreUpdateByStudent = new Map<string, string>()
    ;((scoresData || []) as Array<{ student_id: string; updated_at: string }>).forEach((sc) => {
      scoreEntriesByStudent.set(sc.student_id, (scoreEntriesByStudent.get(sc.student_id) || 0) + 1)
      const prev = latestScoreUpdateByStudent.get(sc.student_id)
      if (!prev || sc.updated_at > prev) {
        latestScoreUpdateByStudent.set(sc.student_id, sc.updated_at)
      }
    })

    const statusByClass = new Map<string, { status: ResultsLifecycleStatus; updated_at: string }>()
    ;((statusRows || []) as Array<{ class_id: string; status: ResultsLifecycleStatus; updated_at: string }>).forEach((r) => {
      statusByClass.set(r.class_id, { status: r.status, updated_at: r.updated_at })
    })

    resultsByClass = classes.slice(0, 6).map((cls) => {
      const classStudentIds = studentsByClass.get(cls.id) || []
      const expectedPerStudent = subjectsCountByClass.get(cls.id) ?? fallbackSubjects
      const totalExpected = classStudentIds.length * expectedPerStudent

      let enteredTotal = 0
      let latestUpdated = cls.updated_at
      classStudentIds.forEach((sid) => {
        enteredTotal += Math.min(scoreEntriesByStudent.get(sid) || 0, expectedPerStudent || Number.MAX_SAFE_INTEGER)
        const su = latestScoreUpdateByStudent.get(sid)
        if (su && su > latestUpdated) latestUpdated = su
      })

      const completionPercentage =
        totalExpected > 0 ? Math.min(100, Math.round((enteredTotal / totalExpected) * 100)) : 0
      const pub = statusByClass.get(cls.id)
      const status: ResultsLifecycleStatus = pub?.status || 'draft'
      if (pub?.updated_at && pub.updated_at > latestUpdated) {
        latestUpdated = pub.updated_at
      }

      return {
        classId: cls.id,
        className: cls.stream ? `${cls.name} ${cls.stream}` : cls.name,
        sessionId,
        status,
        completionPercentage,
        lastUpdated: latestUpdated || new Date().toISOString(),
        canPublish: status === 'locked' || completionPercentage === 100,
        canGenerate: classStudentIds.length > 0,
      }
    })
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Results & Reports Control</h2>
        <Link href="/school-admin/reports" className="text-sm text-blue-600 hover:text-blue-700 font-medium">
          View Full Reports
        </Link>
      </div>

      {resultsByClass.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {resultsByClass.map((item) => (
            <ResultsStatusCard key={item.classId} item={item} />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-6">
            <div className="text-center py-8">
              <BarChart3 className="h-12 w-12 text-gray-400 dark:text-gray-600 mx-auto mb-3" />
              <p className="text-gray-600 dark:text-gray-300 font-medium">
                {sessionId ? 'No classes configured yet' : 'No active academic session'}
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {sessionId
                  ? 'Create classes and record scores to lock and publish class results.'
                  : 'Activate an academic session to manage class results lifecycle.'}
              </p>
              <Link
                href={sessionId ? '/school-admin/classes' : '/school-admin/academic-sessions'}
                className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
              >
                {sessionId ? 'Manage Classes' : 'Configure Sessions'}
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function ResultsControlSkeleton() {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="h-6 w-64 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
        <div className="h-5 w-32 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
      </div>
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <div className="h-5 w-32 bg-gray-200 dark:bg-gray-700 rounded animate-pulse mb-2" />
                  <div className="h-4 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                </div>
                <div className="h-6 w-16 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
              </div>
              <div className="h-2 w-full bg-gray-200 dark:bg-gray-700 rounded-full animate-pulse mb-4" />
              <div className="flex gap-2 justify-end pt-3 border-t border-gray-100">
                <div className="h-8 w-16 bg-gray-200 rounded animate-pulse" />
                <div className="h-8 w-16 bg-gray-200 rounded animate-pulse" />
                <div className="h-8 w-16 bg-gray-200 rounded animate-pulse" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Communication Center Component - Server Component
 * School-wide announcements and messaging
 */
async function CommunicationCenter({ schoolId }: { schoolId: string }) {
  const adminSupabase = createAdminSupabaseClient()
  const nowIso = new Date().toISOString()

  const [{ data: announcementRows }, { data: classRows }] = await Promise.all([
    adminSupabase
      .from('announcements')
      .select('id, title, content, target_audience, class_ids, is_urgent, published_at, expires_at, created_at')
      .eq('school_id', schoolId)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: false })
      .limit(5),
    adminSupabase
      .from('classes')
      .select('id, name')
      .eq('school_id', schoolId),
  ])

  const classMap = new Map<string, string>(
    ((classRows || []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name])
  )

  const announcements = ((announcementRows || []) as Array<{
    id: string
    title: string
    content: string
    target_audience: string[] | null
    class_ids: string[] | null
    is_urgent: boolean
    published_at: string | null
    created_at: string
  }>).map((row) => {
    const audience = row.target_audience || []
    const classIds = row.class_ids || []
    const targetType: 'all' | 'class' | 'role' =
      classIds.length > 0
        ? 'class'
        : audience.length === 1
          ? 'role'
          : 'all'

    const targetValue =
      targetType === 'class'
        ? classIds.map((id) => classMap.get(id) || 'Class').join(', ')
        : targetType === 'role'
          ? audience[0]
          : undefined

    const status: 'draft' | 'sent' | 'scheduled' =
      row.published_at && new Date(row.published_at) > new Date()
        ? 'scheduled'
        : row.published_at
          ? 'sent'
          : 'draft'

    return {
      id: row.id,
      title: row.is_urgent ? `[Urgent] ${row.title}` : row.title,
      content: row.content,
      targetType,
      targetValue,
      status,
      sentAt: row.published_at || undefined,
      createdAt: row.created_at,
    }
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Communication Center</h2>
        <Link href="/school-admin/announcements" className="text-sm text-blue-600 hover:text-blue-700 font-medium">
          Manage Announcements
        </Link>
      </div>

      {announcements.length > 0 ? (
        <div className="space-y-3">
          {announcements.map((announcement) => (
            <AnnouncementCard key={announcement.id} announcement={announcement} />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-6">
            <div className="text-center py-8">
              <Megaphone className="h-12 w-12 text-gray-400 dark:text-gray-600 mx-auto mb-3" />
              <p className="text-gray-600 dark:text-gray-300 font-medium">No active announcements</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Send announcements to keep your school community informed
              </p>
              <Link
                href="/school-admin/announcements"
                className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
              >
                Create Announcement
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function AnnouncementCard({
  announcement,
}: {
  announcement: {
    id: string
    title: string
    content: string
    targetType: 'all' | 'class' | 'role'
    targetValue?: string
    status: 'draft' | 'sent' | 'scheduled'
    sentAt?: string
    createdAt: string
  }
}) {
  const statusConfig = {
    draft: {
      label: 'Draft',
      color: 'bg-gray-100 text-gray-800 border-gray-300',
    },
    sent: {
      label: 'Sent',
      color: 'bg-green-100 text-green-800 border-green-300',
    },
    scheduled: {
      label: 'Scheduled',
      color: 'bg-blue-100 text-blue-800 border-blue-300',
    },
  }

  const statusInfo = statusConfig[announcement.status]

  const targetLabel = {
    all: 'All Staff, Students & Parents',
    class: `Class: ${announcement.targetValue}`,
    role: `${announcement.targetValue ? announcement.targetValue.charAt(0).toUpperCase() + announcement.targetValue.slice(1) : 'Role'}s`,
  }

  return (
    <Link href="/school-admin/announcements">
      <Card className="border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow cursor-pointer">
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Megaphone className="h-5 w-5 text-blue-600 flex-shrink-0" />
                <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{announcement.title}</h3>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 line-clamp-2">{announcement.content}</p>
            </div>
            <Badge className={`border ${statusInfo.color} flex-shrink-0`}>{statusInfo.label}</Badge>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400">
            <div className="flex items-center gap-3">
              <span>{targetLabel[announcement.targetType]}</span>
              <span className="text-gray-300 dark:text-gray-600">•</span>
              <span>
                {announcement.sentAt
                  ? `Sent ${new Date(announcement.sentAt).toLocaleDateString()}`
                  : `Created ${new Date(announcement.createdAt).toLocaleDateString()}`}
              </span>
            </div>
            <ChevronRight className="h-4 w-4 opacity-50" />
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function CommunicationCenterSkeleton() {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="h-6 w-64 bg-gray-200 rounded animate-pulse" />
        <div className="h-5 w-40 bg-gray-200 rounded animate-pulse" />
      </div>
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-5 w-5 bg-gray-200 rounded animate-pulse" />
                    <div className="h-5 w-48 bg-gray-200 rounded animate-pulse" />
                  </div>
                  <div className="h-4 w-96 bg-gray-200 rounded animate-pulse" />
                </div>
                <div className="h-6 w-20 bg-gray-200 rounded animate-pulse flex-shrink-0" />
              </div>
              <div className="h-3 w-full bg-gray-200 rounded animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Staff & Student Oversight Component - Server Component
 * Administrative oversight summaries
 */
async function StaffStudentOversight({
  schoolId,
  sessionId,
  sessionStartDate,
}: {
  schoolId: string
  sessionId: string | null
  sessionStartDate: string | null
}) {
  const adminSupabase = createAdminSupabaseClient()
  const RECOMMENDED_CLASS_LIMIT = 45

  const [staffRes, studentRes, classRes, withdrawnRemarksRes] = await Promise.all([
    adminSupabase
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('role', 'teacher')
      .eq('status', 'active'),
    adminSupabase
      .from('students')
      .select('id, gender, class_id, is_active, admission_date, updated_at')
      .eq('school_id', schoolId),
    adminSupabase
      .from('classes')
      .select('id, name, stream')
      .eq('school_id', schoolId),
    sessionId
      ? adminSupabase
          .from('class_teacher_remarks')
          .select('student_id')
          .eq('session_id', sessionId)
          .eq('promotion_status', 'withdrawn')
      : Promise.resolve({ data: [] }),
  ])

  const students = (studentRes.data || []) as Array<{
    id: string
    gender: string
    class_id: string | null
    is_active: boolean
    admission_date: string
    updated_at: string
  }>
  const schoolStudentIds = new Set(students.map((s) => s.id))

  const totalStaff = staffRes.count || 0
  const activeStudents = students.filter((s) => s.is_active)
  const totalStudents = activeStudents.length

  const genderDistribution = {
    male: activeStudents.filter((s) => s.gender === 'male').length,
    female: activeStudents.filter((s) => s.gender === 'female').length,
  }

  const newAdmissionsThisTerm = sessionStartDate
    ? activeStudents.filter((s) => s.admission_date >= sessionStartDate).length
    : 0

  const withdrawnRemarksCount = ((withdrawnRemarksRes.data || []) as Array<{ student_id: string }>).filter(
    (r) => schoolStudentIds.has(r.student_id)
  ).length
  const inactiveSinceStartCount = sessionStartDate
    ? students.filter((s) => !s.is_active && s.updated_at >= sessionStartDate).length
    : students.filter((s) => !s.is_active).length

  const withdrawalsCount = Math.max(withdrawnRemarksCount, inactiveSinceStartCount)

  const countByClass = new Map<string, number>()
  activeStudents.forEach((s) => {
    if (!s.class_id) return
    countByClass.set(s.class_id, (countByClass.get(s.class_id) || 0) + 1)
  })

  const overcrowdedClasses = ((classRes.data || []) as Array<{ id: string; name: string; stream: string | null }>)
    .map((cls) => ({
      id: cls.id,
      name: cls.stream ? `${cls.name} ${cls.stream}` : cls.name,
      studentCount: countByClass.get(cls.id) || 0,
    }))
    .filter((cls) => cls.studentCount > RECOMMENDED_CLASS_LIMIT)

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Staff & Student Oversight</h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100">Staff Overview</h3>
              <Link href="/school-admin/teachers" className="text-xs text-blue-600 hover:text-blue-700">
                View All
              </Link>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-green-600" />
                  <span className="text-sm text-gray-600 dark:text-gray-300">Active Teachers</span>
                </div>
                <span className="text-xl font-bold text-gray-900 dark:text-gray-100">{totalStaff}</span>
              </div>
              <div className="text-xs text-gray-500 pt-2 border-t">
                Teaching staff with active school profiles
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100">Student Enrollment</h3>
              <Link href="/school-admin/students" className="text-xs text-blue-600 hover:text-blue-700">
                View All
              </Link>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-blue-600" />
                  <span className="text-sm text-gray-600 dark:text-gray-300">Total Active Students</span>
                </div>
                <span className="text-xl font-bold text-gray-900 dark:text-gray-100">{totalStudents}</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t text-xs">
                <span className="text-gray-600">Male: {genderDistribution.male}</span>
                <span className="text-gray-600">Female: {genderDistribution.female}</span>
                <span className="text-gray-500">
                  {totalStudents > 0
                    ? `${Math.round((genderDistribution.male / totalStudents) * 100)}% / ${Math.round((genderDistribution.female / totalStudents) * 100)}%`
                    : '0% / 0%'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Admissions & Withdrawals</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-blue-600" />
                  <span className="text-sm text-gray-600 dark:text-gray-300">New Admissions (This Term)</span>
                </div>
                <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">{newAdmissionsThisTerm}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingDown className="h-5 w-5 text-orange-600" />
                  <span className="text-sm text-gray-600 dark:text-gray-300">Withdrawals / Inactive</span>
                </div>
                <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">{withdrawalsCount}</span>
              </div>
              <div className="text-xs text-gray-500 pt-2 border-t">
                Derived from student admission dates and archived/withdrawn records
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Class Population</h3>
            {overcrowdedClasses.length > 0 ? (
              <div className="space-y-2">
                {overcrowdedClasses.slice(0, 3).map((cls) => (
                  <div key={cls.id} className="flex items-center justify-between p-2 bg-amber-50 border border-amber-200 rounded">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span className="text-sm font-medium text-amber-900">{cls.name}</span>
                    </div>
                    <span className="text-xs text-amber-700">
                      {cls.studentCount}/{RECOMMENDED_CLASS_LIMIT} students
                    </span>
                  </div>
                ))}
                {overcrowdedClasses.length > 3 && (
                  <p className="text-xs text-gray-500 text-center pt-2">
                    +{overcrowdedClasses.length - 3} more overcrowded classes
                  </p>
                )}
              </div>
            ) : (
              <div className="text-center py-4">
                <CheckCircle2 className="h-8 w-8 text-green-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">All classes within threshold ({RECOMMENDED_CLASS_LIMIT} max)</p>
                <p className="text-xs text-gray-500 mt-1">No overcrowding detected</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function OversightSkeleton() {
  return (
    <div>
      <div className="h-6 w-64 bg-gray-200 rounded mb-4 animate-pulse" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-5">
              <div className="h-5 w-32 bg-gray-200 rounded animate-pulse mb-4" />
              <div className="space-y-3">
                <div className="h-4 w-full bg-gray-200 rounded animate-pulse" />
                <div className="h-4 w-3/4 bg-gray-200 rounded animate-pulse" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Settings & Configuration Component - Server Component
 * School-level configuration summaries read from school_settings & academic_sessions
 */
async function SettingsConfiguration({
  schoolId,
  sessionRow,
}: {
  schoolId: string
  sessionRow: { id: string; academic_year: string; term: number } | null
}) {
  const effectiveSettings = await getEffectiveSchoolSettings(schoolId)

  const visibilityLabelMap = {
    parent_enabled: 'Parent & Student Access Enabled',
    published_only: 'Published Results Only',
    restricted: 'Staff / Admin Only',
  }

  const configItems = [
    {
      title: 'Grading Scale',
      description: 'Configure grading scales, passing marks, and grade boundaries',
      value: effectiveSettings.gradingScheme === 'custom' ? 'Custom Overrides' : 'Default (A-F)',
      href: '/school-admin/settings',
      icon: <Award className="h-5 w-5" />,
      color: 'text-purple-600 bg-purple-50',
    },
    {
      title: 'Academic Calendar',
      description: 'Manage terms, holidays, and important academic dates',
      value: sessionRow ? `${sessionRow.academic_year} (Term ${sessionRow.term})` : 'Not configured',
      href: '/school-admin/academic-sessions',
      icon: <Calendar className="h-5 w-5" />,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      title: 'Promotion Rules',
      description: 'Set promotion criteria, minimum scores, and advancement requirements',
      value: effectiveSettings.showPromotionTerm3 ? 'Term 3 Promotion Active' : 'Manual Promotion Only',
      href: '/school-admin/grading-promotion',
      icon: <TrendingUp className="h-5 w-5" />,
      color: 'text-green-600 bg-green-50',
    },
    {
      title: 'Assessment Weighting',
      description: 'Configure CA vs. Exam split and overall score calculation',
      value: `${effectiveSettings.caWeight}% CA / ${effectiveSettings.examWeight}% Exam`,
      href: '/school-admin/settings',
      icon: <Scale className="h-5 w-5" />,
      color: 'text-orange-600 bg-orange-50',
    },
    {
      title: 'Result Visibility',
      description: 'Control who can view results and when they are published',
      value: visibilityLabelMap[effectiveSettings.resultVisibility],
      href: '/school-admin/settings',
      icon: <Shield className="h-5 w-5" />,
      color: 'text-indigo-600 bg-indigo-50',
    },
  ]

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">School Configuration</h2>
        <Link href="/school-admin/settings" className="text-sm text-blue-600 hover:text-blue-700 font-medium">
          Advanced Settings
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {configItems.map((item) => (
          <ConfigCard key={item.title} item={item} />
        ))}
      </div>

      <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-amber-900">Configuration Notice</p>
            <p className="text-xs text-amber-700 mt-1">
              Changes to school settings are audited and override platform defaults. Ensure changes are reviewed before applying.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function ConfigCard({
  item,
}: {
  item: {
    title: string
    description: string
    value: string
    href: string
    icon: React.ReactNode
    color: string
  }
}) {
  return (
    <Link href={item.href}>
      <Card className="border border-gray-200 hover:shadow-md transition-shadow cursor-pointer h-full">
        <CardContent className="p-4">
          <div className="flex items-start gap-3 mb-3">
            <div className={`p-2 rounded-lg ${item.color}`}>{item.icon}</div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-sm mb-1">{item.title}</h3>
              <p className="text-xs text-gray-600 dark:text-gray-300 line-clamp-2">{item.description}</p>
            </div>
          </div>
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Current:</span>
              <span className="text-xs font-medium text-gray-900 dark:text-gray-100">{item.value}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function SettingsConfigSkeleton() {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="h-6 w-48 bg-gray-200 rounded animate-pulse" />
        <div className="h-5 w-32 bg-gray-200 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {[...Array(5)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start gap-3 mb-3">
                <div className="h-9 w-9 bg-gray-200 rounded-lg animate-pulse" />
                <div className="flex-1">
                  <div className="h-4 w-24 bg-gray-200 rounded animate-pulse mb-2" />
                  <div className="h-3 w-full bg-gray-200 rounded animate-pulse" />
                </div>
              </div>
              <div className="h-4 w-full bg-gray-200 rounded animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-4 h-20 bg-gray-200 rounded-lg animate-pulse" />
    </div>
  )
}

/**
 * Activity Log Component - Server Component
 * Accountability and audit trail interface matching migrations 014 & 042
 */
async function ActivityLog({ schoolId }: { schoolId: string }) {
  const adminSupabase = createAdminSupabaseClient()

  const { data: rawActivities } = await adminSupabase
    .from('audit_logs')
    .select('id, actor_user_id, actor_role, action_type, entity_type, entity_id, metadata, created_at')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(10)

  const activityRows = (rawActivities || []) as Array<{
    id: string
    actor_user_id: string
    actor_role: string | null
    action_type: string
    entity_type: string
    entity_id: string | null
    metadata: Record<string, unknown> | null
    created_at: string
  }>

  const actorIds = [...new Set(activityRows.map((a) => a.actor_user_id).filter(Boolean))]
  const actorMap = new Map<string, { full_name: string | null; role: string | null }>()

  if (actorIds.length > 0) {
    const { data: profiles } = await adminSupabase
      .from('user_profiles')
      .select('user_id, full_name, role')
      .in('user_id', actorIds)

    ;((profiles || []) as Array<{ user_id: string; full_name: string | null; role: string | null }>).forEach((p) => {
      actorMap.set(p.user_id, { full_name: p.full_name, role: p.role })
    })
  }

  const activities: ActivityLogRow[] = activityRows.map((row) => ({
    ...row,
    actor: actorMap.get(row.actor_user_id) || null,
  }))

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Recent Activity</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">Last 10 school actions</span>
        </div>
      </div>

      {activities.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {activities.map((activity) => (
                <ActivityLogItem key={activity.id} activity={activity} />
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6">
            <div className="text-center py-8">
              <History className="h-12 w-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-600 font-medium">No activity logged yet</p>
              <p className="text-sm text-gray-500 mt-1">
                Activity will appear here as actions are performed in the system
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
        <div className="flex items-start gap-2">
          <Shield className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-blue-900">Audit Trail</p>
            <p className="text-xs text-blue-700 mt-1">
              All administrative actions are logged for accountability. Logs are read-only and cannot be modified or deleted.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function ActivityLogItem({ activity }: { activity: ActivityLogRow }) {
  const actionTypeConfig: Record<string, { icon: React.ReactNode; color: string }> = {
    create: { icon: <UserPlus className="h-4 w-4" />, color: 'text-green-600 bg-green-50' },
    update: { icon: <Settings className="h-4 w-4" />, color: 'text-blue-600 bg-blue-50' },
    delete: { icon: <UserMinus className="h-4 w-4" />, color: 'text-red-600 bg-red-50' },
    import: { icon: <FileText className="h-4 w-4" />, color: 'text-purple-600 bg-purple-50' },
    override: { icon: <AlertTriangle className="h-4 w-4" />, color: 'text-amber-600 bg-amber-50' },
    publish: { icon: <Eye className="h-4 w-4" />, color: 'text-indigo-600 bg-indigo-50' },
    lock: { icon: <Lock className="h-4 w-4" />, color: 'text-gray-600 bg-gray-50' },
    unlock: { icon: <Unlock className="h-4 w-4" />, color: 'text-gray-600 bg-gray-50' },
  }

  const normalized = (activity.action_type || 'update').toLowerCase()
  const matchedKey =
    Object.keys(actionTypeConfig).find((key) => normalized.includes(key)) || 'update'
  const config = actionTypeConfig[matchedKey]

  const actorName = activity.actor?.full_name || 'System'
  const actorRole = activity.actor_role || activity.actor?.role || 'system'

  const metadataSummary = activity.metadata
    ? Object.entries(activity.metadata)
        .filter(([k]) => k !== 'schoolId' && k !== 'school_id' && k !== 'assumption' && k !== 'actorRole')
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' • ')
    : ''

  return (
    <div className="p-4 hover:bg-gray-50 dark:hover:bg-gray-900/50 transition-colors">
      <div className="flex items-start gap-3">
        <div className={`p-2 rounded-lg ${config.color} flex-shrink-0`}>{config.icon}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2 mb-1">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {activity.action_type.replace(/_/g, ' ')}
            </p>
            <time className="text-xs text-gray-500 flex-shrink-0">
              {new Date(activity.created_at).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {activity.entity_type} • by {actorName} ({actorRole.replace(/_/g, ' ')})
          </p>
          {metadataSummary && (
            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400 truncate font-mono">
              {metadataSummary}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function ActivityLogSkeleton() {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="h-6 w-40 bg-gray-200 rounded animate-pulse" />
        <div className="h-5 w-32 bg-gray-200 rounded animate-pulse" />
      </div>
      <Card>
        <CardContent className="p-0">
          <div className="divide-y divide-gray-100">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 bg-gray-200 rounded-lg animate-pulse flex-shrink-0" />
                  <div className="flex-1">
                    <div className="h-4 w-48 bg-gray-200 rounded animate-pulse mb-2" />
                    <div className="h-3 w-64 bg-gray-200 rounded animate-pulse" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <div className="mt-3 h-16 bg-gray-200 rounded-lg animate-pulse" />
    </div>
  )
}

interface PriorityAlertItem {
  id: string
  type: 'unsubmitted_marks' | 'overdue_submissions' | 'missing_class_teacher' | 'pending_approvals' | 'pending_promotions'
  severity: 'high' | 'medium' | 'low'
  title: string
  description: string
  href: string
}

interface ActivityActor {
  full_name?: string | null
  role?: string | null
}

interface ActivityLogRow {
  id: string
  action_type: string
  entity_type: string
  entity_id: string | null
  actor_role: string | null
  metadata: Record<string, unknown> | null
  created_at: string
  actor?: ActivityActor | null
}
