'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useConnectionStatus } from '@/components/providers/online-status-provider'
import {
  clearOfflineSnapshots,
  getOfflineIdentity,
  isOfflineSnapshotRoute,
  saveOfflineSnapshot,
  setOfflineIdentity,
} from '@/lib/offline-snapshots'
import { supabase } from '@/lib/supabase'

interface OfflineSnapshotProviderProps {
  children: React.ReactNode
}

export function OfflineSnapshotProvider({ children }: OfflineSnapshotProviderProps) {
  const pathname = usePathname()
  const query = useSearchParams().toString()
  const connectionStatus = useConnectionStatus()
  const [storageNotice, setStorageNotice] = useState('')
  const noticeTimerRef = useRef<number | undefined>(undefined)
  const authGenerationRef = useRef(0)

  useEffect(() => {
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      const previousIdentity = getOfflineIdentity()
      if (
        event === 'SIGNED_OUT' ||
        ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && (!previousIdentity || previousIdentity.userId !== session.user.id))
      ) {
        authGenerationRef.current += 1
        void clearOfflineSnapshots()
      } else if (previousIdentity && session?.user.id === previousIdentity.userId && session.expires_at) {
        setOfflineIdentity({ ...previousIdentity, sessionExpiresAt: session.expires_at * 1000 })
      }
    })
    return () => authListener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (connectionStatus !== 'online' || !isOfflineSnapshotRoute(pathname)) return

    let active = true
    let saveTimer: number | undefined
    let observer: MutationObserver | undefined
    let lastSavedContent = ''
    let didNotify = false

    const captureView = async () => {
      if (!active || !navigator.onLine) return
      const authGeneration = authGenerationRef.current
      const { data: sessionResult, error: sessionError } = await supabase.auth.getSession()
      const session = sessionResult.session
      const user = session?.user
      if (!active || sessionError || !user || !session.expires_at) return

      const { data: profile } = await supabase
        .from('user_profiles')
        .select('school_id, role')
        .eq('user_id', user.id)
        .maybeSingle()
      const schoolId = typeof profile?.school_id === 'string'
        ? profile.school_id
        : typeof user.user_metadata?.school_id === 'string'
          ? user.user_metadata.school_id
          : pathname === '/dashboard/super-admin'
            ? 'global'
            : null
      const role = typeof profile?.role === 'string'
        ? profile.role
        : typeof user.user_metadata?.role === 'string'
          ? user.user_metadata.role
          : pathname === '/dashboard/super-admin'
            ? 'super_admin'
            : null
      if (!active || authGeneration !== authGenerationRef.current || !schoolId || !role) return

      const identity = { userId: user.id, schoolId, role, sessionExpiresAt: session.expires_at * 1000 }
      const previousIdentity = getOfflineIdentity()
      if (previousIdentity && (
        previousIdentity.userId !== user.id ||
        previousIdentity.schoolId !== schoolId ||
        previousIdentity.role !== role
      )) {
        await clearOfflineSnapshots()
      }
      if (!active || authGeneration !== authGenerationRef.current) return
      setOfflineIdentity(identity)

      const main = document.querySelector('main')
      const content = main?.innerText.replace(/\n{3,}/g, '\n\n').trim()
      if (!content || content === lastSavedContent) return
      const title = main?.querySelector('h1')?.textContent?.trim() || document.title

      try {
        const { data: currentSession } = await supabase.auth.getSession()
        if (!active || authGeneration !== authGenerationRef.current || currentSession.session?.user.id !== user.id) return
        await saveOfflineSnapshot(identity, {
          route: `${pathname}${query ? `?${query}` : ''}`,
          title,
          content,
        })
        lastSavedContent = content
        if (!didNotify) {
          didNotify = true
          setStorageNotice('A read-only copy of this view was saved on this device for offline access.')
          if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = window.setTimeout(() => setStorageNotice(''), 7_000)
        }
      } catch (error) {
        console.warn('Unable to save this view for offline reading:', error)
        if (!didNotify) {
          didNotify = true
          setStorageNotice('This view could not be saved for offline access on this device.')
          if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = window.setTimeout(() => setStorageNotice(''), 7_000)
        }
      }
    }

    const scheduleCapture = () => {
      if (saveTimer) window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => void captureView(), 700)
    }

    const initialTimer = window.setTimeout(() => {
      void captureView()
      const main = document.querySelector('main')
      if (!main) return
      observer = new MutationObserver(scheduleCapture)
      observer.observe(main, { childList: true, subtree: true, characterData: true })
    }, 500)

    return () => {
      active = false
      window.clearTimeout(initialTimer)
      if (saveTimer) window.clearTimeout(saveTimer)
      observer?.disconnect()
    }
  }, [connectionStatus, pathname, query])

  useEffect(() => () => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current)
  }, [])

  return (
    <>
      {children}
      {storageNotice && connectionStatus === 'online' && (
        <p
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-[105] max-w-sm rounded-lg border border-border bg-background px-4 py-3 text-sm text-foreground shadow-lg"
        >
          {storageNotice}
        </p>
      )}
    </>
  )
}
