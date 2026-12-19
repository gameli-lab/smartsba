'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Edit, Eye, Power, Trash2 } from 'lucide-react'
import { toggleStudentStatus, deleteStudent, deleteStudents } from './actions'
import { EditStudentDialog } from '@/app/(school-admin)/school-admin/students/edit-student-dialog'
import type { Student, UserProfile, Class } from '@/types'

interface StudentRow extends Student {
  user_profile: UserProfile | null
  classes: Class | null
}

interface Props {
  students: StudentRow[]
  classes: Class[]
}

export function StudentsList({ students, classes }: Props) {
  const router = useRouter()
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [bulkProgress, setBulkProgress] = useState('')
  const [bulkNotice, setBulkNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string; details?: string[] } | null>(null)

  const allSelected = students.length > 0 && students.every((student) => selectedIds.has(student.id))

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAllSelected = () => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (allSelected) students.forEach((student) => next.delete(student.id))
      else students.forEach((student) => next.add(student.id))
      return next
    })
  }

  const handleBulkDelete = async () => {
    const selected = students.filter((student) => selectedIds.has(student.id))
    if (!selected.length || bulkDeleting) return
    const confirmed = confirm(`Permanently delete ${selected.length} selected student${selected.length === 1 ? '' : 's'}? This cannot be undone.`)
    if (!confirmed) return
    const confirmationText = prompt(`Type DELETE to permanently remove ${selected.length} selected student${selected.length === 1 ? '' : 's'}.`)
    if (confirmationText !== 'DELETE') return

    setBulkDeleting(true)
    setBulkNotice(null)
    try {
      const ids = selected.map((student) => student.id)
      const deleted = new Set<string>()
      const unavailable = new Set<string>()
      const failed: Array<{ id: string; admissionNumber?: string; error: string }> = []
      let requestError: string | undefined
      const batchSize = 10

      for (let offset = 0; offset < ids.length; offset += batchSize) {
        const batch = ids.slice(offset, offset + batchSize)
        setBulkProgress(`Processing batch ${Math.floor(offset / batchSize) + 1} of ${Math.ceil(ids.length / batchSize)}…`)
        const response = await deleteStudents(batch)
        response.deleted.forEach((id) => deleted.add(id))
        response.unavailable.forEach((id) => unavailable.add(id))
        failed.push(...response.failed)
        setSelectedIds((current) => {
          const next = new Set(current)
          response.deleted.forEach((id) => next.delete(id))
          response.unavailable.forEach((id) => next.delete(id))
          return next
        })
        if (response.error) {
          requestError = response.error
          break
        }
      }

      const completedCount = deleted.size + unavailable.size + failed.length
      if (deleted.size || unavailable.size) router.refresh()
      if (failed.length || requestError) {
        setBulkNotice({
          kind: 'warning',
          message: `${deleted.size} deleted; ${failed.length} could not be deleted${unavailable.size ? `; ${unavailable.size} were already removed or unavailable` : ''}.${requestError ? ` ${requestError}` : ''}`,
          details: failed.map((row) => `${row.admissionNumber || row.id}: ${row.error}`),
        })
      } else {
        setBulkNotice({
          kind: unavailable.size ? 'warning' : 'success',
          message: `${deleted.size} student${deleted.size === 1 ? '' : 's'} deleted${unavailable.size ? `; ${unavailable.size} selected record${unavailable.size === 1 ? ' was' : 's were'} already removed or unavailable` : ''}.`,
        })
      }
      if (completedCount < ids.length && !requestError) {
        setBulkNotice({ kind: 'warning', message: `Deletion stopped after ${completedCount} of ${ids.length} records. Select the remaining students and retry.` })
      }
    } catch (error) {
      console.error('Bulk student deletion failed:', error)
      setBulkNotice({ kind: 'error', message: 'The delete request was interrupted. Some students may already have been deleted. Refresh the list; already removed students will be skipped if you retry.' })
      router.refresh()
    } finally {
      setBulkDeleting(false)
      setBulkProgress('')
    }
  }

  const handleToggle = async (id: string, current: boolean) => {
    const action = current ? 'deactivate' : 'activate'
    if (!confirm(`Are you sure you want to ${action} this student?`)) return
    setLoadingId(id)
    const result = await toggleStudentStatus(id, !current)
    setLoadingId(null)
    if (!result.success) {
      alert(result.error || `Failed to ${action} student`)
    } else {
      router.refresh()
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Permanently delete ${name}? This will remove the student from the database and cannot be undone.`)) return
    setLoadingId(id)
    const result = await deleteStudent(id)
    setLoadingId(null)
    if (!result.success) {
      alert(result.error || 'Failed to delete student')
    } else {
      router.refresh()
    }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3" aria-live="polite">
        <p className="text-sm text-muted-foreground">
          {selectedIds.size ? `${students.filter((student) => selectedIds.has(student.id)).length} selected from this list` : 'Select students to delete multiple records'}
        </p>
        {selectedIds.size > 0 && (
          <Button type="button" variant="destructive" onClick={() => void handleBulkDelete()} disabled={bulkDeleting}>
            <Trash2 className="mr-2 h-4 w-4" />
            {bulkDeleting ? 'Deleting…' : `Delete selected (${students.filter((student) => selectedIds.has(student.id)).length})`}
          </Button>
        )}
      </div>
      {bulkProgress && <p role="status" className="mb-3 text-sm text-muted-foreground">{bulkProgress}</p>}
      {bulkNotice && (
        <div
          role={bulkNotice.kind === 'error' ? 'alert' : 'status'}
          aria-live={bulkNotice.kind === 'error' ? 'assertive' : 'polite'}
          className={`mb-4 rounded-md border p-3 text-sm ${bulkNotice.kind === 'success' ? 'border-green-300 bg-green-50 text-green-900' : bulkNotice.kind === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-red-300 bg-red-50 text-red-900'}`}
        >
          <p>{bulkNotice.message}</p>
          {!!bulkNotice.details?.length && (
            <ul className="mt-2 list-inside list-disc space-y-1">
              {bulkNotice.details.map((detail, index) => <li key={`${index}-${detail}`}>{detail}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <input
                  type="checkbox"
                  aria-label="Select all students in this list"
                  checked={allSelected}
                  onChange={toggleAllSelected}
                  disabled={bulkDeleting}
                />
              </TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Admission #</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Gender</TableHead>
              <TableHead>Guardian</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((student) => (
              <TableRow key={student.id}>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`Select ${student.user_profile?.full_name || student.admission_number}`}
                    checked={selectedIds.has(student.id)}
                    onChange={() => toggleSelected(student.id)}
                    disabled={bulkDeleting}
                  />
                </TableCell>
                <TableCell className="font-medium">
                  {student.user_profile?.full_name || 'Unnamed student'}
                  <div className="text-xs text-gray-500">{student.user_profile?.email || 'No email available'}</div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{student.admission_number}</Badge>
                </TableCell>
                <TableCell>
                  {student.classes ? (
                    <>
                      <div className="font-medium">{student.classes.name}</div>
                      <div className="text-xs text-gray-500">Level {student.classes.level}{student.classes.stream ? ` • ${student.classes.stream}` : ''}</div>
                    </>
                  ) : (
                    <span className="text-sm text-gray-500">Unassigned</span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-gray-600">
                  {student.gender === 'male' ? 'Male' : 'Female'}
                </TableCell>
                <TableCell className="text-sm text-gray-600">
                  {student.guardian_name || '—'}
                  {student.guardian_phone && (
                    <div className="text-xs text-gray-500">{student.guardian_phone}</div>
                  )}
                </TableCell>
                <TableCell>
                  {student.is_active ? (
                    <Badge className="bg-green-600">Active</Badge>
                  ) : (
                    <Badge variant="outline" className="text-gray-500">Inactive</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Link href={`/school-admin/students/${student.id}`} className="inline-flex">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="View profile"
                      >
                        <span className="sr-only">View</span>
                        <Eye className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => setEditingStudent(student)}
                      disabled={loadingId === student.id || !student.user_profile}
                      title={student.user_profile ? 'Edit student' : 'Student profile data is missing'}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`h-8 w-8 ${student.is_active ? 'text-orange-600 hover:bg-orange-50' : 'text-green-600 hover:bg-green-50'}`}
                      onClick={() => handleToggle(student.id, student.is_active)}
                      disabled={loadingId === student.id}
                    >
                      <Power className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-red-600 hover:bg-red-50"
                      onClick={() => handleDelete(student.id, student.user_profile?.full_name || student.admission_number)}
                      disabled={loadingId === student.id}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {editingStudent && (
        <EditStudentDialog
          student={editingStudent}
          classes={classes}
          open={!!editingStudent}
          onOpenChange={(open: boolean) => !open && setEditingStudent(null)}
        />
      )}
    </>
  )
}
