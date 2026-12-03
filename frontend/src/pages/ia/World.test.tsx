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

  it('becomes a 3D model that draws the sky and the relief', async () => {
    const gpu = with3d()
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelector('svg.desert')).toBeNull() // the drawing leaves the stage
    const box = container.querySelector('.world') as HTMLElement
    await gpu.settle()
    gpu.frame()
    expect(gpu.draws).toEqual(['arrays', 'elements']) // the sky, then the ground
    expect(box.style.getPropertyValue('--sun-x')).toMatch(/px$/)
    expect(box.style.getPropertyValue('--sun-y')).toMatch(/px$/)

    // Nothing changed: the next frame costs nothing.
    gpu.frame()
    expect(gpu.draws).toHaveLength(2)

    // A new hour repaints; at night the stars twinkle on their own.
    rerender(<World {...look(23)} snap={snapshot} />)
    await gpu.settle()
    gpu.frame()
    expect(gpu.draws).toHaveLength(4)
    gpu.frame(200)
    expect(gpu.draws).toHaveLength(6)
  })

  it('turns when a person drags the ground, and sways with the pointer', async () => {
    const gpu = with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const box = container.querySelector('.world') as HTMLElement
    box.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    await gpu.settle()
    gpu.frame()
    gpu.frame()
    expect(gpu.draws).toHaveLength(2)

    fireEvent.pointerMove(box, { clientX: 800 }) // sway
    gpu.frame()
    expect(gpu.draws).toHaveLength(4)

    fireEvent.pointerDown(container.querySelector('canvas') as Element, { clientX: 500, clientY: 300 })
    fireEvent.pointerMove(box, { clientX: 620, clientY: 260 })
    fireEvent.pointerUp(box)
    gpu.frame()
    gpu.frame() // the camera keeps easing toward where it was sent
    expect(gpu.draws.length).toBeGreaterThanOrEqual(8)

    // Grabbing the sun does not turn the model.
    const before = gpu.draws.length
    for (let i = 0; i < 80; i++) gpu.frame(50)
    const settled = gpu.draws.length
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 700, clientY: 100 })
    fireEvent.pointerLeave(box)
    gpu.frame()
    expect(settled).toBeGreaterThan(before)
    expect(gpu.draws.length).toBe(settled)
  })

  it('rests when scrolled out of sight and follows the size of its box', async () => {
    const gpu = with3d()
    const { container, unmount } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    gpu.frame()
    gpu.scrollAway(true)
    gpu.frame()
    expect(gpu.draws).toHaveLength(2)
    gpu.scrollAway(false)
    gpu.frame()
    expect(gpu.draws).toHaveLength(4)
    gpu.resize()
    gpu.frame()
    expect(gpu.draws).toHaveLength(6)
    unmount()
    gpu.frame()
    expect(gpu.draws).toHaveLength(6)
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
