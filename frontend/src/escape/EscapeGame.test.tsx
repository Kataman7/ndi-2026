import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escapeGame, fileServer, serveEscape, SOLUTION } from '../test/escape'

vi.mock('../bodyhealth/anatomy', () => ({ hasWebGL: () => false })) // 2D robot in jsdom
const sounds = vi.hoisted(() => ({ played: [] as string[] }))
vi.mock('./sfx', async (real) => {
  const mod = await real<typeof import('./sfx')>()
  const sfx = Object.fromEntries(Object.keys(mod.sfx).map((k) => [k, () => sounds.played.push(k)]))
  return { ...mod, sfx }
})

const { EscapeGame } = await import('./EscapeGame')

const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const flush = () => tick(0)
const out = () => document.querySelector('.esc-out')?.textContent ?? ''
const input = () => screen.getByRole('textbox') as HTMLInputElement

async function type(line: string) {
  fireEvent.input(input(), { target: { value: line } })
  fireEvent.keyDown(input(), { key: 'Enter' })
  await flush()
}

async function start(onClose = vi.fn(), onRecord = vi.fn()) {
  render(<EscapeGame onClose={onClose} onRecord={onRecord} />)
  fireEvent.click(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ }))
  await flush()
  return { onClose, onRecord }
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false })
  sounds.played.length = 0
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('<EscapeGame />', () => {
  it('rebuilds the robot puzzle by puzzle and ends on the debrief', async () => {
    const { state } = serveEscape(fileServer('message_qg.txt', 'Code = GXQH42'))
    const { onRecord } = await start()
    expect(document.body.classList.contains('esc-locked')).toBe(true)
    expect(sounds.played).toContain('siren')
    expect(out()).toContain('Le chrono démarre MAINTENANT')
    expect(screen.getByRole('timer').textContent).toBe('5:00')

    fireEvent.click(screen.getByRole('button', { name: 'cat message_qg.txt' }))
    await flush()
    expect(out()).toContain('Code = GXQH42')

    await type('login GXQH42')
    expect(out()).toContain('ACCÈS REFUSÉ')
    expect(sounds.played).toContain('err')
    expect(screen.getByRole('timer').textContent).toBe('4:50')

    for (const line of SOLUTION) await type(line)
    expect(state.game.status).toBe('won')
    expect(out()).toContain('NOYAU REDÉMARRÉ')
    expect(sounds.played).toEqual(expect.arrayContaining(['ok', 'win']))
    expect(document.querySelectorAll('.esc-2d .pt.broken')).toHaveLength(0)
    expect(screen.getByText('✓ MENACE NEUTRALISÉE')).toBeTruthy()

    await tick(2600)
    expect(screen.getByText('QrX16 est reconstruit !')).toBeTruthy()
    expect(screen.getByText('🏆 Nouveau record !')).toBeTruthy()
    expect(screen.getByLabelText('3 étoiles sur 3')).toBeTruthy()
    expect(screen.getByText('Leçon 0')).toBeTruthy()
    expect(onRecord).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /REJOUER/ }))
    expect(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ })).toBeTruthy()
  })

  it('counts down, warns at one minute and lets the server call the loss', async () => {
    const { state } = serveEscape()
    await start()
    await tick(240_000)
    expect(screen.getByRole('timer').textContent).toBe('1:00')
    expect(out()).toContain('hyperthermie')

    state.game = escapeGame(1, { status: 'failed', left_s: 0 })
    await tick(60_000)
    expect(out()).toContain('TEMPS ÉCOULÉ')
    expect(screen.getAllByText('✖ SYSTÈME PERDU')).toHaveLength(2) // banner + toast
    await tick(2600)
    expect(screen.getByText('Le virus a gagné…')).toBeTruthy()
    expect(screen.getByText(/1 module restauré sur 5/)).toBeTruthy()
    expect(screen.getAllByText('Module non atteint : rejouez pour le découvrir.')).toHaveLength(4)
  })

  it('asks before abandoning a running mission', async () => {
    const { spy } = serveEscape()
    const { onClose } = await start()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Quitter le mini-jeu' }))
    await flush()
    expect(onClose).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    await type('exit')
    expect(onClose).toHaveBeenCalled()
    expect(spy.mock.calls.some(([url]) => String(url).endsWith('/abandon'))).toBe(true)
  })

  it('closes from the intro without starting a game', () => {
    serveEscape()
    const onClose = vi.fn()
    render(<EscapeGame onClose={onClose} onRecord={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Retour au cockpit/ }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('says when the robot cannot be reached', async () => {
    serveEscape({ 'POST /api/escape/games': () => ({ status: 503 }) })
    await start()
    expect(screen.getByRole('alert').textContent).toContain('HTTP 503')
  })

  it('keeps the console usable when the link drops', async () => {
    serveEscape({ [`POST /api/escape/games/${escapeGame().id}/answer`]: () => ({ status: 500 }) })
    await start()
    await type('login X')
    expect(out()).toContain('Liaison perdue')
    await type('')
    expect(input().value).toBe('')
  })

  it('has a shell: history, completion, chips, clear and sound', async () => {
    serveEscape()
    await start()
    await type('scan')
    await type('ls')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('ls')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('scan')
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    expect(input().value).toBe('')

    fireEvent.input(input(), { target: { value: 'obj' } })
    fireEvent.keyDown(input(), { key: 'Tab' })
    expect(input().value).toBe('objectif ')
    fireEvent.input(input(), { target: { value: 's' } })
    fireEvent.keyDown(input(), { key: 'Tab' })
    expect(out()).toContain('scan')
    fireEvent.keyDown(input(), { key: 'a' })
    expect(sounds.played).toContain('key')

    fireEvent.click(screen.getByRole('button', { name: 'login …' }))
    expect(input().value).toBe('login ')

    await type('son off')
    expect(screen.getByRole('button', { name: 'Activer le son' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Activer le son' }))
    expect(screen.getByRole('button', { name: 'Couper le son' })).toBeTruthy()

    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await flush()
    await type('clear')
    expect(out()).toBe('')
  })
})
