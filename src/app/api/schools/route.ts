import { NextResponse } from 'next/server'
import { createAdminSupabaseClient, createServerComponentClient } from '@/lib/supabase'
import { EducationLevel, StreamType, provisionSchoolAcademicStructure } from '@/lib/school-provisioning'
import { provisionSchoolAdminAccount } from '@/lib/school-admin-onboarding'

type CreateSchoolBody = {
  name: string
  motto?: string | null
  address?: string | null
  phone?: string | null
  email?: string | null
  website?: string | null
  logo_url?: string | null
  stamp_url?: string | null
  head_signature_url?: string | null
  status?: 'active' | 'inactive'
  education_levels: EducationLevel[]
  stream_type: StreamType
  stream_count?: number | null
  headmaster_name?: string
  headmaster_email?: string
  headmaster_staff_id?: string
  headmaster_phone?: string
}

async function requireSuperAdminForApi() {
  const supabase = await createServerComponentClient()
  const admin = createAdminSupabaseClient()

  const { data: authResult, error: authError } = await supabase.auth.getUser()
  if (authError || !authResult.user) {
    return { error: NextResponse.json({ error: 'Not authenticated' }, { status: 401 }) }
  }

  const { data: profile, error: profileError } = await admin
    .from('user_profiles')
    .select('role, full_name')
    .eq('user_id', authResult.user.id)
    .maybeSingle()

  if (profileError || !profile) {
    return { error: NextResponse.json({ error: 'Profile not found' }, { status: 404 }) }
  }

  if (profile.role !== 'super_admin') {
    return { error: NextResponse.json({ error: 'SysAdmin privileges required' }, { status: 403 }) }
  }

  return { admin, actorUserId: authResult.user.id, actorName: profile.full_name || authResult.user.email || 'Super Admin' }
}

function validateSchoolPayload(payload: CreateSchoolBody): string | null {
  if (!payload.name?.trim()) return 'School name is required'

  const levels = payload.education_levels || []
  if (!levels.length) return 'Select at least one education level'

  const allowedLevels: EducationLevel[] = ['KG', 'PRIMARY', 'JHS', 'SHS', 'SHTS']
  if (levels.some((level) => !allowedLevels.includes(level))) {
    return 'Invalid education level supplied'
  }

  if (!['single', 'double', 'cluster'].includes(payload.stream_type)) {
    return 'Invalid stream type'
  }

  if (payload.stream_type === 'cluster') {
    if (!payload.stream_count || payload.stream_count < 2 || payload.stream_count > 26) {
      return 'Cluster stream count must be between 2 and 26'
    }
  }

  if (payload.stream_type !== 'cluster' && payload.stream_count) {
    return 'Stream count is only allowed for cluster stream type'
  }

  if (!payload.headmaster_name?.trim()) return 'Headmaster name is required'
  if (!payload.headmaster_email?.trim()) return 'Headmaster email is required'
  if (!payload.headmaster_staff_id?.trim()) return 'Headmaster staff ID is required'

  return null
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  if (
    error !== null &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  return fallback
}

function getSchoolInsertErrorMessage(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42703':
      return "The database reports a missing school column. Verify the migration that adds it was applied to the Supabase project configured by NEXT_PUBLIC_SUPABASE_URL."
    case 'PGRST204': {
      const missingColumn = error.message?.match(
        /Could not find the '([^']+)' column of '([^']+)' in the schema cache/
      )
      const missingColumnName = missingColumn?.[1]
      const missingField = missingColumn
        ? `Column "${missingColumnName}" on table "${missingColumn[2]}" is missing from the API schema cache.`
        : 'A field is missing from the API schema cache.'
      const migrationHint = missingColumnName === 'status'
        ? 'Apply migration 007_add_school_status.sql if needed.'
        : ['education_levels', 'stream_type', 'stream_count'].includes(missingColumnName || '')
          ? 'Apply migration 033_school_academics_and_subject_configuration.sql if needed.'
          : 'Verify the migration that adds this column has been applied.'
      return `${missingField} ${migrationHint} Confirm the app's NEXT_PUBLIC_SUPABASE_URL points to that project, then run \`NOTIFY pgrst, 'reload schema';\` in its SQL Editor and retry.`
    }
    case '23514':
      return 'The school settings violate a database constraint. Check the education levels and stream configuration.'
    case '23505':
      return 'A school with these details already exists.'
    case '42501':
      return 'The database rejected the school creation request because of permissions or row-level security.'
    default:
      return 'The database rejected the school creation request. Check the server logs for the database error.'
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdminForApi()
    if ('error' in auth) return auth.error

    const body = (await request.json()) as CreateSchoolBody
    const validationError = validateSchoolPayload(body)
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 })
    }

    const admin = auth.admin

    const { data: insertedSchool, error: insertError } = await admin
      .from('schools')
      .insert({
        name: body.name.trim(),
        motto: body.motto || null,
        address: body.address || null,
        phone: body.phone || null,
        email: body.email || null,
        website: body.website || null,
        logo_url: body.logo_url || null,
        stamp_url: body.stamp_url || null,
        head_signature_url: body.head_signature_url || null,
        status: body.status || 'active',
        education_levels: body.education_levels,
        stream_type: body.stream_type,
        stream_count: body.stream_type === 'cluster' ? body.stream_count ?? null : null,
      })
      .select('*')
      .single()

    if (insertError || !insertedSchool) {
      console.error('School creation failed:', insertError)
      return NextResponse.json(
        {
          error: getSchoolInsertErrorMessage(insertError || { message: 'No school row was returned' }),
          code: insertError?.code || 'SCHOOL_INSERT_FAILED',
        },
        { status: 500 }
      )
    }

    let provision: Awaited<ReturnType<typeof provisionSchoolAcademicStructure>> | null = null
    let setupWarning: string | null = null
    try {
      provision = await provisionSchoolAcademicStructure(insertedSchool.id)
    } catch (error) {
      console.error(`Academic setup failed for school ${insertedSchool.id}:`, error)
      setupWarning = `academic setup failed: ${getErrorMessage(error, 'unknown database error')}. The school was created; check server logs before retrying setup.`
    }

    let adminCredentials: Awaited<ReturnType<typeof provisionSchoolAdminAccount>> | null = null
    let onboardingWarning: string | null = null

    if (body.headmaster_email && body.headmaster_name) {
      try {
        adminCredentials = await provisionSchoolAdminAccount({
          schoolId: insertedSchool.id,
          schoolName: insertedSchool.name,
          adminName: body.headmaster_name,
          adminEmail: body.headmaster_email,
          staffId: body.headmaster_staff_id || '',
          phone: body.headmaster_phone || null,
          actorUserId: auth.actorUserId,
        })
      } catch (error) {
        onboardingWarning = getErrorMessage(error, 'Failed to create school admin account')
        console.error('School admin onboarding failed:', error)
      }
    }

    return NextResponse.json(
      {
        school: insertedSchool,
        setup: provision,
        admin_credentials: adminCredentials,
        warning: [setupWarning, onboardingWarning].filter(Boolean).join(' ') || null,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error('Error in school POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
