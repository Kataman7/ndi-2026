import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VigilanceResult } from '../api'
import { serveApi, vigilanceEmpty } from '../test/fixtures'
import { Vigilance } from './Vigilance'

const result: VigilanceResult = {
  id: 1,
  at: '2026-12-03T12:00:00Z',
  median_ms: 320,
  baseline_ms: 350,
  score: 100,
  status: 'ok',
  activity: null,
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.spyOn(Math, 'random').mockReturnValue(0) // signal always after 1 s
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function waitSignal() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000)
  })
}

describe('<Vigilance />', () => {
  it('asks for a first test', async () => {
    serveApi()
    render(<Vigilance />)
    expect(await screen.findByText("Aucun test pour l'instant.")).toBeTruthy()
    expect(await screen.findByText('Test en retard : faites-le maintenant.')).toBeTruthy()
  })

  it('runs three trials, restarts on an early tap, and submits', async () => {
    let state = vigilanceEmpty
    const spy = serveApi({
      'GET /api/vigilance': () => ({ body: state }),
      'POST /api/vigilance/tests': () => {
        state = { latest: result, baseline_ms: 350, overdue: false, history: [result] }
        return { status: 201, body: result }
      },
    })
    render(<Vigilance />)
    fireEvent.click(await screen.findByRole('button', { name: 'Lancer le test' }))

    const target = () => screen.getByRole('button', { name: /signal|Touchez/ })
    fireEvent.click(target()) // too early: ignored, trial restarts
    expect(target().textContent).toContain('0/3')

    for (let i = 0; i < 3; i++) {
      await waitSignal()
      expect(target().textContent).toContain('Touchez !')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300)
      })
      fireEvent.click(target())
    }
    expect(await screen.findByText('100/100')).toBeTruthy()
    expect(screen.getByText(/Bonne vigilance/)).toBeTruthy()
    const sent = spy.mock.calls.find(([url]) => url === '/api/vigilance/tests')?.[1]?.body
    expect(JSON.parse(String(sent)).reaction_ms).toHaveLength(3)
  })

  it('shows a degraded result and submission errors', async () => {
    const degraded = { ...result, status: 'degraded' as const, score: 60 }
    serveApi({
      'GET /api/vigilance': () => ({ body: { ...vigilanceEmpty, latest: degraded, overdue: false } }),
      'POST /api/vigilance/tests': () => ({ status: 500 }),
    })
    render(<Vigilance />)
    expect(await screen.findByText(/Vigilance en baisse/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Lancer le test' }))
    for (let i = 0; i < 3; i++) {
      await waitSignal()
      fireEvent.click(screen.getByRole('button', { name: /Touchez/ }))
    }
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 500')
  })

  it('reports a loading error', async () => {
    serveApi({ 'GET /api/vigilance': () => ({ status: 503 }) })
    render(<Vigilance />)
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 503')
  })
})
