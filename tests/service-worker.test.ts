import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

type WorkerEvent = {
  request?: {
    method: string
    mode: string
    url: string
  }
  data?: { type?: string }
  respondWith?: jest.Mock
  waitUntil?: jest.Mock
}

describe('SmartSBA service worker', () => {
  const listeners = new Map<string, (event: WorkerEvent) => void>()
  const offlineResponse = new Response(
    '<body data-offline-route="__SMARTSBA_OFFLINE_ROUTE__"></body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
  const cache = {
    add: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    match: jest.fn<() => Promise<Response>>().mockResolvedValue(offlineResponse),
  }
  const cacheApi = {
    open: jest.fn<() => Promise<typeof cache>>().mockResolvedValue(cache),
    keys: jest.fn<() => Promise<string[]>>().mockResolvedValue([]),
    delete: jest.fn<() => Promise<boolean>>(),
  }
  const worker = {
    addEventListener: jest.fn((name: string, handler: (event: WorkerEvent) => void) => {
      listeners.set(name, handler)
    }),
    skipWaiting: jest.fn(),
    clients: { claim: jest.fn() },
    location: { origin: 'https://smartsba.test' },
  }
  const fetchMock = jest.fn<typeof fetch>()

  beforeEach(() => {
    listeners.clear()
    jest.clearAllMocks()
    cache.match.mockResolvedValue(offlineResponse)
    runInNewContext(
      readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8'),
      {
        self: worker,
        caches: cacheApi,
        fetch: fetchMock,
        URL,
        Response,
        Promise,
      }
    )
  })

  it('pre-caches only the static offline fallback', async () => {
    const waitUntil = jest.fn()

    listeners.get('install')?.({ waitUntil })

    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined()
    expect(cacheApi.open).toHaveBeenCalledWith('smartsba-pwa-v3')
    expect(cache.add).toHaveBeenCalledWith('/offline.html')
    expect(worker.skipWaiting).not.toHaveBeenCalled()
  })

  it('only activates a waiting worker after an explicit update message', () => {
    const waitUntil = jest.fn()

    listeners.get('message')?.({ data: { type: 'SKIP_WAITING' }, waitUntil })

    expect(worker.skipWaiting).toHaveBeenCalled()
    expect(waitUntil).toHaveBeenCalled()
  })

  afterEach(() => {
    fetchMock.mockReset()
  })

  it('only serves a cached static page when a same-origin navigation fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const respondWith = jest.fn()

    listeners.get('fetch')?.({
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://smartsba.test/teacher',
      },
      respondWith,
    })

    const fallback = await respondWith.mock.calls[0][0] as Response
    expect(fallback.status).toBe(200)
    expect(await fallback.text()).toContain('data-offline-route="%2Fteacher"')
    expect(cacheApi.open).toHaveBeenCalledWith('smartsba-pwa-v3')
    expect(cache.match).toHaveBeenCalledWith('/offline.html')
    expect(cache.add).not.toHaveBeenCalled()
  })

  it('passes through successful navigations without caching private responses', async () => {
    const privateResponse = new Response('authenticated page')
    fetchMock.mockResolvedValueOnce(privateResponse)
    const respondWith = jest.fn()

    listeners.get('fetch')?.({
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://smartsba.test/teacher',
      },
      respondWith,
    })

    await expect(respondWith.mock.calls[0][0]).resolves.toBe(privateResponse)
    expect(cacheApi.open).not.toHaveBeenCalled()
    expect(cache.match).not.toHaveBeenCalled()
  })

  it('does not intercept API requests or writes', () => {
    const apiRequest = jest.fn()
    const writeRequest = jest.fn()

    listeners.get('fetch')?.({
      request: {
        method: 'GET',
        mode: 'cors',
        url: 'https://smartsba.test/api/students',
      },
      respondWith: apiRequest,
    })
    listeners.get('fetch')?.({
      request: {
        method: 'POST',
        mode: 'cors',
        url: 'https://smartsba.test/api/students',
      },
      respondWith: writeRequest,
    })

    expect(apiRequest).not.toHaveBeenCalled()
    expect(writeRequest).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(cache.add).not.toHaveBeenCalled()
  })
})
