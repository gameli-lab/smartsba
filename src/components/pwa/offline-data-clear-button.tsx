'use client'

import { useState } from 'react'
import { clearOfflineSnapshots } from '@/lib/offline-snapshots'

export function OfflineDataClearButton() {
  const [message, setMessage] = useState('')

  const clearSavedViews = async () => {
    const cleared = await clearOfflineSnapshots()
    setMessage(cleared
      ? 'Saved offline views cleared from this device.'
      : 'Unable to clear saved offline views from this device.')
  }

  return (
    <span className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => void clearSavedViews()}
        className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        Clear saved offline views
      </button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{message}</span>
    </span>
  )
}
