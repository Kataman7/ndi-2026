import { useCallback, useEffect, useState } from 'react'

// Fetches `load` now and every `ms` milliseconds. Keeps the last good value when the server is down.
export function usePoll<T>(load: () => Promise<T>, ms: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setData(await load())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [load])

  useEffect(() => {
    const first = setTimeout(refresh, 0)
    const t = setInterval(refresh, ms)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [refresh, ms])

  return { data, error, refresh }
}
