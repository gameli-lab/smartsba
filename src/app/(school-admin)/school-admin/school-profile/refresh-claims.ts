'use server'

import { requireSchoolAdminContext } from '@/lib/auth-guards'

/**
 * Refresh JWT claims for the current user
 * This should be called if storage operations are failing due to missing JWT claims
 */
export async function refreshUserClaims() {
  try {
    const { supabase } = await requireSchoolAdminContext()

    // Call the database function to refresh claims using authenticated server client
    const { error } = await (supabase as any).rpc('refresh_user_claims')

    if (error) {
      console.error('Failed to refresh user claims:', error)
      return { success: false, error: 'Failed to refresh claims' }
    }

    return { success: true }
  } catch (error) {
    console.error('Error refreshing claims:', error)
    return { success: false, error: 'An unexpected error occurred' }
  }
}
