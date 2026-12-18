'use server'

import { createServerComponentClient } from '@/lib/supabase'
import type { FormDraftDatabase } from '@/types/supabase'
import { isValidFormKey, sanitizeFormDraftData, type FormDraftData } from '@/lib/form-drafts'

async function getAuthenticatedClient() {
  const supabase = await createServerComponentClient<FormDraftDatabase>()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { error: 'Your session has expired. Sign in again.' } as const
  return { supabase, user } as const
}

export async function loadFormDraft(formKey: string): Promise<{ success: boolean; draft?: FormDraftData; error?: string }> {
  if (!isValidFormKey(formKey)) return { success: false, error: 'Invalid form draft key.' }

  const auth = await getAuthenticatedClient()
  if ('error' in auth) return { success: false, error: auth.error }

  const now = new Date().toISOString()
  const { data, error } = await auth.supabase
    .from('user_form_drafts')
    .select('draft_data, expires_at')
    .eq('user_id', auth.user.id)
    .eq('form_key', formKey)
    .maybeSingle()

  if (error) {
    console.error('Failed to load form draft:', error)
    return { success: false, error: 'Unable to load saved draft.' }
  }

  if (!data) return { success: true }
  if (data.expires_at <= now) {
    const { error: deleteError } = await auth.supabase
      .from('user_form_drafts')
      .delete()
      .eq('user_id', auth.user.id)
      .eq('form_key', formKey)
    if (deleteError) console.error('Failed to remove expired form draft:', deleteError)
    return { success: true }
  }

  const draft = sanitizeFormDraftData(data.draft_data)
  if (!draft) {
    console.error('Stored form draft has an invalid shape.')
    return { success: false, error: 'The saved draft could not be restored.' }
  }

  return { success: true, draft }
}

export async function saveFormDraft(
  formKey: string,
  draftData: unknown
): Promise<{ success: boolean; error?: string }> {
  if (!isValidFormKey(formKey)) return { success: false, error: 'Invalid form draft key.' }

  const draft = sanitizeFormDraftData(draftData)
  if (!draft) return { success: false, error: 'Draft is too large or contains unsupported fields.' }

  const auth = await getAuthenticatedClient()
  if ('error' in auth) return { success: false, error: auth.error }

  const now = new Date()
  const { error } = await auth.supabase
    .from('user_form_drafts')
    .upsert(
      {
        user_id: auth.user.id,
        form_key: formKey,
        draft_data: draft,
        updated_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      },
      { onConflict: 'user_id,form_key' }
    )

  if (error) {
    console.error('Failed to save form draft:', error)
    return { success: false, error: 'Unable to save draft.' }
  }

  return { success: true }
}

export async function deleteFormDraft(formKey: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidFormKey(formKey)) return { success: false, error: 'Invalid form draft key.' }

  const auth = await getAuthenticatedClient()
  if ('error' in auth) return { success: false, error: auth.error }

  const { error } = await auth.supabase
    .from('user_form_drafts')
    .delete()
    .eq('user_id', auth.user.id)
    .eq('form_key', formKey)

  if (error) {
    console.error('Failed to delete form draft:', error)
    return { success: false, error: 'Unable to clear saved draft.' }
  }

  return { success: true }
}
