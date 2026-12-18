export type FormDraftField = {
  type: 'text' | 'checkbox' | 'radio' | 'select-one' | 'select-multiple'
  value: string
  checked?: boolean
}

export type FormDraftData = Record<string, FormDraftField[]>

const MAX_FORM_KEY_LENGTH = 255
const MAX_DRAFT_SIZE_BYTES = 48 * 1024
const MAX_FIELD_COUNT = 150
const MAX_VALUES_PER_FIELD = 30
const MAX_FIELD_VALUE_LENGTH = 10_000
const SENSITIVE_FIELD_NAME = /password|token|secret|otp|mfa|csrf|verification.?code|one.?time.?code/i
const SUPPORTED_FIELD_TYPES = new Set<FormDraftField['type']>([
  'text',
  'checkbox',
  'radio',
  'select-one',
  'select-multiple',
])

export function isValidFormKey(formKey: string): boolean {
  return (
    formKey.length > 0 &&
    formKey.length <= MAX_FORM_KEY_LENGTH &&
    /^\/(?:school-admin|teacher|student|parent|dashboard)(?:\/[^:]*)?:[a-z0-9._-]+$/i.test(formKey)
  )
}

export function sanitizeFormDraftData(value: unknown): FormDraftData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const entries = Object.entries(value as Record<string, unknown>)
  if (entries.length > MAX_FIELD_COUNT) return null

  const sanitized: FormDraftData = {}
  for (const [fieldName, rawValues] of entries) {
    if (!fieldName || fieldName.length > 120 || SENSITIVE_FIELD_NAME.test(fieldName)) continue
    if (!Array.isArray(rawValues) || rawValues.length > MAX_VALUES_PER_FIELD) return null

    const values: FormDraftField[] = []
    for (const rawValue of rawValues) {
      if (!rawValue || typeof rawValue !== 'object') return null
      const field = rawValue as Record<string, unknown>
      if (
        !SUPPORTED_FIELD_TYPES.has(field.type as FormDraftField['type']) ||
        typeof field.value !== 'string' ||
        field.value.length > MAX_FIELD_VALUE_LENGTH ||
        (field.checked !== undefined && typeof field.checked !== 'boolean')
      ) {
        return null
      }

      values.push({
        type: field.type as FormDraftField['type'],
        value: field.value,
        ...(typeof field.checked === 'boolean' ? { checked: field.checked } : {}),
      })
    }

    sanitized[fieldName] = values
  }

  if (new TextEncoder().encode(JSON.stringify(sanitized)).length > MAX_DRAFT_SIZE_BYTES) return null
  return sanitized
}
