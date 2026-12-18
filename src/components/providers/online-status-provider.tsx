'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { WifiOff } from 'lucide-react'

type ConnectionStatus = 'checking' | 'online' | 'offline'

const ConnectionStatusContext = createContext<ConnectionStatus>('checking')

export function useConnectionStatus(): ConnectionStatus {
  return useContext(ConnectionStatusContext)
}

interface OnlineStatusProviderProps {
  children: React.ReactNode
}

export function OnlineStatusProvider({ children }: OnlineStatusProviderProps) {
  const [status, setStatus] = useState<ConnectionStatus>('checking')
  const [dataEntryPage, setDataEntryPage] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const probeInFlightRef = useRef(false)

  const hasDataEntryForm = useCallback(() => {
    return Array.from(document.forms).some((form) => {
      if (form.getClientRects().length === 0) return false
      // Search and filter forms can remain usable as read-only navigation.
      if (form.method.toLowerCase() === 'get' && !form.hasAttribute('data-autosave-mode')) return false
      return Boolean(form.querySelector('input:not([type="hidden"]), select, textarea'))
    })
  }, [])

  const checkConnection = useCallback(async () => {
    if (!navigator.onLine) {
      setStatus('offline')
      return
    }
    if (probeInFlightRef.current) return

    probeInFlightRef.current = true
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 5_000)

    try {
      const response = await fetch('/api/health', {
        cache: 'no-store',
        signal: controller.signal,
      })
      setStatus(response.ok && navigator.onLine ? 'online' : 'offline')
    } catch {
      setStatus('offline')
    } finally {
      window.clearTimeout(timeout)
      probeInFlightRef.current = false
    }
  }, [])

  useEffect(() => {
    const handleOffline = () => {
      setDataEntryPage(hasDataEntryForm())
      setStatus('offline')
    }
    const handleOnline = () => void checkConnection()

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    const interval = window.setInterval(() => void checkConnection(), 20_000)
    void checkConnection()

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
      window.clearInterval(interval)
    }
  }, [checkConnection, hasDataEntryForm])

  useEffect(() => {
    if (status === 'offline') setDataEntryPage(hasDataEntryForm())
  }, [status, hasDataEntryForm])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (status === 'offline' && dataEntryPage && !dialog.open) {
      dialog.showModal()
    } else if (status === 'online' && dialog.open) {
      dialog.close()
    }
  }, [status, dataEntryPage])

  useEffect(() => {
    if (status !== 'offline') return

    const disableFormControls = () => {
      document.querySelectorAll<HTMLFormElement>('form').forEach((form) => {
        form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement>(
          'input, select, textarea, button'
        ).forEach((control) => {
          if (control instanceof HTMLButtonElement && control.type === 'button') return
          if (control.dataset.offlineDisabled === 'true') return
          if (control.disabled) return
          control.disabled = true
          control.dataset.offlineDisabled = 'true'
        })
      })
    }

    const blockSubmission = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      setDataEntryPage(true)
    }

    disableFormControls()
    document.addEventListener('submit', blockSubmission, true)
    const observer = new MutationObserver(() => {
      disableFormControls()
      if (hasDataEntryForm()) setDataEntryPage(true)
    })
    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      document.removeEventListener('submit', blockSubmission, true)
      document.querySelectorAll<HTMLElement>('[data-offline-disabled="true"]').forEach((control) => {
        if ('disabled' in control) (control as HTMLButtonElement).disabled = false
        delete control.dataset.offlineDisabled
      })
    }
  }, [status, hasDataEntryForm])

  return (
    <ConnectionStatusContext.Provider value={status}>
      {children}
      {status === 'offline' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 top-0 z-[110] bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950 shadow dark:bg-amber-950 dark:text-amber-100"
        >
          You’re offline. SmartSBA is in view-only mode.
        </div>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby="connection-dialog-title"
        aria-describedby="connection-dialog-description"
        onCancel={(event) => event.preventDefault()}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60"
      >
        <section className="space-y-4 p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <WifiOff aria-hidden="true" className="h-6 w-6 text-destructive" />
          </div>
          <h1
            id="connection-dialog-title"
            autoFocus
            tabIndex={-1}
            aria-live="polite"
            aria-atomic="true"
            className="text-xl font-semibold"
          >
            You’re offline
          </h1>
          <p id="connection-dialog-description" className="text-sm text-muted-foreground">
            You need an internet connection to continue data entry. Your current page remains available to view; reconnect to resume changes.
          </p>
        </section>
      </dialog>
    </ConnectionStatusContext.Provider>
  )
}
