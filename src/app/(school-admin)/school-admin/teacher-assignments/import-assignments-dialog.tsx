'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle, Download, Loader2, Upload } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getTeacherAssignmentsTemplate, importTeacherAssignments } from './actions'

interface ImportResult {
  imported: number
  failed: Array<{ row: number; reason: string }>
}

export function ImportAssignmentsDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const reset = () => {
    setFile(null)
    setError(null)
    setResult(null)
  }

  const downloadTemplate = async () => {
    setIsDownloading(true)
    setError(null)
    try {
      const template = await getTeacherAssignmentsTemplate()
      if (!template.success || !template.base64) {
        setError(template.error || 'Unable to generate the template')
        return
      }
      const binary = atob(template.base64)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      const url = URL.createObjectURL(new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }))
      const link = document.createElement('a')
      link.href = url
      link.download = template.filename || 'teacher_subject_assignments_template.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (downloadError) {
      console.error('Unable to download assignment template:', downloadError)
      setError('Unable to download the Excel template')
    } finally {
      setIsDownloading(false)
    }
  }

  const importFile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setResult(null)
    if (!file) {
      setError('Choose an .xlsx file to import')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File size exceeds the 5 MB limit')
      return
    }
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setError('Only .xlsx Excel files are supported')
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    setIsImporting(true)
    try {
      const response = await importTeacherAssignments(formData)
      if (!response.success || !response.result) {
        setError(response.error || 'Unable to import assignments')
        return
      }
      setResult(response.result)
      if (response.result.imported > 0) router.refresh()
    } catch (importError) {
      console.error('Unable to import teacher subject assignments:', importError)
      setError('Unable to import this workbook. Check the file and try again.')
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { setOpen(nextOpen); if (!nextOpen) reset() }}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="mr-2 h-4 w-4" />
          Import from Excel
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle id="assignment-import-title">Import subject assignments</DialogTitle>
          <DialogDescription>
            Assign multiple class subjects to teachers from an Excel workbook. Each valid row is saved independently.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <Button type="button" variant="secondary" onClick={() => void downloadTemplate()} disabled={isDownloading || isImporting}>
            {isDownloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Download school-specific template
          </Button>

          <div className="space-y-1 rounded-lg border bg-muted/30 p-4 text-sm">
            <p className="font-medium">Required columns</p>
            <p>Class Name, Subject, Teacher Staff ID</p>
            <p>Academic Year is optional. Blank values use the current academic year.</p>
            <p className="text-muted-foreground">Use the dropdown values or copy values from the workbook’s Available Classes, Available Subjects, and Available Teachers sheets. Limit: 1,000 rows and 5 MB.</p>
          </div>

          <form onSubmit={importFile} className="space-y-4" aria-labelledby="assignment-import-title">
            <div className="space-y-2">
              <Label htmlFor="assignment-file">Excel workbook (.xlsx)</Label>
              <Input
                id="assignment-file"
                name="file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                required
                onChange={(event) => {
                  setFile(event.target.files?.[0] || null)
                  setError(null)
                  setResult(null)
                }}
                aria-describedby="assignment-file-help"
              />
              <p id="assignment-file-help" className="text-xs text-muted-foreground">Choose a workbook using the assignment template.</p>
            </div>
            {error && (
              <Alert variant="destructive" role="alert">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Import failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end">
              <Button type="submit" disabled={isImporting || isDownloading || !file}>
                {isImporting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Import assignments
              </Button>
            </div>
          </form>

          {result && (
            <section aria-live="polite" aria-atomic="true" className="space-y-3">
              <Alert className={result.failed.length ? 'border-amber-300 bg-amber-50' : 'border-green-300 bg-green-50'}>
                {result.failed.length ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
                <AlertTitle>Import complete</AlertTitle>
                <AlertDescription>
                  {result.imported} assignment{result.imported === 1 ? '' : 's'} imported; {result.failed.length} row{result.failed.length === 1 ? '' : 's'} failed.
                </AlertDescription>
              </Alert>
              {result.failed.length > 0 && (
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-3 text-sm">
                  {result.failed.map((failure) => (
                    <p key={failure.row} className="flex gap-3">
                      <span className="shrink-0 font-mono">Row {failure.row}</span>
                      <span>{failure.reason}</span>
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
