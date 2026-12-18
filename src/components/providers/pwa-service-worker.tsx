'use client'

import { useEffect, useRef, useState } from 'react'
import { useConnectionStatus } from '@/components/providers/online-status-provider'

export function PwaServiceWorker() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const reloadAfterControllerChangeRef = useRef(false)
  const [updateReady, setUpdateReady] = useState(false)
  const connectionStatus = useConnectionStatus()

  useEffect(() => {
    if (!('serviceWorker' in navigator) || connectionStatus !== 'online') return

    let active = true
    let installingWorker: ServiceWorker | null = null
    let handleInstallingStateChange: (() => void) | null = null

    const handleControllerChange = () => {
      if (!active) return
      setUpdateReady(false)
      if (!reloadAfterControllerChangeRef.current) return
      reloadAfterControllerChangeRef.current = false
      window.location.reload()
    }

    const handleUpdateFound = () => {
      const installing = registrationRef.current?.installing
      if (!installing) return

      if (installingWorker && handleInstallingStateChange) {
        installingWorker.removeEventListener('statechange', handleInstallingStateChange)
      }

      installingWorker = installing
      handleInstallingStateChange = () => {
        if (active && installing.state === 'installed' && navigator.serviceWorker.controller) {
          setUpdateReady(true)
        }
      }
      installing.addEventListener('statechange', handleInstallingStateChange)
    }

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)

    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        if (!active) return
        registrationRef.current = registration
        if (registration.waiting && navigator.serviceWorker.controller) setUpdateReady(true)
        registration.addEventListener('updatefound', handleUpdateFound)
        void registration.update().catch((error: unknown) => {
          if (active) console.error('Unable to check for a SmartSBA update:', error)
        })
      })
      .catch((error: unknown) => {
        if (active) console.error('Unable to register the SmartSBA service worker:', error)
      })

    return () => {
      active = false
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
      registrationRef.current?.removeEventListener('updatefound', handleUpdateFound)
      if (installingWorker && handleInstallingStateChange) {
        installingWorker.removeEventListener('statechange', handleInstallingStateChange)
      }
    }
  }, [connectionStatus])

  const applyUpdate = () => {
    const waitingWorker = registrationRef.current?.waiting
    if (!waitingWorker) {
      setUpdateReady(false)
      return
    }

    reloadAfterControllerChangeRef.current = true
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  }

  if (!updateReady || connectionStatus !== 'online') return null

  return (
    <aside className="fixed inset-x-4 bottom-4 z-[100] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-foreground shadow-xl">
      <p role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        A SmartSBA update is ready. Save unfinished work before reloading.
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setUpdateReady(false)}
          className="rounded-md px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Later
        </button>
        <button
          type="button"
          onClick={applyUpdate}
          className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Reload to update
        </button>
      </div>
    </aside>
  )
}
