import { createAdminSupabaseClient } from '@/lib/supabase'
import { getResultsCompletion, getPendingPromotionsCount } from '@/lib/school-metrics'

jest.mock('@/lib/supabase', () => ({
  createAdminSupabaseClient: jest.fn(),
}))

function makeQueryResult(result: any) {
  const obj: any = {
    eq: () => obj,
    in: () => obj,
    or: () => obj,
    limit: () => obj,
    maybeSingle: () => Promise.resolve(result),
  }
  obj.then = (onFulfilled: any, onRejected: any) => Promise.resolve(result).then(onFulfilled, onRejected)
  return obj
}

describe('school-metrics helpers', () => {
  beforeEach(() => {
    ;(createAdminSupabaseClient as jest.Mock).mockReset()
  })

  test('getResultsCompletion returns zeros when no active students exist', async () => {
    const mockAdmin = {
      from: (table: string) => ({
        select: () => {
          if (table === 'students') return makeQueryResult({ data: [], error: null })
          return makeQueryResult({ data: [], error: null })
        },
      }),
    }

    ;(createAdminSupabaseClient as jest.Mock).mockReturnValue(mockAdmin)

    const res = await getResultsCompletion('school1', '1')
    expect(res).toEqual({ studentCount: 0, completedCount: 0, percent: 0 })
  })

  test('getResultsCompletion computes percent from class_subjects and scores', async () => {
    const mockAdmin = {
      from: (table: string) => ({
        select: () => {
          if (table === 'students') {
            return makeQueryResult({
              data: [
                { id: 's1', class_id: 'c1' },
                { id: 's2', class_id: 'c1' },
              ],
              error: null,
            })
          }
          if (table === 'academic_sessions') {
            return makeQueryResult({ data: { id: 'sess1', term: 1 }, error: null })
          }
          if (table === 'class_subjects') {
            return makeQueryResult({
              data: [
                { class_id: 'c1', subject_id: 'sub1' },
                { class_id: 'c1', subject_id: 'sub2' },
              ],
              error: null,
            })
          }
          if (table === 'subjects') {
            return makeQueryResult({ count: 2 })
          }
          if (table === 'scores') {
            return makeQueryResult({
              data: [
                { student_id: 's1', subject_id: 'sub1', ca_score: 30, exam_score: 50, total_score: 80 },
                { student_id: 's1', subject_id: 'sub2', ca_score: 25, exam_score: 45, total_score: 70 },
                { student_id: 's2', subject_id: 'sub1', ca_score: 20, exam_score: 40, total_score: 60 },
              ],
              error: null,
            })
          }
          return makeQueryResult({ data: [], error: null })
        },
      }),
    }

    ;(createAdminSupabaseClient as jest.Mock).mockReturnValue(mockAdmin)

    const res = await getResultsCompletion('school1', '1')
    expect(res.studentCount).toBe(2)
    expect(res.completedCount).toBe(1)
    expect(res.percent).toBe(50)
  })

  test('getPendingPromotionsCount returns undecided active students in Term 3 and 0 in other terms', async () => {
    const mockAdminTerm3 = {
      from: (table: string) => ({
        select: () => {
          if (table === 'academic_sessions') return makeQueryResult({ data: { id: 'sess3', term: 3 }, error: null })
          if (table === 'students') {
            return makeQueryResult({
              data: [{ id: 's1' }, { id: 's2' }, { id: 's3' }],
              error: null,
            })
          }
          if (table === 'class_teacher_remarks') {
            return makeQueryResult({
              data: [
                { student_id: 's1', promotion_status: 'promoted' },
                { student_id: 's2', promotion_status: 'pending' },
              ],
              error: null,
            })
          }
          return makeQueryResult({ data: [], error: null })
        },
      }),
    }

    ;(createAdminSupabaseClient as jest.Mock).mockReturnValue(mockAdminTerm3)
    const count = await getPendingPromotionsCount('school1', '3')
    expect(count).toBe(2)

    const mockAdminTerm1 = {
      from: (table: string) => ({
        select: () => {
          if (table === 'academic_sessions') return makeQueryResult({ data: { id: 'sess1', term: 1 }, error: null })
          return makeQueryResult({ data: [], error: null })
        },
      }),
    }
    ;(createAdminSupabaseClient as jest.Mock).mockReturnValue(mockAdminTerm1)
    const term1Count = await getPendingPromotionsCount('school1', '1')
    expect(term1Count).toBe(0)
  })
})
