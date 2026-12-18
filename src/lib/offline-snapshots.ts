export interface OfflineSnapshot {
  id: string
  userId: string
  schoolId: string
  role: string
  route: string
  title: string
  content: string
  schemaVersion: number
  cachedAt: number
  expiresAt: number
  lastViewedAt: number
}

export interface OfflineIdentity {
  userId: string
  schoolId: string
  role: string
  sessionExpiresAt: number
}

const DATABASE_NAME = 'smartsba-offline-data'
const DATABASE_VERSION = 1
const SNAPSHOT_STORE = 'snapshots'
const IDENTITY_KEY = 'smartsba-offline-identity'
const SNAPSHOT_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_STORAGE_BYTES = 50 * 1024 * 1024
const MAX_SNAPSHOTS = 200
const MAX_SNAPSHOT_CHARS = 500_000

export function isOfflineSnapshotRoute(pathname: string): boolean {
  return (
    pathname === '/student' ||
    pathname === '/student/results' ||
    /^\/student\/results\/[^/]+$/.test(pathname) ||
    pathname === '/parent' ||
    pathname === '/parent/results' ||
    /^\/parent\/results\/[^/]+$/.test(pathname) ||
    pathname === '/teacher' ||
    pathname === '/teacher/classes' ||
    /^\/teacher\/classes\/[^/]+$/.test(pathname) ||
    pathname === '/teacher/subjects' ||
    pathname === '/teacher/reports' ||
    pathname === '/school-admin' ||
    pathname === '/dashboard/super-admin'
  )
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Offline storage is unavailable.'))

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        const store = database.createObjectStore(SNAPSHOT_STORE, { keyPath: 'id' })
        store.createIndex('userId', 'userId', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Unable to open offline storage.'))
    request.onblocked = () => reject(new Error('Offline storage upgrade is blocked by another tab.'))
  })
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Offline storage request failed.'))
  })
}

function identityId(identity: OfflineIdentity): string {
  return `${identity.userId}:${identity.schoolId}:${identity.role}`
}

export function setOfflineIdentity(identity: OfflineIdentity): void {
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
  } catch {
    // Offline identity is only a convenience for selecting a local snapshot.
  }
}

export function getOfflineIdentity(): OfflineIdentity | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(IDENTITY_KEY) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const identity = value as Record<string, unknown>
    if (
      typeof identity.userId !== 'string' ||
      typeof identity.schoolId !== 'string' ||
      typeof identity.role !== 'string' ||
      typeof identity.sessionExpiresAt !== 'number'
    ) return null
    return {
      userId: identity.userId,
      schoolId: identity.schoolId,
      role: identity.role,
      sessionExpiresAt: identity.sessionExpiresAt,
    }
  } catch {
    return null
  }
}

export async function saveOfflineSnapshot(
  identity: OfflineIdentity,
  snapshot: Pick<OfflineSnapshot, 'route' | 'title' | 'content'>
): Promise<void> {
  if (snapshot.content.length === 0 || snapshot.content.length > MAX_SNAPSHOT_CHARS) return
  const database = await openDatabase()
  try {
    const now = Date.now()
    const records = await requestResult<OfflineSnapshot[]>(
      database.transaction(SNAPSHOT_STORE, 'readonly').objectStore(SNAPSHOT_STORE).getAll()
    )
    const currentIdentity = identityId(identity)
    const activeRecords = records.filter((record) => record.expiresAt > now)
    const next: OfflineSnapshot = {
      ...snapshot,
      id: `${currentIdentity}:${snapshot.route}`,
      userId: identity.userId,
      schoolId: identity.schoolId,
      role: identity.role,
      schemaVersion: 1,
      cachedAt: now,
      expiresAt: now + SNAPSHOT_TTL_MS,
      lastViewedAt: now,
    }
    const others = activeRecords.filter((record) => record.id !== next.id)
    others.push(next)
    others.sort((a, b) => b.lastViewedAt - a.lastViewedAt)

    let totalBytes = 0
    const retained: OfflineSnapshot[] = []
    for (const record of others) {
      const bytes = new Blob([record.content]).size
      if (retained.length >= MAX_SNAPSHOTS || totalBytes + bytes > MAX_STORAGE_BYTES) continue
      retained.push(record)
      totalBytes += bytes
    }

    const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite')
    const store = transaction.objectStore(SNAPSHOT_STORE)
    for (const record of records) {
      if (!retained.some((item) => item.id === record.id)) store.delete(record.id)
    }
    for (const record of retained) store.put(record)
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save offline view.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Offline save was cancelled.'))
    })
    setOfflineIdentity(identity)
  } finally {
    database.close()
  }
}

export async function getOfflineSnapshot(
  identity: OfflineIdentity,
  route: string
): Promise<OfflineSnapshot | null> {
  const database = await openDatabase()
  try {
    const id = `${identityId(identity)}:${route}`
    const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite')
    const store = transaction.objectStore(SNAPSHOT_STORE)
    const snapshot = await requestResult<OfflineSnapshot | undefined>(store.get(id))
    if (!snapshot || snapshot.expiresAt <= Date.now()) {
      if (snapshot) store.delete(id)
      return null
    }
    snapshot.lastViewedAt = Date.now()
    store.put(snapshot)
    return snapshot
  } finally {
    database.close()
  }
}

export async function listOfflineSnapshots(identity: OfflineIdentity): Promise<OfflineSnapshot[]> {
  const database = await openDatabase()
  try {
    const records = await requestResult<OfflineSnapshot[]>(
      database.transaction(SNAPSHOT_STORE, 'readonly').objectStore(SNAPSHOT_STORE).index('userId').getAll(identity.userId)
    )
    const now = Date.now()
    return records
      .filter((record) =>
        record.schoolId === identity.schoolId &&
        record.role === identity.role &&
        record.schemaVersion === 1 &&
        record.expiresAt > now
      )
      .sort((a, b) => b.lastViewedAt - a.lastViewedAt)
  } finally {
    database.close()
  }
}

export async function clearOfflineSnapshots(): Promise<boolean> {
  try {
    localStorage.removeItem(IDENTITY_KEY)
  } catch {
    // Ignore unavailable localStorage; still clear IndexedDB below.
  }
  try {
    const database = await openDatabase()
    try {
      const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite')
      transaction.objectStore(SNAPSHOT_STORE).clear()
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error ?? new Error('Unable to clear offline storage.'))
        transaction.onabort = () => reject(transaction.error ?? new Error('Offline storage clear was cancelled.'))
      })
    } finally {
      database.close()
    }
    return true
  } catch {
    // Storage can be unavailable or blocked; logout must still complete.
    return false
  }
}
