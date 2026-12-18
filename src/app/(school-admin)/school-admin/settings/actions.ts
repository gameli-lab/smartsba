'use server'

import { revalidatePath } from 'next/cache'
import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { logAssumptionAwareAudit } from '@/lib/audit'
import type { SchoolSettings } from '@/types'

export interface SettingsInput {
  gradingScheme: 'default' | 'custom'
  caWeight: number
  examWeight: number
  showPositions: boolean
  showPromotionTerm3: boolean
  reportTemplate: 'standard' | 'compact'
  resultVisibility: 'parent_enabled' | 'published_only' | 'restricted'
  featureToggles: {
    qrVerification: boolean
    enableExports: boolean
  }
}

export async function getEffectiveSchoolSettings(schoolId: string): Promise<SettingsInput> {
  const { adminSupabase } = await requireSchoolAdminContext()

  const [{ data: schoolRow }, { data: systemRows }] = await Promise.all([
    adminSupabase
      .from('school_settings')
      .select('*')
      .eq('school_id', schoolId)
      .maybeSingle(),
    (adminSupabase as any)
      .from('system_settings')
      .select('setting_key, setting_value')
      .in('setting_key', ['grading.ca_weight', 'grading.exam_weight']),
  ])

  const sysMap = new Map<string, unknown>(
    ((systemRows || []) as Array<{ setting_key: string; setting_value: unknown }>).map((r) => [
      r.setting_key,
      r.setting_value,
    ])
  )

  const defaultCa = Number(sysMap.get('grading.ca_weight'))
  const defaultExam = Number(sysMap.get('grading.exam_weight'))
  const validSysWeights =
    !Number.isNaN(defaultCa) &&
    !Number.isNaN(defaultExam) &&
    defaultCa >= 0 &&
    defaultExam >= 0 &&
    defaultCa + defaultExam === 100

  const row = schoolRow as SchoolSettings | null

  return {
    gradingScheme: row?.grading_scheme ?? 'default',
    caWeight: row?.ca_weight ?? (validSysWeights ? defaultCa : 40),
    examWeight: row?.exam_weight ?? (validSysWeights ? defaultExam : 60),
    showPositions: row?.show_positions ?? true,
    showPromotionTerm3: row?.show_promotion_term3 ?? true,
    reportTemplate: row?.report_template ?? 'standard',
    resultVisibility: row?.result_visibility ?? 'parent_enabled',
    featureToggles: {
      qrVerification: row?.qr_verification ?? true,
      enableExports: row?.enable_exports ?? true,
    },
  }
}

export async function saveSettings(input: SettingsInput) {
  try {
    const { actorUser, schoolId, supabase, adminSupabase } = await requireSchoolAdminContext()

    const caWeight = Number(input.caWeight)
    const examWeight = Number(input.examWeight)

    if (
      Number.isNaN(caWeight) ||
      Number.isNaN(examWeight) ||
      !Number.isInteger(caWeight) ||
      !Number.isInteger(examWeight) ||
      caWeight < 0 ||
      examWeight < 0 ||
      caWeight + examWeight !== 100
    ) {
      return { success: false, error: 'CA weight and Exam weight must be whole numbers summing to 100.' }
    }

    const { error } = await (supabase as any)
      .from('school_settings')
      .upsert(
        {
          school_id: schoolId,
          grading_scheme: input.gradingScheme,
          ca_weight: caWeight,
          exam_weight: examWeight,
          show_positions: Boolean(input.showPositions),
          show_promotion_term3: Boolean(input.showPromotionTerm3),
          report_template: input.reportTemplate,
          qr_verification: Boolean(input.featureToggles?.qrVerification),
          enable_exports: Boolean(input.featureToggles?.enableExports),
          result_visibility: input.resultVisibility || 'parent_enabled',
          updated_by: actorUser.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'school_id' }
      )

    if (error) {
      console.error('Error saving school_settings:', error)
      return { success: false, error: `Failed to save settings: ${error.message}` }
    }

    await logAssumptionAwareAudit(adminSupabase, actorUser.id, 'school_settings_updated', 'school', schoolId, {
      schoolId,
      gradingScheme: input.gradingScheme,
      caWeight,
      examWeight,
      reportTemplate: input.reportTemplate,
      resultVisibility: input.resultVisibility,
    })

    revalidatePath('/school-admin/settings')
    revalidatePath('/school-admin')
    revalidatePath('/school-admin/scores-assessments')
    return { success: true }
  } catch (error) {
    console.error('Error in saveSettings:', error)
    return { success: false, error: 'An unexpected error occurred while saving settings.' }
  }
}
