import { redirect } from 'next/navigation'
import { requireSchoolAdminContext } from '@/lib/auth-guards'

export default async function LegacyAnalyticsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSchoolAdminContext()
  const params = await searchParams
  const query = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (typeof value === 'string' && value) {
      query.set(key, value)
    }
  })

  const suffix = query.toString() ? `?${query.toString()}` : ''
  redirect(`/school-admin/analytics${suffix}`)
}
