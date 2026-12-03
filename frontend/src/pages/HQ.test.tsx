import { cleanup, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hq, serveApi } from '../test/fixtures'
import { HQ } from './HQ'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<HQ />', () => {
  it('shows the explorer status for the HQ', async () => {
    serveApi()
    render(<HQ />)
    expect(await screen.findByText('Attention')).toBeTruthy()
    expect(screen.getByText(/5.2 km du camp/)).toBeTruthy()
    expect(screen.getByText(/test en retard/)).toBeTruthy()
    expect(screen.getByText('1 actives, 0 critiques')).toBeTruthy()
  })

  it('shows danger without the overdue flag', async () => {
    serveApi({ 'GET /api/hq/summary': () => ({ body: { ...hq, status: 'danger', vigilance: 'critical', vigilance_overdue: false } }) })
    render(<HQ />)
    expect((await screen.findByText('Danger')).closest('p')?.className).toContain('status-danger')
    expect(screen.queryByText(/en retard/)).toBeNull()
  })

  it('reports a broken link', async () => {
    serveApi({ 'GET /api/hq/summary': () => ({ status: 502 }) })
    render(<HQ />)
    expect(await screen.findByText('HTTP 502')).toBeTruthy()
  })
})
