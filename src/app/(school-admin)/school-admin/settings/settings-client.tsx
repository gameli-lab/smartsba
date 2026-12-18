'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { saveSettings, SettingsInput } from './actions'
import { notifyFormAutosaveSaved } from '@/lib/form-autosave-events'

export function SettingsClient({ initialSettings }: { initialSettings: SettingsInput }) {
  const router = useRouter()
  const [state, setState] = useState<SettingsInput>(initialSettings)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const autosaveFormRef = useRef<HTMLFormElement>(null)

  const notifyAutosave = () => {
    autosaveFormRef.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const updateSettings = (update: (current: SettingsInput) => SettingsInput) => {
    setState(update)
    notifyAutosave()
  }

  const handleSave = (isAutosave = false) => {
    setMessage(null)
    setError(null)
    startTransition(async () => {
      const result = await saveSettings(state)
      if (!result.success) {
        setError(result.error || 'Failed to save settings')
        return
      }
      notifyFormAutosaveSaved(isAutosave)
      setMessage('School settings saved.')
      router.refresh()
    })
  }

  const handleManualSave = () => {
    autosaveFormRef.current?.requestSubmit()
    handleSave()
  }

  return (
    <div className="space-y-8">
      <form
        ref={autosaveFormRef}
        className="hidden"
        data-autosave-mode="commit"
        data-autosave-key="school-settings"
        onSubmit={(event) => {
          event.preventDefault()
          if (event.currentTarget.dataset.autosaveSubmitting === 'true') {
            handleSave(true)
          }
        }}
      />
      <Card>
        <CardHeader>
          <CardTitle>Grading & Assessment Weights</CardTitle>
          <CardDescription>Configure grading scheme preferences and CA/Exam score split (must sum to 100).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Grading Scheme</Label>
              <Select
                value={state.gradingScheme}
                onValueChange={(v: SettingsInput['gradingScheme']) => updateSettings((s) => ({ ...s, gradingScheme: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default (A-F)</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="caWeight">CA Weight (%)</Label>
              <Input
                id="caWeight"
                type="number"
                min={0}
                max={100}
                value={state.caWeight}
                onChange={(e) => {
                  const ca = Math.max(0, Math.min(100, Number(e.target.value) || 0))
                  updateSettings((s) => ({ ...s, caWeight: ca, examWeight: 100 - ca }))
                }}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="examWeight">Exam Weight (%)</Label>
              <Input
                id="examWeight"
                type="number"
                min={0}
                max={100}
                value={state.examWeight}
                onChange={(e) => {
                  const exam = Math.max(0, Math.min(100, Number(e.target.value) || 0))
                  updateSettings((s) => ({ ...s, examWeight: exam, caWeight: 100 - exam }))
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ToggleRow
              label="Show positions"
              description="Display positions on reports"
              checked={state.showPositions}
              onChange={(v) => updateSettings((s) => ({ ...s, showPositions: v }))}
            />
            <ToggleRow
              label="Show promotion status (Term 3)"
              description="Only show promotion decisions in 3rd term"
              checked={state.showPromotionTerm3}
              onChange={(v) => updateSettings((s) => ({ ...s, showPromotionTerm3: v }))}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Report Format & Visibility</CardTitle>
          <CardDescription>Choose the default report template and who can view student results.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Template</Label>
            <Select
              value={state.reportTemplate}
              onValueChange={(v: SettingsInput['reportTemplate']) => updateSettings((s) => ({ ...s, reportTemplate: v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="compact">Compact</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Result Visibility</Label>
            <Select
              value={state.resultVisibility}
              onValueChange={(v: SettingsInput['resultVisibility']) => updateSettings((s) => ({ ...s, resultVisibility: v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="parent_enabled">Parent & Student Access Enabled</SelectItem>
                <SelectItem value="published_only">Published Classes Only</SelectItem>
                <SelectItem value="restricted">Admin / Staff Only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Feature Toggles</CardTitle>
          <CardDescription>Enable or disable optional features.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ToggleRow
              label="QR Verification"
              description="Show QR code on reports"
              checked={state.featureToggles.qrVerification}
              onChange={(v) => updateSettings((s) => ({ ...s, featureToggles: { ...s.featureToggles, qrVerification: v } }))}
            />
            <ToggleRow
              label="Enable Exports"
              description="Allow PDF/Excel exports"
              checked={state.featureToggles.enableExports}
              onChange={(v) => updateSettings((s) => ({ ...s, featureToggles: { ...s.featureToggles, enableExports: v } }))}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <div className="text-xs text-gray-500">
          Changes override global platform defaults and are recorded in the school audit trail.
        </div>
        <Button onClick={handleManualSave} disabled={isPending}>
          {isPending ? 'Saving...' : 'Save Settings'}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-green-600">{message}</p>}
    </div>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between border rounded-lg px-3 py-2">
      <div>
        <p className="text-sm font-medium text-gray-900">{label}</p>
        <p className="text-xs text-gray-500">{description}</p>
      </div>
      <input
        type="checkbox"
        className="h-4 w-4 accent-blue-600"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  )
}
