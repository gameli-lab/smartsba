'use client'

import { useRef, useState, useTransition } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { requestMeeting } from '@/app/parent/actions'

interface MeetingRequestCardProps {
  wardId: string
  wardName: string
}

export function MeetingRequestCard({ wardId, wardName }: MeetingRequestCardProps) {
  const [preferredDate, setPreferredDate] = useState('')
  const [message, setMessage] = useState('')
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()
  const autosaveFormRef = useRef<HTMLFormElement>(null)

  const notifyAutosave = () => {
    autosaveFormRef.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const onSubmit = () => {
    setFeedback(null)
    startTransition(async () => {
      const result = await requestMeeting({ wardId, preferredDate: preferredDate || undefined, message })
      if (!result.success) {
        setFeedback({ type: 'error', text: result.error || 'Failed to submit request.' })
        return
      }
      setFeedback({ type: 'success', text: 'Meeting request submitted successfully.' })
      autosaveFormRef.current?.requestSubmit()
      autosaveFormRef.current?.reset()
      setMessage('')
      setPreferredDate('')
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Request a Meeting</CardTitle>
        <CardDescription>Submit a meeting request about {wardName}. The request is logged for follow-up.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          ref={autosaveFormRef}
          className="hidden"
          data-autosave-mode="draft"
          data-autosave-key={`meeting-request-${wardId}`}
          onSubmit={(event) => event.preventDefault()}
        >
          <input
            type="hidden"
            name="preferred_date"
            data-autosave-field
            value={preferredDate}
            onChange={(event) => setPreferredDate(event.target.value)}
          />
          <input
            type="hidden"
            name="meeting_message"
            data-autosave-field
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </form>
        <div className="space-y-2">
          <Label htmlFor="meeting-date">Preferred Date (optional)</Label>
          <Input
            id="meeting-date"
            type="date"
            value={preferredDate}
            onChange={(e) => {
              setPreferredDate(e.target.value)
              notifyAutosave()
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="meeting-message">Message</Label>
          <Textarea
            id="meeting-message"
            value={message}
            maxLength={10_000}
            onChange={(e) => {
              setMessage(e.target.value)
              notifyAutosave()
            }}
            placeholder="State your concern or discussion points"
            rows={4}
          />
        </div>

        {feedback && (
          <p className={`text-sm ${feedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'}`}>{feedback.text}</p>
        )}

        <Button onClick={onSubmit} disabled={isPending || message.trim().length < 10}>
          {isPending ? 'Submitting...' : 'Submit Request'}
        </Button>
      </CardContent>
    </Card>
  )
}
