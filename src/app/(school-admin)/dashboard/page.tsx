import { redirect } from 'next/navigation'
import { requireSchoolAdminContext } from '@/lib/auth-guards'

export default async function LegacySchoolAdminDashboardPage() {
  await requireSchoolAdminContext()
  redirect('/school-admin')
}
