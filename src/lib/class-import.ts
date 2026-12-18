export interface ClassImportRecord {
  id: string
  name: string
  stream?: string | null
}

export function normalizeClassNameKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

export function formatClassImportName(classRecord: Pick<ClassImportRecord, 'name' | 'stream'>): string {
  return classRecord.stream ? `${classRecord.name} ${classRecord.stream}` : classRecord.name
}

export function createClassImportLookup(classes: ClassImportRecord[]): Map<string, string> {
  const lookup = new Map<string, string>()
  const ambiguousNames = new Set<string>()

  const addAlias = (name: string, classId: string) => {
    const key = normalizeClassNameKey(name)
    if (!key || ambiguousNames.has(key)) return

    const existingClassId = lookup.get(key)
    if (existingClassId && existingClassId !== classId) {
      lookup.delete(key)
      ambiguousNames.add(key)
      return
    }

    lookup.set(key, classId)
  }

  classes.forEach((classRecord) => {
    addAlias(classRecord.name, classRecord.id)
    if (classRecord.stream) {
      addAlias(formatClassImportName(classRecord), classRecord.id)
    }
  })

  return lookup
}
