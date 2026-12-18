'use client'

import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  deleteFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '@/app/form-drafts-actions'
import { useConnectionStatus } from '@/components/providers/online-status-provider'
import type { FormDraftData } from '@/lib/form-drafts'
import { restoreForm, serializeForm } from '@/lib/form-draft-dom'

type AutosaveForm = HTMLFormElement & {
  dataset: DOMStringMap & {
    autosaveKey?: string
    autosaveMode?: 'draft' | 'commit'
    autosaveDirty?: string
    autosaveInitialized?: string
    autosavePath?: string
  }
}

interface FormAutosaveProviderProps {
  children: React.ReactNode
}

function isAutosaveForm(form: HTMLFormElement): form is AutosaveForm {
  return (
    (form.dataset.autosaveMode === 'draft' || form.dataset.autosaveMode === 'commit') &&
    Boolean(form.dataset.autosaveKey)
  )
}

export function FormAutosaveProvider({ children }: FormAutosaveProviderProps) {
  const pathname = usePathname()
  const connectionStatus = useConnectionStatus()
  const [notice, setNotice] = useState('')
  const connectionStatusRef = useRef(connectionStatus)
  const pathnameRef = useRef(pathname)
  const draftTimersRef = useRef(new WeakMap<HTMLFormElement, number>())
  const commitTimersRef = useRef(new WeakMap<HTMLFormElement, number>())
  const commitReadyAtRef = useRef(new WeakMap<HTMLFormElement, number>())
  const pendingDraftsRef = useRef(new WeakMap<HTMLFormElement, FormDraftData>())
  const savingDraftsRef = useRef(new WeakSet<HTMLFormElement>())
  const draftSavePromisesRef = useRef(new WeakMap<HTMLFormElement, Promise<void>>())
  const restoringFormsRef = useRef(new WeakSet<HTMLFormElement>())
  const formKeysRef = useRef(new WeakMap<HTMLFormElement, string>())
  const submittedDraftFormsRef = useRef(new Set<HTMLFormElement>())

  useEffect(() => {
    connectionStatusRef.current = connectionStatus
  }, [connectionStatus])

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  const flushDraft = useCallback((form: AutosaveForm): Promise<void> => {
    if (savingDraftsRef.current.has(form)) {
      return draftSavePromisesRef.current.get(form) ?? Promise.resolve()
    }

    savingDraftsRef.current.add(form)
    const savePromise = (async () => {
      try {
        while (
          form.isConnected &&
          connectionStatusRef.current === 'online' &&
          pendingDraftsRef.current.has(form)
        ) {
          const draft = pendingDraftsRef.current.get(form)
          pendingDraftsRef.current.delete(form)
          if (!draft) continue

          const formKey = formKeysRef.current.get(form)
          if (!formKey) continue

          const result = await saveFormDraft(formKey, draft)
          if (!result.success) {
            setNotice(result.error ?? 'Draft could not be saved.')
            pendingDraftsRef.current.delete(form)
            break
          }
          setNotice('Draft saved automatically.')
        }
      } catch (error) {
        console.error('Failed to save form draft:', error)
        pendingDraftsRef.current.delete(form)
        setNotice('Draft could not be saved. Please try again.')
      } finally {
        savingDraftsRef.current.delete(form)
      }
    })()
    draftSavePromisesRef.current.set(form, savePromise)
    void savePromise.finally(() => {
      if (draftSavePromisesRef.current.get(form) === savePromise) {
        draftSavePromisesRef.current.delete(form)
      }
    })
    return savePromise
  }, [])

  useEffect(() => {
    if (connectionStatus !== 'online') return

    let active = true
    const removeFormKey = (form: HTMLFormElement) => {
      const key = formKeysRef.current.get(form)
      if (!key || !submittedDraftFormsRef.current.delete(form)) return
      const inFlightSave = draftSavePromisesRef.current.get(form)
      void (async () => {
        if (inFlightSave) await inFlightSave
        const result = await deleteFormDraft(key)
        if (!result.success) setNotice(result.error ?? 'Saved draft could not be cleared.')
      })().catch((error: unknown) => {
          console.error('Failed to clear form draft:', error)
          setNotice('Saved draft could not be cleared.')
        })
    }

    const initializeForm = (form: HTMLFormElement) => {
      if (!isAutosaveForm(form)) return
      if (form.dataset.autosaveInitialized && form.dataset.autosavePath === pathnameRef.current) return

      form.dataset.autosaveInitialized = 'true'
      form.dataset.autosavePath = pathnameRef.current
      const formKey = `${pathnameRef.current}:${form.dataset.autosaveKey}`
      formKeysRef.current.set(form, formKey)

      if (form.dataset.autosaveMode !== 'draft') return

      void loadFormDraft(formKey).then((result) => {
          if (!active || !form.isConnected) return
          if (!result.success) {
            setNotice(result.error ?? 'Saved draft could not be loaded.')
            return
          }
          if (!result.draft || form.dataset.autosaveDirty) return

          restoringFormsRef.current.add(form)
          restoreForm(form, result.draft)
          window.setTimeout(() => restoringFormsRef.current.delete(form), 0)
          setNotice('Saved draft restored.')
        }).catch((error: unknown) => {
          console.error('Failed to load form draft:', error)
          setNotice('Saved draft could not be loaded.')
        })
    }

    const scheduleCommit = (form: AutosaveForm) => {
      const existingTimer = commitTimersRef.current.get(form)
      if (existingTimer) window.clearTimeout(existingTimer)
      const runCommit = () => {
        const remainingLock = (commitReadyAtRef.current.get(form) ?? 0) - Date.now()
        if (remainingLock > 0) {
          const retryTimer = window.setTimeout(runCommit, remainingLock)
          commitTimersRef.current.set(form, retryTimer)
          return
        }

        if (
          !form.isConnected ||
          connectionStatusRef.current !== 'online' ||
          !form.checkValidity()
        ) {
          return
        }

        commitReadyAtRef.current.set(form, Date.now() + 2_500)
        delete form.dataset.autosaveDirty
        form.dataset.autosaveSubmitting = 'true'
        try {
          form.requestSubmit()
        } catch (error) {
          console.error('Unable to autosave form changes:', error)
          setNotice('Changes could not be autosaved. Please save manually.')
        } finally {
          delete form.dataset.autosaveSubmitting
        }
      }
      const timer = window.setTimeout(runCommit, 1_200)
      commitTimersRef.current.set(form, timer)
    }

    const initializeForms = (node: ParentNode = document) => {
      const forms = node instanceof HTMLFormElement
        ? [node, ...node.querySelectorAll<HTMLFormElement>('form[data-autosave-mode][data-autosave-key]')]
        : Array.from(node.querySelectorAll<HTMLFormElement>('form[data-autosave-mode][data-autosave-key]'))

      forms.forEach((form) => {
        initializeForm(form)
        if (!isAutosaveForm(form)) return
        if (form.dataset.autosaveMode === 'draft' && pendingDraftsRef.current.has(form)) {
          void flushDraft(form)
        } else if (form.dataset.autosaveMode === 'commit' && form.dataset.autosaveDirty) {
          scheduleCommit(form)
        }
      })
    }

    const handleChange = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const form = target.closest('form')
      if (!(form instanceof HTMLFormElement) || !isAutosaveForm(form)) return
      if (restoringFormsRef.current.has(form) || connectionStatusRef.current !== 'online') return

      form.dataset.autosaveDirty = 'true'
      if (form.dataset.autosaveMode === 'draft') {
        const existingTimer = draftTimersRef.current.get(form)
        if (existingTimer) window.clearTimeout(existingTimer)
        const timer = window.setTimeout(() => {
          pendingDraftsRef.current.set(form, serializeForm(form))
          void flushDraft(form)
        }, 600)
        draftTimersRef.current.set(form, timer)
        return
      }

      scheduleCommit(form)
    }

    const handleSubmit = (event: Event) => {
      const form = event.target
      if (!(form instanceof HTMLFormElement) || !isAutosaveForm(form)) return
      if (form.dataset.autosaveMode === 'commit') {
        const timer = commitTimersRef.current.get(form)
        if (timer) window.clearTimeout(timer)
        delete form.dataset.autosaveDirty
        return
      }
      const key = formKeysRef.current.get(form)
      if (!key || form.dataset.autosaveMode !== 'draft') return
      submittedDraftFormsRef.current.add(form)
      const timer = draftTimersRef.current.get(form)
      if (timer) window.clearTimeout(timer)
      pendingDraftsRef.current.set(form, serializeForm(form))
      void flushDraft(form)
    }

    const handleReset = (event: Event) => {
      const form = event.target
      if (form instanceof HTMLFormElement) removeFormKey(form)
    }

    const handleAutosaveSuccess = () => setNotice('Changes saved automatically.')

    initializeForms()
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) initializeForms(node)
        })
        record.removedNodes.forEach((node) => {
          if (node instanceof HTMLElement) {
            if (node instanceof HTMLFormElement) removeFormKey(node)
            node.querySelectorAll<HTMLFormElement>('form').forEach(removeFormKey)
          }
        })
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('input', handleChange)
    document.addEventListener('change', handleChange)
    document.addEventListener('submit', handleSubmit)
    document.addEventListener('reset', handleReset)
    window.addEventListener('smartsba:form-autosave-saved', handleAutosaveSuccess)

    return () => {
      active = false
      observer.disconnect()
      document.removeEventListener('input', handleChange)
      document.removeEventListener('change', handleChange)
      document.removeEventListener('submit', handleSubmit)
      document.removeEventListener('reset', handleReset)
      window.removeEventListener('smartsba:form-autosave-saved', handleAutosaveSuccess)
    }
  }, [connectionStatus, flushDraft, pathname])

  return (
    <>
      {children}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {notice}
      </p>
    </>
  )
}
