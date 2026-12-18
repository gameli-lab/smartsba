'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Lock, Unlock, Eye, EyeOff, FileText } from 'lucide-react'
import { updateClassResultsStatus } from './results-actions'
import type { ResultsLifecycleStatus } from '@/types'

export interface ResultsClassStatusItem {
  classId: string
  className: string
  sessionId: string
  status: ResultsLifecycleStatus
  completionPercentage: number
  lastUpdated: string
  canPublish: boolean
  canGenerate: boolean
}

export function ResultsStatusCard({ item }: { item: ResultsClassStatusItem }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const statusConfig = {
    draft: {
      label: 'Draft',
      color: 'bg-amber-100 text-amber-800 border-amber-300',
      description: 'Results open for entry and editing',
    },
    locked: {
      label: 'Locked',
      color: 'bg-blue-100 text-blue-800 border-blue-300',
      description: 'Results locked from further score edits',
    },
    published: {
      label: 'Published',
      color: 'bg-green-100 text-green-800 border-green-300',
      description: 'Results published to students and parents',
    },
  }

  const config = statusConfig[item.status]

  const handleTransition = (nextStatus: ResultsLifecycleStatus) => {
    setError(null)
    startTransition(async () => {
      const result = await updateClassResultsStatus({
        classId: item.classId,
        sessionId: item.sessionId,
        status: nextStatus,
      })
      if (!result.success) {
        setError(result.error || 'Action failed')
        return
      }
      router.refresh()
    })
  }

  return (
    <Card className="border border-gray-200 hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-gray-100">{item.className}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{config.description}</p>
          </div>
          <Badge className={`border ${config.color}`}>{config.label}</Badge>
        </div>

        {/* Completion Progress */}
        <div className="mb-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm text-gray-600 dark:text-gray-300">Entry Completion</span>
            <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.completionPercentage}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all"
              style={{ width: `${item.completionPercentage}%` }}
            />
          </div>
        </div>

        {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

        {/* Last Updated & Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-gray-200 dark:border-gray-700">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Last updated: {new Date(item.lastUpdated).toLocaleDateString()}
          </p>
          <div className="flex gap-2">
            <ResultsActionButton
              icon={item.status === 'locked' ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              label={item.status === 'locked' ? 'Unlock' : 'Lock'}
              title={item.status === 'locked' ? 'Unlock results for editing' : 'Lock results from further changes'}
              variant={item.status === 'locked' ? 'secondary' : 'outline'}
              disabled={isPending || item.status === 'published'}
              onClick={() => handleTransition(item.status === 'locked' ? 'draft' : 'locked')}
            />

            <ResultsActionButton
              icon={item.status === 'published' ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              label={item.status === 'published' ? 'Unpublish' : 'Publish'}
              title={item.status === 'published' ? 'Unpublish results from students' : 'Publish results to students'}
              variant={item.status === 'published' ? 'secondary' : 'outline'}
              disabled={isPending || (item.status === 'draft' && !item.canPublish)}
              onClick={() => handleTransition(item.status === 'published' ? 'locked' : 'published')}
            />

            {item.canGenerate ? (
              <Link
                href={`/school-admin/reports?classId=${encodeURIComponent(item.classId)}&sessionId=${encodeURIComponent(item.sessionId)}`}
                title="Generate reports for this class"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Generate</span>
              </Link>
            ) : (
              <ResultsActionButton
                icon={<FileText className="h-4 w-4" />}
                label="Generate"
                title="Complete score entries to generate reports"
                variant="outline"
                disabled
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function ResultsActionButton({
  icon,
  label,
  title,
  variant = 'outline',
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  title: string
  variant?: 'outline' | 'secondary'
  disabled?: boolean
  onClick?: () => void
}) {
  const variantClasses = {
    outline: 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800',
    secondary: 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700',
  }

  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
        variantClasses[variant]
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
