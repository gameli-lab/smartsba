import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { SecurityClient } from './security-client'
import { AIFindingsBoard } from '@/components/ai/ai-findings-board'
import { UserProfile } from '@/types'
import { fetchLoginActivity } from './actions'

export default async function SecurityPage() {
  const { schoolId, supabase } = await requireSchoolAdminContext()

  const { data: userRows } = await supabase
    .from('user_profiles')
    .select('id, user_id, full_name, email, role, status')
    .eq('school_id', schoolId)
    .in('role', ['school_admin', 'teacher', 'student', 'parent'])
    .order('full_name', { ascending: true })

  const users = (userRows as Pick<UserProfile, 'id' | 'user_id' | 'full_name' | 'email' | 'role' | 'status'>[] | null) || []
  const loginActivity = await fetchLoginActivity(users.map((u) => u.user_id).filter(Boolean))

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Security & Access</h1>
        <p className="text-gray-600">Manage user access, revoke sessions, and review school activity.</p>
      </div>

      <SecurityClient users={users} loginActivity={loginActivity} />
      <AIFindingsBoard title="AI Security Findings (School Scope)" />
    </div>
  )
}
