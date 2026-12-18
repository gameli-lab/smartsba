'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { LoaderCircle, WifiOff } from 'lucide-react'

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
  const dialogRef = useRef<HTMLDialogElement>(null)
  const probeInFlightRef = useRef(false)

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
    const handleOffline = () => setStatus('offline')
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
  }, [checkConnection])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (status !== 'online' && !dialog.open) {
      dialog.showModal()
    } else if (status === 'online' && dialog.open) {
      dialog.close()
    }
  }, [status])

  return (
    <ConnectionStatusContext.Provider value={status}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby="connection-dialog-title"
        aria-describedby="connection-dialog-description"
        onCancel={(event) => event.preventDefault()}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60"
      >
        <section className="space-y-4 p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            {status === 'checking' ? (
              <LoaderCircle aria-hidden="true" className="h-6 w-6 animate-spin text-muted-foreground" />
            ) : (
              <WifiOff aria-hidden="true" className="h-6 w-6 text-destructive" />
            )}
          </div>
          <h1
            id="connection-dialog-title"
            autoFocus
            tabIndex={-1}
            aria-live="polite"
            aria-atomic="true"
            className="text-xl font-semibold"
          >
            {status === 'checking' ? 'Checking connection' : 'You’re offline'}
          </h1>
          <p id="connection-dialog-description" className="text-sm text-muted-foreground">
            {status === 'checking'
              ? 'Please wait while SmartSBA checks your connection.'
              : 'Reconnect to SmartSBA to continue. Entry and changes are blocked until the connection is restored.'}
          </p>
        </section>
      </dialog>
    </ConnectionStatusContext.Provider>
  )
}
