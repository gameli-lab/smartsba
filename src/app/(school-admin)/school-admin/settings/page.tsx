import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { getEffectiveSchoolSettings } from './actions'
import { SettingsClient } from './settings-client'

export default async function SettingsPage() {
  const { schoolId } = await requireSchoolAdminContext()
  const initialSettings = await getEffectiveSchoolSettings(schoolId)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-600">Manage school-level grading, reporting, and visibility overrides.</p>
      </div>

      <SettingsClient initialSettings={initialSettings} />
    </div>
  )
}
