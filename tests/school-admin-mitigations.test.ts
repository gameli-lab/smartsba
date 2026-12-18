import { requireSchoolAdminContext } from '@/lib/auth-guards'
import { createScore, updateScore } from '@/app/(school-admin)/school-admin/scores-assessments/actions'
import { setStudentPromotion, bulkPromoteStudents } from '@/app/(school-admin)/school-admin/grading-promotion/actions'
import { setCurrentSession, deleteAcademicSession } from '@/app/(school-admin)/school-admin/academic-sessions/actions'
import { saveSettings } from '@/app/(school-admin)/school-admin/settings/actions'
import { updateClassResultsStatus } from '@/app/(school-admin)/school-admin/results-actions'

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}))

jest.mock('@/lib/auth-guards', () => ({
  requireSchoolAdminContext: jest.fn(),
}))

jest.mock('@/lib/audit', () => ({
  logAssumptionAwareAudit: jest.fn().mockResolvedValue(undefined),
}))

function createMockBuilder(result: any) {
  const builder: any = {
    select: jest.fn(() => builder),
    insert: jest.fn(() => builder),
    update: jest.fn(() => builder),
    upsert: jest.fn(() => builder),
    delete: jest.fn(() => builder),
    eq: jest.fn(() => builder),
    in: jest.fn(() => builder),
    single: jest.fn(() => Promise.resolve(result)),
    maybeSingle: jest.fn(() => Promise.resolve(result)),
  }
  builder.then = (onFulfilled: any, onRejected: any) => Promise.resolve(result).then(onFulfilled, onRejected)
  return builder
}

describe('School Admin Mitigations', () => {
  const baseContext = {
    user: { id: 'admin-user-1' },
    actorUser: { id: 'admin-user-1' },
    profile: { id: 'profile-1', user_id: 'admin-user-1', school_id: 'school-1', role: 'school_admin' },
    schoolId: 'school-1',
    isAssumed: false,
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  test('createScore omits generated total_score and enforces school weights', async () => {
    let insertedScorePayload: any = null

    const scopedClient = {
      from: (table: string) => {
        if (table === 'students') {
          return createMockBuilder({ data: { id: 'stu-1', school_id: 'school-1', class_id: 'cls-1' }, error: null })
        }
        if (table === 'subjects') {
          return createMockBuilder({ data: { id: 'sub-1', school_id: 'school-1' }, error: null })
        }
        if (table === 'academic_sessions') {
          return createMockBuilder({ data: { id: 'sess-1', school_id: 'school-1' }, error: null })
        }
        if (table === 'scores') {
          const b: any = {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: () => Promise.resolve({ data: null, error: null }),
                  }),
                }),
              }),
            }),
            insert: (payload: any) => {
              insertedScorePayload = payload
              return {
                select: () => ({
                  single: () => Promise.resolve({ data: { id: 'score-1' }, error: null }),
                }),
              }
            },
          }
          return b
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    const adminClient = {
      from: (table: string) => {
        if (table === 'school_settings') {
          return createMockBuilder({ data: { ca_weight: 30, exam_weight: 70 }, error: null })
        }
        if (table === 'results_publication_status') {
          return createMockBuilder({ data: { status: 'draft' }, error: null })
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: adminClient,
    })

    // CA 35 exceeds school setting ca_weight = 30
    const badRes = await createScore({
      student_id: 'stu-1',
      subject_id: 'sub-1',
      session_id: 'sess-1',
      ca_score: 35,
      exam_score: 50,
    })
    expect(badRes.success).toBe(false)
    expect(badRes.error).toContain('0 and 30')

    // Valid score omits total_score
    const okRes = await createScore({
      student_id: 'stu-1',
      subject_id: 'sub-1',
      session_id: 'sess-1',
      ca_score: 25,
      exam_score: 60,
    })
    expect(okRes.success).toBe(true)
    expect(insertedScorePayload).toBeTruthy()
    expect('total_score' in insertedScorePayload).toBe(false)
    expect(insertedScorePayload.ca_score).toBe(25)
    expect(insertedScorePayload.exam_score).toBe(60)
    expect(insertedScorePayload.grade).toBe('A')
  })

  test('updateScore blocks edits when class results are locked', async () => {
    const scopedClient = {
      from: (table: string) => {
        if (table === 'scores') {
          return createMockBuilder({
            data: { id: 'score-1', student_id: 'stu-1', session_id: 'sess-1', ca_score: 20, exam_score: 50 },
            error: null,
          })
        }
        if (table === 'students') {
          return createMockBuilder({ data: { id: 'stu-1', school_id: 'school-1', class_id: 'cls-1' }, error: null })
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    const adminClient = {
      from: (table: string) => {
        if (table === 'school_settings') {
          return createMockBuilder({ data: { ca_weight: 40, exam_weight: 60 }, error: null })
        }
        if (table === 'results_publication_status') {
          return createMockBuilder({ data: { status: 'locked' }, error: null })
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: adminClient,
    })

    const res = await updateScore({ id: 'score-1', ca_score: 30 })
    expect(res.success).toBe(false)
    expect(res.error).toContain('locked')
  })

  test('setStudentPromotion & bulkPromoteStudents validate Term 3 correctly', async () => {
    let remarkInsertPayload: any = null

    const scopedClient = {
      from: (table: string) => {
        if (table === 'students') {
          return createMockBuilder({ data: [{ id: 'stu-1', school_id: 'school-1' }], error: null })
        }
        if (table === 'academic_sessions') {
          return createMockBuilder({ data: { id: 'sess-3', school_id: 'school-1', term: 3 }, error: null })
        }
        if (table === 'classes') {
          return createMockBuilder({ data: { id: 'cls-2', school_id: 'school-1' }, error: null })
        }
        if (table === 'class_teacher_remarks') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: () => Promise.resolve({ data: null, error: null }),
                }),
              }),
            }),
            insert: (payload: any) => {
              remarkInsertPayload = payload
              return Promise.resolve({ error: null })
            },
          }
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    // For setStudentPromotion, students .single() returns single object
    const singleStudentClient = {
      from: (table: string) => {
        if (table === 'students') {
          return createMockBuilder({ data: { id: 'stu-1', school_id: 'school-1', user_id: 'u-1' }, error: null })
        }
        return scopedClient.from(table)
      },
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: singleStudentClient,
      adminSupabase: { from: () => createMockBuilder({ data: null, error: null }) },
    })

    const singleRes = await setStudentPromotion({
      student_id: 'stu-1',
      session_id: 'sess-3',
      promotion_status: 'promoted',
      next_class_id: 'cls-2',
    })
    expect(singleRes.success).toBe(true)
    expect(remarkInsertPayload.promotion_status).toBe('promoted')

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: { from: () => createMockBuilder({ data: null, error: null }) },
    })

    const bulkRes = await bulkPromoteStudents({
      class_id: 'cls-1',
      current_session_id: 'sess-3',
      next_class_id: 'cls-2',
      student_ids: ['stu-1'],
    })
    expect(bulkRes.success).toBe(true)
    expect(bulkRes.result).toEqual({ promoted: 1, failed: 0 })
  })

  test('setCurrentSession uses atomic RPC and deleteAcademicSession blocks sessions with scores', async () => {
    const rpcMock = jest.fn().mockResolvedValue({ error: null })

    const scopedClient = {
      from: () =>
        createMockBuilder({
          data: { id: 'sess-2', school_id: 'school-1', is_current: false, academic_year: '2025/2026', term: 2 },
          error: null,
        }),
      rpc: rpcMock,
    }

    const adminWithScores = {
      from: (table: string) => {
        if (table === 'scores') return createMockBuilder({ count: 4 })
        return createMockBuilder({ count: 0 })
      },
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: adminWithScores,
    })

    const switchRes = await setCurrentSession('sess-2')
    expect(switchRes.success).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('set_current_academic_session', {
      p_school_id: 'school-1',
      p_session_id: 'sess-2',
    })

    const delRes = await deleteAcademicSession('sess-2')
    expect(delRes.success).toBe(false)
    expect(delRes.error).toContain('recorded scores')
  })

  test('saveSettings validates weight sum and persists to school_settings', async () => {
    let upsertedPayload: any = null

    const scopedClient = {
      from: () => ({
        upsert: (payload: any) => {
          upsertedPayload = payload
          return Promise.resolve({ error: null })
        },
      }),
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: scopedClient,
    })

    const invalid = await saveSettings({
      gradingScheme: 'default',
      caWeight: 50,
      examWeight: 60,
      showPositions: true,
      showPromotionTerm3: true,
      reportTemplate: 'standard',
      resultVisibility: 'parent_enabled',
      featureToggles: { qrVerification: true, enableExports: true },
    })
    expect(invalid.success).toBe(false)

    const valid = await saveSettings({
      gradingScheme: 'custom',
      caWeight: 30,
      examWeight: 70,
      showPositions: false,
      showPromotionTerm3: true,
      reportTemplate: 'compact',
      resultVisibility: 'published_only',
      featureToggles: { qrVerification: false, enableExports: true },
    })
    expect(valid.success).toBe(true)
    expect(upsertedPayload.ca_weight).toBe(30)
    expect(upsertedPayload.exam_weight).toBe(70)
    expect(upsertedPayload.result_visibility).toBe('published_only')
  })

  test('updateClassResultsStatus updates results_publication_status for owned class and session', async () => {
    let upsertedStatus: any = null

    const scopedClient = {
      from: (table: string) => {
        if (table === 'classes') {
          return createMockBuilder({ data: { id: 'cls-1', name: 'JHS 1', school_id: 'school-1' }, error: null })
        }
        if (table === 'academic_sessions') {
          return createMockBuilder({ data: { id: 'sess-1', school_id: 'school-1' }, error: null })
        }
        if (table === 'results_publication_status') {
          return {
            upsert: (payload: any) => {
              upsertedStatus = payload
              return Promise.resolve({ error: null })
            },
          }
        }
        return createMockBuilder({ data: null, error: null })
      },
    }

    ;(requireSchoolAdminContext as jest.Mock).mockResolvedValue({
      ...baseContext,
      supabase: scopedClient,
      adminSupabase: scopedClient,
    })

    const res = await updateClassResultsStatus({
      classId: 'cls-1',
      sessionId: 'sess-1',
      status: 'locked',
    })
    expect(res.success).toBe(true)
    expect(upsertedStatus.status).toBe('locked')
    expect(upsertedStatus.school_id).toBe('school-1')
  })
})
