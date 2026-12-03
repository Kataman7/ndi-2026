import { cleanup, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveApi, snapshot } from '../test/fixtures'
import { Cockpit } from './Cockpit'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('<Cockpit />', () => {
  it('shows environment, vitals, position, robots and forecast', async () => {
    serveApi()
    render(<Cockpit />)
    expect(await screen.findByText('46.5 °C')).toBeTruthy()
    expect(screen.getByText('38.2 °C')).toBeTruthy()
    expect(screen.getByText('5.2 km')).toBeTruthy()
    expect(screen.getByText(/serpent détecté/).closest('li')?.className).toContain('warn')
    expect(await screen.findByText('90 %')).toBeTruthy()
    expect(screen.getByText('90 %').closest('tr')?.className).toBe('warn')
  })

  it('highlights a sandstorm and low hydration', async () => {
    serveApi({
      'GET /api/cockpit': () => ({
        body: {
          ...snapshot,
          environment: { ...snapshot.environment, sandstorm: true },
          vitals: { ...snapshot.vitals, hydration_pct: 50 },
        },
      }),
    })
    render(<Cockpit />)
    expect(await screen.findByText('Tempête de sable')).toBeTruthy()
    expect(screen.getByText('50 %').closest('article')?.className).toContain('warn')
  })

  it('waits for the sensors, then shows an error if the server is down', async () => {
    serveApi({ 'GET /api/cockpit': () => ({ status: 502 }) })
    render(<Cockpit />)
    expect(screen.getByText('Connexion aux capteurs…')).toBeTruthy()
    expect(await screen.findByText('HTTP 502')).toBeTruthy()
  })

  it('keeps the last reading when a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let up = true
    serveApi({ 'GET /api/cockpit': () => (up ? { body: snapshot } : { status: 503 }) })
    render(<Cockpit />)
    await screen.findByText('46.5 °C')
    up = false
    await vi.advanceTimersByTimeAsync(10_500)
    expect(await screen.findByText('Données figées : HTTP 503')).toBeTruthy()
    expect(screen.getByText('46.5 °C')).toBeTruthy()
  })
})
