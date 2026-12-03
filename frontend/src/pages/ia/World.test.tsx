import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { with3d } from '../../test/fakeGl'
import { serveApi, snapshot } from '../../test/fixtures'
import { Assistant } from '../Assistant'
import { palette } from './palette'
import { World } from './World'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const look = (hour: number) => {
  const p = palette(hour)
  return { hour, colours: p.vars, night: p.night }
}

describe('the scene at the top of the IA page', () => {
  it('stays the drawn desert where the browser cannot draw in 3D', async () => {
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await Promise.resolve()
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
    expect(container.querySelector('.sun-handle')).toBeNull()
  })

  it('stays the drawn desert for people who asked for less motion', async () => {
    with3d()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
  })

  it('stays the drawn desert when the graphics card refuses', async () => {
    const gpu = with3d()
    gpu.context.mockImplementation(() => null)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
  })

  it('becomes a 3D model: sky, relief, pieces, and labels pinned on them', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length // the ground is drawn once per picture
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelector('svg.desert')).toBeNull() // the drawing leaves the stage
    await gpu.settle()
    gpu.frame()
    expect(painted()).toBe(1)
    expect(gpu.draws[0]).toBe('arrays') // the sky first
    expect(gpu.draws.length).toBeGreaterThan(8) // then the ground, the pieces, their shadows, the lamps, the wind

    for (const id of ['camp', 'summit', 'canyon', 'explorer', 'rover', 'scout']) {
      expect((container.querySelector(`.pin-${id}`) as HTMLElement).style.transform).toMatch(/^translate\(/)
    }
    expect(container.querySelector('.pin-camp')?.textContent).toBe('Camp de base')
    expect((container.querySelector('.sun-handle') as HTMLElement).style.transform).toMatch(/^translate\(/)

    // The pieces move: a new picture about thirty times a second, not more.
    gpu.frame(10)
    expect(painted()).toBe(1)
    gpu.frame(40)
    expect(painted()).toBe(2)

    // A new hour repaints at once.
    rerender(<World {...look(23)} snap={{ ...snapshot, vitals: { ...snapshot.vitals, activity: 'marche' } }} />)
    await gpu.settle()
    gpu.frame(1)
    expect(painted()).toBe(3)
  })

  it('turns when a person drags the ground, and sways with the pointer', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length
    const { container } = render(<World {...look(13)} snap={null} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const box = container.querySelector('.world') as HTMLElement
    box.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    await gpu.settle()
    gpu.frame()
    expect(painted()).toBe(1)

    fireEvent.pointerMove(box, { clientX: 800 }) // sway
    gpu.frame(1)
    expect(painted()).toBe(2)

    // Grabbing the sun does not turn the model.
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 700, clientY: 100 })
    fireEvent.pointerUp(box)
    gpu.frame(1)
    expect(painted()).toBe(2)

    // Dragging the ground does, and the camera keeps easing toward where it was sent.
    fireEvent.pointerDown(container.querySelector('canvas') as Element, { clientX: 500, clientY: 300 })
    fireEvent.pointerMove(box, { clientX: 620, clientY: 260 })
    fireEvent.pointerLeave(box)
    gpu.frame(1)
    gpu.frame(1)
    gpu.frame(1)
    expect(painted()).toBe(5)
  })

  it('rests when scrolled out of sight and follows the size of its box', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length
    const { container, unmount } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    gpu.frame()
    gpu.scrollAway(true)
    gpu.frame(60)
    expect(painted()).toBe(1)
    gpu.scrollAway(false)
    gpu.frame(1)
    expect(painted()).toBe(2)
    gpu.resize()
    gpu.frame(1)
    expect(painted()).toBe(3)
    unmount()
    gpu.frame(60)
    expect(painted()).toBe(3)
  })

  it('lets a person drag the 3D sun to change the hour', async () => {
    with3d()
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText('Sesriem, 14:00')
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const hero = container.querySelector('.ia-hero') as HTMLElement
    hero.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 500 })
    fireEvent.pointerMove(hero, { clientX: 600 })
    expect(await screen.findByText('Aperçu à 17:12')).toBeTruthy()
  })
})
