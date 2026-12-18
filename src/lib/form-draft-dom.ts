import type { FormDraftData, FormDraftField } from '@/lib/form-drafts'

const VALUELESS_INPUT_TYPES = new Set(['button', 'file', 'image', 'password', 'reset', 'submit'])

export function serializeForm(form: HTMLFormElement): FormDraftData {
  const draft: FormDraftData = {}

  for (const element of Array.from(form.elements)) {
    if (
      !(element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement) ||
      !element.name ||
      element.disabled ||
      (element instanceof HTMLInputElement && element.readOnly) ||
      (element instanceof HTMLTextAreaElement && element.readOnly)
    ) {
      continue
    }

    if (element instanceof HTMLInputElement && VALUELESS_INPUT_TYPES.has(element.type)) continue
    if (
      element instanceof HTMLInputElement &&
      element.type === 'hidden' &&
      !element.hasAttribute('data-autosave-field')
    ) {
      continue
    }

    let field: FormDraftField
    if (element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio')) {
      field = { type: element.type, value: element.value, checked: element.checked }
    } else if (element instanceof HTMLSelectElement) {
      if (element.multiple) {
        const values = Array.from(element.selectedOptions).map((option) => option.value)
        draft[element.name] = values.map((value) => ({ type: 'select-multiple', value }))
        continue
      }
      field = { type: 'select-one', value: element.value }
    } else {
      field = { type: 'text', value: element.value }
    }

    draft[element.name] ??= []
    draft[element.name].push(field)
  }

  return draft
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  setter?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

export function restoreForm(form: HTMLFormElement, draft: FormDraftData) {
  for (const [name, values] of Object.entries(draft)) {
    const controls = Array.from(form.elements).filter(
      (element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        (element instanceof HTMLInputElement ||
          element instanceof HTMLSelectElement ||
          element instanceof HTMLTextAreaElement) &&
        element.name === name &&
        !element.disabled
    )

    for (const control of controls) {
      if (control instanceof HTMLInputElement && (control.type === 'checkbox' || control.type === 'radio')) {
        const savedValue = values.find((value) => value.value === control.value)
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set
        setter?.call(control, Boolean(savedValue?.checked))
        control.dispatchEvent(new Event('change', { bubbles: true }))
        continue
      }

      if (control instanceof HTMLSelectElement && control.multiple) {
        const savedValues = new Set(values.map((value) => value.value))
        for (const option of Array.from(control.options)) {
          option.selected = savedValues.has(option.value)
        }
        control.dispatchEvent(new Event('change', { bubbles: true }))
        continue
      }

      const savedValue = values[0]?.value
      if (savedValue === undefined) continue

      if (control instanceof HTMLSelectElement) {
        control.value = savedValue
        control.dispatchEvent(new Event('change', { bubbles: true }))
      } else {
        setNativeValue(control, savedValue)
      }
    }
  }
}
