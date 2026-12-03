import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mcpActivity, mcpInfo, serveApi } from '../test/fixtures'
import { Assistant } from './Assistant'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Assistant />', () => {
  it('shows live counters and the activity feed', async () => {
    serveApi()
    render(<Assistant />)
    expect(await screen.findByText(/refusé : clé opérateur requise/)).toBeTruthy()
    expect(screen.getByText('Injections bloquées').closest('article')?.className).toContain('warn')
    expect(screen.getByText('Refusés').closest('article')?.className).toContain('danger')
    expect(screen.getByText('raise_alert', { selector: 'strong' }).closest('li')?.className).toContain('danger')
    expect(screen.getByText(/injection neutralisée/)).toBeTruthy()
    expect(screen.getByText(/clé lecteur/)).toBeTruthy()
    expect(screen.getByText(/3 ms/)).toBeTruthy()
  })

  it('lists what the assistant may do, with its access level', async () => {
    serveApi()
    render(<Assistant />)
    expect(await screen.findByText('Mode démo : lecture seule, sans clé.')).toBeTruthy()
    expect(screen.getByText('opérateur').className).toContain('badge-operateur')
    expect(screen.getByText(/Missions prêtes : briefing_du_matin/)).toBeTruthy()
  })

  it('says when no assistant is connected and when the server is secured', async () => {
    serveApi({
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [], total_calls: 0, refusals: 0, injections_neutralised: 0 },
      }),
      'GET /api/mcp/info': () => ({ body: { ...mcpInfo, mode: 'securise' } }),
    })
    render(<Assistant />)
    expect(await screen.findByText('Aucune IA connectée pour le moment.')).toBeTruthy()
    expect(await screen.findByText(/Serveur sécurisé/)).toBeTruthy()
    expect(screen.getByText('Refusés').closest('article')?.className).not.toContain('danger')
  })

  it('copies the MCP address', async () => {
    serveApi()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }))
    expect(await screen.findByRole('button', { name: 'Copiée' })).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/mcp`)
  })

  it('keeps the button usable when the clipboard is refused', async () => {
    serveApi()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }))
    expect(await screen.findByRole('button', { name: 'Copier' })).toBeTruthy()
  })

  it('reports a broken feed', async () => {
    serveApi({ 'GET /api/mcp/activity': () => ({ status: 503 }) })
    render(<Assistant />)
    expect(await screen.findByText('Flux interrompu : HTTP 503')).toBeTruthy()
  })
})
