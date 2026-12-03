import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveApi, sortieReady, tasks } from '../test/fixtures'
import { Checklist } from './Checklist'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Checklist />', () => {
  it('lists the protocols and ticks one', async () => {
    serveApi({ 'POST /api/tasks/eau/done': () => ({ body: { ...tasks[0], due: false } }) })
    render(<Checklist />)
    expect(await screen.findByText("Vérifier les réserves d'eau")).toBeTruthy()
    expect(screen.getByText('(1 à faire)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: "Fait : Vérifier les réserves d'eau" }))
    expect(await screen.findByText('(0 à faire)')).toBeTruthy()
    expect(screen.getAllByLabelText('terminé')).toHaveLength(2)
  })

  it('reports errors from the server', async () => {
    serveApi({ 'POST /api/tasks/eau/done': () => ({ status: 500 }) })
    render(<Checklist />)
    fireEvent.click(await screen.findByRole('button', { name: "Fait : Vérifier les réserves d'eau" }))
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 500')
  })

  it('shows a loading error', async () => {
    serveApi({ 'GET /api/tasks': () => ({ status: 503 }) })
    render(<Checklist />)
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 503')
  })

  it('checks a departure with the packed equipment', async () => {
    const spy = serveApi({
      'POST /api/sortie/check': (init) => {
        const body = JSON.parse(String(init?.body))
        return body.packed.includes('trousse')
          ? { body: sortieReady }
          : { body: { ...sortieReady, ready: false, warnings: ['Matériel manquant : Trousse de secours'] } }
      },
    })
    render(<Checklist />)
    const radio = await screen.findByLabelText(/Radio satellite/)
    fireEvent.click(radio)
    fireEvent.change(screen.getByLabelText('Durée (heures)'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Mode'), { target: { value: 'robot' } })
    fireEvent.change(screen.getByLabelText('Eau emportée (litres)'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }))

    expect(await screen.findByText('Pas prêt')).toBeTruthy()
    expect(screen.getByText('Matériel manquant : Trousse de secours')).toBeTruthy()
    const sent = spy.mock.calls.find(([url]) => url === '/api/sortie/check')?.[1]?.body
    expect(JSON.parse(String(sent))).toEqual({ duration_h: 6, mode: 'robot', packed: ['radio'], water_l: 5 })

    fireEvent.click(screen.getByLabelText(/Trousse de secours/))
    fireEvent.click(radio) // unpack the radio again
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }))
    expect(await screen.findByText('Prêt à partir')).toBeTruthy()
  })

  it('shows a failed departure check', async () => {
    serveApi({ 'POST /api/sortie/check': () => ({ status: 422 }) })
    render(<Checklist />)
    await screen.findByLabelText(/Radio satellite/)
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }))
    await waitFor(() => expect(screen.getByText('HTTP 422')).toBeTruthy())
  })
})
