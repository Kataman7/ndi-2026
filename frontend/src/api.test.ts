import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { mockFetch } from './test/fetch'

afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('lists items without a query string by default', async () => {
    const spy = mockFetch(() => ({ body: [{ id: '1', title: 'a', description: '', tags: [], created_at: '' }] }))
    const items = await api.items()
    expect(items).toHaveLength(1)
    expect(spy.mock.calls[0][0]).toBe('/api/items')
    expect(new Headers(spy.mock.calls[0][1]?.headers).get('Accept')).toBe('application/json')
  })

  it('encodes the search query', async () => {
    const spy = mockFetch(() => ({ body: [] }))
    await api.items('café & co')
    expect(spy.mock.calls[0][0]).toBe('/api/items?q=caf%C3%A9%20%26%20co')
  })

  it('posts a JSON body when creating an item', async () => {
    const spy = mockFetch(() => ({ status: 201, body: { id: '7', title: 't' } }))
    const created = await api.createItem({ title: 't', description: 'd' })
    expect(created.id).toBe('7')
    const init = spy.mock.calls[0][1]
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ title: 't', description: 'd' })
  })

  it('returns undefined on 204 No Content', async () => {
    const spy = mockFetch(() => ({ status: 204 }))
    await expect(api.deleteItem('42')).resolves.toBeUndefined()
    expect(spy.mock.calls[0][0]).toBe('/api/items/42')
    expect(spy.mock.calls[0][1]?.method).toBe('DELETE')
  })

  it('includes the request id in errors', async () => {
    mockFetch(() => ({ status: 500, body: { error: 'boom' }, headers: { 'X-Request-ID': 'abc123' } }))
    await expect(api.fail('error')).rejects.toThrow('HTTP 500 (request abc123)')
  })

  it('reports the bare status when there is no request id', async () => {
    mockFetch(() => ({ status: 404, body: {} }))
    await expect(api.items()).rejects.toThrow(/^HTTP 404$/)
  })

  it('serialises log filters and fetches stats', async () => {
    const spy = mockFetch((url) => ({ body: url.includes('stats') ? { total: 3, levels: {}, error_components: {} } : [] }))
    await api.logs({ level: 'WARN', component: 'db' })
    const stats = await api.logStats()
    expect(spy.mock.calls[0][0]).toBe('/api/admin/logs?level=WARN&component=db')
    expect(stats.total).toBe(3)
  })
})
