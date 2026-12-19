'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ExcelJS from 'exceljs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Upload, Download, Loader2, CheckCircle, AlertTriangle } from 'lucide-react'
import { getStudentsTemplate, importStudents } from './actions'
import type { Class } from '@/types'

interface ImportFailure {
  row: number
  reason: string
}

interface Props {
  classes: Class[]
}

interface PreviewRow {
  full_name: string
  email: string
  admission_number: string
  class_name: string
  gender: string
  date_of_birth: string
  admission_date: string
}

export function ImportStudentsDialog({ classes }: Props) {
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isParsingPreview, setIsParsingPreview] = useState(false)
  const [importProgress, setImportProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [imported, setImported] = useState<number | null>(null)
  const [failures, setFailures] = useState<ImportFailure[]>([])
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([])

  const reset = () => {
    setFile(null)
    setError(null)
    setImported(null)
    setFailures([])
    setImportProgress('')
    setPreviewRows([])
  }

  const handleDownloadTemplate = async () => {
    try {
      setIsDownloading(true)
      const result = await getStudentsTemplate(classes.map(({ name, stream }) => ({ name, stream })))
      if (!result.success || !result.base64) {
        setError('Failed to generate template')
        return
      }
      const binary = atob(result.base64)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
      const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = result.filename || 'students_template.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error(err)
      setError('Failed to download template')
    } finally {
      setIsDownloading(false)
    }
  }

  const handleFileChange = async (nextFile: File | null) => {
    setError(null)
    setImported(null)
    setFailures([])
    setImportProgress('')
    setPreviewRows([])
    setFile(nextFile)

    if (!nextFile) return

    if (nextFile.size > 5 * 1024 * 1024) {
      setError('File size exceeds 5MB limit')
      return
    }

    const allowedTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
    ]
    if (!allowedTypes.includes(nextFile.type)) {
      setError('Only Excel .xlsx files are supported')
      return
    }

    try {
      setIsParsingPreview(true)
      const arrayBuffer = await nextFile.arrayBuffer()
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(arrayBuffer)
      const sheet = workbook.worksheets[0]
      if (!sheet) {
        setError('Excel file is empty or invalid')
        return
      }

      const rows: PreviewRow[] = []
      for (let rowIndex = 2; rowIndex <= Math.min(sheet.rowCount, 6); rowIndex += 1) {
        const row = sheet.getRow(rowIndex)
        const full_name = String(row.getCell(1).value || '').trim()
        const email = String(row.getCell(2).value || '').trim()
        const admission_number = String(row.getCell(3).value || '').trim()
        const class_name = String(row.getCell(4).value || '').trim()
        const gender = String(row.getCell(5).value || '').trim()
        const date_of_birth = String(row.getCell(6).value || '').trim()
        const admission_date = String(row.getCell(7).value || '').trim()

        const hasContent = full_name || email || admission_number
        if (hasContent) {
          rows.push({
            full_name,
            email,
            admission_number,
            class_name,
            gender,
            date_of_birth,
            admission_date,
          })
        }
      }
      setPreviewRows(rows)
    } catch (err) {
      console.error(err)
      setError('Failed to read Excel file for preview')
    } finally {
      setIsParsingPreview(false)
    }
  }

  const handleImport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setImported(null)
    setFailures([])

    if (!file) {
      setError('Please select an Excel file to import')
      return
    }

    setIsImporting(true)
    setImportProgress('Reading workbook…')
    let totalImported = 0
    const allFailures: ImportFailure[] = []
    try {
      const sourceWorkbook = new ExcelJS.Workbook()
      await sourceWorkbook.xlsx.load(await file.arrayBuffer())
      const sourceSheet = sourceWorkbook.worksheets[0]
      if (!sourceSheet) {
        setError('Excel file is empty or invalid')
        return
      }

      const dataRowCount = Math.max(0, sourceSheet.rowCount - 1)
      const batchSize = 25
      const batchCount = Math.max(1, Math.ceil(dataRowCount / batchSize))
      for (let batchIndex = 0; batchIndex < batchCount; batchIndex += 1) {
        setImportProgress(`Importing batch ${batchIndex + 1} of ${batchCount}…`)
        const partWorkbook = new ExcelJS.Workbook()
        const partSheet = partWorkbook.addWorksheet('Students')
        const startRow = batchIndex * batchSize + 2
        const endRow = Math.min(startRow + batchSize - 1, sourceSheet.rowCount)

        for (let column = 1; column <= sourceSheet.columnCount; column += 1) {
          partSheet.getCell(1, column).value = sourceSheet.getCell(1, column).value
        }
        for (let sourceRow = startRow; sourceRow <= endRow; sourceRow += 1) {
          for (let column = 1; column <= sourceSheet.columnCount; column += 1) {
            partSheet.getCell(sourceRow - startRow + 2, column).value = sourceSheet.getCell(sourceRow, column).value
          }
        }

        const bytes = new Uint8Array(await partWorkbook.xlsx.writeBuffer())
        const partFile = new File([bytes], `students-import-batch-${batchIndex + 1}.xlsx`, {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
        const formData = new FormData()
        formData.append('file', partFile)
        const result = await importStudents(formData)

        if (!result.success || !result.result) {
          setImported(totalImported)
          setFailures(allFailures)
          setError(`${result.error || 'Import stopped unexpectedly'} ${totalImported} students were imported before it stopped. You can retry the remaining rows after checking the student list.`)
          return
        }

        totalImported += result.result.imported
        allFailures.push(...result.result.failed.map((failure) => ({
          ...failure,
          row: startRow + failure.row - 2,
        })))
      }

      setImported(totalImported)
      setFailures(allFailures)
    } catch (importError) {
      console.error('Student import failed:', importError)
      setImported(totalImported)
      setFailures(allFailures)
      setError(`The import request was interrupted. ${totalImported} students were confirmed imported. Refresh the student list before retrying to avoid duplicate records.`)
    } finally {
      setIsImporting(false)
      setImportProgress('')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!next && isImporting) return
      setOpen(next)
      if (!next) reset()
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full sm:w-auto">
          <Upload className="h-4 w-4 sm:mr-2" />
          <span className="ml-2 sm:ml-0">Import Students</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Import Students</DialogTitle>
          <DialogDescription>
            Download the Excel template, fill it, then upload to bulk add students.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={handleDownloadTemplate} disabled={isDownloading || isImporting}>
              {isDownloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Download Template
            </Button>
          </div>

          <div className="rounded-lg border bg-muted/30 p-3 text-sm text-gray-700 space-y-1">
            <p className="font-medium">Required columns (Row 1 headers):</p>
            <p>• Full Name*, Admission Number*, Class Name*, Gender*, Date of Birth*, Admission Date*</p>
            <p>• Email, Roll Number, Phone, Address, Guardian Name/Phone/Email are optional.</p>
            <p className="text-xs text-gray-500">
              Blank email receives an internal placeholder. Copy class names, including streams, from the Available Classes sheet.
              Guardian details in bulk import are saved as contact information and do not create or link parent accounts.
            </p>
          </div>

          <form onSubmit={handleImport} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="file">Excel File (.xlsx)</Label>
              <Input
                id="file"
                type="file"
                accept=".xlsx"
                disabled={isImporting || isParsingPreview}
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              />
              <p className="text-xs text-gray-500">Max size: 5MB. Only .xlsx files.</p>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {previewRows.length > 0 && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-medium text-gray-800">Preview (first {previewRows.length} rows)</p>
                  {isParsingPreview && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-600">
                        <th className="pr-3 pb-2">Full Name</th>
                        <th className="pr-3 pb-2">Email</th>
                        <th className="pr-3 pb-2">Admission #</th>
                        <th className="pr-3 pb-2">Class</th>
                        <th className="pr-3 pb-2">Gender</th>
                        <th className="pr-3 pb-2">DOB</th>
                        <th className="pb-2">Admission Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {previewRows.map((row, idx) => (
                        <tr key={`${row.admission_number}-${idx}`} className="text-gray-800">
                          <td className="pr-3 py-1">{row.full_name || '—'}</td>
                          <td className="pr-3 py-1">{row.email || '—'}</td>
                          <td className="pr-3 py-1">{row.admission_number || '—'}</td>
                          <td className="pr-3 py-1">{row.class_name || '—'}</td>
                          <td className="pr-3 py-1 capitalize">{row.gender || '—'}</td>
                          <td className="pr-3 py-1">{row.date_of_birth || '—'}</td>
                          <td className="py-1">{row.admission_date || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-gray-500 mt-2">Preview only; final validation happens on import.</p>
              </div>
            )}

            <div className="flex justify-end">
              <Button type="submit" disabled={isImporting}>
                {isImporting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Import Students
              </Button>
            </div>
            {importProgress && <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{importProgress}</p>}
          </form>

          {imported !== null && (
            <div className="space-y-3">
              <div role="status" aria-live="polite" className="flex items-center gap-2 text-green-700 font-medium">
                <CheckCircle className="h-5 w-5" />
                {imported} student{imported === 1 ? '' : 's'} imported successfully
              </div>

              {failures.length > 0 ? (
                <Alert variant="default" className="border-amber-200 bg-amber-50">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Some rows failed</AlertTitle>
                  <AlertDescription>
                    <div className="mt-2 space-y-1 text-sm">
                      {failures.map((f) => (
                        <div key={f.row} className="flex items-start gap-2">
                          <span className="font-mono text-xs px-2 py-0.5 bg-white border rounded">Row {f.row}</span>
                          <span>{f.reason}</span>
                        </div>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert variant="default" className="border-green-200 bg-green-50">
                  <CheckCircle className="h-4 w-4" />
                  <AlertTitle>All rows imported successfully</AlertTitle>
                </Alert>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
