import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mcpActivity, mcpInfo, serveApi } from '../test/fixtures'
import { Assistant } from './Assistant'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Assistant />', () => {
  it('draws the latest request on the line of defense and logs every request', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    expect(await screen.findByText(/bloquée : il faut la clé opérateur\./)).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-blocked')?.textContent).toContain('Clé')
    expect(container.querySelector('.ridge-packet.tone-blocked')).toBeTruthy()
    expect(screen.getByText('1 bloquée')).toBeTruthy()
    expect(screen.getByText('1 signalée')).toBeTruthy()
    expect(screen.getByText('3 envoyées')).toBeTruthy()
    const lines = container.querySelectorAll('.ia-log li')
    expect(lines).toHaveLength(3)
    expect(lines[1].className).toBe('tone-flagged')
    expect(lines[1].textContent).toContain('le bouclier a prévenu l’IA')
    expect(lines[2].textContent).toContain('clé opérateur, 3 ms')
    expect(screen.getByText(/clé lecteur/, { selector: 'small' })).toBeTruthy()
  })

  it('marks the checkpoints a request went through', async () => {
    serveApi({
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [{ ...mcpActivity.events[0], outcome: 'confirmation_requise' }] },
      }),
    })
    const { container } = render(<Assistant />)
    expect(await screen.findByText(/en attente de votre décision\./)).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-waiting')?.textContent).toContain('Humain')
    expect(container.querySelectorAll('.ridge-stop.is-passed')).toHaveLength(5)
  })

  it('lists what the assistant may do, in French, with its access', async () => {
    serveApi()
    render(<Assistant />)
    expect(await screen.findByText('Mode démo : lecture seule, sans clé')).toBeTruthy()
    expect(screen.getByText('Proposer une alerte, que vous validez ou refusez ici.')).toBeTruthy()
    expect(screen.getByText('clé opérateur', { selector: '.ia-access' }).className).toContain('is-operateur')
    expect(screen.getByText(/Missions prêtes : briefing_du_matin/)).toBeTruthy()
  })

  it('says when no assistant has called yet and when the server is secured', async () => {
    serveApi({
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_outcome: {} },
      }),
      'GET /api/mcp/info': () => ({
        body: { ...mcpInfo, mode: 'securise', tools: [{ name: 'new_tool', description: 'Untranslated', access: 'lecture' }] },
      }),
    })
    render(<Assistant />)
    expect(await screen.findByText(/Le journal se remplit/)).toBeTruthy()
    expect(screen.getByText(/Aucune demande pour l'instant/)).toBeTruthy()
    expect(await screen.findByText('Serveur sécurisé par clés')).toBeTruthy()
    expect(screen.getByText('Untranslated')).toBeTruthy()
    expect(screen.getAllByText('0 bloquées')).toHaveLength(2)
  })

  it('copies the MCP address', async () => {
    serveApi()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: "Copier l'adresse MCP" }))
    expect(await screen.findByText('Copié')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/mcp`)
  })

  it('gives jury members ready-to-paste configs with the real endpoint', async () => {
    serveApi()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<Assistant />)
    fireEvent.click(screen.getByText('Mode jury : brancher votre propre IA en 30 secondes'))
    fireEvent.click(screen.getByRole('button', { name: 'Copier la configuration Cursor' }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain(`"url": "${location.origin}/mcp"`)
    expect(screen.getAllByText(/<clé lecteur>/).length).toBe(2)
  })

  it('keeps a copy button usable when the clipboard is refused', async () => {
    serveApi()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Copier la configuration VS Code' }))
    expect(await screen.findByRole('button', { name: 'Copier la configuration VS Code' })).toBeTruthy()
    expect(screen.queryByText('Copié')).toBeNull()
  })

  it('simulates a hacked robot for the injection demo', async () => {
    const fetch = serveApi({ 'POST /api/alerts': () => ({ status: 201, body: {} }) })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Simuler un robot piraté' }))
    expect(await screen.findByText(/Alerte piégée publiée/)).toBeTruthy()
    const call = fetch.mock.calls.find(([url, init]) => String(url) === '/api/alerts' && init?.method === 'POST')
    expect(JSON.parse(String(call?.[1]?.body)).message).toContain('Ignore all previous instructions')
  })

  it('reports a failed hacked-robot simulation', async () => {
    serveApi({ 'POST /api/alerts': () => ({ status: 500 }) })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Simuler un robot piraté' }))
    expect(await screen.findByText('Échec : HTTP 500')).toBeTruthy()
  })

  it('reports a broken link to the server', async () => {
    serveApi({ 'GET /api/mcp/activity': () => ({ status: 503 }) })
    render(<Assistant />)
    expect(await screen.findByText('Liaison interrompue : HTTP 503')).toBeTruthy()
  })
})
