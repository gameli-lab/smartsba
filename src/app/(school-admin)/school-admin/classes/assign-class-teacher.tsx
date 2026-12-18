"use client"

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { setClassTeacher } from './actions'

interface TeacherOption {
  id: string
  full_name: string
  staff_id: string
  is_active: boolean
}

interface Props {
  classId: string
  currentTeacherId: string | null
  teachers: TeacherOption[]
}

export function AssignClassTeacher({ classId, currentTeacherId, teachers }: Props) {
  const router = useRouter()
  const [value, setValue] = useState(currentTeacherId || '')
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const autosaveFormRef = useRef<HTMLFormElement>(null)

  const activeTeachers = teachers.filter((t) => t.is_active)

  const notifyAutosave = () => {
    autosaveFormRef.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const handleSave = () => {
    setError(null)
    startTransition(async () => {
      const result = await setClassTeacher(classId, value)
      if (!result.success) {
        setError(result.error || 'Failed to set class teacher')
        return
      }
      autosaveFormRef.current?.requestSubmit()
      autosaveFormRef.current?.reset()
      router.refresh()
    })
  }

  const hasChange = value !== (currentTeacherId || '')

  return (
    <div className="space-y-2">
      <form
        ref={autosaveFormRef}
        className="hidden"
        data-autosave-mode="draft"
        data-autosave-key={`assign-class-teacher-${classId}`}
        onSubmit={(event) => event.preventDefault()}
      >
        <input
          type="hidden"
          name="class_teacher_assignment"
          data-autosave-field
          value={JSON.stringify({ teacherId: value })}
          onChange={(event) => {
            try {
              const parsed: unknown = JSON.parse(event.target.value)
              if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new Error('Invalid saved class teacher assignment.')
              }
              const teacherId = (parsed as Record<string, unknown>).teacherId
              if (typeof teacherId !== 'string') {
                throw new Error('Invalid saved class teacher assignment.')
              }
              setValue(teacherId)
            } catch (error) {
              console.error('Unable to restore the saved class teacher assignment:', error)
              setError('The saved class teacher assignment could not be restored.')
            }
          }}
        />
      </form>
      {activeTeachers.length === 0 ? (
        <p className="text-xs text-gray-500">No active teachers available to assign.</p>
      ) : (
        <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
          <div className="w-full sm:w-64">
            <Select
              value={value}
              onValueChange={(nextValue) => {
                setValue(nextValue)
                notifyAutosave()
              }}
              disabled={isPending}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select class teacher" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No class teacher</SelectItem>
                {activeTeachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.full_name} ({teacher.staff_id})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleSave} disabled={isPending || !hasChange} size="sm">
            {isPending ? 'Saving...' : 'Save'}
          </Button>
        </div>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}
