import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { mockFetch } from './test/fetch'

beforeEach(() => {
  mockFetch((url) => ({ body: url.includes('stats') ? { total: 0, levels: {}, error_components: {} } : [] }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  location.hash = ''
})

describe('<App />', () => {
  it('shows the items page by default', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Éléments' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBe('page')
  })

  it('opens the logs page from the hash and follows hash changes', async () => {
    location.hash = '#/admin/logs'
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: "Journal d'erreurs" })).toBeTruthy()

    await act(async () => {
      location.hash = '#/'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Éléments' })).toBeTruthy()
  })
})
