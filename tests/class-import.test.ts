import { describe, expect, it } from '@jest/globals'
import { createClassImportLookup, normalizeClassNameKey } from '@/lib/class-import'

describe('createClassImportLookup', () => {
  it('maps stream-qualified names to their class IDs and rejects ambiguous base names', () => {
    const lookup = createClassImportLookup([
      { id: 'class-a', name: 'JHS 1', stream: 'A' },
      { id: 'class-b', name: 'JHS 1', stream: 'B' },
      { id: 'class-single', name: 'Basic 1' },
    ])

    expect(lookup.get(normalizeClassNameKey('JHS 1 A'))).toBe('class-a')
    expect(lookup.get(normalizeClassNameKey('JHS 1B'))).toBe('class-b')
    expect(lookup.has(normalizeClassNameKey('JHS 1'))).toBe(false)
    expect(lookup.get(normalizeClassNameKey('Basic 1'))).toBe('class-single')
  })
})
