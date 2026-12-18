'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { linkExistingParentToWard } from './actions'

interface ParentOption {
  id: string
  full_name: string
  email: string
}

interface StudentOption {
  id: string
  name: string
  admission_number: string
}

interface Props {
  parents: ParentOption[]
  students: StudentOption[]
}

export function LinkParentDialog({ parents, students }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [parentId, setParentId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [relationship, setRelationship] = useState('Guardian')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autosaveFormRef = useRef<HTMLFormElement>(null)

  const notifyAutosave = () => {
    autosaveFormRef.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const onSubmit = async () => {
    setIsSubmitting(true)
    setError(null)

    const result = await linkExistingParentToWard({
      parent_profile_id: parentId,
      student_id: studentId,
      relationship,
    })

    setIsSubmitting(false)

    if (!result.success) {
      setError(result.error || 'Failed to link parent')
      return
    }

    autosaveFormRef.current?.requestSubmit()
    autosaveFormRef.current?.reset()
    setOpen(false)
    setParentId('')
    setStudentId('')
    setRelationship('Guardian')
    router.refresh()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Link Existing Parent</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Link Existing Parent</DialogTitle>
          <DialogDescription>Attach an existing parent account to a ward.</DialogDescription>
        </DialogHeader>

        <form
          ref={autosaveFormRef}
          className="hidden"
          data-autosave-mode="draft"
          data-autosave-key="link-existing-parent"
          onSubmit={(event) => event.preventDefault()}
        >
          <input
            type="hidden"
            name="parent_link"
            data-autosave-field
            value={JSON.stringify({ parentId, studentId, relationship })}
            onChange={(event) => {
              try {
                const parsed: unknown = JSON.parse(event.target.value)
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  throw new Error('Invalid saved parent link.')
                }
                const draft = parsed as Record<string, unknown>
                if (
                  typeof draft.parentId !== 'string' ||
                  typeof draft.studentId !== 'string' ||
                  typeof draft.relationship !== 'string' ||
                  (draft.parentId && !parents.some((parent) => parent.id === draft.parentId)) ||
                  (draft.studentId && !students.some((student) => student.id === draft.studentId))
                ) {
                  throw new Error('The saved parent link references an unavailable record.')
                }
                setParentId(draft.parentId)
                setStudentId(draft.studentId)
                setRelationship(draft.relationship)
                setError(null)
              } catch (error) {
                console.error('Unable to restore the saved parent link:', error)
                setError('The saved parent link could not be restored.')
              }
            }}
          />
        </form>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Parent</Label>
            <Select
              value={parentId}
              onValueChange={(nextParentId) => {
                setParentId(nextParentId)
                notifyAutosave()
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select parent" />
              </SelectTrigger>
              <SelectContent>
                {parents.map((parent) => (
                  <SelectItem key={parent.id} value={parent.id}>
                    {parent.full_name} ({parent.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Ward</Label>
            <Select
              value={studentId}
              onValueChange={(nextStudentId) => {
                setStudentId(nextStudentId)
                notifyAutosave()
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select ward" />
              </SelectTrigger>
              <SelectContent>
                {students.map((student) => (
                  <SelectItem key={student.id} value={student.id}>
                    {student.name} ({student.admission_number})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Relationship</Label>
            <Input
              value={relationship}
              onChange={(e) => {
                setRelationship(e.target.value)
                notifyAutosave()
              }}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isSubmitting}>Cancel</Button>
            <Button onClick={onSubmit} disabled={isSubmitting || !parentId || !studentId}>
              {isSubmitting ? 'Linking...' : 'Link Parent'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
