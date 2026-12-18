const mockRpc = jest.fn()

jest.mock('@/lib/supabase', () => ({
  createAdminSupabaseClient: () => ({ rpc: mockRpc }),
}))

import { provisionSchoolAcademicStructure } from '@/lib/school-provisioning'

type RpcResult = {
  data: Array<{ created_count: number }> | null
  error: Error | null
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })

  return { promise, resolve }
}

describe('provisionSchoolAcademicStructure', () => {
  beforeEach(() => mockRpc.mockReset())

  it('runs class generation and settings seeding before seeding class subjects', async () => {
    const classes = deferred<RpcResult>()
    const settings = deferred<RpcResult>()
    const classSubjects = deferred<RpcResult>()
    mockRpc
      .mockReturnValueOnce(classes.promise)
      .mockReturnValueOnce(settings.promise)
      .mockReturnValueOnce(classSubjects.promise)

    const setupPromise = provisionSchoolAcademicStructure('school-id')

    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenNthCalledWith(1, 'generate_school_classes', { p_school_id: 'school-id' })

    classes.resolve({ data: [{ created_count: 2 }], error: null })
    await Promise.resolve()
    expect(mockRpc).toHaveBeenCalledTimes(2)
    expect(mockRpc).toHaveBeenNthCalledWith(2, 'seed_school_subject_settings', { p_school_id: 'school-id' })

    settings.resolve({ data: [{ created_count: 3 }], error: null })
    await Promise.resolve()
    expect(mockRpc).toHaveBeenCalledTimes(3)
    expect(mockRpc).toHaveBeenNthCalledWith(3, 'seed_class_subjects_from_settings', { p_school_id: 'school-id' })

    classSubjects.resolve({ data: [{ created_count: 4 }], error: null })
    await expect(setupPromise).resolves.toEqual({
      generatedClasses: 2,
      seededSubjectSettings: 3,
      seededClassSubjects: 4,
    })
  })

  it('stops provisioning when class generation fails', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: new Error('class generation failed') })

    await expect(provisionSchoolAcademicStructure('school-id')).rejects.toThrow('class generation failed')
    expect(mockRpc).toHaveBeenCalledTimes(1)
  })
})
