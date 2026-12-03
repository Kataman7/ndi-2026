// Tiny typed client for the Go API. Rename Item once the national subject is known.
export type Item = {
  id: string
  title: string
  description: string
  tags: string[]
  created_at: string
}

export type LogEntry = {
  id: number
  time: string
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR'
  component: string
  message: string
  request_id?: string
  attrs?: Record<string, unknown>
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    const rid = res.headers.get('X-Request-ID')
    throw new Error(`HTTP ${res.status}${rid ? ` (request ${rid})` : ''}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  items: (q = '') => req<Item[]>(`/api/items${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createItem: (data: Pick<Item, 'title' | 'description'> & { tags?: string[] }) =>
    req<Item>('/api/items', { method: 'POST', body: JSON.stringify(data) }),
  deleteItem: (id: string) => req<void>(`/api/items/${id}`, { method: 'DELETE' }),
  logs: (params: Record<string, string>) =>
    req<LogEntry[]>(`/api/admin/logs?${new URLSearchParams(params)}`),
  logStats: () =>
    req<{ total: number; levels: Record<string, number>; error_components: Record<string, number> }>(
      '/api/admin/logs/stats',
    ),
  fail: (kind: 'error' | 'panic' | 'db') => req<void>(`/api/debug/fail?kind=${kind}`, { method: 'POST' }),
}
