import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { alert, serveApi } from '../test/fixtures'
import { AlertBanner } from './AlertBanner'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<AlertBanner />', () => {
  it('renders nothing without alerts', async () => {
    const spy = serveApi()
    const { container } = render(<AlertBanner />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
  })

  it('shows active alerts, vibrates once per new critical alert, and acknowledges', async () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    let active = [alert(1), alert(2, { severity: 'warning', message: 'Batterie QrX16' })]
    const spy = serveApi({
      'GET /api/alerts': () => ({ body: active }),
      'POST /api/alerts/1/ack': () => {
        active = active.filter((a) => a.id !== 1)
        return { body: { ...alert(1), acknowledged: true } }
      },
    })
    render(<AlertBanner />)
    expect(await screen.findByText('Alerte 1')).toBeTruthy()
    expect(screen.getAllByRole('alert')[1].className).toContain('alert-warning')
    await waitFor(() => expect(vibrate).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Acquitter : Alerte 1' }))
    await waitFor(() => expect(screen.queryByText('Alerte 1')).toBeNull())
    expect(spy.mock.calls.some(([url, init]) => url === '/api/alerts/1/ack' && init?.method === 'POST')).toBe(true)
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it('keeps the alert when acknowledging fails', async () => {
    serveApi({
      'GET /api/alerts': () => ({ body: [alert(7)] }),
      'POST /api/alerts/7/ack': () => ({ status: 503 }),
    })
    render(<AlertBanner />)
    fireEvent.click(await screen.findByRole('button', { name: 'Acquitter : Alerte 7' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText('Alerte 7')).toBeTruthy()
  })
})
