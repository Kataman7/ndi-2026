import { vi } from 'vitest'

type Route = { status?: number; body?: unknown; headers?: Record<string, string> }
type Handler = (url: string, init?: RequestInit) => Route

// Installs a fetch stub answering from `handler` and returns the spy so tests
// can assert on the requests the client made.
export function mockFetch(handler: Handler) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { status = 200, body, headers = {} } = handler(String(input), init)
    return new Response(status === 204 ? null : JSON.stringify(body ?? null), { status, headers })
  })
  vi.stubGlobal('fetch', spy)
  return spy
}
