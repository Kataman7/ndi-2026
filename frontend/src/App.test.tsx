import { act, cleanup, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { serveApi } from './test/fixtures'

beforeEach(() => {
  serveApi()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  location.hash = ''
})

describe('<App />', () => {
  it('opens on the cockpit', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Cockpit' }).getAttribute('aria-current')).toBe('page')
  })

  it.each([
    ['#/checklist', 'Check-list'],
    ['#/vigilance', 'Vigilance'],
    ['#/hq', 'QG Star Command'],
    ['#/ia', 'Assistant IA'],
    ['#/admin/logs', "Journal d'erreurs"],
  ])('routes %s', async (hash, heading) => {
    location.hash = hash
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy()
  })

  it('falls back to the cockpit for unknown routes and follows hash changes', async () => {
    location.hash = '#/nope'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    await act(async () => {
      location.hash = '#/checklist'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Check-list' })).toBeTruthy()
  })
})
