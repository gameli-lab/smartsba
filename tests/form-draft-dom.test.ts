/** @jest-environment jsdom */

import { describe, expect, it } from '@jest/globals'
import { restoreForm, serializeForm } from '@/lib/form-draft-dom'

describe('form draft DOM helpers', () => {
  it('serializes named values but excludes passwords and unmarked hidden inputs', () => {
    const form = document.createElement('form')
    form.innerHTML = `
      <input name="name" value="Ada">
      <input type="password" name="password" value="secret">
      <input type="hidden" name="csrf" value="token">
      <input type="hidden" name="selected_ids" data-autosave-field value="one,two">
      <input type="checkbox" name="urgent" value="yes" checked>
    `

    expect(serializeForm(form)).toEqual({
      name: [{ type: 'text', value: 'Ada' }],
      selected_ids: [{ type: 'text', value: 'one,two' }],
      urgent: [{ type: 'checkbox', value: 'yes', checked: true }],
    })
  })

  it('restores text, checkbox, and select values and emits change events', () => {
    const form = document.createElement('form')
    form.innerHTML = `
      <input name="name" value="Old">
      <input type="checkbox" name="urgent" value="yes">
      <select name="term">
        <option value="1">Term 1</option>
        <option value="2">Term 2</option>
      </select>
    `
    const name = form.elements.namedItem('name') as HTMLInputElement
    const urgent = form.elements.namedItem('urgent') as HTMLInputElement
    const term = form.elements.namedItem('term') as HTMLSelectElement
    let inputEvents = 0
    let changeEvents = 0
    form.addEventListener('input', () => inputEvents += 1)
    form.addEventListener('change', () => changeEvents += 1)

    restoreForm(form, {
      name: [{ type: 'text', value: 'Ada' }],
      urgent: [{ type: 'checkbox', value: 'yes', checked: true }],
      term: [{ type: 'select-one', value: '2' }],
    })

    expect(name.value).toBe('Ada')
    expect(urgent.checked).toBe(true)
    expect(term.value).toBe('2')
    expect(inputEvents).toBe(1)
    expect(changeEvents).toBe(3)
  })

  it('preserves serialized React form state through a hidden autosave field', () => {
    const formState = {
      name: 'Adeiso Meth',
      education_levels: ['JHS', 'SHS'],
      stream_type: 'double',
    }
    const form = document.createElement('form')
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = 'school_form_data'
    input.setAttribute('data-autosave-field', '')
    input.value = JSON.stringify(formState)
    form.append(input)

    const serialized = serializeForm(form)
    const restoredForm = document.createElement('form')
    const restoredInput = document.createElement('input')
    restoredInput.type = 'hidden'
    restoredInput.name = 'school_form_data'
    restoredInput.setAttribute('data-autosave-field', '')
    restoredForm.append(restoredInput)

    let restoredState: unknown
    restoredInput.addEventListener('change', () => {
      restoredState = JSON.parse(restoredInput.value)
    })
    restoreForm(restoredForm, serialized)

    expect(restoredState).toEqual(formState)
  })
})
